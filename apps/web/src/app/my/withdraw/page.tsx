'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BackButton, BrandMark } from '@/components/ui';
import { LoadingBlock } from '@/components/StateBlock';
import { ApiError, api, getToken, setToken } from '@/lib/api';
import { fetchJourneyStatus } from '@/lib/progress';

export default function WithdrawPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  /** mutualReady 전이면 마이로 못 가므로 허브로 복귀 */
  const [backHref, setBackHref] = useState('/my');

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    void (async () => {
      try {
        await api('/api/auth/me');
        const status = await fetchJourneyStatus();
        setBackHref(status?.mutualReady ? '/my' : '/home');
        setReady(true);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setToken(null);
          router.replace('/login');
          return;
        }
        setBackHref('/home');
        setError(
          err instanceof Error
            ? err.message
            : '상태를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
        );
        setReady(true);
      }
    })();
  }, [router]);

  async function withdraw() {
    if (!confirmed || busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/auth/withdraw', { method: 'POST' });
      setToken(null);
      router.replace('/login');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '탈퇴 처리에 실패했습니다.',
      );
      setBusy(false);
    }
  }

  if (!ready) return <LoadingBlock />;

  return (
    <main className="shell stack-lg">
      <div className="topbar">
        <BackButton href={backHref} />
        <BrandMark />
        <span style={{ width: 42 }} />
      </div>

      <section className="stack">
        <h1 className="hero-title">회원 탈퇴</h1>
        <p className="muted">
          탈퇴하면 계정과 우리 공간의 제출·확인·합의·일기 데이터가 삭제되며
          복구할 수 없습니다. 상대방과의 공간도 함께 종료됩니다.
        </p>
      </section>

      <section className="card stack">
        <label className="check-row">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          <span>위 내용을 확인했고 탈퇴에 동의합니다.</span>
        </label>
        <button
          className="btn btn-primary"
          type="button"
          disabled={!confirmed || busy}
          onClick={() => void withdraw()}
        >
          {busy ? '처리 중…' : '탈퇴하기'}
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          disabled={busy}
          onClick={() => router.push(backHref)}
        >
          취소
        </button>
      </section>

      {error ? <p className="error">{error}</p> : null}
    </main>
  );
}
