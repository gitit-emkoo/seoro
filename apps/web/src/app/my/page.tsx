'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BusinessInfo } from '@/components/BusinessInfo';
import { UserAvatar } from '@/components/ui';
import { BottomNav } from '@/components/BottomNav';
import { LoadingBlock } from '@/components/StateBlock';
import { ApiError, api, getToken, setToken } from '@/lib/api';
import { formatWon } from '@/lib/launch-pricing';
import {
  fetchJourneyStatus,
  isPromiseCeremonyUnlocked,
  type JourneyStatus,
} from '@/lib/progress';
import type { AuthUser, CoupleRoom } from '@/lib/types';

type MyReceipt = {
  planName: string;
  planCode: string;
  myAmount: number;
  coupleTotal: number;
  paidAt: string | null;
  status: 'PAID' | 'REFUNDED';
};

function formatPaidAt(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(d);
}

export default function MyPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [room, setRoom] = useState<CoupleRoom | null>(null);
  const [journey, setJourney] = useState<JourneyStatus | null>(null);
  const [ceremonyOpen, setCeremonyOpen] = useState(false);
  const [receipt, setReceipt] = useState<MyReceipt | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadMy() {
    setLoading(true);
    setLoadError('');
    try {
      const me = await api<AuthUser>('/api/auth/me');
      if (!me.onboardingCompleted) {
        router.replace('/onboarding');
        return;
      }
      setUser(me);
      const [myRoom, status, myReceipt] = await Promise.all([
        api<CoupleRoom | null>('/api/couples/me'),
        fetchJourneyStatus(),
        api<MyReceipt | null>('/api/orders/my-receipt').catch(() => null),
      ]);
      setRoom(myRoom);
      setJourney(status);
      setReceipt(myReceipt);
      setCeremonyOpen(
        isPromiseCeremonyUnlocked(status?.coupleRoomId, me.id),
      );
      if (!status?.mutualReady) {
        router.replace(status?.path && status.path !== '/my' ? status.path : '/home');
        return;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
        router.replace('/login');
        return;
      }
      setLoadError(
        err instanceof Error
          ? err.message
          : '마이 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    void loadMy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  function logout() {
    setToken(null);
    router.replace('/login');
  }

  if (loading && !user) return <LoadingBlock />;

  if (loadError && !user) {
    const throttle =
      loadError.includes('Too Many') || loadError.includes('Throttler');
    return (
      <main className="shell stack-lg">
        <div className="topbar">
          <h1 className="my-page-title">My</h1>
          <span style={{ width: 42 }} />
        </div>
        <section className="stack">
          <h1 className="hero-title">잠시 불러오지 못했어요</h1>
          <p className="muted">
            {throttle
              ? '요청이 잠시 많았어요. 조금 기다렸다가 다시 불러와 주세요.'
              : loadError}
          </p>
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy || loading}
            onClick={() => {
              setBusy(true);
              void loadMy().finally(() => setBusy(false));
            }}
          >
            {busy || loading ? '불러오는 중…' : '다시 불러오기'}
          </button>
        </section>
        <BottomNav />
      </main>
    );
  }

  const entitled = Boolean(journey?.promiseUnlocked || journey?.mutualReady);
  const meLabel = user?.name || user?.email || '나';
  const partner = room?.members.find((m) => m.userId !== user?.id);
  const partnerLabel = partner?.name || partner?.email || '상대';

  function refreshMe() {
    void api<AuthUser>('/api/auth/me').then(setUser);
    void api<CoupleRoom | null>('/api/couples/me').then(setRoom);
  }

  return (
    <main className="shell stack-lg">
      <div className="topbar">
        <h1 className="my-page-title">My</h1>
        <button className="icon-btn" onClick={logout} aria-label="로그아웃" type="button">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path
              d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M16 17l5-5-5-5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M21 12H9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {/* 1. 회원 프로필 */}
      <section className="my-profile stack">
        <UserAvatar
          label={meLabel}
          userId={user?.id}
          hasAvatar={Boolean(user?.hasAvatar)}
          editable
          onUpdated={refreshMe}
        />
        <div className="my-profile__name">{meLabel}</div>
        <p className="muted my-profile__sub">{user?.email}</p>
      </section>

      {/* 2. 연결 */}
      <section className="my-connection">
        <p className="muted my-connection__sub">{partnerLabel}님과 연결되었습니다</p>
      </section>

      {/* 3. 멤버십 — 무료 잠금해제 전과 후 */}
      <section
        className={`card my-benefit stack${entitled && !ceremonyOpen ? ' is-locked' : ''}`}
      >
        <div className="my-benefit__head">
          <span className="sub-badge">SEORO MEMBERSHIP</span>
          <span className="my-benefit__forever">평생 무료</span>
        </div>
        <strong className="my-benefit__title">우리의 합의</strong>
        {entitled && ceremonyOpen ? (
          <>
            <p className="muted my-benefit__copy">
              서로 확인을 완료한 우리에게 제공되는 특별한 혜택입니다.
            </p>
            <Link className="btn btn-secondary" href="/promises">
              합의 보러가기
            </Link>
          </>
        ) : entitled ? (
          <>
            <div className="my-benefit__lock" aria-hidden>
              <svg
                className="promise-lock-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <rect className="promise-lock__body" x="5" y="11" width="14" height="10" rx="2" />
                <path
                  className="promise-lock__shackle"
                  d="M8 11V8a4 4 0 0 1 8 0v3"
                  strokeLinecap="round"
                />
              </svg>
              <span>잠김</span>
            </div>
            <p className="muted my-benefit__copy">
              홈에서 무료 잠금해제 후 합의 작성·서명·보관을 시작할 수 있어요.
            </p>
            <Link className="btn btn-primary" href="/app">
              무료 잠금해제하러 가기
            </Link>
          </>
        ) : (
          <>
            <p className="muted my-benefit__copy">서로 확인을 마치면 합의 기능이 열려요.</p>
            <Link className="btn btn-secondary" href="/home">
              서로확인으로
            </Link>
          </>
        )}
      </section>

      {/* 4. 설정 · 메뉴 */}
      <section className="card my-menu">
        <Link className="my-menu__row" href="/my/security">
          <div>
            <div>보안 및 인증</div>
            <div className="my-menu__desc">본인확인 및 계정 보안</div>
          </div>
          <span className="muted">보기</span>
        </Link>
        <button
          type="button"
          className="my-menu__row my-menu__button"
          aria-expanded={paymentOpen}
          onClick={() => setPaymentOpen((v) => !v)}
        >
          <div>
            <div>결제 내역</div>
            <div className="my-menu__desc">서로 확인 상품 결제</div>
          </div>
          <span className="muted">{paymentOpen ? '닫기' : '보기'}</span>
        </button>
        {paymentOpen ? (
          <div className="my-receipt">
            {receipt ? (
              <>
                <div className="my-receipt__row">
                  <span className="muted">상품</span>
                  <strong>{receipt.planName}</strong>
                </div>
                <div className="my-receipt__row">
                  <span className="muted">결제일</span>
                  <strong>{formatPaidAt(receipt.paidAt) ?? '—'}</strong>
                </div>
                <div className="my-receipt__row">
                  <span className="muted">내가 낸 금액</span>
                  <strong>{formatWon(receipt.myAmount)}</strong>
                </div>
                <div className="my-receipt__row">
                  <span className="muted">우리 합계</span>
                  <span>{formatWon(receipt.coupleTotal)}</span>
                </div>
                <div className="my-receipt__row">
                  <span className="muted">상태</span>
                  <span>
                    {receipt.status === 'REFUNDED' ? '환불됨' : '결제완료'}
                  </span>
                </div>
              </>
            ) : (
              <p className="muted my-receipt__empty">아직 결제 내역이 없어요.</p>
            )}
          </div>
        ) : null}
      </section>

      <section className="card my-menu">
        <div className="my-menu__group-label">고객 지원 및 안내</div>
        <div className="my-menu__row is-soon">
          <span>고객센터</span>
          <span className="muted">준비 중</span>
        </div>
        <Link className="my-menu__row" href="/my/terms">
          <span>이용약관</span>
          <span className="muted">보기</span>
        </Link>
        <Link className="my-menu__row" href="/my/privacy">
          <span>개인정보 처리방침</span>
          <span className="muted">보기</span>
        </Link>
        <Link className="my-menu__row" href="/my/withdraw">
          <span>회원 탈퇴</span>
          <span className="muted">탈퇴</span>
        </Link>
      </section>

      <BusinessInfo className="card" />

      <BottomNav />
    </main>
  );
}
