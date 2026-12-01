'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { type SubmissionStatus } from '@seoro/shared';
import { BackButton, BrandMark } from '@/components/ui';
import { LoadingBlock } from '@/components/StateBlock';
import { api, getToken } from '@/lib/api';
import { fetchJourneyStatus, markMutualResultSeen } from '@/lib/progress';

type ProfileFact = {
  key: string;
  label: string;
  primaryValue: string | null;
  evidenceNote: string | null;
};

type ProfileSection = {
  code: string;
  title: string;
  status: SubmissionStatus;
  facts: ProfileFact[];
  verifiedAt: string | null;
};

type VerifiedProfile = {
  eyebrow: string;
  badge: string;
  asOf: string | null;
  footer: string;
  sections: ProfileSection[];
};

type ReportItem = {
  title: string;
  status: SubmissionStatus;
  statusNote: string | null;
  submittedAt?: string | null;
};

type MyReport = {
  allSubmitted: boolean;
  canShare?: boolean;
  completeness?: {
    total: number;
    completed: number;
    allSubmitted: boolean;
    pendingTitles: string[];
    allShareReady?: boolean;
    sharePendingTitles?: string[];
  };
  name?: string | null;
  email?: string;
  profile: VerifiedProfile;
  items: Array<ReportItem & { submitted: boolean }>;
};

type Disclosure = {
  mutualReady: boolean;
  submissionCompleteness?: {
    pendingTitles: string[];
    allShareReady?: boolean;
    sharePendingTitles?: string[];
  };
  members: Array<{
    userId: string;
    name: string | null;
    email: string;
    status: string;
    isMe: boolean;
  }>;
};

type PersonReport = {
  userId: string;
  name: string | null;
  email: string;
  profile: VerifiedProfile;
  items: ReportItem[];
};

type Mutual = {
  note: string;
  partner: PersonReport | null;
  me: PersonReport;
};

function formatAsOf(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

/** 소유자 불일치 안내 괄호만 강조 (검증 통과는 유지) */
function FactPrimaryValue({ value }: { value: string | null }) {
  if (!value) return <>{'—'}</>;
  if (value === '추가 확인 필요') {
    return <span className="verified-profile__fact-needs">{value}</span>;
  }
  const m = value.match(
    /^(.*?)(\s*\(유저 이름과 다름·확인이 필요해요\))\s*$/,
  );
  if (!m) return <>{value}</>;
  return (
    <>
      {m[1]}
      <span className="verified-profile__fact-warn">{m[2]}</span>
    </>
  );
}

function ProfileCard({
  title,
  profile,
  collapsible = false,
  defaultOpen = true,
}: {
  title: string;
  profile: VerifiedProfile;
  /** 상호 결과의 내 결과만 — 기본 접힘, 펼쳐 보기 */
  collapsible?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const asOf = formatAsOf(profile.asOf);
  const badgeClass =
    profile.badge === '검증 완료' || profile.badge === '확인 완료'
      ? ' is-done'
      : profile.badge === '추가 확인'
        ? ' is-needs'
        : '';

  const head = (
    <header className="verified-profile__head">
      <p className="verified-profile__eyebrow">{profile.eyebrow}</p>
      <div className="verified-profile__title-row">
        <h2 className="verified-profile__title">{title}</h2>
        <span className={`verified-profile__badge${badgeClass}`}>
          {profile.badge}
        </span>
      </div>
      {asOf ? (
        <p className="muted verified-profile__asof">자료 기준일 {asOf}</p>
      ) : null}
    </header>
  );

  const body = (
    <>
      <div className="verified-profile__body">
        {profile.sections.map((section) => (
          <div className="verified-profile__section" key={section.code}>
            {section.facts.map((fact) => (
              <div
                className="verified-profile__fact"
                key={`${section.code}-${fact.key}`}
              >
                <span className="verified-profile__fact-label">{fact.label}</span>
                <strong className="verified-profile__fact-value">
                  <FactPrimaryValue value={fact.primaryValue} />
                </strong>
                {fact.evidenceNote ? (
                  <p className="muted verified-profile__fact-note">
                    {fact.evidenceNote}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="muted verified-profile__footer">{profile.footer}</p>
    </>
  );

  if (!collapsible) {
    return (
      <section className="verified-profile">
        {head}
        {body}
      </section>
    );
  }

  return (
    <section
      className={`verified-profile verified-profile--mine${open ? ' is-open' : ''}`}
    >
      <button
        type="button"
        className="verified-profile__toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="verified-profile__toggle-main">
          {head}
          {!open ? (
            <p className="muted verified-profile__toggle-hint">
              내 결과 펼쳐 보기
            </p>
          ) : null}
        </span>
        <span className="verified-profile__chevron" aria-hidden>
          {open ? '▾' : '▸'}
        </span>
      </button>
      {open ? body : null}
    </section>
  );
}

export default function ReportsPage() {
  const router = useRouter();
  const [report, setReport] = useState<MyReport | null>(null);
  const [disclosure, setDisclosure] = useState<Disclosure | null>(null);
  const [mutual, setMutual] = useState<Mutual | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSharedModal, setShowSharedModal] = useState(false);
  const [ready, setReady] = useState(false);

  async function load(opts?: { allowWaitingRedirect?: boolean }) {
    const allowWaitingRedirect = opts?.allowWaitingRedirect ?? true;
    const [myReport, disc] = await Promise.all([
      api<MyReport>('/api/reports/me'),
      api<Disclosure>('/api/disclosure/me'),
    ]);
    setReport(myReport);
    setDisclosure(disc);

    const consented =
      disc.members.find((m) => m.isMe)?.status === 'CONSENTED';

    if (!myReport.allSubmitted) {
      setMutual(null);
      setReady(true);
      return { myReport, disc, consented: false as boolean, mutualReady: false };
    }

    if (disc.mutualReady) {
      try {
        const mutualReport = await api<Mutual>('/api/reports/mutual');
        setMutual(mutualReport);
        setError('');
        const status = await fetchJourneyStatus();
        const meId = disc.members.find((m) => m.isMe)?.userId;
        if (status?.coupleRoomId && meId) {
          markMutualResultSeen(status.coupleRoomId, meId);
        }
        setShowSharedModal(false);
        setReady(true);
        return { myReport, disc, consented: true, mutualReady: true };
      } catch (err) {
        // 양쪽 공개동의는 됐지만 상대 검증 미완 등 → 상호 대신 내 결과는 유지
        setMutual(null);
        setError(
          err instanceof Error
            ? err.message
            : '상대 검증이 끝나야 서로 결과를 볼 수 있습니다.',
        );
        setShowSharedModal(false);
        setReady(true);
        return { myReport, disc, consented: true, mutualReady: false };
      }
    }

    setMutual(null);

    // 나만 공유한 상태: 대기 허브(/home)로. 공유 직후 모달 표시 중엔 리다이렉트하지 않음.
    if (consented && !showSharedModal && allowWaitingRedirect) {
      router.replace('/home');
      return { myReport, disc, consented: true, mutualReady: false };
    }

    setReady(true);
    return { myReport, disc, consented, mutualReady: false };
  }

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    void load().catch((err) => {
      setError(err instanceof Error ? err.message : '불러오기 실패');
      setReady(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  async function consent() {
    setBusy(true);
    setError('');
    try {
      await api('/api/disclosure/consent', { method: 'POST' });
      // 공유 직후 상태 재조회 — 상대가 이미 공유했으면 바로 상호 결과
      const result = await load({ allowWaitingRedirect: false });
      if (result.mutualReady) {
        setShowSharedModal(false);
      } else {
        setShowSharedModal(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '결과 공유에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }

  function leaveReports() {
    // 상호 결과까지 본 뒤 → 앱 홈. 그 전(내 결과·추가확인 재업로드)은 항목 목록.
    if (disclosure?.mutualReady) {
      router.push('/app');
      return;
    }
    router.push('/submissions');
  }

  const allSubmitted = report?.allSubmitted ?? false;
  const pendingTitles =
    report?.completeness?.pendingTitles ??
    disclosure?.submissionCompleteness?.pendingTitles ??
    [];
  const myMember = disclosure?.members.find((m) => m.isMe);
  const myName =
    report?.name || myMember?.name || report?.email || myMember?.email || '나';
  const resultTitle = (name: string | null | undefined, email?: string) =>
    `${name || email || '나'} 확인 결과`;
  const myConsented = myMember?.status === 'CONSENTED';
  const mutualReady = Boolean(disclosure?.mutualReady);
  // 공유만 검증 통과 필수
  const canShare =
    report?.canShare ??
    report?.completeness?.allShareReady ??
    disclosure?.submissionCompleteness?.allShareReady ??
    false;
  const shareBlockedTitles =
    report?.completeness?.sharePendingTitles ??
    disclosure?.submissionCompleteness?.sharePendingTitles ??
    [];

  if (!ready && !showSharedModal) {
    return <LoadingBlock />;
  }

  return (
    <main className="shell stack-lg">
      <div className="topbar">
        <BackButton href={mutualReady ? '/app' : '/submissions'} />
        <BrandMark />
        <span style={{ width: 42 }} />
      </div>

      <section className="stack">
        <h1 className="hero-title">확인 결과</h1>
        <p className="muted">
          점수로 환산하지 않으며, 확인된 사실만 요약으로 보여 줍니다.
        </p>
      </section>

      {!allSubmitted ? (
        <section className="card stack">
          <strong>확인이 끝난 뒤 결과를 볼 수 있어요</strong>
          <p className="muted">
            합의 항목을 모두 확인해야 내 결과를 볼 수 있습니다. 공유는 검증
            통과 후 가능합니다.
            {pendingTitles.length ? ` 남은 항목: ${pendingTitles.join(', ')}` : ''}
          </p>
          <Link className="btn btn-primary" href="/submissions">
            제출·검증하러 가기
          </Link>
        </section>
      ) : mutualReady && mutual ? (
        <>
          {mutual.partner ? (
            <ProfileCard
              title={resultTitle(mutual.partner.name, mutual.partner.email)}
              profile={mutual.partner.profile}
            />
          ) : null}
          <ProfileCard
            title={resultTitle(mutual.me.name, mutual.me.email)}
            profile={mutual.me.profile}
            collapsible
            defaultOpen={false}
          />
          <p className="muted">{mutual.note}</p>
        </>
      ) : allSubmitted ? (
        <>
          {report?.profile ? (
            <ProfileCard
              title={resultTitle(myName)}
              profile={report.profile}
            />
          ) : null}

          {!myConsented && !showSharedModal ? (
            <section className="card stack">
              <strong>결과 공유</strong>
              <p className="muted">
                {!canShare
                  ? `검증 통과가 남은 항목이 있어 아직 공유할 수 없어요${
                      shareBlockedTitles.length
                        ? `: ${shareBlockedTitles.join(', ')}`
                        : ''
                    }.`
                  : '양쪽이 모두 공유해야 서로의 결과를 볼 수 있어요.'}
              </p>
              <button
                className="btn btn-primary"
                disabled={busy || !canShare}
                onClick={() => void consent()}
              >
                {busy ? '처리 중…' : '결과 공유'}
              </button>
            </section>
          ) : null}
        </>
      ) : null}

      {error ? <p className="error">{error}</p> : null}
      {mutualReady ? (
        <button className="btn btn-primary" type="button" onClick={leaveReports}>
          앱 홈으로
        </button>
      ) : !showSharedModal ? (
        <button className="btn btn-ghost" type="button" onClick={leaveReports}>
          항목으로
        </button>
      ) : null}

      {showSharedModal ? (
        <div className="modal-backdrop" role="presentation">
          <div className="modal-card stack" role="dialog" aria-modal="true">
            <strong style={{ fontSize: '1.15rem' }}>내 결과 공유가 완료됐어요</strong>
            <p className="muted">상대방도 공유하면 서로의 결과를 확인할 수 있어요.</p>
            <button
              className="btn btn-primary"
              type="button"
              onClick={leaveReports}
            >
              확인
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}
