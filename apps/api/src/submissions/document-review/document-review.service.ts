import { BadRequestException, Injectable } from '@nestjs/common';
import { DocumentReviewStatus } from '@prisma/client';
import { assertAllowedUploadMagic } from '../../common/file-magic.util';
import { StorageService } from '../../storage/storage.service';
import {
  extractAccountInfoOcr,
  extractCreditHeaderOcr,
  extractFormGateOcr,
  extractFormOcrText,
  extractGraduationOcr,
  extractHealthCheckupOcr,
  extractIncomeAmountDetailOcr,
  extractMarriageOcr,
  extractPdfPlainText,
  extractRegistryGapguOcr,
  extractRegistryOwnerPlainFallback,
  extractWithholdingDetailOcr,
} from './form-ocr';
import {
  hasFormRule,
  matchAllowedFormByOcr,
  shouldSkipFormGate,
} from './form-rules';
import {
  DOCUMENT_REVIEW_RULE_VERSION,
  parseAllowedDocuments,
  type AllowedDocumentSpec,
} from './document-spec';
import {
  extractFields,
  pickLastRegistryOwner,
  pickRegistryAddress,
  type FieldExtractResult,
} from './field-extract';
import {
  documentHasMaskedPersonName,
  userNameAppearsInOcr,
} from './name-match';
import { runLlmSecondPass } from './llm/second-pass';

export type DocumentReviewDecision = {
  status: DocumentReviewStatus;
  detectedDocumentType: string | null;
  note: string;
  acceptAsSubmitted: boolean;
  keepTemp: boolean;
  resultPayload?: Record<string, unknown> | null;
  resultSummary?: string | null;
  /** 예금 합산용 (acquisition에서 merge) */
  extractMeta?: {
    depositTotal?: number;
    debtTotalCheon?: number;
    extract: FieldExtractResult;
  };
};

/**
 * 문서 검사.
 * 1차(업로드): 지정 양식 칸/라벨 OCR → DOCUMENT_TYPE_PASSED | REJECTED
 * 2차(일괄 검증): 통과분 필드 추출 → AI_REVIEW_PASSED | NEEDS_REVIEW | REJECTED
 */
@Injectable()
export class DocumentReviewService {
  constructor(private readonly storage: StorageService) {}

  resolveAllowedDocs(item: {
    code: string;
    documentLabel: string | null;
    allowedDocuments: unknown;
  }): AllowedDocumentSpec[] {
    const fromDb = parseAllowedDocuments(item.allowedDocuments);
    if (fromDb.length) return fromDb;
    if (item.documentLabel) {
      return [
        {
          code: item.code,
          label: item.documentLabel,
        },
      ];
    }
    return [];
  }

  private decisionFromExtract(
    detectedDocumentType: string,
    extract: FieldExtractResult,
    gateNote?: string,
  ): DocumentReviewDecision {
    // 성명 불일치도 2차 실패 → 추가 확인 (1차 양식 거부 REJECTED 와 구분)
    if (extract.nameMismatch) {
      return {
        status: 'NEEDS_REVIEW',
        detectedDocumentType,
        note: extract.note,
        acceptAsSubmitted: true,
        keepTemp: true,
        resultPayload: null,
        resultSummary: null,
        extractMeta: { extract },
      };
    }

    // 핵심 값은 뽑혔는데 성명 OCR만 애매 → 페이로드 있으면 통과로 승격하지 않음
    // (성명 신호는 extract 단계에서 퍼지 매칭으로 최대한 흡수)
    if (extract.ok) {
      return {
        status: 'AI_REVIEW_PASSED',
        detectedDocumentType,
        note: gateNote ? `${gateNote} ${extract.note}` : extract.note,
        acceptAsSubmitted: true,
        keepTemp: false,
        resultPayload: extract.resultPayload,
        resultSummary: extract.resultSummary,
        extractMeta: {
          depositTotal: extract.depositTotal,
          debtTotalCheon: extract.debtTotalCheon,
          extract,
        },
      };
    }

    // 값 미추출 → 추가 확인 (페이로드 부분값은 보관)
    return {
      status: 'NEEDS_REVIEW',
      detectedDocumentType,
      note: extract.note,
      acceptAsSubmitted: true,
      keepTemp: true,
      resultPayload: extract.resultPayload,
      resultSummary: extract.resultSummary,
      extractMeta: {
        depositTotal: extract.depositTotal,
        debtTotalCheon: extract.debtTotalCheon,
        extract,
      },
    };
  }

  async reviewUpload(params: {
    itemCode: string;
    allowedDocuments: AllowedDocumentSpec[];
    originalFileName: string;
    mimeType: string;
    fileSize: number;
    buffer: Buffer;
    userName?: string | null;
  }): Promise<DocumentReviewDecision> {
    const allowed = params.allowedDocuments;
    if (!allowed.length) {
      return {
        status: 'REJECTED',
        detectedDocumentType: null,
        note: '이 항목에 사전 지정된 제출 문서가 없습니다.',
        acceptAsSubmitted: false,
        keepTemp: false,
      };
    }

    const labels = allowed.map((d) => d.label).join(', ');
    const codes = allowed.map((d) => d.code).filter(Boolean);
    const skipGate = shouldSkipFormGate(params.itemCode);

    const rulesReady = codes.some((c) => hasFormRule(c));
    const isPdf =
      params.mimeType === 'application/pdf' ||
      params.originalFileName.toLowerCase().endsWith('.pdf');

    const isImage = params.mimeType.startsWith('image/');

    // 학력: 1차 양식 게이트 생략, PDF만 접수 → 2차에서 성명·학교명
    if (skipGate) {
      if (!isPdf) {
        return {
          status: 'REJECTED',
          detectedDocumentType: null,
          note: '학력은 졸업증명서 PDF 원본만 제출할 수 있습니다.',
          acceptAsSubmitted: false,
          keepTemp: false,
        };
      }
      return {
        status: 'DOCUMENT_TYPE_PASSED',
        detectedDocumentType: codes[0] ?? 'GRADUATION',
        note: '졸업증명서가 접수되었습니다. 전체 검증에서 성명·학교명을 확인합니다.',
        acceptAsSubmitted: true,
        keepTemp: false,
        resultPayload: null,
        resultSummary: null,
      };
    }

    if ((!isPdf && !isImage) || !rulesReady) {
      return {
        status: 'NEEDS_REVIEW',
        detectedDocumentType: null,
        note: `지정 문서(${labels}) 기준으로 추가 확인이 필요합니다.`,
        acceptAsSubmitted: true,
        keepTemp: true,
        resultPayload: null,
        resultSummary: null,
      };
    }

    // 이미지는 양식 게이트 샘플이 PDF 기준이라 추가 확인 (학력 제외는 위에서 처리)
    if (isImage) {
      return {
        status: 'NEEDS_REVIEW',
        detectedDocumentType: null,
        note: `지정 문서는 PDF 원본으로 제출해 주세요. (${labels})`,
        acceptAsSubmitted: true,
        keepTemp: true,
      };
    }

    // 1차 = 양식 라벨만. 디지털 PDF는 임베디드 텍스트 우선(소득 등 OCR 생략).
    try {
      const plain = await extractPdfPlainText(params.buffer, 1);
      if (plain.text.replace(/\s+/g, '').length >= 40) {
        const plainHit = matchAllowedFormByOcr(codes, plain.text, {
          pageCount: plain.pageCount,
        });
        if (plainHit.matched) {
          return {
            status: 'DOCUMENT_TYPE_PASSED',
            detectedDocumentType: plainHit.documentCode,
            note: plainHit.reason,
            acceptAsSubmitted: true,
            keepTemp: false,
            resultPayload: null,
            resultSummary: null,
          };
        }
      }

      // 스캔본: 1쪽 전면·가벼운 배율 (부분 크롭은 예금 중간 라벨·혼인 하단을 놓침)
      let ocr = await extractFormGateOcr(params.buffer);
      let match = matchAllowedFormByOcr(codes, ocr.text, {
        pageCount: ocr.pageCount,
      });
      // 어카운트인포: 임베디드 텍스트 없음 + '잔액' OCR 누락이 간헐적 →
      // 헤더·합계 밴드 고배율 1회만 재시도 (양식 규칙은 동일)
      if (
        !match.matched &&
        codes.includes('ACCOUNTINFO_LOOKUP')
      ) {
        try {
          ocr = await extractAccountInfoOcr(params.buffer);
          match = matchAllowedFormByOcr(codes, ocr.text, {
            pageCount: ocr.pageCount,
          });
        } catch {
          // 재시도 실패 시 아래 거절
        }
      }
      if (!match.matched) {
        return this.buildRejectDecision(allowed, match.reason);
      }
      return {
        status: 'DOCUMENT_TYPE_PASSED',
        detectedDocumentType: match.documentCode,
        note: match.reason,
        acceptAsSubmitted: true,
        keepTemp: false,
        resultPayload: null,
        resultSummary: null,
      };
    } catch {
      return {
        status: 'NEEDS_REVIEW',
        detectedDocumentType: null,
        note: `양식 판독에 실패해 추가 확인이 필요합니다. 지정 문서(${labels})만 제출해 주세요.`,
        acceptAsSubmitted: true,
        keepTemp: true,
        resultPayload: null,
        resultSummary: null,
      };
    }
  }

  /** 2차 일괄 검증 — 저장된 제출본에서 필드 추출 */
  async extractSubmitted(params: {
    itemCode: string;
    documentCode: string | null;
    allowedDocuments: AllowedDocumentSpec[];
    mimeType: string;
    originalFileName: string;
    buffer: Buffer;
    userName?: string | null;
  }): Promise<DocumentReviewDecision> {
    const codes = params.allowedDocuments.map((d) => d.code).filter(Boolean);
    const detected =
      params.documentCode ||
      codes[0] ||
      (shouldSkipFormGate(params.itemCode) ? 'GRADUATION' : '');

    if (!detected) {
      return {
        status: 'NEEDS_REVIEW',
        detectedDocumentType: null,
        note: '검증할 문서 유형을 확인할 수 없습니다.',
        acceptAsSubmitted: true,
        keepTemp: false,
      };
    }

    try {
      // 2차 LLM (키·플래그 있을 때만). 실패/미설정 시 아래 OCR 규칙 추출로 fallback.
      try {
        const llmExtract = await runLlmSecondPass({
          documentCode: detected,
          buffer: params.buffer,
          userName: params.userName,
          originalFileName: params.originalFileName,
        });
        if (llmExtract) {
          return this.decisionFromExtract(detected, llmExtract);
        }
      } catch {
        // LLM 오류 → 기존 OCR 2차 유지
      }

      const wantsCredit = detected === 'CREDIT4U_CREDIT_REPORT';
      const wantsWithholding = detected === 'WITHHOLDING_TAX';
      const wantsIncomeAmount = detected === 'INCOME_AMOUNT';
      const wantsHealth = detected === 'HEALTH_CHECKUP';
      const wantsRegistry = detected === 'PROPERTY_REGISTRY';
      const wantsMarriage = detected === 'MARRIAGE_RELATION_DETAIL';
      const wantsAccount = detected === 'ACCOUNTINFO_LOOKUP';
      let ocrText: string;

      if (shouldSkipFormGate(params.itemCode) || detected === 'GRADUATION') {
        try {
          const ocr = await extractGraduationOcr(params.buffer);
          ocrText = ocr.text;
        } catch {
          const ocr = await extractFormOcrText(params.buffer, {
            maxPages: 1,
            scale: 3.2,
            mimeType: params.mimeType,
          });
          ocrText = ocr.text;
        }
      } else if (wantsHealth) {
        // 종합소견(1쪽) + 수검자·소견 밴드 고배율 (2020 스캔 보강)
        try {
          const ocr = await extractHealthCheckupOcr(params.buffer);
          ocrText = ocr.text;
        } catch {
          const ocr = await extractFormOcrText(params.buffer, {
            maxPages: 1,
            scale: 3.2,
            mimeType: params.mimeType,
          });
          ocrText = ocr.text;
        }
      } else if (wantsRegistry) {
        // 1~2쪽 plain 성공이면 OCR 생략. 실패 시에만 이후 쪽 plain → Gapgu OCR.
        const plain = await extractPdfPlainText(params.buffer, 2);
        let text = plain.text;
        let owner = pickLastRegistryOwner(text);
        if (!owner && plain.pageCount > 2) {
          const fb = await extractRegistryOwnerPlainFallback(
            params.buffer,
            plain.pageCount,
            pickLastRegistryOwner,
          );
          if (fb.text) text = `${text}\n${fb.text}`;
          owner = fb.owner;
        }
        if (owner && pickRegistryAddress(text)) {
          ocrText = text;
        } else {
          try {
            const ocr = await extractRegistryGapguOcr(params.buffer);
            ocrText = `${text}\n${ocr.text}`;
          } catch {
            const p1 = await extractFormOcrText(params.buffer, {
              maxPages: 1,
              startPage: 0,
              scale: 2.8,
              mimeType: params.mimeType,
            });
            const p2 = await extractFormOcrText(params.buffer, {
              maxPages: 1,
              startPage: 1,
              scale: 2.8,
              mimeType: params.mimeType,
            });
            ocrText = `${text}\n${p1.text}\n${p2.text}`;
          }
        }
      } else if (wantsIncomeAmount) {
        try {
          const detail = await extractIncomeAmountDetailOcr(params.buffer);
          ocrText = detail.text;
        } catch {
          const ocr = await extractFormOcrText(params.buffer, { maxPages: 1 });
          ocrText = ocr.text;
        }
        // 1차에서 하던 성명 마스킹 거절 → 2차로 이동
        if (documentHasMaskedPersonName(ocrText)) {
          return {
            status: 'REJECTED',
            detectedDocumentType: detected,
            note: '성명이 마스킹되어 있습니다. 성명·직장(소득 발생처)을 공개(마스킹 해제)로 다시 발급해 제출해 주세요.',
            acceptAsSubmitted: false,
            keepTemp: false,
          };
        }
      } else if (wantsMarriage) {
        try {
          const ocr = await extractMarriageOcr(params.buffer);
          ocrText = ocr.text;
        } catch {
          const ocr = await extractFormOcrText(params.buffer, {
            maxPages: 1,
            scale: 3.2,
          });
          ocrText = ocr.text;
        }
      } else if (wantsAccount) {
        try {
          const ocr = await extractAccountInfoOcr(params.buffer);
          ocrText = ocr.text;
        } catch {
          const ocr = await extractFormOcrText(params.buffer, {
            maxPages: 1,
            scale: 3.2,
          });
          ocrText = ocr.text;
        }
      } else {
        const ocr = await extractFormOcrText(params.buffer, {
          maxPages: wantsCredit ? 2 : 1,
        });
        ocrText = ocr.text;
        if (wantsCredit) {
          try {
            const header = await extractCreditHeaderOcr(params.buffer);
            if (header) ocrText = `${header}\n${ocrText}`;
          } catch {
            /* optional */
          }
        }
        if (wantsWithholding) {
          try {
            const detail = await extractWithholdingDetailOcr(params.buffer);
            ocrText = `${detail.text}\n${ocrText}`;
          } catch {
            /* optional */
          }
        }
      }

      let extract = extractFields({
        documentCode: detected,
        ocrText,
        userName: params.userName,
      });

      if (
        !extract.ok &&
        !extract.nameMismatch &&
        extract.resultPayload &&
        userNameAppearsInOcr(params.userName, ocrText)
      ) {
        extract = {
          ...extract,
          ok: true,
          needsReview: false,
          note: '내용 확인이 완료되었습니다.',
        };
      }

      return this.decisionFromExtract(detected, extract);
    } catch {
      return {
        status: 'NEEDS_REVIEW',
        detectedDocumentType: detected,
        note: '내용 검증 중 판독에 실패해 추가 확인이 필요합니다.',
        acceptAsSubmitted: true,
        keepTemp: false,
      };
    }
  }

  buildRejectDecision(
    allowed: AllowedDocumentSpec[],
    reason?: string,
  ): DocumentReviewDecision {
    const labels = allowed.map((d) => d.label).join(', ');
    return {
      status: 'REJECTED',
      detectedDocumentType: null,
      note:
        reason ||
        `제출할 수 없는 문서입니다. 이 항목은 ${labels || '지정 문서'}만 제출할 수 있습니다.`,
      acceptAsSubmitted: false,
      keepTemp: false,
    };
  }

  assertReviewableFile(file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('파일이 필요합니다.');
    if (file.size > 10 * 1024 * 1024) {
      throw new BadRequestException('파일 크기는 10MB 이하여야 합니다.');
    }
    const detected = assertAllowedUploadMagic(file.buffer, file.mimetype);
    file.mimetype = detected;
    return file;
  }
}
