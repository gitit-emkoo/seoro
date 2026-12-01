'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BackButton, BrandMark } from '@/components/ui';
import { ProgressSteps } from '@/components/ProgressSteps';
import { api, getToken } from '@/lib/api';
import { fetchJourneyStatus, goToNextStep } from '@/lib/progress';
import {
  LAUNCH_DISCOUNT,
  formatWon,
  launchSaleAmount,
} from '@/lib/launch-pricing';

type Item = {
  id: string;
  code: string;
  title: string;
  description: string;
};

type Plan = {
  id: string;
  code: 'BASIC' | 'EXTENDED';
  name: string;
  description: string;
  totalAmount: number;
  perPersonAmount: number;
  items: Array<{ verificationItem: Item }>;
};

type Selection = {
  itemIds: string[];
  planCode?: 'BASIC' | 'EXTENDED' | null;
  status?: 'DRAFT' | 'SUBMITTED';
  submittedAt?: string | null;
};

export default function ScopePage() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [planCode, setPlanCode] = useState<'BASIC' | 'EXTENDED'>('BASIC');
  const [selectionStatus, setSelectionStatus] = useState<'DRAFT' | 'SUBMITTED' | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const [itemList, planList, me] = await Promise.all([
      api<Item[]>('/api/verification-items'),
      api<Plan[]>('/api/product-plans'),
      api<{ selection: Selection | null }>('/api/scope/me'),
    ]);
    setItems(itemList);
    setPlans(planList);

    const basic = planList.find((p) => p.code === 'BASIC') ?? planList[0];
    const basicIds = new Set(
      (planList.find((p) => p.code === 'BASIC')?.items ?? []).map(
        (i) => i.verificationItem.id,
      ),
    );

    if (me.selection?.itemIds?.length) {
      const itemIds = me.selection.itemIds;
      setSelected(itemIds);
      setSelectionStatus(me.selection.status ?? null);
      const hasExtendedOnly = itemIds.some((id) => !basicIds.has(id));
      setPlanCode(hasExtendedOnly ? 'EXTENDED' : 'BASIC');
    } else if (basic) {
      setSelected(basic.items.map((i) => i.verificationItem.id));
      setPlanCode(basic.code === 'EXTENDED' ? 'EXTENDED' : 'BASIC');
      setSelectionStatus(null);
    }
  }

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    void (async () => {
      try {
        // 이미 선택·결제·공개를 지난 뒤에는 항목선택에 머물지 않음
        const status = await fetchJourneyStatus();
        if (
          status?.mutualReady ||
          status?.verifyComplete ||
          (status?.verifyStep &&
            status.verifyStep !== 'connect' &&
            status.verifyStep !== 'scope')
        ) {
          router.replace(await goToNextStep('/home'));
          return;
        }
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : '불러오기 실패');
      }
    })();
  }, [router]);

  const isSubmitted = selectionStatus === 'SUBMITTED';

  function applyPlan(code: 'BASIC' | 'EXTENDED') {
    const plan = plans.find((p) => p.code === code);
    if (!plan) return;
    setPlanCode(code);
    setSelected(plan.items.map((i) => i.verificationItem.id));
  }

  function resolvePlanCode(itemIds: string[]): 'BASIC' | 'EXTENDED' {
    const basic = plans.find((p) => p.code === 'BASIC');
    if (!basic) return planCode;

    const basicIds = new Set(basic.items.map((i) => i.verificationItem.id));
    const hasExtendedOnly = itemIds.some((id) => !basicIds.has(id));
    return hasExtendedOnly ? 'EXTENDED' : 'BASIC';
  }

  function toggle(id: string) {
    const next = selected.includes(id)
      ? selected.filter((x) => x !== id)
      : [...selected, id];
    setSelected(next);
    setPlanCode(resolvePlanCode(next));
  }

  async function submit() {
    setBusy(true);
    setError('');
    setToast('');
    try {
      await api('/api/scope', { body: { itemIds: selected, planCode } });
      setSelectionStatus('SUBMITTED');
      setToast('선택이 저장되었습니다.');
      router.push('/scope/compare');
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장 실패');
    } finally {
      setBusy(false);
    }
  }

  async function resetSelection() {
    setBusy(true);
    setError('');
    setToast('');
    try {
      const res = await api<{ message: string; selection: Selection | null }>(
        '/api/scope/reset',
        { method: 'POST' },
      );
      setSelectionStatus('DRAFT');
      setToast(res.message || '선택이 취소되었습니다. 다시 고를 수 있어요.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : '선택 취소에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell stack-lg">
      <div className="topbar">
        <BackButton href="/home" />
        <BrandMark />
        <span style={{ width: 42 }} />
      </div>
      <ProgressSteps current="scope" />

      <section className="stack">
        <h1 className="hero-title">
          {isSubmitted ? '선택 수정하기' : '확인 항목 선택'}
        </h1>
        <p className="muted">
          {isSubmitted
            ? '이미 선택 완료된 상태입니다. 항목을 바꾼 뒤 다시 저장하거나, 선택을 취소할 수 있어요. 바꾸면 기존 합의는 다시 받아야 합니다.'
            : '기본 또는 확장형을 선택할 수 있습니다.'}
        </p>
      </section>

      {isSubmitted ? (
        <section className="card stack">
          <strong>내 선택 상태: 완료됨</strong>
          <p className="muted">결제 전이라면 언제든 다시 고를 수 있습니다.</p>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy}
            onClick={() => void resetSelection()}
          >
            {busy ? '처리 중…' : '선택 취소하고 다시 고르기'}
          </button>
          <Link className="btn btn-ghost" href="/scope/compare">
            합의 화면으로
          </Link>
        </section>
      ) : null}

      <section className="stack">
        {plans.map((plan) => (
          <button
            key={plan.id}
            type="button"
            className={`card card-row ${planCode === plan.code ? 'card-selected' : ''}`}
            onClick={() => applyPlan(plan.code)}
            style={{ textAlign: 'left', cursor: 'pointer', width: '100%' }}
            aria-pressed={planCode === plan.code}
          >
            <div className="icon-bubble">{plan.code === 'BASIC' ? '1' : '2'}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>
                {plan.code === 'BASIC' ? '기본형(핵심항목)' : '확장형(기본형+추가)'}
              </strong>
              <p className="muted">+디지털합의서 (평생무료)</p>
              {LAUNCH_DISCOUNT.enabled ? (
                <div className="launch-price">
                  <span className="launch-price__tag">{LAUNCH_DISCOUNT.label}</span>
                  <p className="launch-price__row">
                    <span className="launch-price__list">
                      1인 {formatWon(plan.perPersonAmount)}
                    </span>
                    <span className="launch-price__sale">
                      1인 {formatWon(launchSaleAmount(plan.perPersonAmount))}
                    </span>
                  </p>
                  <p className="muted launch-price__total">
                    총 {formatWon(launchSaleAmount(plan.totalAmount))}
                    <span className="launch-price__list-inline">
                      {' '}
                      (정가 {formatWon(plan.totalAmount)})
                    </span>
                  </p>
                </div>
              ) : (
                <p className="muted">
                  1인 {formatWon(plan.perPersonAmount)} · 총{' '}
                  {formatWon(plan.totalAmount)}
                </p>
              )}
            </div>
            {plan.code === 'BASIC' ? (
              <span className="plan-pick-badge" aria-label="2,000명 이상의 커플이 선택">
                <span className="plan-pick-badge__num">2,000+</span>
                <span className="plan-pick-badge__label">커플 선택</span>
              </span>
            ) : null}
          </button>
        ))}
      </section>

      <section className="stack">
        <div className="section-head">
          <h2>세부 항목</h2>
          <span className="link-quiet">{selected.length}개 선택</span>
        </div>
        {items.map((item) => {
          const on = selected.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              className={`list-card${on ? ' list-card--on' : ''}`}
              onClick={() => toggle(item.id)}
              style={{ width: '100%', textAlign: 'left' }}
              aria-pressed={on}
            >
              <div className="icon-bubble">{on ? '✓' : '+'}</div>
              <div className="label">
                <div>{item.title}</div>
                <div className="muted" style={{ fontWeight: 500 }}>
                  {item.description}
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {toast ? <p className="muted">{toast}</p> : null}
      {error ? <p className="error">{error}</p> : null}
      <button className="btn btn-primary" onClick={submit} disabled={busy || !selected.length}>
        {busy ? '저장 중…' : isSubmitted ? '다시 저장하고 합의로' : '선택 완료'}
      </button>
      <Link className="btn btn-ghost" href="/home">
        홈으로
      </Link>
    </main>
  );
}
