'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BackButton, BrandMark } from '@/components/ui';
import { BottomNav } from '@/components/BottomNav';
import { LoadingBlock } from '@/components/StateBlock';
import { ApiError, api, getToken, setToken } from '@/lib/api';
import { identityGateHref } from '@/lib/identity';
import type { AuthUser } from '@/lib/types';

export default function SecurityPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    void api<AuthUser>('/api/auth/me')
      .then((me) => {
        setUser(me);
        setReady(true);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          setToken(null);
          router.replace('/login');
          return;
        }
        setLoadError(
          err instanceof Error ? err.message : '불러오지 못했습니다.',
        );
        setReady(true);
      });
  }, [router]);

  if (!ready) return <LoadingBlock />;
  if (!user) {
    const throttle =
      loadError.includes('Too Many') || loadError.includes('Throttler');
    return (
      <main className="shell stack-lg">
        <div className="topbar">
          <BackButton href="/my" />
          <BrandMark />
          <span style={{ width: 42 }} />
        </div>
        <section className="stack">
          <h1 className="hero-title">잠시 불러오지 못했어요</h1>
          <p className="muted">
            {throttle
              ? '요청이 잠시 많았어요. 조금 기다렸다가 다시 시도해 주세요.'
              : loadError || '다시 시도해 주세요.'}
          </p>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => window.location.reload()}
          >
            다시 불러오기
          </button>
        </section>
        <BottomNav />
      </main>
    );
  }

  const identityVerified = Boolean(user.identityVerified);

  return (
    <main className="shell stack-lg">
      <div className="topbar">
        <BackButton href="/my" />
        <BrandMark />
        <span style={{ width: 42 }} />
      </div>

      <section className="stack">
        <p className="sub-badge">기본 보안 적용</p>
        <h1 className="hero-title">보안 및 인증</h1>
        <p className="muted">계정과 본인확인 상태를 관리합니다.</p>
      </section>

      <section className="card my-security stack">
        <div className="my-menu__group-label" style={{ paddingLeft: 0 }}>
          본인확인
        </div>
        <div className="my-security__row">
          <div className="my-security__copy">
            <strong>휴대폰 본인확인</strong>
            <p className="muted my-security__desc">
              실제 본인 명의의 휴대폰으로 본인 여부 확인
            </p>
          </div>
          <span
            className={`my-security__badge${identityVerified ? ' is-ok' : ''}`}
          >
            {identityVerified ? '인증 완료' : '미인증'}
          </span>
        </div>
        {identityVerified ? (
          <p className="muted my-security__hint" style={{ margin: 0 }}>
            확정 실명: <strong>{user.name || '—'}</strong>
            <br />
            서류 확인은 이 실명 기준으로만 진행됩니다.
          </p>
        ) : (
          <>
            <Link
              className="btn btn-primary"
              href={identityGateHref('/my/security')}
            >
              본인확인하기 (목업)
            </Link>
            <p className="muted my-security__hint">
              지금은 목업입니다. 결제 후 자료 제출 직전에도 같은 확인이
              필요합니다.
            </p>
          </>
        )}
      </section>

      <section className="card my-security stack">
        <div className="my-menu__group-label" style={{ paddingLeft: 0 }}>
          계정 보안
        </div>
        <div className="my-security__row">
          <div className="my-security__copy">
            <strong>비밀번호 변경</strong>
            <p className="muted my-security__desc">계정 비밀번호 관리</p>
          </div>
        </div>
        <Link
          className="btn btn-secondary"
          href={
            user.email
              ? `/reset-password?email=${encodeURIComponent(user.email)}`
              : '/reset-password'
          }
        >
          변경하기 ›
        </Link>
      </section>

      <BottomNav />
    </main>
  );
}
