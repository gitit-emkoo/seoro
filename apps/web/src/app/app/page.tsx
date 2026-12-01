'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AvatarPair, BrandMark } from '@/components/ui';
import { BottomNav } from '@/components/BottomNav';
import { ErrorBlock, LoadingBlock } from '@/components/StateBlock';
import { ApiError, api, getToken, setToken } from '@/lib/api';
import {
  consumePromiseLockToast,
  fetchJourneyStatus,
  hasPromiseUiUnlocked,
  hasSeenMutualResult,
  markPromiseUiUnlocked,
  promisePromptStorageKey,
  type JourneyStatus,
} from '@/lib/progress';
import {
  isPromisePending,
  needsMySignature,
  type CouplePromise,
} from '@/lib/promises';
import type { AuthUser, CoupleRoom } from '@/lib/types';

const VERIFY_STEPS = [
  { key: 'scope', label: '선택' },
  { key: 'pay', label: '확정' },
  { key: 'submit', label: '제출' },
  { key: 'report', label: '결과' },
] as const;

/** 최초 출시: 홈 3번째「우리의 공간」(감정일기) 비노출 — 이후 버전에서 true */
const SHOW_SPACE_SECTION = false;

const PROMISE_FLOW = ['작성', '서명', '인증', '보관'] as const;

function verifyProgress(journey: JourneyStatus | null) {
  if (!journey) return { percent: 0, currentIndex: 0, done: false };
  if (journey.mutualReady || journey.verifyComplete) {
    return { percent: 100, currentIndex: 4, done: true };
  }
  const order = ['connect', 'scope', 'pay', 'submit', 'report'] as const;
  const step = journey.verifyStep || 'connect';
  const raw = Math.max(0, order.indexOf(step));
  const currentIndex = raw <= 1 ? 0 : raw - 1;
  const percent = Math.min(100, Math.round(((currentIndex + 1) / 4) * 100));
  return { percent, currentIndex, done: false };
}

function promiseSummary(rows: CouplePromise[], meId: string) {
  return {
    total: rows.length,
    completed: rows.filter((r) => r.status === 'COMPLETED').length,
    pending: rows.filter((r) => isPromisePending(r)).length,
    needMine: rows.filter((r) => needsMySignature(r, meId)).length,
  };
}

/** 앱 홈: 합의(CONTINUOUS) → 서로확인(MAIN, 일회성) → 공간 */
export default function AppHomePage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [room, setRoom] = useState<CoupleRoom | null>(null);
  const [journey, setJourney] = useState<JourneyStatus | null>(null);
  const [promises, setPromises] = useState<CouplePromise[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [uiUnlocked, setUiUnlocked] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [showIssueToast, setShowIssueToast] = useState(false);
  const [lockGuideToast, setLockGuideToast] = useState('');
  const [showPromisePrompt, setShowPromisePrompt] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  /** 합의 안내 팝업 닫은 직후 — 잠금해제 버튼 유도 */
  const [unlockHint, setUnlockHint] = useState(false);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }

    void (async () => {
      try {
        const me = await api<AuthUser>('/api/auth/me');
        if (!me.onboardingCompleted) {
          router.replace('/onboarding');
          return;
        }
        setUser(me);
        const myRoom = await api<CoupleRoom | null>('/api/couples/me');
        setRoom(myRoom);
        let status = await fetchJourneyStatus();
        // journey 미수신을「미완료」로 오인하면 /home→항목선택으로 떨어짐
        if (!status) {
          await new Promise((r) => setTimeout(r, 400));
          status = await fetchJourneyStatus();
        }
        setJourney(status);

        if (!status) {
          setError('진행 상태를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.');
          setLoading(false);
          return;
        }

        if (!status.mutualReady) {
          router.replace(
            status.path && status.path !== '/app' ? status.path : '/home',
          );
          return;
        }

        let list: CouplePromise[] = [];
        if (status.promiseUnlocked) {
          try {
            list = await api<CouplePromise[]>('/api/promises');
            setPromises(list);
          } catch {
            setPromises([]);
          }
        }

        const roomId = status.coupleRoomId;
        const uid = me.id;
        const hasCompletedPromise = list.some((p) => p.status === 'COMPLETED');
        let unlocked =
          Boolean(roomId) && hasPromiseUiUnlocked(roomId!, uid);

        // 이미 완료 약속이 있으면 UI도 열린 것으로 간주
        if (roomId && hasCompletedPromise && !unlocked) {
          markPromiseUiUnlocked(roomId, uid);
          unlocked = true;
        }
        setUiUnlocked(unlocked);

        const hidePrompt =
          Boolean(roomId) &&
          localStorage.getItem(promisePromptStorageKey(roomId!, uid)) === '1';
        const shouldPrompt =
          Boolean(roomId) &&
          hasSeenMutualResult(roomId!, uid) &&
          !hidePrompt &&
          !unlocked;

        if (shouldPrompt) {
          setShowPromisePrompt(true);
        }

        if (consumePromiseLockToast()) {
          setLockGuideToast('무료 잠금해제 후 이용할 수 있어요.');
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setToken(null);
          router.replace('/login');
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : '상태를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  useEffect(() => {
    if (!lockGuideToast) return;
    const id = window.setTimeout(() => setLockGuideToast(''), 2800);
    return () => window.clearTimeout(id);
  }, [lockGuideToast]);

  const progress = useMemo(() => verifyProgress(journey), [journey]);
  const promiseStats = useMemo(
    () => promiseSummary(promises, user?.id || ''),
    [promises, user?.id],
  );

  const verifyRingStyle = useMemo(() => {
    const p = progress.percent;
    return {
      background: `conic-gradient(var(--accent) ${p * 3.6}deg, #e8edf7 0deg)`,
    };
  }, [progress.percent]);

  if (loading) return <LoadingBlock />;

  const meLabel = user?.name || user?.email || '나';
  const partner = room?.members.find((m) => m.userId !== user?.id);
  const partnerLabel = partner?.name || partner?.email || '상대';
  const featureUnlocked = Boolean(journey?.promiseUnlocked);
  const canManualUnlock = featureUnlocked && !uiUnlocked;
  const unlocked = featureUnlocked && uiUnlocked && !issuing;
  const diaryHref = room?.status === 'ACTIVE' ? '/diary' : '/home';

  const promiseCardClass = [
    'app-home-card',
    'app-home-card--promise-dash',
    unlocked ? '' : 'is-locked',
    issuing ? 'is-unlocking' : '',
    unlocked ? 'is-unlocked-pop' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const verifyStatusText =
    journey?.statusMessage ||
    (progress.done
      ? '확인이 완료됐어요. 결과를 다시 볼 수 있어요.'
      : '서로의 정보를 안전하게 확인하는 중이에요.');

  function closePromisePrompt(hideForever: boolean) {
    if (hideForever && journey?.coupleRoomId && user?.id) {
      localStorage.setItem(
        promisePromptStorageKey(journey.coupleRoomId, user.id),
        '1',
      );
    }
    setShowPromisePrompt(false);
    if (canManualUnlock) setUnlockHint(true);
  }

  function confirmPromisePrompt() {
    // 확인 후에는 섹션의 [무료 잠금해제]로 이어지므로 팝업은 다시 띄우지 않음
    if (journey?.coupleRoomId && user?.id) {
      localStorage.setItem(
        promisePromptStorageKey(journey.coupleRoomId, user.id),
        '1',
      );
    }
    setShowPromisePrompt(false);
    if (canManualUnlock) setUnlockHint(true);
  }

  function startManualUnlock() {
    if (!journey?.coupleRoomId || !user?.id || issuing || uiUnlocked) return;
    setUnlockHint(false);
    const roomId = journey.coupleRoomId;
    const uid = user.id;
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    setIssuing(true);
    setShowIssueToast(false);

    // 1) 닫힌 자물쇠 유지 → 2) 걸쇠 열림 → 3) 혜택 문구 → 4) UI 전환
    const toastAt = reduce ? 0 : 900;
    const unlockAt = reduce ? 0 : 2800;
    const toastHideAfter = reduce ? 0 : 2800;

    window.setTimeout(() => setShowIssueToast(true), toastAt);
    window.setTimeout(() => {
      markPromiseUiUnlocked(roomId, uid);
      setUiUnlocked(true);
      setIssuing(false);
      window.setTimeout(() => setShowIssueToast(false), toastHideAfter);
    }, unlockAt);
  }

  return (
    <main
      className={`shell app-home${SHOW_SPACE_SECTION ? '' : ' app-home--launch'}`}
    >
      <div className="app-home__glow" aria-hidden>
        <span className="app-home__blob app-home__blob--a" />
        <span className="app-home__blob app-home__blob--b" />
        <span className="app-home__blob app-home__blob--c" />
        <span className="app-home__blob app-home__blob--d" />
      </div>

      <header className="app-home__top">
        <BrandMark wordmark />
        <button className="icon-btn" type="button" aria-label="알림" disabled>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path
              d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M10 20a2 2 0 0 0 4 0" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <section className="app-home__hero">
        <h1 className="app-home__headline">
          중요한 관계일수록, 분명하게 확인하고
          <br />
          함께 결정하세요
        </h1>
      </section>

      {/* 1. CONTINUOUS — 우리의 합의 (상시) */}
      <section className={promiseCardClass}>
        <p className="app-home-section__eyebrow">
          함께 결정한 내용을 서명하여 인증 보관
        </p>
        {showIssueToast ? (
          <p className="promise-issue-toast" role="status">
            평생 무료 혜택이 제공됩니다.
          </p>
        ) : null}
        {lockGuideToast ? (
          <p className="promise-issue-toast" role="status">
            {lockGuideToast}
          </p>
        ) : null}
        {unlocked ? (
          <>
            <Link className="app-home-progress__title" href="/promises">
              우리의 합의
              <span aria-hidden>›</span>
            </Link>

            <ol className="promise-flow" aria-label="합의 진행 방식">
              {PROMISE_FLOW.map((label, i) => (
                <li key={label} className="promise-flow__item">
                  {i > 0 ? <span className="promise-flow__bridge" aria-hidden /> : null}
                  <div className="promise-flow__node">
                    <span className="promise-flow__dot" aria-hidden />
                    <span className="promise-flow__label">{label}</span>
                  </div>
                </li>
              ))}
            </ol>

            <ul className="app-home-stats" aria-label="합의 현황">
              <li>
                <strong>{promiseStats.total}</strong>
                <span>전체</span>
              </li>
              <li>
                <strong>{promiseStats.completed}</strong>
                <span>완료</span>
              </li>
              <li>
                <strong>{promiseStats.pending}</strong>
                <span>진행중</span>
              </li>
              <li>
                <strong>{promiseStats.needMine}</strong>
                <span>내 서명</span>
              </li>
            </ul>

            <Link className="btn btn-primary app-home-progress__cta" href="/promises">
              목록 보기 ›
            </Link>
          </>
        ) : (
          <div className={`promise-lock-panel${issuing ? ' is-issuing' : ''}`}>
            <div
              className={`promise-unlock-badge promise-unlock-badge--hero${issuing ? ' is-opening' : ''}`}
              aria-hidden
            >
              <svg
                className="promise-lock-icon"
                viewBox="0 0 24 24"
                width="32"
                height="32"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect className="promise-lock__body" x="5" y="11" width="14" height="10" rx="2" />
                {/* 닫힘: 양쪽이 몸체에 붙음 → 열림: 오른쪽 걸쇠가 위로 젖혀짐 */}
                <path
                  className="promise-lock__shackle"
                  d="M8 11V7.5a4 4 0 0 1 8 0V11"
                />
              </svg>
            </div>
            <strong className="promise-lock-panel__title">우리의 합의</strong>
            {!showIssueToast ? (
              <p className="muted promise-lock-panel__copy">
                {canManualUnlock
                  ? '잠금을 해제하면 합의 작성·서명·보관을 시작할 수 있어요.'
                  : '확인이 끝나면 이 공간이 열립니다.'}
              </p>
            ) : null}
            {canManualUnlock ? (
              <button
                className={`btn btn-primary app-home-progress__cta${unlockHint ? ' is-unlock-hint' : ''}`}
                type="button"
                disabled={issuing}
                onClick={startManualUnlock}
              >
                {issuing ? '해제 중…' : '무료 잠금해제'}
              </button>
            ) : (
              <button className="btn btn-primary app-home-progress__cta" type="button" disabled>
                곧 열려요
              </button>
            )}
          </div>
        )}
      </section>

      {/* 2. MAIN — 서로 확인 (일회성 · 결과 다시 보기) */}
      <section className="app-home-card app-home-card--progress">
        <p className="app-home-section__eyebrow">
          서로의 중요한 사실을 투명하게 확인
        </p>
        <div className="app-home-progress__row">
          <div className="app-home-ring" style={verifyRingStyle} aria-hidden>
            <div className="app-home-ring__inner">
              <strong>{progress.percent}%</strong>
            </div>
          </div>
          <div className="app-home-progress__copy">
            <Link
              className="app-home-progress__title"
              href={progress.done ? '/reports' : '/home'}
            >
              서로 확인
              <span aria-hidden>›</span>
            </Link>
          </div>
        </div>

        <ol className="app-home-steps">
          {VERIFY_STEPS.map((step, i) => {
            const done = progress.done || i < progress.currentIndex;
            const current = !progress.done && i === progress.currentIndex;
            return (
              <li
                key={step.key}
                className={done ? 'is-done' : current ? 'is-current' : 'is-todo'}
              >
                <span className="app-home-steps__dot">{done ? '✓' : i + 1}</span>
                <span className="app-home-steps__label">{step.label}</span>
              </li>
            );
          })}
        </ol>

        <Link
          className="btn btn-primary app-home-progress__cta"
          href={progress.done ? '/reports' : '/home'}
        >
          {progress.done ? '결과 다시 보기 ›' : '진행 상황 보기 ›'}
        </Link>

        <p className="app-home-section__status">{verifyStatusText}</p>
      </section>

      {/* 3. 우리의 공간 (감정일기) — 최초 출시 숨김 */}
      {SHOW_SPACE_SECTION ? (
        <section className="app-home-card app-home-card--space">
          <div className="app-home-space__head">
            <strong>우리의 공간</strong>
            <Link href={diaryHref}>바로가기 ›</Link>
          </div>
          <div className="app-home-space__body">
            <div className="app-home-space__avatars">
              <AvatarPair
                left={{
                  label: meLabel,
                  userId: user?.id,
                  hasAvatar: Boolean(user?.hasAvatar),
                }}
                right={{
                  label: partnerLabel,
                  userId: partner?.userId,
                  hasAvatar: Boolean(partner?.hasAvatar),
                }}
                meUserId={user?.id}
                onMineUpdated={() => {
                  void api<AuthUser>('/api/auth/me').then(setUser);
                  void api<CoupleRoom | null>('/api/couples/me').then(setRoom);
                }}
              />
            </div>
            <Link className="app-home-space__caption-link" href={diaryHref}>
              <p className="app-home-space__caption">지금, 더 알아가요</p>
              <p className="muted app-home-space__hint">
                감정일기로 서로의 하루를 나눠요
              </p>
            </Link>
          </div>
        </section>
      ) : (
        <p className="app-home-launch-foot muted">
          서로를 확인하고, 합의한 내용을 기록하고 인증해 보관하는 안전한 방법
        </p>
      )}

      {error ? <ErrorBlock message={error} /> : null}

      {showPromisePrompt ? (
        <div className="modal-backdrop" role="presentation">
          <div className="modal-card stack" role="dialog" aria-modal="true">
            <strong>서로에 대한 확인이 끝났어요</strong>
            <p className="muted">
              우리의 합의 기능을 사용할 수 있어요. 잠금을 해제하고 평생 무료로
              이용하세요.
            </p>
            <label className="check-row">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
              />
              <span>다시 보지 않기</span>
            </label>
            <button className="btn btn-primary" type="button" onClick={confirmPromisePrompt}>
              확인
            </button>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={() => closePromisePrompt(dontShowAgain)}
            >
              닫기
            </button>
          </div>
        </div>
      ) : null}

      <BottomNav />
    </main>
  );
}
