import { api } from '@/lib/api';
import type { AuthUser } from '@/lib/types';

/** 본인인증 여부 — 서류 제출·검증 진입 전 게이트 */
export async function fetchIdentityStatus(): Promise<{
  identityVerified: boolean;
  name: string | null;
}> {
  const me = await api<AuthUser>('/api/auth/me');
  return {
    identityVerified: Boolean(me.identityVerified),
    name: me.name,
  };
}

export function identityGateHref(next = '/submissions') {
  const q = encodeURIComponent(next);
  return `/identity?next=${q}`;
}
