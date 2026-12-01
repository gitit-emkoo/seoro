'use client';

import { FormEvent, Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BackButton, BrandMark } from '@/components/ui';
import { LoadingBlock } from '@/components/StateBlock';
import { api, getToken } from '@/lib/api';
import type { AuthUser } from '@/lib/types';

/**
 * 결제 후 · 자료 제출 전 휴대폰 본인인증 목업.
 * 실연동 시에도 같은 자리에서 게이트 — 성공 시 계정 실명 확정.
 */
export default function IdentityPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <IdentityPageInner />
    </Suspense>
  );
}

function IdentityPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || '/submissions';

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [verifiedName, setVerifiedName] = useState('');
  const [joinName, setJoinName] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    void (async () => {
      try {
        const me = await api<AuthUser>('/api/auth/me');
        if (me.identityVerified) {
          router.replace(nextPath.startsWith('/') ? nextPath : '/submissions');
          return;
        }
        setJoinName(me.name);
        setVerifiedName(me.name?.trim() || '');
        setLoading(false);
      } catch {
        router.replace('/login');
      }
    })();
  }, [router, nextPath]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/auth/identity/mock-verify', {
        method: 'POST',
        body: { verifiedName },
      });
      router.replace(nextPath.startsWith('/') ? nextPath : '/submissions');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '본인인증에 실패했습니다.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingBlock />;

  return (
    <main className="shell stack-lg">
      <div className="topbar">
        <BackButton href="/order" />
        <BrandMark />
        <span style={{ width: 42 }} />
      </div>

      <section className="stack">
        <h1 className="hero-title">본인확인이 필요해요</h1>
        <p className="muted">
          자료 제출 전에 휴대폰 본인인증으로 실명을 확정합니다. 이후 모든 서류
          확인은 이 실명 기준으로만 진행됩니다.
        </p>
      </section>

      <form className="card stack" onSubmit={onSubmit}>
        {joinName ? (
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
            가입 시 이름: <strong>{joinName}</strong>
            {joinName.replace(/\s+/g, '') !== verifiedName.replace(/\s+/g, '')
              ? ' → 인증 후 아래 실명으로 바뀝니다.'
              : ' (인증 실명과 같으면 그대로 확정됩니다.)'}
          </p>
        ) : null}

        <div className="field">
          <label htmlFor="verifiedName">인증 실명 (휴대폰 명의자)</label>
          <input
            id="verifiedName"
            type="text"
            autoComplete="name"
            value={verifiedName}
            onChange={(e) => setVerifiedName(e.target.value)}
            placeholder="예: 손광현"
            required
            minLength={2}
          />
        </div>

        <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
          지금은 목업입니다. 실제 통신사 인증 대신, 확인할 실명을 입력하고
          완료하면 계정 이름이 그 실명으로 고정됩니다.
        </p>

        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? '확인 중…' : '휴대폰 본인확인 완료 (목업)'}
        </button>
      </form>

      {error ? <p className="error">{error}</p> : null}
    </main>
  );
}
