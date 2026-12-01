import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CoupleAccessService } from '../common/couple-access.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AcquisitionService } from './acquisition/acquisition.service';
import { DocumentReviewService } from './document-review/document-review.service';
import { DOCUMENT_REVIEW_RULE_VERSION } from './document-review/document-spec';
import {
  mergeDepositExtractions,
  type FieldExtractResult,
} from './document-review/field-extract';

@Injectable()
export class SubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coupleAccess: CoupleAccessService,
    private readonly acquisition: AcquisitionService,
    private readonly documentReview: DocumentReviewService,
    private readonly storage: StorageService,
  ) {}

  private async requirePaidOrder(coupleRoomId: string) {
    const order = await this.prisma.order.findFirst({
      where: { coupleRoomId, status: 'PAID' },
      orderBy: { createdAt: 'desc' },
    });
    if (!order) {
      throw new ForbiddenException('양측 결제 완료 후 자료를 제출할 수 있습니다.');
    }
    return order;
  }

  /** 양식·게이트 미확정 항목 — 제출/보고서 필수에서 임시 제외 (현재 없음) */
  private static readonly DEFERRED_ITEM_CODES = new Set<string>();

  /** 미제출·보완요청이 있으면 아직 제출 미완료로 본다 */
  isSubmissionComplete(status: string) {
    return status !== 'NOT_SUBMITTED' && status !== 'NEEDS_REVISION';
  }

  isDeferredItem(code: string) {
    return SubmissionsService.DEFERRED_ITEM_CODES.has(code);
  }

  /** 결과보기: 2차까지 돌았으면 됨 (통과·추가확인 모두 본인 결과 확인 가능) */
  isViewReady(s: {
    status: string;
    verification?: { documentReviewStatus: string | null } | null;
  }) {
    if (!this.isSubmissionComplete(s.status)) return false;
    const review = s.verification?.documentReviewStatus;
    return review === 'AI_REVIEW_PASSED' || review === 'NEEDS_REVIEW';
  }

  /** 결과공유: 검증기준 통과(AI_REVIEW_PASSED)만 */
  isShareReady(s: {
    status: string;
    verificationItem?: { code?: string } | null;
    verification?: { documentReviewStatus: string | null } | null;
  }) {
    return (
      this.isSubmissionComplete(s.status) &&
      s.verification?.documentReviewStatus === 'AI_REVIEW_PASSED'
    );
  }

  /** @deprecated 공유 기준 — isShareReady 사용 */
  isFullyVerified(s: {
    status: string;
    verificationItem?: { code?: string } | null;
    verification?: { documentReviewStatus: string | null } | null;
  }) {
    return this.isShareReady(s);
  }

  /** 1차 양식 통과(또는 이미 2차 통과) — 일괄 검증 버튼 조건 */
  isReadyForBatchVerify(s: {
    status: string;
    verification?: { documentReviewStatus: string | null } | null;
  }) {
    if (!this.isSubmissionComplete(s.status)) return false;
    const review = s.verification?.documentReviewStatus;
    return (
      review === 'DOCUMENT_TYPE_PASSED' || review === 'AI_REVIEW_PASSED'
    );
  }

  private async loadRequiredSubmissions(coupleRoomId: string, userId: string) {
    const submissions = await this.prisma.submission.findMany({
      where: {
        coupleRoomId,
        userId,
        verificationItem: { isActive: true },
      },
      include: {
        verificationItem: { select: { title: true, code: true, sortOrder: true } },
        verification: { select: { documentReviewStatus: true } },
      },
      orderBy: { verificationItem: { sortOrder: 'asc' } },
    });
    return submissions.filter(
      (s) => !this.isDeferredItem(s.verificationItem.code),
    );
  }

  /**
   * 결과보기용: 전 항목 2차 완료(통과|추가확인).
   * allShareReady는 공유 버튼용(통과만).
   */
  async getCompleteness(coupleRoomId: string, userId: string) {
    const required = await this.loadRequiredSubmissions(coupleRoomId, userId);
    const viewPending = required.filter((s) => !this.isViewReady(s));
    const sharePending = required.filter((s) => !this.isShareReady(s));
    return {
      total: required.length,
      completed: required.length - viewPending.length,
      allSubmitted: required.length > 0 && viewPending.length === 0,
      pendingTitles: viewPending.map((s) => s.verificationItem.title),
      allShareReady: required.length > 0 && sharePending.length === 0,
      sharePendingTitles: sharePending.map((s) => s.verificationItem.title),
    };
  }

  /** 일괄 2차 직전: 전 항목 1차 통과 */
  async getUploadCompleteness(coupleRoomId: string, userId: string) {
    const required = await this.loadRequiredSubmissions(coupleRoomId, userId);
    const pending = required.filter((s) => !this.isReadyForBatchVerify(s));
    return {
      total: required.length,
      completed: required.length - pending.length,
      allUploaded: required.length > 0 && pending.length === 0,
      pendingTitles: pending.map((s) => s.verificationItem.title),
    };
  }

  /** 결과보기 — 2차 완료(추가확인 포함) */
  async assertViewReady(coupleRoomId: string, userId: string) {
    const completeness = await this.getCompleteness(coupleRoomId, userId);
    if (!completeness.allSubmitted) {
      const names =
        completeness.pendingTitles.length > 0
          ? ` (미완료: ${completeness.pendingTitles.join(', ')})`
          : '';
      throw new BadRequestException(
        `합의된 항목을 모두 확인한 뒤에 결과를 볼 수 있습니다.${names}`,
      );
    }
    return completeness;
  }

  /** 결과공유·상호보고서 — 검증기준 통과 필수 */
  async assertShareReady(coupleRoomId: string, userId: string) {
    const completeness = await this.getCompleteness(coupleRoomId, userId);
    if (!completeness.allShareReady) {
      const names =
        completeness.sharePendingTitles.length > 0
          ? ` (미완료: ${completeness.sharePendingTitles.join(', ')})`
          : '';
      throw new BadRequestException(
        `합의된 항목을 모두 검증 통과한 뒤에 공유할 수 있습니다.${names}`,
      );
    }
    return completeness;
  }

  /** @deprecated assertShareReady */
  async assertAllSubmitted(coupleRoomId: string, userId: string) {
    return this.assertShareReady(coupleRoomId, userId);
  }

  /** 자료 검증하기 — 1차 업로드 완료만 필요 */
  async assertReadyForBatchVerify(coupleRoomId: string, userId: string) {
    const completeness = await this.getUploadCompleteness(coupleRoomId, userId);
    if (!completeness.allUploaded) {
      const names =
        completeness.pendingTitles.length > 0
          ? ` (미완료: ${completeness.pendingTitles.join(', ')})`
          : '';
      throw new BadRequestException(
        `합의된 항목을 모두 제출한 뒤에 검증할 수 있습니다.${names}`,
      );
    }
    return completeness;
  }

  async listMine(userId: string) {
    const membership = await this.coupleAccess.requireActiveMembership(userId);
    await this.requirePaidOrder(membership.coupleRoomId);

    return this.prisma.submission.findMany({
      where: {
        coupleRoomId: membership.coupleRoomId,
        userId,
        verificationItem: { isActive: true },
      },
      include: {
        verificationItem: true,
        verification: true,
        files: { orderBy: { sortOrder: 'asc' } },
      },
      orderBy: { verificationItem: { sortOrder: 'asc' } },
    });
  }

  async getMineByItem(userId: string, verificationItemId: string) {
    const membership = await this.coupleAccess.requireActiveMembership(userId);
    await this.requirePaidOrder(membership.coupleRoomId);

    const submission = await this.prisma.submission.findUnique({
      where: {
        coupleRoomId_userId_verificationItemId: {
          coupleRoomId: membership.coupleRoomId,
          userId,
          verificationItemId,
        },
      },
      include: {
        verificationItem: true,
        verification: true,
        files: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!submission) {
      throw new NotFoundException('해당 확인 항목의 제출 대상이 없습니다.');
    }
    return submission;
  }

  async upload(
    userId: string,
    verificationItemId: string,
    files: Express.Multer.File[],
  ) {
    const membership = await this.coupleAccess.requireActiveMembership(userId);
    await this.requirePaidOrder(membership.coupleRoomId);

    return this.acquisition.acquireForSubmission({
      userId,
      coupleRoomId: membership.coupleRoomId,
      verificationItemId,
      requestedMethod: 'MANUAL_UPLOAD',
      input: { files },
    });
  }

  /**
   * 부동산 해당없음 — 업로드 없이 검증기준 통과(없음)로 확정.
   */
  async declareNone(userId: string, verificationItemId: string) {
    const membership = await this.coupleAccess.requireActiveMembership(userId);
    await this.requirePaidOrder(membership.coupleRoomId);

    const item = await this.prisma.verificationItem.findFirst({
      where: { id: verificationItemId, isActive: true },
    });
    if (!item) {
      throw new NotFoundException('확인 항목을 찾을 수 없습니다.');
    }
    if (item.code !== 'REAL_ESTATE') {
      throw new BadRequestException(
        '해당없음은 부동산 항목에서만 선택할 수 있습니다.',
      );
    }

    const submission = await this.prisma.submission.findUnique({
      where: {
        coupleRoomId_userId_verificationItemId: {
          coupleRoomId: membership.coupleRoomId,
          userId,
          verificationItemId,
        },
      },
      include: { files: true, verification: true },
    });
    if (!submission) {
      throw new NotFoundException('해당 확인 항목의 제출 대상이 없습니다.');
    }

    for (const f of submission.files) {
      await this.storage.deleteKey(f.storedFileKey).catch(() => undefined);
    }
    if (submission.storedFileKey) {
      await this.storage
        .deleteKey(submission.storedFileKey)
        .catch(() => undefined);
    }
    await this.prisma.submissionFile.deleteMany({
      where: { submissionId: submission.id },
    });

    const now = new Date();
    const summary = '없음';
    const payload = {
      primaryValue: summary,
      declaredNone: true,
      facts: [
        {
          key: 'realEstate',
          label: '부동산',
          primaryValue: summary,
          evidenceNote: '해당 없음으로 확인',
        },
      ],
    } as Prisma.InputJsonValue;

    return this.prisma.submission.update({
      where: { id: submission.id },
      data: {
        status: 'SUBMITTED',
        acquisitionStatus: 'SUBMITTED',
        acquisitionMethod: 'MANUAL_UPLOAD',
        acquiredAt: now,
        submittedAt: now,
        originalFileName: null,
        storedFileKey: null,
        mimeType: null,
        fileSize: null,
        note: '부동산 해당없음',
        verification: {
          upsert: {
            create: {
              method: 'DOCUMENT_REVIEW',
              documentReviewStatus: 'AI_REVIEW_PASSED',
              detectedDocumentType: 'PROPERTY_NONE',
              reviewDecisionNote: '부동산 해당없음으로 확인되었습니다.',
              resultSummary: summary,
              resultPayload: payload,
              verifiedAt: now,
              tempFileKey: null,
            },
            update: {
              documentReviewStatus: 'AI_REVIEW_PASSED',
              detectedDocumentType: 'PROPERTY_NONE',
              reviewDecisionNote: '부동산 해당없음으로 확인되었습니다.',
              resultSummary: summary,
              resultPayload: payload,
              verifiedAt: now,
              tempFileKey: null,
            },
          },
        },
      },
      include: {
        verificationItem: true,
        verification: true,
        files: true,
      },
    });
  }

  async getOwnFile(userId: string, submissionId: string) {
    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
    });
    if (!submission || submission.userId !== userId) {
      throw new ForbiddenException('파일에 접근할 수 없습니다.');
    }
    if (!submission.storedFileKey) {
      throw new NotFoundException('파일이 없습니다.');
    }
    return submission;
  }

  /**
   * 2차 일괄 검증 — 합의 항목을 모두 제출한 뒤 한 번 호출.
   */
  async verifyBatch(userId: string) {
    const membership = await this.coupleAccess.requireActiveMembership(userId);
    await this.requirePaidOrder(membership.coupleRoomId);

    await this.assertReadyForBatchVerify(membership.coupleRoomId, userId);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });

    const submissions = await this.prisma.submission.findMany({
      where: {
        coupleRoomId: membership.coupleRoomId,
        userId,
        verificationItem: { isActive: true },
      },
      include: {
        verificationItem: true,
        verification: true,
        files: { orderBy: { sortOrder: 'asc' } },
      },
      orderBy: { verificationItem: { sortOrder: 'asc' } },
    });

    type BatchResult = {
      verificationItemId: string;
      title: string;
      status: string;
      summary: string | null;
    };
    const results: BatchResult[] = [];
    const pending: typeof submissions = [];

    for (const s of submissions) {
      // 보류 항목 미제출은 일괄 검증에서 건너뜀
      if (
        this.isDeferredItem(s.verificationItem.code) &&
        !this.isSubmissionComplete(s.status)
      ) {
        continue;
      }

      const review = s.verification?.documentReviewStatus;
      // 이미 2차 통과분은 재실행하지 않음
      if (review === 'AI_REVIEW_PASSED') {
        results.push({
          verificationItemId: s.verificationItemId,
          title: s.verificationItem.title,
          status: 'AI_REVIEW_PASSED',
          summary: s.verification?.resultSummary ?? null,
        });
        continue;
      }
      if (review === 'REJECTED') {
        results.push({
          verificationItemId: s.verificationItemId,
          title: s.verificationItem.title,
          status: 'REJECTED',
          summary: s.verification?.reviewDecisionNote ?? null,
        });
        continue;
      }

      pending.push(s);
    }

    // 항목별 LLM을 순차 돌리면 기본형만 수 분 소요 → 동시 2개까지 병렬
    const CONCURRENCY = 2;
    let cursor = 0;
    const workers = Array.from(
      { length: Math.min(CONCURRENCY, pending.length || 1) },
      async () => {
        while (cursor < pending.length) {
          const idx = cursor++;
          const s = pending[idx];
          const one = await this.verifyBatchOne(s, user?.name ?? null);
          results.push(one);
        }
      },
    );
    if (pending.length) await Promise.all(workers);

    return {
      ok: true,
      results,
      allPassed: results.every((r) => r.status === 'AI_REVIEW_PASSED'),
      needsReview: results.some((r) => r.status === 'NEEDS_REVIEW'),
    };
  }

  private async verifyBatchOne(
    s: {
      id: string;
      verificationItemId: string;
      status: string;
      storedFileKey: string | null;
      originalFileName: string | null;
      mimeType: string | null;
      files: Array<{
        storedFileKey: string;
        originalFileName: string | null;
        mimeType: string | null;
      }>;
      verificationItem: {
        code: string;
        title: string;
        documentLabel: string | null;
        allowedDocuments: unknown;
      };
      verification: {
        detectedDocumentType: string | null;
        documentReviewStatus: string | null;
      } | null;
    },
    userName: string | null,
  ): Promise<{
    verificationItemId: string;
    title: string;
    status: string;
    summary: string | null;
  }> {
    const fileMeta =
      s.files[0] ||
      (s.storedFileKey
        ? {
            storedFileKey: s.storedFileKey,
            originalFileName: s.originalFileName || 'file.pdf',
            mimeType: s.mimeType || 'application/pdf',
          }
        : null);
    if (!fileMeta?.storedFileKey) {
      return {
        verificationItemId: s.verificationItemId,
        title: s.verificationItem.title,
        status: 'NEEDS_REVIEW',
        summary: '제출 파일을 찾을 수 없습니다.',
      };
    }

    const buffers: Buffer[] = [];
    if (s.files.length) {
      for (const f of s.files) {
        buffers.push(await this.storage.readBuffer(f.storedFileKey));
      }
    } else {
      buffers.push(await this.storage.readBuffer(fileMeta.storedFileKey));
    }

    const allowed = this.documentReview.resolveAllowedDocs(s.verificationItem);
    const fileDecisions = await Promise.all(
      buffers.map((buffer, i) => {
        const f = s.files[i];
        return this.documentReview.extractSubmitted({
          itemCode: s.verificationItem.code,
          documentCode: s.verification?.detectedDocumentType ?? null,
          allowedDocuments: allowed,
          mimeType: f?.mimeType || fileMeta.mimeType || 'application/pdf',
          originalFileName:
            f?.originalFileName || fileMeta.originalFileName || 'file.pdf',
          buffer,
          userName,
        });
      }),
    );

    let final = fileDecisions[0];
    if (s.verificationItem.code === 'ASSETS_DEPOSIT' && fileDecisions.length) {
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

    if (!final) {
      return {
        verificationItemId: s.verificationItemId,
        title: s.verificationItem.title,
        status: 'NEEDS_REVIEW',
        summary: '검증 결과를 만들지 못했습니다.',
      };
    }

    const fullyVerified = final.status === 'AI_REVIEW_PASSED';
    const payloadValue =
      final.resultPayload == null
        ? Prisma.JsonNull
        : (final.resultPayload as Prisma.InputJsonValue);

    await this.prisma.submission.update({
      where: { id: s.id },
      data: {
        verification: {
          upsert: {
            create: {
              method: 'DOCUMENT_REVIEW',
              officialCheckStatus: 'NONE',
              adminReviewStatus: fullyVerified ? 'VERIFIED' : 'PENDING',
              documentReviewStatus: final.status,
              detectedDocumentType: final.detectedDocumentType,
              reviewDecisionNote: final.note,
              ruleVersion: DOCUMENT_REVIEW_RULE_VERSION,
              resultSummary: final.resultSummary,
              resultPayload: payloadValue,
              verifiedAt: fullyVerified ? new Date() : null,
            },
            update: {
              documentReviewStatus: final.status,
              detectedDocumentType: final.detectedDocumentType,
              reviewDecisionNote: final.note,
              ruleVersion: DOCUMENT_REVIEW_RULE_VERSION,
              resultSummary: final.resultSummary,
              resultPayload: payloadValue,
              adminReviewStatus: fullyVerified ? 'VERIFIED' : 'PENDING',
              verifiedAt: fullyVerified ? new Date() : null,
              revisionRequest:
                final.status === 'NEEDS_REVIEW' ? final.note : null,
            },
          },
        },
      },
    });

    return {
      verificationItemId: s.verificationItemId,
      title: s.verificationItem.title,
      status: final.status,
      summary: final.resultSummary || final.note,
    };
  }
}
