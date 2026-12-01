'use client';

import { useEffect, useState } from 'react';

type VerifySplashProps = {
  /** 완료되면 부모에서 오버레이 제거 */
  active: boolean;
};

const STATUS_LINES = [
  '제출 자료를 정리하고 있습니다',
  '내용과 진위를 확인하는 중',
  '요약을 결과에 반영하는 중',
] as const;

/**
 * 2차 일괄 검증 풀스크린 연출 (스플래시형).
 * 1차 업로드 스캔과 구분 — 방패가 스스로 검증하는 느낌.
 */
export function VerifySplash({ active }: VerifySplashProps) {
  const [lineIdx, setLineIdx] = useState(0);

  useEffect(() => {
    if (!active) {
      setLineIdx(0);
      return;
    }
    const id = window.setInterval(() => {
      setLineIdx((i) => (i + 1) % STATUS_LINES.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, [active]);

  if (!active) return null;

  return (
    <div className="verify-splash" role="status" aria-live="polite">
      <div className="verify-splash__inner">
        <h1 className="verify-splash__title">
          제출하신 자료를 검증하고 있습니다.
        </h1>
        <p className="verify-splash__sub">
          진위와 내용을 파악하고 요약해 결과에 반영합니다.
        </p>

        <div className="verify-splash__shield-wrap" aria-hidden>
          <span className="verify-splash__glow" />
          <span className="verify-splash__orbit" />
          <span className="verify-splash__orbit verify-splash__orbit--slow" />
          <span className="verify-splash__ring" />
          <span className="verify-splash__ring verify-splash__ring--delay" />
          <div className="verify-splash__shield-frame">
            <span className="verify-splash__beam" />
            <img
              className="verify-splash__shield"
              src="/seoro-shield.png"
              alt=""
              width={72}
              height={72}
            />
          </div>
        </div>

        <p className="verify-splash__status" key={lineIdx}>
          {STATUS_LINES[lineIdx]}
        </p>
        <div className="verify-splash__track" aria-hidden>
          <span className="verify-splash__bar" />
        </div>
        <p className="verify-splash__time">
          검증에 최대 약 3분 정도 걸릴 수 있습니다.
        </p>
      </div>
    </div>
  );
}
