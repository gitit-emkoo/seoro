'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  DOCUMENT_REVIEW_STATUS_LABEL,
  type AcquisitionMethod,
  type AcquisitionStatus,
  type DocumentReviewStatus,
  type SubmissionStatus,
} from '@seoro/shared';
import { BackButton, BrandMark } from '@/components/ui';
import { LoadingBlock } from '@/components/StateBlock';
import { api, getToken } from '@/lib/api';
import { fetchIdentityStatus, identityGateHref } from '@/lib/identity';

type AllowedDoc = { code: string; label: string };

type SubmissionFileRow = {
  id: string;
  originalFileName: string;
  sortOrder: number;
};

type SubmissionDetail = {
  id: string;
  verificationItemId: string;
  status: SubmissionStatus;
  acquisitionStatus: AcquisitionStatus;
  acquisitionMethod: AcquisitionMethod | null;
  originalFileName: string | null;
  submittedAt: string | null;
  files?: SubmissionFileRow[];
  verificationItem: {
    code?: string;
    title: string;
    description: string;
    issuerName: string | null;
    officialIssueUrl: string | null;
    officialIssuePath: string | null;
    documentLabel: string | null;
    submissionGuide: string | null;
    allowedDocuments?: AllowedDoc[] | null;
    maxUploadFiles?: number | null;
    acquisitionMethod: AcquisitionMethod;
    futureAcquisitionMethod: AcquisitionMethod | null;
    requiredDocumentType: string | null;
  };
  verification?: {
    documentReviewStatus?: DocumentReviewStatus | null;
    reviewDecisionNote?: string | null;
  } | null;
};

function isSubmittedView(row: SubmissionDetail) {
  if (row.status === 'NEEDS_REVISION') return false;
  // 내용 검증 거절(성명 불일치 등)은 결과 화면에서 사유 확인 → 다시 제출
  // 1차 양식 거절은 파일이 비어 업로드 폼으로 바로 감
  if (row.verification?.documentReviewStatus === 'REJECTED') {
    return Boolean(row.originalFileName || row.files?.length);
  }
  // 부동산 해당없음 등 파일 없이 검증 통과
  if (row.verification?.documentReviewStatus === 'AI_REVIEW_PASSED') return true;
  return (
    row.acquisitionStatus === 'SUBMITTED' ||
    (row.status !== 'NOT_SUBMITTED' && Boolean(row.originalFileName))
  );
}

function allowedLabels(item: SubmissionDetail['verificationItem']) {
  const docs = item.allowedDocuments;
  if (Array.isArray(docs) && docs.length) {
    return docs.map((d) => d.label).filter(Boolean);
  }
  if (item.documentLabel) return [item.documentLabel];
  if (item.requiredDocumentType) return [item.requiredDocumentType];
  return [];
}

function submittedFileNames(row: SubmissionDetail) {
  if (row.files?.length) return row.files.map((f) => f.originalFileName);
  if (row.originalFileName) return [row.originalFileName];
  return [];
}

const REJECT_COPY =
  '지정된 문서와 일치하지 않습니다. 허용된 문서만 제출할 수 있습니다.';

/** API 필드 누락 시에도 발급 경로 표시 */
const ISSUE_PATH_BY_CODE: Record<string, string> = {
  MARRIAGE_HISTORY: '증명서 발급 > 혼인관계증명서 > 상세',
  ASSETS_DEPOSIT: '내 계좌 한눈에 > 은행 권 등 발급',
  ASSETS_DEBT: '일반신용정보 > 신용정보조회서 발급',
  INCOME_JOB: '민원증명 > 소득금액증명',
  EDUCATION: '증명서 발급 > 졸업증명서',
  HEALTH: '건강모아 > 건강검진 결과 > 결과통보서',
  REAL_ESTATE: '열람·발급 > 등기사항전부증명서',
};

export default function SubmissionItemPage() {
  const router = useRouter();
  const params = useParams<{ itemId: string }>();
  const itemId = params.itemId;
  const inputRef = useRef<HTMLInputElement>(null);

  const [row, setRow] = useState<SubmissionDetail | null>(null);
  const [pickedFiles, setPickedFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [replacing, setReplacing] = useState(false);
  /** 업로드 → 스캔 → 통과(업로드 완료) / 거절(지정 양식 다름) */
  const [verifyPhase, setVerifyPhase] = useState<
    'idle' | 'scanning' | 'confirmed' | 'rejected'
  >('idle');
  /**
   * 오버레이 카피용. 업로드 시작 시점 스냅샷.
   * load() 후 row가 DOCUMENT_TYPE_PASSED로 바뀌면 라이브 row로 보면
   * 첫 성공·다른 항목까지「재검증」으로 잘못 표시됨.
   */
  const [overlayReverify, setOverlayReverify] = useState(false);
  const [showIssueGuide, setShowIssueGuide] = useState(false);
  /** 부동산: 없음/있음 선택 전 · 있음이면 업로드 */
  const [realEstateMode, setRealEstateMode] = useState<'choose' | 'upload'>(
    'choose',
  );

  async function load() {
    const data = await api<SubmissionDetail>(`/api/submissions/me/item/${itemId}`);
    setRow(data);
    const isIncome =
      data.verificationItem.code === 'INCOME_JOB' ||
      /소득/.test(data.verificationItem.title);
    const alreadyIn =
      data.verification?.documentReviewStatus === 'AI_REVIEW_PASSED' ||
      data.acquisitionStatus === 'SUBMITTED' ||
      (data.status !== 'NOT_SUBMITTED' && Boolean(data.originalFileName));
    if (isIncome && !alreadyIn) {
      setShowIssueGuide(true);
    }
    if (data.verificationItem.code === 'REAL_ESTATE' && !alreadyIn) {
      setRealEstateMode('choose');
    }
  }

  async function declareRealEstateNone() {
    if (busy || !row) return;
    setError('');
    setBusy(true);
    try {
      await api('/api/submissions/declare-none', {
        method: 'POST',
        body: { verificationItemId: row.verificationItemId },
      });
      await load();
      setReplacing(false);
      setRealEstateMode('choose');
    } catch (err) {
      setError(err instanceof Error ? err.message : '처리에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    void (async () => {
      try {
        const id = await fetchIdentityStatus();
        if (!id.identityVerified) {
          router.replace(
            identityGateHref(`/submissions/${encodeURIComponent(itemId)}`),
          );
          return;
        }
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : '불러오기 실패');
      } finally {
        setLoading(false);
      }
    })();
  }, [router, itemId]);

  async function holdMinScan(startedAt: number, minMs = 1400) {
    const waited = Date.now() - startedAt;
    if (waited < minMs) {
      await new Promise((r) => setTimeout(r, minMs - waited));
    }
  }

  async function submitUpload() {
    if (!pickedFiles.length || !row) return;
    const prevReview = row.verification?.documentReviewStatus ?? null;
    // 재검증 UI = 2차 이후(보완·거절·통과 후 교체)만.
    // 1차 거절 재시도·DOCUMENT_TYPE_PASSED 교체는 일반 업로드.
    const isReverify =
      prevReview === 'NEEDS_REVIEW' ||
      prevReview === 'REJECTED' ||
      prevReview === 'AI_REVIEW_PASSED';

    setBusy(true);
    setError('');
    setOverlayReverify(isReverify);
    setVerifyPhase('scanning');
    const scanStarted = Date.now();
    try {
      const token = getToken();
      const form = new FormData();
      for (const file of pickedFiles) {
        form.append('files', file);
      }
      form.append('verificationItemId', row.verificationItemId);
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000'}/api/submissions/upload`,
        {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          body: form,
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        message?: string | string[];
        verification?: {
          documentReviewStatus?: DocumentReviewStatus | null;
          reviewDecisionNote?: string | null;
        };
      };
      await holdMinScan(scanStarted, isReverify ? 2200 : 1400);

      if (!res.ok) {
        const msg = Array.isArray(data.message)
          ? data.message[0]
          : data.message;
        setVerifyPhase('rejected');
        // 재검증(1·2차 연속) 실패는 양식 거절 문구로 덮지 않음
        const fallback = isReverify
          ? '재검증에 실패했습니다. 잠시 후 다시 시도해 주세요.'
          : REJECT_COPY;
        setError(typeof msg === 'string' && msg.trim() ? msg : fallback);
        await new Promise((r) => setTimeout(r, 1800));
        setVerifyPhase('idle');
        setOverlayReverify(false);
        return;
      }

      const nextReview = data.verification?.documentReviewStatus ?? null;
      const decisionNote =
        data.verification?.reviewDecisionNote?.trim().replace(
          /\s*추가 확인이 필요합니다\.?/g,
          '',
        ) || '';

      // 2차 실패(추가확인) — 접수는 되지만 성공 연출 금지. 다시 확인·재업로드 유도
      if (nextReview === 'NEEDS_REVIEW') {
        setVerifyPhase('rejected');
        setError(
          decisionNote ||
            '내용을 확인하지 못했습니다. 자료를 다시 확인해 주세요.',
        );
        setPickedFiles([]);
        await load();
        await new Promise((r) => setTimeout(r, 2000));
        setVerifyPhase('idle');
        setOverlayReverify(false);
        return;
      }

      setVerifyPhase('confirmed');
      setPickedFiles([]);
      setReplacing(false);
      await load();
      await new Promise((r) => setTimeout(r, isReverify ? 900 : 1200));
      setVerifyPhase('idle');
      setOverlayReverify(false);
      // 재검증 통과 후 목록으로 (1차만 통과한 첫 업로드는 상세에 유지)
      if (isReverify && nextReview === 'AI_REVIEW_PASSED') {
        router.push('/submissions');
      }
    } catch {
      await holdMinScan(scanStarted, isReverify ? 2200 : 1400);
      setVerifyPhase('rejected');
      // 네트워크/타임아웃·서버 재시작 등 — 1차 양식 거절과 구분
      setError(
        isReverify
          ? '재검증 중 연결이 끊겼습니다. 잠시 후 다시 올려 주세요.'
          : REJECT_COPY,
      );
      await new Promise((r) => setTimeout(r, 1800));
      setVerifyPhase('idle');
      setOverlayReverify(false);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingBlock />;
  if (!row) {
    return (
      <main className="shell stack-lg">
        <div className="topbar">
          <BackButton href="/submissions" />
          <BrandMark />
          <span style={{ width: 42 }} />
        </div>
        <p className="error">{error || '항목을 찾을 수 없습니다.'}</p>
      </main>
    );
  }

  const item = row.verificationItem;
  const issuePath =
    item.officialIssuePath ||
    (item.code ? ISSUE_PATH_BY_CODE[item.code] : undefined) ||
    null;
  const maxFiles = Math.max(1, item.maxUploadFiles ?? 1);
  const multi = maxFiles > 1;
  const done = isSubmittedView(row);
  const needsRevision = row.status === 'NEEDS_REVISION';
  const reviewStatus = row.verification?.documentReviewStatus ?? null;
  const docs = allowedLabels(item);
  const fileNames = submittedFileNames(row);
  const titleGuide =
    /[이히]$/.test(item.title) || item.title.endsWith('정보')
      ? `${item.title}를 확인할게요.`
      : `${item.title}을 확인할게요.`;
  const chipLabel =
    reviewStatus && DOCUMENT_REVIEW_STATUS_LABEL[reviewStatus]
      ? DOCUMENT_REVIEW_STATUS_LABEL[reviewStatus]
      : done
        ? '제출 완료'
        : needsRevision
          ? '보완 요청'
          : '발급하기';

  const pickedLabel =
    pickedFiles.length === 0
      ? ''
      : pickedFiles.length === 1
        ? pickedFiles[0].name
        : `${pickedFiles.length}개 파일 선택됨`;

  const uploadBlock =
    item.acquisitionMethod === 'API_IMPORT' ? (
      <div className="card stack">
        <p className="muted">
          이 항목은 API 불러오기로 전환될 예정입니다. 현재는 이용할 수 없습니다.
        </p>
      </div>
    ) : (
      <>
        <button
          type="button"
          className="acquisition-dropzone"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
        >
          <span className="acquisition-dropzone__icon" aria-hidden>
            ⇧
          </span>
          <strong>{pickedLabel || (multi ? '발급자료 첨부 (여러 장)' : '발급자료 첨부')}</strong>
          <span className="muted">
            {pickedLabel
              ? multi
                ? '추가로 고르거나 다시 선택할 수 있습니다.'
                : '선택한 파일입니다.'
              : item.code === 'EDUCATION'
                ? '졸업증명서 PDF 원본만 제출할 수 있습니다.'
                : item.code === 'HEALTH'
                  ? '일반건강검진 결과통보서 PDF만 제출할 수 있습니다.'
                  : item.code === 'REAL_ESTATE'
                    ? '등기사항전부증명서 PDF만 제출할 수 있습니다.'
                    : multi
                      ? `PDF 또는 이미지 · 최대 ${maxFiles}장`
                      : 'PDF 또는 이미지 파일을 선택해 주세요.'}
          </span>
        </button>
        {pickedFiles.length > 1 ? (
          <ul className="acquisition-file-list">
            {pickedFiles.map((f, i) => (
              <li key={`${f.name}-${i}`}>
                <span>{f.name}</span>
                <button
                  type="button"
                  className="btn-text"
                  disabled={busy}
                  onClick={() =>
                    setPickedFiles((prev) => prev.filter((_, idx) => idx !== i))
                  }
                >
                  제거
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept={
            item.code === 'EDUCATION' ||
            item.code === 'HEALTH' ||
            item.code === 'REAL_ESTATE'
              ? 'application/pdf'
              : 'application/pdf,image/*'
          }
          multiple={multi}
          hidden
          onChange={(e) => {
            const next = Array.from(e.target.files ?? []);
            e.currentTarget.value = '';
            if (!next.length) return;
            setPickedFiles((prev) => {
              const merged = multi ? [...prev, ...next] : next.slice(0, 1);
              if (merged.length > maxFiles) {
                setError(`최대 ${maxFiles}개까지 첨부할 수 있습니다.`);
                return merged.slice(0, maxFiles);
              }
              setError('');
              return merged;
            });
          }}
        />
        <button
          className="btn btn-primary"
          type="button"
          disabled={!pickedFiles.length || busy}
          onClick={() => void submitUpload()}
        >
          {busy ? '확인 중…' : '지정문서 확인'}
        </button>
      </>
    );

  const scanOverlay =
    verifyPhase === 'idle' ? null : (
      <div className="doc-scan-overlay" role="status" aria-live="polite">
        <div className="doc-scan-overlay__card">
          {verifyPhase === 'scanning' ? (
            <>
              <div className="doc-scan-frame" aria-hidden>
                <span className="doc-scan-frame__beam" />
              </div>
              <strong className="doc-scan-overlay__title">
                {overlayReverify ? '재검증 중' : '서류를 확인하고 있어요'}
              </strong>
              <p className="muted doc-scan-overlay__sub">
                {overlayReverify
                  ? '지정문서와 내용을 다시 확인하고 있습니다'
                  : '지정문서와 맞는지 살펴보는 중'}
              </p>
            </>
          ) : verifyPhase === 'confirmed' ? (
            <>
              <div className="doc-scan-ok" aria-hidden>
                ✓
              </div>
              <strong className="doc-scan-overlay__title">
                {overlayReverify ? '재검증 완료' : '업로드 완료'}
              </strong>
              <p className="muted doc-scan-overlay__sub">
                {overlayReverify
                  ? '이 항목 검증이 반영되었습니다'
                  : '지정문서와 일치합니다'}
              </p>
            </>
          ) : (
            <>
              <div className="doc-scan-no" aria-hidden>
                !
              </div>
              <strong className="doc-scan-overlay__title">
                {overlayReverify
                  ? '재검증에 실패했습니다'
                  : '지정된 문서와 일치하지 않습니다'}
              </strong>
              <p className="muted doc-scan-overlay__sub">
                {error || '허용된 문서만 제출할 수 있습니다.'}
              </p>
            </>
          )}
        </div>
      </div>
    );

  const issueGuideModal = showIssueGuide ? (
    <div className="modal-backdrop" role="presentation">
      <div className="modal-card stack" role="dialog" aria-modal="true">
        <strong style={{ fontSize: '1.1rem' }}>발급 전 확인해 주세요</strong>
        <p className="muted" style={{ margin: 0 }}>
          소득금액증명은 성명·직장(소득 발생처)을 공개하고, 주소는 비공개로 발급해
          주세요.
        </p>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => setShowIssueGuide(false)}
        >
          확인
        </button>
      </div>
    </div>
  ) : null;

  if (done && !replacing) {
    const decisionNoteRaw =
      row.verification?.reviewDecisionNote?.trim() || '';
    const decisionNote = decisionNoteRaw
      .replace(/\s*추가 확인이 필요합니다\.?/g, '')
      .trim();
    const reviewNote =
      reviewStatus === 'NEEDS_REVIEW'
        ? decisionNote
          ? null
          : '추가 확인이 필요합니다.'
        : reviewStatus === 'REJECTED'
          ? decisionNote
            ? null
            : '제출이 거부되었습니다. 자료를 다시 확인해 주세요.'
          : '상대방은 아직 볼 수 없습니다.';

    return (
      <main className="shell stack-lg acquisition-page">
        {scanOverlay}
        {issueGuideModal}
        <div className="topbar">
          <BackButton href="/submissions" />
          <BrandMark />
          <span
            className={`submission-chip${
              reviewStatus === 'AI_REVIEW_PASSED'
                ? ' is-done'
                : reviewStatus === 'NEEDS_REVIEW'
                  ? ' is-needs-review'
                  : ''
            }`}
          >
            {chipLabel}
          </span>
        </div>

        <section className="stack">
          <h1 className="hero-title">
            {reviewStatus === 'NEEDS_REVIEW'
              ? `${item.title} 추가 확인`
              : reviewStatus === 'REJECTED'
                ? `${item.title} 다시 제출`
                : `${item.title} 제출 완료`}
          </h1>
          {decisionNote &&
          (reviewStatus === 'NEEDS_REVIEW' || reviewStatus === 'REJECTED') ? (
            <p className="acquisition-doc-rule">{decisionNote}</p>
          ) : null}
          {reviewNote ? <p className="muted">{reviewNote}</p> : null}
          {(reviewStatus === 'NEEDS_REVIEW' || reviewStatus === 'REJECTED') &&
          decisionNote ? (
            <p className="muted" style={{ margin: 0 }}>
              상대방은 아직 볼 수 없습니다.
              <br />
              사유를 확인한 뒤 다시 제출해 주세요.
            </p>
          ) : null}
        </section>

        <section className="card acquisition-issuer stack">
          <div className="acquisition-issuer__head">
            <span className="acquisition-issuer__icon" aria-hidden>
              {reviewStatus === 'AI_REVIEW_PASSED' ? '✓' : '…'}
            </span>
            <div>
              <strong>{item.issuerName || '공식 발급 기관'}</strong>
              <p className="muted" style={{ margin: '0.15rem 0 0' }}>
                {docs.length
                  ? docs.join(' · ')
                  : item.documentLabel || item.requiredDocumentType || '지정 문서'}
              </p>
            </div>
          </div>
          {fileNames.length ? (
            <ul className="acquisition-file-list" style={{ margin: 0 }}>
              {fileNames.map((name) => (
                <li key={name}>
                  <span className="acquisition-submitted__file">제출 파일 · {name}</span>
                </li>
              ))}
            </ul>
          ) : reviewStatus === 'AI_REVIEW_PASSED' &&
            item.code === 'REAL_ESTATE' ? (
            <p className="muted" style={{ margin: 0 }}>
              해당없음 · 보고서에 「없음」으로 반영됩니다.
            </p>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              제출이 접수된 항목입니다.
            </p>
          )}
        </section>

        {error ? <p className="error">{error}</p> : null}

        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => {
            setReplacing(true);
            setPickedFiles([]);
            setError('');
            if (item.code === 'REAL_ESTATE') setRealEstateMode('choose');
          }}
        >
          {item.code === 'REAL_ESTATE'
            ? '다시 선택·제출'
            : '다른 자료로 다시 제출'}
        </button>
        <Link className="btn btn-primary" href="/submissions">
          목록으로
        </Link>
      </main>
    );
  }

  return (
    <main className="shell stack-lg acquisition-page">
      {scanOverlay}
      {issueGuideModal}
      <div className="topbar">
        <BackButton href="/submissions" />
        <BrandMark />
        <span className="submission-chip is-action">
          {replacing ? '다시 제출' : needsRevision ? '보완 요청' : '발급하기'}
        </span>
      </div>

      <section className="stack">
        <h1 className="hero-title">
          {replacing ? `${item.title} 다시 제출` : titleGuide}
        </h1>
        <p className="acquisition-doc-rule">
          {needsRevision
            ? '보완이 필요합니다. 아래의 지정문서만 첨부가 가능합니다.'
            : replacing
              ? '새 자료로 교체합니다. 아래의 지정문서만 첨부가 가능합니다.'
              : '아래의 지정문서만 첨부가 가능합니다.'}
        </p>
        {docs.length ? (
          <p className="muted" style={{ margin: 0 }}>
            지정문서 : <strong style={{ color: 'var(--ink)' }}>{docs.join(' · ')}</strong>
          </p>
        ) : null}
        {item.submissionGuide ? (
          <p className="muted" style={{ margin: 0 }}>
            {item.submissionGuide}
          </p>
        ) : null}
      </section>

      <section className="card acquisition-issuer stack">
        <div className="acquisition-issuer__head">
          <span className="acquisition-issuer__icon" aria-hidden>
            ⌂
          </span>
          <div>
            <strong>{item.issuerName || '공식 발급 기관'}</strong>
            <p className="muted" style={{ margin: '0.15rem 0 0' }}>
              {docs.length
                ? docs.join(' · ')
                : item.documentLabel || item.requiredDocumentType || '지정 문서'}
            </p>
          </div>
        </div>
        {issuePath ? (
          <p className="acquisition-issue-path">{issuePath}</p>
        ) : null}
        {item.officialIssueUrl ? (
          <a
            className="btn btn-primary"
            href={item.officialIssueUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            공식 발급처 바로가기
          </a>
        ) : (
          <button className="btn btn-primary" type="button" disabled>
            공식 발급처 준비 중
          </button>
        )}
      </section>

      <section className="stack">
        <div className="section-head">
          <h2>
            {item.code === 'REAL_ESTATE' && realEstateMode === 'choose'
              ? '부동산 여부'
              : '발급한 자료 가져오기'}
          </h2>
        </div>
        {!(item.code === 'REAL_ESTATE' && realEstateMode === 'choose') ? (
          <p className="muted" style={{ margin: 0 }}>
            첨부 후 「지정문서 확인」 지정문서만 제출됩니다.
          </p>
        ) : null}
        {item.code === 'REAL_ESTATE' && realEstateMode === 'choose' ? (
          <div className="stack">
            <p className="muted" style={{ margin: 0 }}>
              없으면 해당없음을, 있으면 등기사항전부증명서를 첨부하세요.
            </p>
            <button
              className="btn btn-primary"
              type="button"
              disabled={busy}
              onClick={() => void declareRealEstateNone()}
            >
              {busy ? '처리 중…' : '해당없음 (없음)'}
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={busy}
              onClick={() => {
                setRealEstateMode('upload');
                setError('');
              }}
            >
              있음 · 등기 서류 첨부
            </button>
          </div>
        ) : (
          <>
            {item.code === 'REAL_ESTATE' && realEstateMode === 'upload' ? (
              <button
                className="btn btn-ghost"
                type="button"
                disabled={busy}
                onClick={() => {
                  setRealEstateMode('choose');
                  setPickedFiles([]);
                  setError('');
                }}
              >
                ← 없음/있음 다시 선택
              </button>
            ) : null}
            {uploadBlock}
          </>
        )}
      </section>

      {error ? <p className="error">{error}</p> : null}

      {replacing ? (
        <button
          className="btn btn-ghost"
          type="button"
          onClick={() => {
            setReplacing(false);
            setPickedFiles([]);
            setError('');
          }}
        >
          취소
        </button>
      ) : (
        <Link className="btn btn-ghost" href="/submissions">
          목록으로
        </Link>
      )}
    </main>
  );
}
