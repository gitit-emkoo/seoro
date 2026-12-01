'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { AvatarPair, BrandMark } from '@/components/ui';
import { BottomNav } from '@/components/BottomNav';
import { ProgressSteps } from '@/components/ProgressSteps';
import { ErrorBlock, LoadingBlock } from '@/components/StateBlock';
import { ApiError, api, getToken, setToken } from '@/lib/api';
import {
  buildInviteUrl,
  copyText,
  getInviteToken,
  saveInviteSession,
} from '@/lib/invite';
import {
  fetchJourneyStatus,
  hasSeenMutualResult,
  type JourneyStatus,
} from '@/lib/progress';
import type { AuthUser, CoupleRoom, CreateRoomResponse } from '@/lib/types';

/**
 * 서로확인 메인(허브).
 * 연결~결과 진행의 허브이며, 앱 전체 홈(/app)과는 구분됩니다.
 */
export default function VerifyHubPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [room, setRoom] = useState<CoupleRoom | null>(null);
  const [journey, setJourney] = useState<JourneyStatus | null>(null);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  /** 방/여정 조회 실패 — 「연결해 주세요」와 구분 */
  const [hubLoadFailed, setHubLoadFailed] = useState(false);

  async function loadHub() {
    setLoading(true);
    setError('');
    setHubLoadFailed(false);
    try {
      const me = await api<AuthUser>('/api/auth/me');
      if (!me.onboardingCompleted) {
        router.replace('/onboarding');
        return;
      }
      setUser(me);
      const myRoom = await api<CoupleRoom | null>('/api/couples/me');
      setRoom(myRoom);
      const saved = getInviteToken();
      if (saved) setInviteToken(saved);

      let status = await fetchJourneyStatus();
      if (!status) {
        await new Promise((r) => setTimeout(r, 250));
        status = await fetchJourneyStatus();
      }
      setJourney(status);
      setHubLoadFailed(false);
      setError('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setToken(null);
        router.replace('/login');
        return;
      }
      setHubLoadFailed(true);
      setError(
        err instanceof Error
          ? err.message
          : '상태를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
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
    void loadHub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  // 상대 공개 대기 중·복귀 시 최신 단계(결과)로 맞춤 — 새로고침 없이도 전환
  useEffect(() => {
    if (!getToken() || loading) return;

    async function refreshJourney() {
      const status = await fetchJourneyStatus();
      if (status) setJourney(status);
    }

    function onVisible() {
      if (document.visibilityState === 'visible') void refreshJourney();
    }

    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);

    const waitingPartner = journey?.reason === 'WAITING_PARTNER_DISCLOSURE';
    const poll = waitingPartner
      ? window.setInterval(() => void refreshJourney(), 4000)
      : undefined;

    return () => {
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
      if (poll) window.clearInterval(poll);
    };
  }, [loading, journey?.reason]);

  useEffect(() => {
    if (!inviteToken) {
      setQrDataUrl('');
      return;
    }
    void QRCode.toDataURL(buildInviteUrl(inviteToken), {
      margin: 1,
      width: 240,
    }).then(setQrDataUrl);
  }, [inviteToken]);

  const partner = useMemo(() => {
    if (!room || !user) return null;
    return room.members.find((m) => m.userId !== user.id) ?? null;
  }, [room, user]);

  const meLabel = user?.name || user?.email || '나';
  const partnerLabel = partner?.name || partner?.email || '상대';
  // journey 미수신 때는 단계를 추측하지 않음 (예전 scope 폴백이 완료 후에도 항목선택으로 보냄)
  const verifyStep =
    room?.status === 'ACTIVE'
      ? (journey?.verifyStep ?? 'connect')
      : 'connect';
  const verifyComplete = Boolean(journey?.verifyComplete);
  const seenMutualResult = Boolean(
    journey?.coupleRoomId &&
      user?.id &&
      hasSeenMutualResult(journey.coupleRoomId, user.id),
  );

  async function createRoom() {
    setBusy(true);
    setError('');
    try {
      const res = await api<CreateRoomResponse>('/api/couples', { method: 'POST' });
      setInviteToken(res.invite.token);
      saveInviteSession(res.invite.token, res.invite.invitationCode);
      const myRoom = await api<CoupleRoom | null>('/api/couples/me');
      setRoom(myRoom);
      setJourney(await fetchJourneyStatus());
    } catch (err) {
      setError(err instanceof Error ? err.message : '공간 생성에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function regenerateInvite() {
    setBusy(true);
    setError('');
    try {
      const invite = await api<{
        invitationCode: string;
        token: string;
        expiresAt: string;
      }>('/api/couples/invites/regenerate', { method: 'POST' });
      setInviteToken(invite.token);
      saveInviteSession(invite.token, invite.invitationCode);
      const myRoom = await api<CoupleRoom | null>('/api/couples/me');
      setRoom(myRoom);
      setToast('새 초대가 발급되었습니다. 이전 번호/링크는 사용할 수 없습니다.');
    } catch (err) {
      setError(err instanceof Error ? err.message : '초대 재발급에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    const code = room?.pendingInvite?.invitationCode;
    if (!code) return;
    await copyText(code);
    setToast('초대번호를 복사했습니다.');
  }

  async function copyLink() {
    if (!inviteToken) {
      setToast('링크용 토큰이 없습니다. 초대를 다시 생성해 주세요.');
      return;
    }
    await copyText(buildInviteUrl(inviteToken));
    setToast('초대 링크를 복사했습니다.');
  }

  async function shareInvite() {
    const code = room?.pendingInvite?.invitationCode;
    const url = inviteToken ? buildInviteUrl(inviteToken) : undefined;
    const text = `서로에서 함께 확인해 볼까요? 초대번호 ${code ?? ''}`;
    if (navigator.share) {
      await navigator.share({ title: '서로 초대', text, url });
      return;
    }
    await copyText(url || text);
    setToast('공유 대신 링크/문구를 복사했습니다.');
  }

  function logout() {
    setToken(null);
    router.replace('/login');
  }

  const activeTitle = (() => {
    if (verifyComplete) return '서로 확인이 완료되었어요';
    switch (journey?.reason) {
      case 'NEED_SCOPE_SELECTION':
        return '확인 항목을 선택해 주세요';
      case 'NEED_SCOPE_AGREEMENT':
        return '항목을 합의해 주세요';
      case 'NEED_PAYMENT':
        return '결제를 진행해 주세요';
      case 'NEED_SUBMISSION':
        return '자료를 업로드해 주세요';
      case 'NEED_DISCLOSURE':
        return '결과를 확인해 보세요';
      case 'WAITING_PARTNER_DISCLOSURE':
        return '상대 공개를 기다려 주세요';
      case 'MUTUAL_READY':
        return '서로 확인이 완료되었어요';
      default:
        return journey ? '함께 확인해 볼까요' : '진행 상태를 확인하는 중이에요';
    }
  })();

  if (loading) return <LoadingBlock />;

  return (
    <main className="shell stack-lg">
      <div className="topbar">
        <BrandMark />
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

      <ProgressSteps current={verifyStep} completed={verifyComplete} />

      {hubLoadFailed && !room ? (
        <>
          <section className="stack">
            <h1 className="hero-title">상태를 불러오지 못했어요</h1>
            <p className="hub-status">
              잠시 후 다시 시도해 주세요. 연결이 끊긴 것은 아닐 수 있어요.
            </p>
          </section>
          <section className="stack">
            <button
              className="btn btn-primary"
              type="button"
              disabled={busy || loading}
              onClick={() => {
                setBusy(true);
                void loadHub().finally(() => setBusy(false));
              }}
            >
              {busy || loading ? '불러오는 중…' : '다시 불러오기'}
            </button>
          </section>
        </>
      ) : null}

      {!hubLoadFailed && !room ? (
        <>
          <section className="stack">
            <h1 className="hero-title">상대와 연결해 주세요</h1>
            <p className="hub-status">
              연결 코드를 만들거나, 초대 코드를 입력해 주세요
            </p>
          </section>

          <section className="stack">
            <button className="btn btn-primary" onClick={createRoom} disabled={busy}>
              연결 코드 생성
            </button>
            <Link className="btn btn-secondary" href="/invite">
              초대 코드 입력
            </Link>
          </section>
        </>
      ) : null}

      {room?.status === 'WAITING_PARTNER' ? (
        <>
          <section className="stack">
            <h1 className="hero-title">상대방을 초대해 주세요</h1>
            <p className="hub-status">
              번호·링크·QR 중 편한 방법으로 전달해 주세요.
            </p>
            <AvatarPair
              left={{
                label: meLabel,
                userId: user?.id,
                hasAvatar: Boolean(user?.hasAvatar),
              }}
              right="?"
              meUserId={user?.id}
              onMineUpdated={() => {
                void api<AuthUser>('/api/auth/me').then(setUser);
              }}
            />
          </section>

          <section className="card stack">
            <div className="invite-code">{room.pendingInvite?.invitationCode}</div>
            <div className="meta">
              <span>만료</span>
              <span>
                {room.pendingInvite
                  ? new Date(room.pendingInvite.expiresAt).toLocaleString('ko-KR')
                  : '-'}
              </span>
            </div>
            <button className="btn btn-primary" type="button" onClick={() => void copyCode()}>
              초대번호 복사
            </button>
            <button className="btn btn-secondary" type="button" onClick={() => void copyLink()}>
              초대 링크 복사
            </button>
            <button className="btn btn-secondary" type="button" onClick={() => void shareInvite()}>
              공유하기
            </button>
            {qrDataUrl ? (
              <div className="qr-box">
                <img src={qrDataUrl} alt="초대 QR 코드" />
                <p className="muted">QR을 스캔하면 참여 화면으로 이동합니다.</p>
              </div>
            ) : (
              <p className="muted">
                QR/링크는 초대 생성 직후에만 표시됩니다. 필요하면 초대를 다시
                만들어 주세요.
              </p>
            )}
            <button
              className="btn btn-ghost"
              onClick={regenerateInvite}
              disabled={busy}
              type="button"
            >
              초대 다시 생성
            </button>
          </section>
        </>
      ) : null}

      {room?.status === 'ACTIVE' ? (
        <>
          <section className="stack">
            <h1 className="hero-title">{activeTitle}</h1>
            <p className="hub-status">
              {verifyComplete
                ? '결과를 다시 보거나, 우리의 합의로 이어갈 수 있어요.'
                : `${partnerLabel}님과 연결되었습니다.`}
            </p>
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
          </section>

          <section className="stack">
            {journey?.cta ? (
              journey.ctaDisabled ? (
                <>
                  <button className="btn btn-primary" type="button" disabled>
                    {journey.cta.label}
                  </button>
                  {journey.statusMessage ? (
                    <p className="muted" style={{ textAlign: 'center', margin: 0 }}>
                      {journey.statusMessage}
                    </p>
                  ) : null}
                </>
              ) : (
                <Link className="btn btn-primary" href={journey.cta.href}>
                  {verifyComplete
                    ? seenMutualResult
                      ? '결과 다시 보기'
                      : '결과 보기'
                    : journey.cta.label}
                </Link>
              )
            ) : (
              <button
                className="btn btn-primary"
                type="button"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void fetchJourneyStatus()
                    .then((status) => {
                      if (status) setJourney(status);
                      else setToast('상태를 다시 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
                    })
                    .finally(() => setBusy(false));
                }}
              >
                진행 상태 다시 불러오기
              </button>
            )}
          </section>
        </>
      ) : null}

      {toast ? <p className="muted">{toast}</p> : null}
      {error && room ? <ErrorBlock message={error} /> : null}
      {error && hubLoadFailed && !room ? (
        <p className="muted" style={{ textAlign: 'center', margin: 0, fontSize: '0.84rem' }}>
          {error.includes('Too Many') || error.includes('Throttler')
            ? '요청이 잠시 많았어요. 조금 기다렸다가 다시 불러와 주세요.'
            : error}
        </p>
      ) : null}

      {/* 하단 내비는 mutualReady 이후만 — 그 전·상대 탈퇴 후에도 계정 탈퇴 가능해야 함 */}
      {!journey?.mutualReady ? (
        <p className="muted" style={{ textAlign: 'center', margin: '8px 0 0', fontSize: '0.84rem' }}>
          <Link href="/my/withdraw" style={{ color: 'inherit', textDecoration: 'underline' }}>
            회원 탈퇴
          </Link>
        </p>
      ) : null}

      <BottomNav />
    </main>
  );
}
