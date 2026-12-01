import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AcquisitionMethod, Prisma } from '@prisma/client';
import { decodeUploadFileName } from '../../common/filename.util';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { DocumentReviewService } from '../document-review/document-review.service';
import {
  DOCUMENT_REVIEW_RULE_VERSION,
} from '../document-review/document-spec';
import {
  mergeDepositExtractions,
  type FieldExtractResult,
} from '../document-review/field-extract';
import { ApiImportAdapter } from './api-import.adapter';
import { ManualUploadAdapter } from './manual-upload.adapter';
import type {
  AcquiredMaterial,
  AcquisitionAdapter,
  ManualUploadInput,
} from './acquisition.types';

/**
 * 공통 자료 처리 계층.
 * 업로드 → 임시 저장 → 문서 검사 게이트 → 통과/추가확인 시만 확보 상태 갱신.
 */
@Injectable()
export class AcquisitionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly documentReview: DocumentReviewService,
  ) {}

  resolveAdapter(
    method: AcquisitionMethod,
    userId: string,
  ): AcquisitionAdapter {
    if (method === 'MANUAL_UPLOAD') {
      return new ManualUploadAdapter(this.storage, userId);
    }
    if (method === 'API_IMPORT') {
      return new ApiImportAdapter();
    }
    throw new BadRequestException('지원하지 않는 자료 확보 방식입니다.');
  }

  private normalizeFiles(input: ManualUploadInput): Express.Multer.File[] {
    if (input.files?.length) return input.files;
    if (input.file) return [input.file];
    return [];
  }

  async acquireForSubmission(params: {
    userId: string;
    coupleRoomId: string;
    verificationItemId: string;
    requestedMethod?: AcquisitionMethod;
    input: ManualUploadInput | unknown;
  }) {
    const item = await this.prisma.verificationItem.findFirst({
      where: { id: params.verificationItemId, isActive: true },
    });
    if (!item) {
      throw new NotFoundException('확인 항목을 찾을 수 없습니다.');
    }

    const method = params.requestedMethod ?? item.acquisitionMethod;
    if (method !== item.acquisitionMethod) {
      throw new BadRequestException(
        `이 항목은 현재 ${item.acquisitionMethod} 방식만 지원합니다.`,
      );
    }

    const submission = await this.prisma.submission.findUnique({
      where: {
        coupleRoomId_userId_verificationItemId: {
          coupleRoomId: params.coupleRoomId,
          userId: params.userId,
          verificationItemId: params.verificationItemId,
        },
      },
      include: { verification: true, files: true },
    });
    if (!submission) {
      throw new NotFoundException('해당 확인 항목의 제출 대상이 없습니다.');
    }

    if (method === 'MANUAL_UPLOAD') {
      const user = await this.prisma.user.findUnique({
        where: { id: params.userId },
        select: { name: true },
      });
      return this.acquireWithDocumentGate({
        userId: params.userId,
        userName: user?.name ?? null,
        submissionId: submission.id,
        previousStatus: submission.status,
        previousDocumentReviewStatus:
          submission.verification?.documentReviewStatus ?? null,
        previousStoredKey: submission.storedFileKey,
        previousTempKey: submission.verification?.tempFileKey ?? null,
        previousFiles: submission.files.map((f) => ({
          id: f.id,
          storedFileKey: f.storedFileKey,
        })),
        maxUploadFiles: item.maxUploadFiles ?? 1,
        item: {
          code: item.code,
          documentLabel: item.documentLabel,
          allowedDocuments: item.allowedDocuments,
        },
        input: params.input as ManualUploadInput,
      });
    }

    // API_IMPORT 등: 기존 어댑터 경로 (추후 동일 게이트 연결)
    await this.prisma.submission.update({
      where: { id: submission.id },
      data: { acquisitionStatus: 'IN_PROGRESS' },
    });

    let material: AcquiredMaterial;
    try {
      const adapter = this.resolveAdapter(method, params.userId);
      material = await adapter.acquire(params.input);
    } catch (err) {
      await this.prisma.submission.update({
        where: { id: submission.id },
        data: { acquisitionStatus: 'FAILED' },
      });
      throw err;
    }

    return this.persistPassed(submission.id, submission.status, material, {
      status: 'AI_REVIEW_PASSED',
      detectedDocumentType: null,
      note: 'API 확보 자료 (문서 게이트 추후 연결)',
      acceptAsSubmitted: true,
      keepTemp: false,
    });
  }

  private async acquireWithDocumentGate(params: {
    userId: string;
    userName: string | null;
    submissionId: string;
    previousStatus: string;
    /**
     * 이전 검증 상태.
     * 2차 이후(NEEDS_REVIEW/REJECTED/AI_REVIEW_PASSED) 재업로드만 1·2차 연속.
     * DOCUMENT_TYPE_PASSED·PENDING 은 일괄 verify-batch 전 → 업로드는 1차만.
     */
    previousDocumentReviewStatus: string | null;
    previousStoredKey: string | null;
    previousTempKey: string | null;
    previousFiles: { id: string; storedFileKey: string }[];
    maxUploadFiles: number;
    item: {
      code: string;
      documentLabel: string | null;
      allowedDocuments: unknown;
    };
    input: ManualUploadInput;
  }) {
    const files = this.normalizeFiles(params.input);
    if (!files.length) {
      throw new BadRequestException('파일이 필요합니다.');
    }
    const max = Math.max(1, params.maxUploadFiles || 1);
    if (files.length > max) {
      throw new BadRequestException(
        max === 1
          ? '이 항목은 파일 1개만 제출할 수 있습니다.'
          : `이 항목은 최대 ${max}개까지 첨부할 수 있습니다.`,
      );
    }

    const allowed = this.documentReview.resolveAllowedDocs(params.item);
    const prepared: {
      file: Express.Multer.File;
      originalFileName: string;
      tempKey: string;
    }[] = [];

    await this.prisma.submission.update({
      where: { id: params.submissionId },
      data: { acquisitionStatus: 'IN_PROGRESS' },
    });

    await this.storage.deleteKey(params.previousTempKey);

    try {
      for (const file of files) {
        const checked = this.documentReview.assertReviewableFile(file);
        const originalFileName = decodeUploadFileName(checked.originalname);
        const temp = await this.storage.saveTemp(
          params.userId,
          originalFileName,
          checked.buffer,
        );
        prepared.push({
          file: checked,
          originalFileName,
          tempKey: temp.key,
        });
      }

      type GateStatus =
        | 'AI_REVIEW_PASSED'
        | 'DOCUMENT_TYPE_PASSED'
        | 'NEEDS_REVIEW'
        | 'REJECTED';
      let overallStatus: GateStatus = 'AI_REVIEW_PASSED';
      let overallNote = '';
      let detectedDocumentType: string | null = null;
      let resultPayload: Record<string, unknown> | null = null;
      let resultSummary: string | null = null;
      let keepTemp = false;
      const depositParts: FieldExtractResult[] = [];

      for (const row of prepared) {
        const decision = await this.documentReview.reviewUpload({
          itemCode: params.item.code,
          allowedDocuments: allowed,
          originalFileName: row.originalFileName,
          mimeType: row.file.mimetype,
          fileSize: row.file.size,
          buffer: row.file.buffer,
          userName: params.userName,
        });

        if (decision.status === 'REJECTED' || !decision.acceptAsSubmitted) {
          overallStatus = 'REJECTED';
          overallNote = decision.note;
          break;
        }
        if (decision.status === 'NEEDS_REVIEW') {
          overallStatus = 'NEEDS_REVIEW';
          keepTemp = keepTemp || decision.keepTemp;
        } else if (
          decision.status === 'DOCUMENT_TYPE_PASSED' &&
          overallStatus === 'AI_REVIEW_PASSED'
        ) {
          overallStatus = 'DOCUMENT_TYPE_PASSED';
        } else if (
          decision.status === 'AI_REVIEW_PASSED' &&
          overallStatus !== 'NEEDS_REVIEW' &&
          overallStatus !== 'DOCUMENT_TYPE_PASSED'
        ) {
          overallStatus = 'AI_REVIEW_PASSED';
        }
        if (!overallNote) overallNote = decision.note;
        if (!detectedDocumentType) {
          detectedDocumentType = decision.detectedDocumentType;
        }
        if (decision.resultPayload && !resultPayload) {
          resultPayload = decision.resultPayload;
        }
        if (decision.resultSummary && !resultSummary) {
          resultSummary = decision.resultSummary;
        }
        if (decision.extractMeta?.extract) {
          depositParts.push(decision.extractMeta.extract);
        }
      }

      // 예금 다중 첨부 → 합계 병합
      if (
        overallStatus !== 'REJECTED' &&
        params.item.code === 'ASSETS_DEPOSIT' &&
        depositParts.length > 1
      ) {
        const merged = mergeDepositExtractions(depositParts);
        if (merged.nameMismatch) {
          overallStatus = 'NEEDS_REVIEW';
          keepTemp = true;
          overallNote = merged.note;
        } else if (merged.ok) {
          overallStatus =
            overallStatus === 'NEEDS_REVIEW' ? 'NEEDS_REVIEW' : 'AI_REVIEW_PASSED';
          resultPayload = merged.resultPayload;
          resultSummary = merged.resultSummary;
          overallNote = merged.note;
        } else {
          overallStatus = 'NEEDS_REVIEW';
          keepTemp = true;
          overallNote = merged.note;
          resultPayload = merged.resultPayload;
          resultSummary = merged.resultSummary;
        }
      }

      if (overallStatus === 'REJECTED') {
        for (const row of prepared) {
          await this.storage.deleteKey(row.tempKey);
        }
        // 1차 양식 거절: documentReviewStatus를 REJECTED로 덮지 않음.
        // (덮으면 이후 정상 재업로드가 “2차 실패 후 재검증”으로 오인됨)
        const keepSubmitted =
          params.previousDocumentReviewStatus === 'DOCUMENT_TYPE_PASSED' ||
          params.previousDocumentReviewStatus === 'AI_REVIEW_PASSED' ||
          params.previousDocumentReviewStatus === 'NEEDS_REVIEW' ||
          params.previousDocumentReviewStatus === 'REJECTED' ||
          params.previousStatus === 'SUBMITTED' ||
          params.previousStatus === 'RESUBMITTED';
        await this.prisma.submission.update({
          where: { id: params.submissionId },
          data: {
            acquisitionStatus: keepSubmitted ? 'SUBMITTED' : 'FAILED',
          },
        });
        throw new BadRequestException(overallNote);
      }

      // 업로드 = 1차만. 2차는 일괄 verify-batch.
      // 예외: 이미 2차를 돌린 뒤(보완·재검증·통과 후 교체)만 업로드에서 1·2차 연속.
      // DOCUMENT_TYPE_PASSED 포함하면 일괄 전에 재업로드해도 2차가 先行 → 금지.
      const prevReview = params.previousDocumentReviewStatus;
      const runSecondOnUpload =
        prevReview === 'NEEDS_REVIEW' ||
        prevReview === 'REJECTED' ||
        prevReview === 'AI_REVIEW_PASSED';

      if (runSecondOnUpload && overallStatus === 'DOCUMENT_TYPE_PASSED') {
        const fileDecisions = [];
        for (const row of prepared) {
          fileDecisions.push(
            await this.documentReview.extractSubmitted({
              itemCode: params.item.code,
              documentCode: detectedDocumentType,
              allowedDocuments: allowed,
              mimeType: row.file.mimetype,
              originalFileName: row.originalFileName,
              buffer: row.file.buffer,
              userName: params.userName,
            }),
          );
        }

        let final = fileDecisions[0];
        if (params.item.code === 'ASSETS_DEPOSIT' && fileDecisions.length) {
          const parts = fileDecisions
            .map((d) => d.extractMeta?.extract)
            .filter(Boolean) as FieldExtractResult[];
          if (parts.length) {
            const merged = mergeDepositExtractions(parts);
            final = {
              status: merged.nameMismatch
                ? 'NEEDS_REVIEW'
                : merged.ok
                  ? 'AI_REVIEW_PASSED'
                  : 'NEEDS_REVIEW',
              detectedDocumentType:
                final?.detectedDocumentType ?? 'ACCOUNTINFO_LOOKUP',
              note: merged.note,
              acceptAsSubmitted: true,
              keepTemp: Boolean(merged.nameMismatch || !merged.ok),
              resultPayload: merged.resultPayload,
              resultSummary: merged.resultSummary,
              extractMeta: {
                depositTotal: merged.depositTotal,
                extract: merged,
              },
            };
          }
        }

        if (!final || final.status === 'REJECTED' || !final.acceptAsSubmitted) {
          for (const row of prepared) {
            await this.storage.deleteKey(row.tempKey);
          }
          const note =
            final?.note ||
            '서류 검증에 실패했습니다. 자료를 다시 확인해 주세요.';
          await this.prisma.submission.update({
            where: { id: params.submissionId },
            data: {
              acquisitionStatus: 'FAILED',
              verification: {
                upsert: {
                  create: {
                    method: 'DOCUMENT_REVIEW',
                    officialCheckStatus: 'NONE',
                    adminReviewStatus: 'REJECTED',
                    documentReviewStatus: 'REJECTED',
                    reviewDecisionNote: note,
                    ruleVersion: DOCUMENT_REVIEW_RULE_VERSION,
                    tempFileKey: null,
                  },
                  update: {
                    documentReviewStatus: 'REJECTED',
                    reviewDecisionNote: note,
                    ruleVersion: DOCUMENT_REVIEW_RULE_VERSION,
                    detectedDocumentType: detectedDocumentType,
                    tempFileKey: null,
                    resultSummary: null,
                    resultPayload: undefined,
                    verifiedAt: null,
                    adminReviewStatus: 'REJECTED',
                  },
                },
              },
            },
          });
          throw new BadRequestException(note);
        }

        overallStatus = final.status as GateStatus;
        overallNote = final.note;
        if (final.detectedDocumentType) {
          detectedDocumentType = final.detectedDocumentType;
        }
        resultPayload = final.resultPayload ?? null;
        resultSummary = final.resultSummary ?? null;
        keepTemp = Boolean(final.keepTemp);
      }

      // 이전 정식 파일 정리
      for (const prev of params.previousFiles) {
        await this.storage.deleteKey(prev.storedFileKey);
      }
      if (
        params.previousStoredKey &&
        !params.previousFiles.some((f) => f.storedFileKey === params.previousStoredKey)
      ) {
        await this.storage.deleteKey(params.previousStoredKey);
      }
      await this.prisma.submissionFile.deleteMany({
        where: { submissionId: params.submissionId },
      });

      const persisted: {
        originalFileName: string;
        storedFileKey: string;
        mimeType: string;
        fileSize: number;
        sortOrder: number;
      }[] = [];

      const promoteNow =
        overallStatus === 'AI_REVIEW_PASSED' ||
        overallStatus === 'DOCUMENT_TYPE_PASSED';

      for (let i = 0; i < prepared.length; i++) {
        const row = prepared[i];
        let storedFileKey: string;
        if (promoteNow) {
          const promoted = await this.storage.promoteTemp(
            params.userId,
            row.tempKey,
            row.originalFileName,
          );
          storedFileKey = promoted.key;
        } else {
          // NEEDS_REVIEW: 임시 키를 그대로 보관 (첫 파일은 verification.tempFileKey에도)
          if (!keepTemp) {
            await this.storage.deleteKey(row.tempKey);
            throw new BadRequestException('임시 보관이 거부된 검사 결과입니다.');
          }
          storedFileKey = row.tempKey;
        }
        persisted.push({
          originalFileName: row.originalFileName,
          storedFileKey,
          mimeType: row.file.mimetype,
          fileSize: row.file.size,
          sortOrder: i,
        });
      }

      const primary = persisted[0];
      const nextStatus =
        params.previousStatus === 'NEEDS_REVISION' ? 'RESUBMITTED' : 'SUBMITTED';
      const acquiredAt = new Date();
      const fullyVerified = overallStatus === 'AI_REVIEW_PASSED';
      const tempFileKey = promoteNow ? null : primary.storedFileKey;
      const payloadValue =
        resultPayload == null
          ? Prisma.JsonNull
          : (resultPayload as Prisma.InputJsonValue);

      return this.prisma.submission.update({
        where: { id: params.submissionId },
        data: {
          status: nextStatus,
          acquisitionStatus: 'SUBMITTED',
          acquisitionMethod: 'MANUAL_UPLOAD',
          acquiredAt,
          originalFileName: primary.originalFileName,
          storedFileKey: primary.storedFileKey,
          mimeType: primary.mimeType,
          fileSize: primary.fileSize,
          submittedAt: acquiredAt,
          files: {
            create: persisted,
          },
          verification: {
            upsert: {
              create: {
                method: 'DOCUMENT_REVIEW',
                officialCheckStatus: 'NONE',
                adminReviewStatus: fullyVerified ? 'VERIFIED' : 'PENDING',
                documentReviewStatus: overallStatus,
                detectedDocumentType,
                reviewDecisionNote: overallNote,
                ruleVersion: DOCUMENT_REVIEW_RULE_VERSION,
                tempFileKey,
                resultSummary,
                resultPayload: payloadValue,
                verifiedAt: fullyVerified ? acquiredAt : null,
              },
              update: {
                method: 'DOCUMENT_REVIEW',
                adminReviewStatus: fullyVerified ? 'VERIFIED' : 'PENDING',
                documentReviewStatus: overallStatus,
                detectedDocumentType,
                reviewDecisionNote: overallNote,
                ruleVersion: DOCUMENT_REVIEW_RULE_VERSION,
                tempFileKey,
                resultSummary,
                resultPayload: payloadValue,
                revisionRequest:
                  overallStatus === 'NEEDS_REVIEW' ? overallNote : null,
                unverifiableReason: null,
                verifiedAt: fullyVerified ? acquiredAt : null,
              },
            },
          },
        },
        include: {
          verificationItem: true,
          verification: true,
          files: { orderBy: { sortOrder: 'asc' } },
        },
      });
    } catch (err) {
      if (!(err instanceof BadRequestException)) {
        for (const row of prepared) {
          await this.storage.deleteKey(row.tempKey);
        }
        await this.prisma.submission.update({
          where: { id: params.submissionId },
          data: { acquisitionStatus: 'FAILED' },
        });
      }
      throw err;
    }
  }

  private async persistPassed(
    submissionId: string,
    previousStatus: string,
    material: AcquiredMaterial,
    decision: {
      status: 'AI_REVIEW_PASSED' | 'NEEDS_REVIEW';
      detectedDocumentType: string | null;
      note: string;
      acceptAsSubmitted: boolean;
      keepTemp: boolean;
    },
  ) {
    const nextStatus =
      previousStatus === 'NEEDS_REVISION' ? 'RESUBMITTED' : 'SUBMITTED';
    const acquiredAt = new Date();
    const reviewPassed = decision.status === 'AI_REVIEW_PASSED';

    return this.prisma.submission.update({
      where: { id: submissionId },
      data: {
        status: nextStatus,
        acquisitionStatus: 'SUBMITTED',
        acquisitionMethod: material.method,
        acquiredAt,
        originalFileName: material.originalFileName,
        storedFileKey: material.storedFileKey,
        mimeType: material.mimeType,
        fileSize: material.fileSize,
        note: material.note ?? undefined,
        submittedAt: acquiredAt,
        files: {
          create: [
            {
              originalFileName: material.originalFileName,
              storedFileKey: material.storedFileKey,
              mimeType: material.mimeType,
              fileSize: material.fileSize,
              sortOrder: 0,
            },
          ],
        },
        verification: {
          upsert: {
            create: {
              method: 'DOCUMENT_REVIEW',
              officialCheckStatus: 'NONE',
              adminReviewStatus: reviewPassed ? 'VERIFIED' : 'PENDING',
              documentReviewStatus: decision.status,
              detectedDocumentType: decision.detectedDocumentType,
              reviewDecisionNote: decision.note,
              ruleVersion: DOCUMENT_REVIEW_RULE_VERSION,
              verifiedAt: reviewPassed ? acquiredAt : null,
            },
            update: {
              adminReviewStatus: reviewPassed ? 'VERIFIED' : 'PENDING',
              documentReviewStatus: decision.status,
              detectedDocumentType: decision.detectedDocumentType,
              reviewDecisionNote: decision.note,
              ruleVersion: DOCUMENT_REVIEW_RULE_VERSION,
              verifiedAt: reviewPassed ? acquiredAt : null,
            },
          },
        },
      },
      include: {
        verificationItem: true,
        verification: true,
        files: { orderBy: { sortOrder: 'asc' } },
      },
    });
  }
}
