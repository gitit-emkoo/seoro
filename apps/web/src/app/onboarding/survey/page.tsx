'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BrandMark } from '@/components/ui';
import {
  buildSurveyPayload,
  loadOnboarding,
  saveOnboarding,
  SURVEY_QUESTIONS,
  type SurveyAnswers,
} from '@/lib/onboarding';

type Step = 0 | 'done';

export default function OnboardingSurveyPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(0);
  const [answers, setAnswers] = useState<SurveyAnswers>({
    q1: [],
    q2: [],
    q3: null,
    q4: null,
  });

  useEffect(() => {
    const local = loadOnboarding();
    if (!local.cardsDone) {
      router.replace('/onboarding');
      return;
    }
    if (local.answers) setAnswers(local.answers);
  }, [router]);

  const question = step === 'done' ? null : SURVEY_QUESTIONS[0];

  const canContinue = useMemo(() => {
    if (step === 'done') return true;
    return Boolean(answers.q3);
  }, [answers.q3, step]);

  function selectAnswer(code: string) {
    setAnswers((prev) => ({ ...prev, q3: code }));
  }

  function persist(nextAnswers: SurveyAnswers) {
    const payload = buildSurveyPayload(nextAnswers);
    saveOnboarding({
      cardsDone: true,
      answers: nextAnswers,
      selectedCodes: payload.selectedCodes,
      surveyNote: payload.surveyNote,
    });
  }

  function goNext() {
    persist(answers);
    setStep('done');
  }

  function goPrev() {
    if (step === 'done') {
      setStep(0);
      return;
    }
    router.push('/onboarding');
  }

  function continueAuth(mode: 'register' | 'login') {
    persist(answers);
    const next = encodeURIComponent('/home');
    router.push(`/${mode}?next=${next}&from=onboarding`);
  }

  if (step === 'done') {
    return (
      <main className="shell ob-page">
        <header className="ob-top">
          <BrandMark wordmark />
          <span className="ob-top__spacer" />
        </header>

        <section className="ob-survey-done">
          <div className="ob-success-mark" aria-hidden>
            <span>✓</span>
            <i />
            <i />
            <i />
            <i />
          </div>
          <h1 className="ob-title">
            서로를 알아가는 일,
            <br />
            이제 자연스럽게 시작해 보세요.
          </h1>
          <div className="ob-body">
            <p>한 사람이 확인하는 구조가 아니라,</p>
            <p>두 사람이 같은 기준으로 함께 알아가는 것입니다.</p>
          </div>
        </section>

        <footer className="ob-footer">
          <button
            className="btn btn-primary ob-cta-btn"
            type="button"
            onClick={() => continueAuth('register')}
          >
            SEORO 시작하기
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => continueAuth('login')}
          >
            이미 계정이 있어요
          </button>
          <button className="btn btn-ghost" type="button" onClick={goPrev}>
            이전
          </button>
        </footer>
      </main>
    );
  }

  if (!question) return null;

  return (
    <main className="shell ob-page">
      <header className="ob-top">
        <BrandMark wordmark />
        <Link className="ob-skip" href="/onboarding">
          카드로
        </Link>
      </header>

      <section className="ob-survey-q">
        <p className="ob-eyebrow">간단한 질문</p>
        <h1 className="ob-title ob-survey-title">{question.title}</h1>
        <p className="ob-hint">{question.hint}</p>
      </section>

      <section className="ob-choices">
        {question.options.map((opt) => {
          const on = answers.q3 === opt.code;
          return (
            <button
              key={opt.code}
              type="button"
              className={on ? 'ob-choice ob-choice-on' : 'ob-choice'}
              onClick={() => selectAnswer(opt.code)}
            >
              <span className="ob-choice-mark" aria-hidden>
                {on ? '✓' : ''}
              </span>
              <span className="ob-choice-label">{opt.label}</span>
            </button>
          );
        })}
      </section>

      <footer className="ob-footer">
        <button
          className="btn btn-primary ob-cta-btn"
          type="button"
          disabled={!canContinue}
          onClick={goNext}
        >
          다음
        </button>
        <button className="btn btn-ghost" type="button" onClick={goPrev}>
          이전
        </button>
      </footer>
    </main>
  );
}
