'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BrandMark } from '@/components/ui';
import { OnboardingVisual } from '@/components/OnboardingVisual';
import { LoadingBlock } from '@/components/StateBlock';
import { getToken } from '@/lib/api';
import { goToNextStep } from '@/lib/progress';
import { saveOnboarding } from '@/lib/onboarding';

type Card = {
  id: string;
  title: string;
  body: string;
  question: string | null;
  statisticText: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  surveyYear: string | null;
};

function splitParagraphs(text: string) {
  return text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export default function OnboardingCardsPage() {
  const router = useRouter();
  const [cards, setCards] = useState<Card[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dragX, setDragX] = useState(0);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    void (async () => {
      if (getToken()) {
        const path = await goToNextStep('/home');
        if (path !== '/onboarding') {
          router.replace(path);
          return;
        }
      }
      try {
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000'}/api/onboarding/cards`,
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data?.message || '카드를 불러오지 못했습니다.');
        setCards(Array.isArray(data) ? data.slice(0, 4) : []);
      } catch (err) {
        setError(err instanceof Error ? err.message : '불러오기 실패');
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  const go = useCallback(
    (next: number) => {
      if (!cards.length) return;
      setIndex(Math.max(0, Math.min(cards.length - 1, next)));
      setDragX(0);
    },
    [cards.length],
  );

  function onTouchStart(e: React.TouchEvent) {
    touchX.current = e.touches[0]?.clientX ?? null;
  }

  function onTouchMove(e: React.TouchEvent) {
    if (touchX.current == null) return;
    const x = e.touches[0]?.clientX ?? touchX.current;
    setDragX(x - touchX.current);
  }

  function onTouchEnd() {
    if (touchX.current == null) return;
    if (dragX <= -56) go(index + 1);
    else if (dragX >= 56) go(index - 1);
    else setDragX(0);
    touchX.current = null;
  }

  function skipToSurvey() {
    saveOnboarding({ cardsDone: true });
    router.push('/onboarding/survey');
  }

  function startSurvey() {
    saveOnboarding({ cardsDone: true });
    router.push('/onboarding/survey');
  }

  if (loading) return <LoadingBlock message="시작 안내를 준비하는 중…" />;

  if (!cards.length) {
    return (
      <main className="shell ob-page">
        <p className="error">{error || '표시할 콘텐츠가 없습니다.'}</p>
        <Link className="btn btn-primary" href="/onboarding/survey">
          설문으로 이동
        </Link>
      </main>
    );
  }

  const card = cards[index];
  const isLast = index >= cards.length - 1;
  const isStat = index === 2;
  const visualVariant = Math.min(index, 3) as 0 | 1 | 2 | 3;
  const titleLines = splitParagraphs(card.title);
  const bodyLines = splitParagraphs(card.body);

  return (
    <main className="shell ob-page">
      <header className="ob-top">
        <BrandMark wordmark />
        {!isLast ? (
          <button className="ob-skip" type="button" onClick={skipToSurvey}>
            건너뛰기
          </button>
        ) : (
          <span className="ob-top__spacer" />
        )}
      </header>

      <section
        className="ob-stage"
        style={{ transform: `translateX(${dragX * 0.28}px)` }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        <div className="ob-copy">
          {card.question && !isStat ? (
            <p className="ob-eyebrow">{card.question}</p>
          ) : null}

          <h1 className={`ob-title${isStat ? ' ob-title--stat' : ''}`}>
            {titleLines.map((line) => (
              <span key={line}>
                {line}
                <br />
              </span>
            ))}
          </h1>

          <div className="ob-body">
            {bodyLines.slice(0, isStat ? 2 : 3).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>

          {card.sourceName && isStat ? (
            <p className="ob-source">
              출처: {card.sourceName}
              {card.surveyYear ? ` · ${card.surveyYear}` : ''}
            </p>
          ) : null}
        </div>

        <div className="ob-art-slot">
          <OnboardingVisual variant={visualVariant} />
        </div>
      </section>

      <footer
        className={`ob-footer${isLast ? ' ob-footer--last' : ' ob-footer--row'}`}
      >
        <div className="ob-progress" aria-label={`진행 ${index + 1} / ${cards.length}`}>
          {cards.map((c, i) => (
            <button
              key={c.id}
              type="button"
              className={i === index ? 'ob-dot ob-dot-on' : 'ob-dot'}
              aria-label={`${i + 1}번째 카드`}
              aria-current={i === index ? 'step' : undefined}
              onClick={() => go(i)}
            />
          ))}
        </div>

        {!isLast ? (
          <button
            className="ob-next-round"
            type="button"
            onClick={() => go(index + 1)}
            aria-label="다음"
          >
            ›
          </button>
        ) : (
          <button className="btn btn-primary ob-cta-btn" type="button" onClick={startSurvey}>
            다음
          </button>
        )}
      </footer>
    </main>
  );
}
