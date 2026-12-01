'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ACQUISITION_STATUS_LABEL,
  DOCUMENT_REVIEW_STATUS_LABEL,
  SUBMISSION_STATUS_LABEL,
  type AcquisitionStatus,
  type DocumentReviewStatus,
  type SubmissionStatus,
} from '@seoro/shared';
import { BackButton, BrandMark } from '@/components/ui';
import { VerifySplash } from '@/components/VerifySplash';
import { api, getToken } from '@/lib/api';
import { fetchIdentityStatus, identityGateHref } from '@/lib/identity';

type Submission = {
  id: string;
  verificationItemId: string;
  status: SubmissionStatus;
  acquisitionStatus: AcquisitionStatus;
  originalFileName: string | null;
  verificationItem: {
    code?: string;
    title: string;
    issuerName: string | null;
    documentLabel: string | null;
    acquisitionMethod: string;
  };
  verification?: {
    documentReviewStatus?: DocumentReviewStatus | null;
  } | null;
};

function isComplete(status: SubmissionStatus) {
  return status !== 'NOT_SUBMITTED' && status !== 'NEEDS_REVISION';
}

/** 목록 칩: 확보와 검증을 구분해 표시 */
function listChipLabel(row: Submission) {
  const review = row.verification?.documentReviewStatus;
  // 2차 실패(성명 등) — 추가 확인 (FAILED 보다 우선)
  if (review === 'NEEDS_REVIEW') {
    return DOCUMENT_REVIEW_STATUS_LABEL.NEEDS_REVIEW;
  }
  if (review === 'AI_REVIEW_PASSED') {
    return DOCUMENT_REVIEW_STATUS_LABEL.AI_REVIEW_PASSED;
  }
  if (review === 'DOCUMENT_TYPE_PASSED') {
    return '제출 완료';
  }
  // 다시 발급하기 = 1차 양식 거부 후 아직 재업로드 안 한 경우
  if (review === 'REJECTED' || row.acquisitionStatus === 'FAILED') {
    return '다시 발급하기';
  }
  if (isComplete(row.status) || row.acquisitionStatus === 'SUBMITTED') {
    return ACQUISITION_STATUS_LABEL.SUBMITTED;
  }
  if (row.acquisitionStatus === 'NOT_STARTED') return '발급하기';
  if (row.acquisitionStatus === 'IN_PROGRESS') return '이어서 하기';
  return (
    ACQUISITION_STATUS_LABEL[row.acquisitionStatus] ||
    SUBMISSION_STATUS_LABEL[row.status]
  );
}

/** 발급·재시도만 액션(블루). 제출 완료는 기본 회색. 통과만 is-done */
function listChipModifier(row: Submission) {
  const review = row.verification?.documentReviewStatus;
  if (review === 'AI_REVIEW_PASSED') return 'is-done';
  if (review === 'NEEDS_REVIEW') return 'is-needs-review';
  if (review === 'REJECTED' || row.acquisitionStatus === 'FAILED') {
    return 'is-action';
  }
  if (
    review === 'DOCUMENT_TYPE_PASSED' ||
    isComplete(row.status) ||
    row.acquisitionStatus === 'SUBMITTED'
  ) {
    return '';
  }
  if (
    row.acquisitionStatus === 'NOT_STARTED' ||
    row.acquisitionStatus === 'IN_PROGRESS'
  ) {
    return 'is-action';
  }
  return '';
}

export default function SubmissionsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Submission[]>([]);
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);

  async function load() {
    const list = await api<Submission[]>('/api/submissions/me');
    setRows(list);
  }

  const coreRows = useMemo(() => rows, [rows]);
  const allCoreSubmitted = useMemo(
    () => coreRows.length > 0 && coreRows.every((r) => isComplete(r.status)),
    [coreRows],
  );
  const pendingTitles = useMemo(
    () =>
      coreRows
        .filter((r) => !isComplete(r.status))
        .map((r) => r.verificationItem.title),
    [coreRows],
  );
  const needsBatchVerify = useMemo(() => {
    if (!allCoreSubmitted) return false;
    return coreRows.some((r) => {
      const s = r.verification?.documentReviewStatus;
      return !s || s === 'DOCUMENT_TYPE_PASSED' || s === 'PENDING';
    });
  }, [allCoreSubmitted, coreRows]);
  /** 결과보기: 통과·추가확인 모두 허용. 공유는 /reports에서 통과만. */
  const canViewResults = useMemo(() => {
    if (!allCoreSubmitted) return false;
    return coreRows.every((r) => {
      const s = r.verification?.documentReviewStatus;
      return s === 'AI_REVIEW_PASSED' || s === 'NEEDS_REVIEW';
    });
  }, [allCoreSubmitted, coreRows]);
  const hasNeedsReview = useMemo(() => {
    if (!allCoreSubmitted) return false;
    return coreRows.some(
      (r) => r.verification?.documentReviewStatus === 'NEEDS_REVIEW',
    );
  }, [allCoreSubmitted, coreRows]);
  const needsReviewTitles = useMemo(
    () =>
      coreRows
        .filter(
          (r) => r.verification?.documentReviewStatus === 'NEEDS_REVIEW',
        )
        .map((r) => r.verificationItem.title),
    [coreRows],
  );

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    void (async () => {
      try {
        const id = await fetchIdentityStatus();
        if (!id.identityVerified) {
          router.replace(identityGateHref('/submissions'));
          return;
        }
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : '불러오기 실패');
      }
    })();
  }, [router]);

  async function startVerify() {
    if (verifying) return;
    setError('');
    setVerifying(true);
    const started = Date.now();
    try {
      const result = await api<{ allPassed?: boolean }>(
        '/api/submissions/verify-batch',
        { method: 'POST' },
      );
      const minMs = 4200;
      const waited = Date.now() - started;
      if (waited < minMs) {
        await new Promise((r) => setTimeout(r, minMs - waited));
      }
      await load();
      if (result?.allPassed) {
        router.push('/reports');
      } else {
        setVerifying(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '검증에 실패했습니다.');
      setVerifying(false);
    }
  }

  return (
    <main className="shell stack-lg">
      <VerifySplash active={verifying} />
      <div className="topbar">
        <BackButton href="/home" />
        <BrandMark />
        <span style={{ width: 42 }} />
      </div>

      <section className="stack">
        <h1 className="hero-title">공식 기관을 통해 발급합니다</h1>
        <p className="muted">상대방은 아직 볼 수 없습니다.</p>
      </section>

      <section className="stack">
        {rows.map((row) => {
          const chipMod = listChipModifier(row);
          return (
            <Link
              key={row.id}
              className="card card-row submission-list-card"
              href={`/submissions/${row.verificationItemId}`}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>{row.verificationItem.title}</strong>
                <p className="muted" style={{ margin: '0.25rem 0 0' }}>
                  {row.verificationItem.issuerName || '공식 발급 기관'}
                  {row.verificationItem.documentLabel
                    ? ` · ${row.verificationItem.documentLabel}`
                    : ''}
                </p>
                {row.originalFileName ? (
                  <p className="muted" style={{ margin: '0.2rem 0 0', fontSize: '0.85rem' }}>
                    파일: {row.originalFileName}
                  </p>
                ) : null}
              </div>
              <div className="submission-list-card__meta">
                <span
                  className={`submission-chip${chipMod ? ` ${chipMod}` : ''}`}
                >
                  {listChipLabel(row)}
                </span>
                <span className="muted" aria-hidden>
                  ›
                </span>
              </div>
            </Link>
          );
        })}
      </section>

      {error ? <p className="error">{error}</p> : null}

      <section className="stack">
        {allCoreSubmitted && needsBatchVerify ? (
          <>
            <button
              className="btn btn-primary"
              type="button"
              disabled={verifying}
              onClick={() => void startVerify()}
            >
              자료 검증하기
            </button>
            <p className="muted" style={{ margin: 0, textAlign: 'center' }}>
              제출이 완료되어 자료를 검증해 보고서를 준비합니다.
            </p>
            <Link className="btn btn-secondary" href="/home">
              나중에 이어서
            </Link>
          </>
        ) : allCoreSubmitted && canViewResults ? (
          <>
            <p className="muted">
              {hasNeedsReview
                ? `추가 확인이 남은 항목이 있어요${
                    needsReviewTitles.length
                      ? `: ${needsReviewTitles.join(', ')}`
                      : ''
                  }. 결과는 볼 수 있고, 공유는 검증 통과 후 가능합니다.`
                : '검증이 반영되었습니다.'}
            </p>
            <Link className="btn btn-primary" href="/reports">
              확인 결과 보기
            </Link>
            <Link className="btn btn-secondary" href="/home">
              홈으로
            </Link>
          </>
        ) : (
          <>
            <p className="muted">
              {pendingTitles.length
                ? `남은 항목: ${pendingTitles.join(', ')}`
                : '남은 제출 항목이 있어요'}
            </p>
            <Link className="btn btn-primary" href="/home">
              나중에 이어서
            </Link>
            <button className="btn btn-secondary" type="button" disabled>
              미리보기
            </button>
          </>
        )}
      </section>
    </main>
  );
}
