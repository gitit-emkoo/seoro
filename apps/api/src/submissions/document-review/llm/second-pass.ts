import {
  parseCreditDebtTotals,
  parseYearEndWageRow,
  pickLastRegistryOwner,
  type FieldExtractResult,
} from '../field-extract';
import {
  extractFormOcrText,
  extractIncomeAmountDetailOcr,
  extractPdfPlainText,
  extractRegistryGapguOcr,
  extractRegistryOwnerPlainFallback,
} from '../form-ocr';
import {
  callLlmFocusedJson,
  callLlmSecondPass,
  isLlmSecondPassEnabled,
} from './adapter';
import { getLlmRegionSpec } from './document-regions';
import { mapLlmResponseToExtract } from './map-result';
import { cropDocumentRegionsForLlm } from './region-crop';
import type { LlmSecondPassResponse } from './types';

function healthSuspectedIsCheckboxNoise(v: unknown): boolean {
  const s = typeof v === 'string' ? v : '';
  if (!s) return false;
  return (
    /고혈압\s*[·ㆍ.]\s*당뇨병\s*[·ㆍ.]\s*이상지질혈증/.test(s) &&
    !/간질환|비만/.test(s)
  );
}

/**
 * 건강: 1차 응답이 판정 체크 문구를 의심질환에 넣은 경우,
 * opinion_text만 보고 「의심 질환:」줄을 다시 읽는다.
 */
async function repairHealthSuspected(
  llm: LlmSecondPassResponse,
  regions: Awaited<ReturnType<typeof cropDocumentRegionsForLlm>>,
): Promise<LlmSecondPassResponse> {
  if (!healthSuspectedIsCheckboxNoise(llm.extract?.suspectedDiseases)) {
    return llm;
  }
  const opinion = regions.filter((r) => r.bandId === 'opinion_text');
  if (!opinion.length) return llm;

  const focused = await callLlmFocusedJson({
    system: [
      'JSON만 출력.',
      '이미지에서 「의심 질환:」뒤에 적힌 질환 나열만 suspectedDiseases에 넣으세요.',
      '「유질환」칸 내용만 existingDiseases.',
      '판정 체크박스(정상A/정상B/일반 질환의심/고혈압·당뇨병·이상지질혈증 질환의심) 문구는 절대 넣지 마세요.',
      '스키마: {"suspectedDiseases": string|null, "existingDiseases": string|null}',
    ].join('\n'),
    question:
      '질문: 의심 질환 뒤에 뭐라고 적혀 있나요? 유질환은요? 적힌 글자만.',
    regions: opinion,
  });
  if (!focused) return llm;

  const sus = focused.suspectedDiseases;
  const exist = focused.existingDiseases;
  if (typeof sus === 'string' && sus.trim() && !healthSuspectedIsCheckboxNoise(sus)) {
    llm.extract = {
      ...llm.extract,
      suspectedDiseases: sus.trim(),
      ...(typeof exist === 'string' && exist.trim()
        ? { existingDiseases: exist.trim() }
        : {}),
    };
  }
  return llm;
}

function asWon(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v);
  if (typeof v === 'string') {
    const digits = v.replace(/[^\d]/g, '');
    if (!digits) return null;
    const n = Number(digits);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** 근로액이 비정상적으로 작으면(천 단위 잘림 의심) 소득 표만 재질문 */
async function repairIncomeWageIfTruncated(
  llm: LlmSecondPassResponse,
  regions: Awaited<ReturnType<typeof cropDocumentRegionsForLlm>>,
): Promise<LlmSecondPassResponse> {
  const wage = asWon(llm.extract?.wageAmountWon);
  const business = asWon(llm.extract?.businessAmountWon) ?? 0;
  // 692처럼 잘린 값: 양수이되 10만 미만 + (사업이 있거나 근로만인데도 비정상)
  if (wage == null || wage <= 0 || wage >= 100_000) return llm;

  const tables = regions.filter((r) => r.bandId === 'income_tables');
  if (!tables.length) return llm;

  const focused = await callLlmFocusedJson({
    system: [
      'JSON만 출력.',
      '연말정산 「지급받은 총액」또는 종합표 근로 「수입금액」전체 원 단위 정수를 wageAmountWon에.',
      '예: 표에 6,926,400 이면 6926400. 절대 692로 줄이지 마세요.',
      '사업 수입금액은 businessAmountWon (없으면 null).',
      '스키마: {"wageAmountWon": number|null, "businessAmountWon": number|null}',
    ].join('\n'),
    question:
      '질문: 근로 지급받은 총액(또는 근로 수입금액) 숫자 전체가 얼마인가요? 콤마 없는 정수로.',
    regions: tables,
  });
  if (!focused) return llm;

  const fixedWage = asWon(focused.wageAmountWon);
  const fixedBiz = asWon(focused.businessAmountWon);
  if (fixedWage != null && fixedWage >= 100_000) {
    llm.extract = {
      ...llm.extract,
      wageAmountWon: fixedWage,
      ...(fixedBiz != null
        ? { businessAmountWon: fixedBiz }
        : business > 0
          ? {}
          : { businessAmountWon: null }),
    };
  }
  return llm;
}

/** 신용 대출/보증 쪽이 문서 텍스트로 확정됐는지 (섹션 헤더+없음/금액) */
function creditSideSettled(
  text: string,
  totals: ReturnType<typeof parseCreditDebtTotals>,
  side: 'loan' | 'guarantee',
): boolean {
  if (side === 'loan') {
    if (totals.loanSumCheon > 0) return true;
    return totals.noLoan && /대\s*출\s*정\s*보/.test(text);
  }
  if (totals.guaranteeSumCheon > 0) return true;
  return totals.noGuarantee && /채무\s*보증/.test(text);
}

/**
 * 신용: 대출·채무보증 금액은 문서 텍스트와 교차.
 * 디지털 PDF는 plain text로 충분하면 고배율 OCR 생략.
 * LLM이 보증을 0/없음으로 놓치거나 noLoanOrGuarantee를 잘못 켜는 경우 보정.
 */
async function reconcileCreditDebtWithOcr(
  llm: LlmSecondPassResponse,
  buffer: Buffer,
): Promise<LlmSecondPassResponse> {
  try {
    const plain = await extractPdfPlainText(buffer, 2);
    let sourceText = plain.text;
    let totals = parseCreditDebtTotals(sourceText);

    const loanOk = creditSideSettled(sourceText, totals, 'loan');
    const guarOk = creditSideSettled(sourceText, totals, 'guarantee');
    if (!loanOk || !guarOk) {
      const ocr = await extractFormOcrText(buffer, {
        maxPages: 2,
        scale: 2.8,
      });
      sourceText = ocr.text;
      totals = parseCreditDebtTotals(sourceText);
    }

    const llmLoan = asWon(llm.extract?.loanTotalCheon) ?? 0;
    const llmGuar = asWon(llm.extract?.guaranteeTotalCheon) ?? 0;

    let loan = llmLoan;
    let guar = llmGuar;

    if (totals.loanSumCheon > 0) loan = totals.loanSumCheon;
    else if (totals.noLoan && /대\s*출\s*정\s*보/.test(sourceText)) loan = 0;

    if (totals.guaranteeSumCheon > 0) guar = totals.guaranteeSumCheon;
    else if (totals.noGuarantee && /채무\s*보증/.test(sourceText)) guar = 0;

    const bothEmpty =
      loan <= 0 &&
      guar <= 0 &&
      totals.noLoan &&
      totals.noGuarantee &&
      /대\s*출\s*정\s*보/.test(sourceText) &&
      /채무\s*보증/.test(sourceText);

    llm.extract = {
      ...llm.extract,
      loanTotalCheon: loan,
      guaranteeTotalCheon: guar,
      noLoanOrGuarantee: bothEmpty,
    };
  } catch {
    // OCR 실패 시 LLM 값 유지
  }
  return llm;
}

/**
 * 등기 소유자: 비전 LLM 한 글자 오독(율↔웅) 보정.
 * 1~2쪽 plain으로 잡히면 그대로(성공 경로 유지). 실패 시에만 이후 쪽 plain → OCR.
 */
async function reconcileRegistryOwnerWithOcr(
  llm: LlmSecondPassResponse,
  buffer: Buffer,
): Promise<LlmSecondPassResponse> {
  try {
    const raw = llm.extract?.currentOwner;
    const llmOwner =
      typeof raw === 'string'
        ? raw.replace(/^소유자\s*/u, '').trim()
        : '';

    const plain = await extractPdfPlainText(buffer, 2);
    let owner = pickLastRegistryOwner(plain.text);
    let extraPlain = '';

    // 2쪽까지 실패할 때만: 갑구 표식 있는 이후 쪽 plain 보강 (을구만 있는 쪽 제외)
    if (!owner && plain.pageCount > 2) {
      const fb = await extractRegistryOwnerPlainFallback(
        buffer,
        plain.pageCount,
        pickLastRegistryOwner,
      );
      owner = fb.owner;
      extraPlain = fb.text;
    }

    // plain에 없고 LLM 소유자가 이미 쓸 만하면 Gapgu 고배율 OCR 생략
    if (!owner) {
      if (llmOwner.length >= 2 && /[가-힣]{2,}/u.test(llmOwner)) {
        return llm;
      }
      const ocr = await extractRegistryGapguOcr(buffer);
      owner = pickLastRegistryOwner(
        [plain.text, extraPlain, ocr.text].filter(Boolean).join('\n'),
      );
    }
    if (!owner) return llm;

    if (!llmOwner || llmOwner !== owner) {
      llm.extract = {
        ...llm.extract,
        currentOwner: owner,
      };
    }
  } catch {
    // OCR 실패 시 LLM 값 유지
  }
  return llm;
}

/**
 * 소득 근무처: 비전 LLM 상호 오독 보정.
 * 임베디드 텍스트에 법인명이 있으면 상세 OCR 생략.
 */
async function reconcileIncomeEmployerWithOcr(
  llm: LlmSecondPassResponse,
  buffer: Buffer,
): Promise<LlmSecondPassResponse> {
  try {
    const raw = llm.extract?.employer;
    const llmEmp =
      typeof raw === 'string' ? raw.replace(/\s+/g, '').trim() : '';
    // LLM이 이미 쓸 만한 상호면 상세 OCR 생략 (일괄 검증 병목)
    if (
      llmEmp.length >= 2 &&
      /[가-힣]{2,}/u.test(llmEmp) &&
      !/^(사업자등록번호|법인명|상호)$/.test(llmEmp)
    ) {
      return llm;
    }

    const plain = await extractPdfPlainText(buffer, 2);
    let yearEnd = parseYearEndWageRow(plain.text);
    let ocrEmp = yearEnd.employer?.replace(/\s+/g, '') || null;

    if (!ocrEmp || ocrEmp.length < 2) {
      const detail = await extractIncomeAmountDetailOcr(buffer);
      yearEnd = parseYearEndWageRow(detail.text);
      ocrEmp = yearEnd.employer?.replace(/\s+/g, '') || null;
    }

    if (!ocrEmp || ocrEmp.length < 2) return llm;
    if (/^(사업자등록번호|법인명|상호)$/.test(ocrEmp)) return llm;

    if (!llmEmp || llmEmp !== ocrEmp) {
      llm.extract = {
        ...llm.extract,
        employer: ocrEmp,
      };
    }
  } catch {
    // OCR 실패 시 LLM 값 유지
  }
  return llm;
}

/**
 * 2차 LLM 경로.
 * - 비활성/키 없음 → null (호출측 OCR fallback)
 * - 활성 → 영역 크롭 → LLM → (건강·소득·등기 보정) → FieldExtractResult
 */
export async function runLlmSecondPass(params: {
  documentCode: string;
  buffer: Buffer;
  userName?: string | null;
  originalFileName?: string;
}): Promise<FieldExtractResult | null> {
  if (!isLlmSecondPassEnabled()) return null;
  if (!getLlmRegionSpec(params.documentCode)) return null;

  const regions = await cropDocumentRegionsForLlm({
    buffer: params.buffer,
    documentCode: params.documentCode,
  });
  if (!regions.length) return null;

  let llm = await callLlmSecondPass({
    documentCode: params.documentCode,
    userName: params.userName ?? null,
    originalFileName: params.originalFileName,
    regions,
  });
  if (!llm) return null;

  if (params.documentCode === 'HEALTH_CHECKUP') {
    llm = await repairHealthSuspected(llm, regions);
  }
  if (params.documentCode === 'INCOME_AMOUNT') {
    llm = await repairIncomeWageIfTruncated(llm, regions);
    llm = await reconcileIncomeEmployerWithOcr(llm, params.buffer);
  }
  if (params.documentCode === 'CREDIT4U_CREDIT_REPORT') {
    llm = await reconcileCreditDebtWithOcr(llm, params.buffer);
  }
  if (params.documentCode === 'PROPERTY_REGISTRY') {
    llm = await reconcileRegistryOwnerWithOcr(llm, params.buffer);
  }

  return mapLlmResponseToExtract(
    params.documentCode,
    llm,
    params.userName,
  );
}

export { isLlmSecondPassEnabled } from './adapter';
export { getLlmRegionSpec, DOCUMENT_LLM_REGIONS } from './document-regions';
