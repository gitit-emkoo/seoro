import { api, getToken, isKnownUser } from '@/lib/api';

export type JourneyStatus = {
  path: string;
  reason?: string;
  verifyStep?: 'connect' | 'scope' | 'pay' | 'submit' | 'report';
  verifyComplete?: boolean;
  mutualReady?: boolean;
  promiseUnlocked?: boolean;
  coupleRoomId?: string;
  cta?: { label: string; href: string } | null;
  ctaDisabled?: boolean;
  statusMessage?: string;
};

export async function fetchJourneyStatus(): Promise<JourneyStatus | null> {
  if (!getToken()) return null;
  // 같은 IP 두 계정·폴링 시 throttle로 한 번 실패해도 단계가 scope로 떨어지지 않게 재시도
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await api<JourneyStatus>('/api/onboarding/next');
    } catch {
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
      }
    }
  }
  return null;
}

async function currentUserId(): Promise<string | null> {
  try {
    const me = await api<{ id: string }>('/api/auth/me');
    return me.id || null;
  } catch {
    return null;
  }
}

export async function goToNextStep(fallback = '/home'): Promise<string> {
  const res = await fetchJourneyStatus();
  if (!res) {
    if (getToken()) return fallback;
    return isKnownUser() ? '/login' : '/onboarding';
  }

  // 상호공개 완료: 결과 미열람 → 서로확인 메인(결과 보기), 열람 후 → 앱홈
  if (res.mutualReady && res.coupleRoomId) {
    const userId = await currentUserId();
    return hasSeenMutualResult(res.coupleRoomId, userId) ? '/app' : '/home';
  }
  if (res.mutualReady) {
    return '/home';
  }

  return res.path || fallback;
}

/** 계정별 키 — 같은 브라우저에서 번갈아 로그인해도 상태가 섞이지 않음 */
export function promisePromptStorageKey(coupleRoomId: string, userId: string) {
  return `seoro_hide_promise_prompt_${coupleRoomId}_${userId}`;
}

export function mutualResultSeenKey(coupleRoomId: string, userId: string) {
  return `seoro_mutual_result_seen_${coupleRoomId}_${userId}`;
}

export function promiseUiUnlockedKey(coupleRoomId: string, userId: string) {
  return `seoro_promise_ui_unlocked_${coupleRoomId}_${userId}`;
}

export function hasSeenMutualResult(
  coupleRoomId: string,
  userId?: string | null,
) {
  if (typeof window === 'undefined' || !userId) return false;
  return localStorage.getItem(mutualResultSeenKey(coupleRoomId, userId)) === '1';
}

export function markMutualResultSeen(
  coupleRoomId: string,
  userId?: string | null,
) {
  if (typeof window === 'undefined' || !userId) return;
  localStorage.setItem(mutualResultSeenKey(coupleRoomId, userId), '1');
}

export function hasPromiseUiUnlocked(
  coupleRoomId: string,
  userId?: string | null,
) {
  if (typeof window === 'undefined' || !userId) return false;
  return (
    localStorage.getItem(promiseUiUnlockedKey(coupleRoomId, userId)) === '1'
  );
}

export function markPromiseUiUnlocked(
  coupleRoomId: string,
  userId?: string | null,
) {
  if (typeof window === 'undefined' || !userId) return;
  localStorage.setItem(promiseUiUnlockedKey(coupleRoomId, userId), '1');
}

/** 홈「무료 잠금해제」연출까지 끝난 상태 (서버 entitlement와 별개) */
export function isPromiseCeremonyUnlocked(
  coupleRoomId?: string | null,
  userId?: string | null,
) {
  if (!coupleRoomId || !userId) return false;
  return hasPromiseUiUnlocked(coupleRoomId, userId);
}

const PROMISE_LOCK_TOAST_KEY = 'seoro_promise_lock_toast';

/** 네비·딥링크에서 잠금일 때 홈으로 보낸 뒤 안내 토스트 */
export function flashPromiseLockToast() {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(PROMISE_LOCK_TOAST_KEY, '1');
}

export function consumePromiseLockToast() {
  if (typeof window === 'undefined') return false;
  if (sessionStorage.getItem(PROMISE_LOCK_TOAST_KEY) !== '1') return false;
  sessionStorage.removeItem(PROMISE_LOCK_TOAST_KEY);
  return true;
}
