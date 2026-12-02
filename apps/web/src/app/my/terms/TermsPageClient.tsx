'use client';

import { useEffect, useState } from 'react';
import { BackButton, BrandMark } from '@/components/ui';
import { BottomNav } from '@/components/BottomNav';
import { getToken } from '@/lib/api';
import { TermsBody } from './TermsBody';

export function TermsPageClient({
  markdown,
  backHref = '/my',
}: {
  markdown: string;
  backHref?: string;
}) {
  const [loggedIn, setLoggedIn] = useState(false);

  useEffect(() => {
    setLoggedIn(Boolean(getToken()));
  }, []);

  const resolvedBack = loggedIn ? backHref : '/register';

  return (
    <main className="shell stack-lg">
      <div className="topbar">
        <BackButton href={resolvedBack} />
        <BrandMark />
        <span style={{ width: 42 }} />
      </div>

      <TermsBody markdown={markdown} />

      {loggedIn ? <BottomNav /> : null}
    </main>
  );
}
