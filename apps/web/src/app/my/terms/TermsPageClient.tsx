'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BackButton, BrandMark } from '@/components/ui';
import { BottomNav } from '@/components/BottomNav';
import { LoadingBlock } from '@/components/StateBlock';
import { ApiError, api, getToken, setToken } from '@/lib/api';
import { TermsBody } from './TermsBody';

export function TermsPageClient({
  markdown,
  backHref = '/my',
}: {
  markdown: string;
  backHref?: string;
}) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    // 약관/방침은 본문만 보면 됨 — 세션 확인 실패해도 401만 로그아웃
    void api('/api/auth/me')
      .then(() => setReady(true))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          setToken(null);
          router.replace('/login');
          return;
        }
        setReady(true);
      });
  }, [router]);

  if (!ready) return <LoadingBlock />;

  return (
    <main className="shell stack-lg">
      <div className="topbar">
        <BackButton href={backHref} />
        <BrandMark />
        <span style={{ width: 42 }} />
      </div>

      <TermsBody markdown={markdown} />

      <BottomNav />
    </main>
  );
}
