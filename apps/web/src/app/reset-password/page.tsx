'use client';

import Link from 'next/link';
import { FormEvent, Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BackButton, BrandMark } from '@/components/ui';
import { LoadingBlock } from '@/components/StateBlock';
import { api, getToken } from '@/lib/api';

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <ResetPasswordInner />
    </Suspense>
  );
}

function ResetPasswordInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');

  useEffect(() => {
    const q = searchParams.get('email')?.trim();
    if (q) setEmail(q);
  }, [searchParams]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [loading, setLoading] = useState(false);
  const backHref = getToken() ? '/my/security' : '/login';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setOk('');
    if (newPassword !== newPasswordConfirm) {
      setError('새 비밀번호가 서로 다릅니다. 다시 확인해 주세요.');
      return;
    }
    setLoading(true);
    try {
      const res = await api<{ message: string }>('/api/auth/reset-password', {
        auth: false,
        body: { email, currentPassword, newPassword },
      });
      setOk(res.message || '비밀번호가 변경되었습니다.');
      setTimeout(() => router.replace('/login'), 800);
    } catch (err) {
      setError(err instanceof Error ? err.message : '비밀번호 변경에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="shell stack-lg">
      <div className="topbar">
        <BackButton href={backHref} />
        <BrandMark />
        <span style={{ width: 42 }} />
      </div>

      <section className="stack">
        <h1 className="hero-title">비밀번호 바꾸기</h1>
        <p className="muted">기존 비밀번호를 확인한 뒤 새 비밀번호로 바꿉니다.</p>
      </section>

      <form className="card stack" onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="email">이메일</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="currentPassword">기존 비밀번호</label>
          <input
            id="currentPassword"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="newPassword">새 비밀번호 (8자 이상)</label>
          <input
            id="newPassword"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            minLength={8}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="newPasswordConfirm">새 비밀번호 확인</label>
          <input
            id="newPasswordConfirm"
            type="password"
            autoComplete="new-password"
            value={newPasswordConfirm}
            onChange={(e) => setNewPasswordConfirm(e.target.value)}
            minLength={8}
            required
          />
        </div>
        {error ? <p className="error">{error}</p> : null}
        {ok ? <p className="muted">{ok}</p> : null}
        <button className="btn btn-primary" type="submit" disabled={loading}>
          {loading ? '변경 중…' : '비밀번호 변경'}
        </button>
      </form>

      <Link className="btn btn-ghost" href="/login">
        로그인으로
      </Link>
    </main>
  );
}
