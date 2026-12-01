'use client';

import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type TouchEvent,
} from 'react';
import { useRouter } from 'next/navigation';
import { BrandMark } from '@/components/ui';
import { ProgressSteps } from '@/components/ProgressSteps';
import { LoadingBlock } from '@/components/StateBlock';
import { api, getToken } from '@/lib/api';
import { identityGateHref } from '@/lib/identity';
import {
  LAUNCH_DISCOUNT,
  formatWon,
  launchSaleAmount,
} from '@/lib/launch-pricing';
import type { AuthUser } from '@/lib/types';
import { usePolling } from '@/lib/usePolling';

type Plan = {
  id: string;
  code: string;
  name: string;
  totalAmount: number;
  perPersonAmount: number;
};

type Order = {
  id: string;
  status: string;
  totalAmount: number;
  perPersonAmount: number;
  productPlan: Plan;
  payments: Array<{
    id: string;
    userId: string;
    amount: number;
    status: string;
    user: { id: string; name: string | null; email: string };
  }>;
};

export default function OrderPage() {
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [meId, setMeId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pulling, setPulling] = useState(false);
  const touchStartY = useRef<number | null>(null);
  const ensuringRef = useRef(false);

  const ensureOrder = useCallback(async () => {
    if (ensuringRef.current) return null;
    ensuringRef.current = true;
    try {
      const current = await api<Order | null>('/api/orders/current');
      if (current) return current;

      const planList = await api<Plan[]>('/api/product-plans/eligible');
      const plan = planList[0];
      if (!plan) {
        throw new Error('합의된 상품이 없습니다. 확인 범위 합의를 먼저 완료해 주세요.');
      }
      return await api<Order>('/api/orders', { body: { productPlanId: plan.id } });
    } finally {
      ensuringRef.current = false;
    }
  }, []);

  const refresh = useCallback(async () => {
    setError('');
    const me = await api<{ id: string }>('/api/auth/me');
    setMeId(me.id);
    const next = await ensureOrder();
    setOrder(next);
    return next;
  }, [ensureOrder]);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    void refresh()
      .catch((err) =>
        setError(err instanceof Error ? err.message : '불러오기 실패'),
      )
      .finally(() => setLoading(false));
  }, [router, refresh]);

  usePolling(
    Boolean(order && order.status !== 'PAID' && !busy && !loading),
    async () => {
      const current = await api<Order | null>('/api/orders/current');
      setOrder(current);
      if (current?.status === 'PAID') {
        await goToSubmitAfterPay();
      }
    },
    3000,
  );

  async function goToSubmitAfterPay() {
    try {
      const me = await api<AuthUser>('/api/auth/me');
      if (me.identityVerified) {
        router.push('/submissions');
      } else {
        router.push(identityGateHref('/submissions'));
      }
    } catch {
      router.push(identityGateHref('/submissions'));
    }
  }

  async function mockPay() {
    setBusy(true);
    setError('');
    try {
      const updated = await api<Order>('/api/payments/mock-pay', {
        method: 'POST',
      });
      setOrder(updated);
      if (updated?.status === 'PAID') await goToSubmitAfterPay();
    } catch (err) {
      setError(err instanceof Error ? err.message : '결제 실패');
    } finally {
      setBusy(false);
    }
  }

  async function cancelOrder() {
    setBusy(true);
    setError('');
    try {
      await api('/api/orders/cancel', { method: 'POST' });
      setOrder(null);
      router.replace('/scope/compare');
    } catch (err) {
      setError(err instanceof Error ? err.message : '주문 취소 실패');
    } finally {
      setBusy(false);
    }
  }

  async function onPullRefresh() {
    if (busy || pulling) return;
    setPulling(true);
    try {
      const current = await api<Order | null>('/api/orders/current');
      setOrder(current);
      if (current?.status === 'PAID') router.push('/submissions');
    } catch (err) {
      setError(err instanceof Error ? err.message : '새로고침 실패');
    } finally {
      setPulling(false);
    }
  }

  function onTouchStart(e: TouchEvent) {
    if (window.scrollY > 0) {
      touchStartY.current = null;
      return;
    }
    touchStartY.current = e.touches[0]?.clientY ?? null;
  }

  function onTouchEnd(e: TouchEvent) {
    const start = touchStartY.current;
    touchStartY.current = null;
    if (start == null) return;
    const end = e.changedTouches[0]?.clientY ?? start;
    if (end - start >= 72) void onPullRefresh();
  }

  const myPayment = order?.payments.find((p) => p.userId === meId);
  const listPerPerson = order?.productPlan.perPersonAmount ?? null;
  const salePerPerson = order?.perPersonAmount ?? null;
  const showLaunch =
    LAUNCH_DISCOUNT.enabled &&
    listPerPerson != null &&
    salePerPerson != null &&
    salePerPerson < listPerPerson;

  if (loading) return <LoadingBlock />;

  return (
    <main
      className="shell stack-lg"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="topbar">
        <span style={{ width: 42 }} />
        <BrandMark />
        <span style={{ width: 42 }} />
      </div>
      <ProgressSteps current="pay" />

      <section className="stack">
        <h1 className="hero-title">결제하기</h1>
        {salePerPerson != null ? (
          <div className="launch-price">
            {showLaunch ? (
              <span className="launch-price__tag">{LAUNCH_DISCOUNT.label}</span>
            ) : null}
            <p className="launch-price__row" style={{ margin: 0 }}>
              {showLaunch ? (
                <span className="launch-price__list">
                  1/N {formatWon(listPerPerson!)}
                </span>
              ) : null}
              <span className="launch-price__sale">
                1/N {formatWon(salePerPerson)} 각 결제
              </span>
            </p>
          </div>
        ) : (
          <p className="muted">1/N 각 결제가 진행됩니다</p>
        )}
        {pulling ? (
          <p className="muted" style={{ margin: 0 }}>
            상태 확인 중…
          </p>
        ) : (
          <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
            위에서 아래로 당겨 상대 결제 상태를 확인할 수 있어요
          </p>
        )}
      </section>

      {order ? (
        <section className="card stack">
          <strong>서로확인 {order.productPlan.name}</strong>
          <div className="stack" style={{ gap: 4 }}>
            <strong style={{ fontSize: '0.92rem' }}>포함 혜택</strong>
            <p className="muted" style={{ margin: 0 }}>
              합의서 작성·서명·인증·보관되는 우리의 합의 기능이 평생 무료로
              제공됩니다.
            </p>
          </div>
          {showLaunch ? (
            <div className="launch-price">
              <p className="launch-price__row">
                <span className="launch-price__list">
                  {formatWon(order.productPlan.totalAmount)}
                </span>
                <span className="launch-price__sale">
                  {formatWon(order.totalAmount)}
                </span>
              </p>
            </div>
          ) : (
            <p className="muted">{formatWon(order.totalAmount)}</p>
          )}
          {order.payments.map((p) => (
            <div className="list-card" key={p.id}>
              <div className="icon-bubble">
                {p.status === 'PAID' ? '✓' : '…'}
              </div>
              <div className="label">{p.user.name || p.user.email}</div>
              <span className="muted">
                {formatWon(p.amount)} ·{' '}
                {p.status === 'PAID' ? '결제 완료' : '미결제'}
              </span>
            </div>
          ))}
          {order.status === 'PAID' ? (
            <button
              className="btn btn-primary"
              type="button"
              disabled={busy}
              onClick={() => void goToSubmitAfterPay()}
            >
              자료 제출로 이동
            </button>
          ) : myPayment?.status === 'PAID' ? (
            <p className="muted">나의 결제 완료 · 상대방 결제 대기</p>
          ) : (
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void mockPay()}
            >
              {busy
                ? '처리 중…'
                : `1/N 결제 (${formatWon(order.perPersonAmount)})`}
            </button>
          )}
          {order.status !== 'PAID' ? (
            <>
              <Link className="btn btn-secondary" href="/home">
                나중에
              </Link>
              <button
                className="btn btn-ghost"
                type="button"
                disabled={busy}
                onClick={() => void cancelOrder()}
              >
                주문 취소
              </button>
            </>
          ) : null}
        </section>
      ) : (
        <section className="card stack">
          <p className="muted" style={{ margin: 0 }}>
            주문을 준비하지 못했습니다. 합의 화면에서 다시 시도해 주세요.
          </p>
          <Link className="btn btn-primary" href="/scope/compare">
            합의 화면으로
          </Link>
          <Link className="btn btn-secondary" href="/home">
            나중에
          </Link>
        </section>
      )}

      {error ? <p className="error">{error}</p> : null}
    </main>
  );
}
