/**
 * 온보딩 하단 비주얼.
 * 실사/렌더 이미지는 public/onboarding/card-{1..4}.png|webp 로 교체.
 * 파일이 없으면 빈 슬롯만 유지 (임시 CSS 일러스트 제거).
 */

const CARD_IMAGES = [
  '/onboarding/card-1.png',
  '/onboarding/card-2.png',
  '/onboarding/card-3.png',
  '/onboarding/card-4.png',
] as const;

export function OnboardingVisual({ variant }: { variant: 0 | 1 | 2 | 3 }) {
  const src = CARD_IMAGES[variant];

  return (
    <div className={`ob-art ob-art--card-${variant + 1}`} aria-hidden>
      {variant === 1 ? (
        <div className="ob-topic-tags">
          <span>경제적 상황</span>
          <span>과거 이력</span>
          <span>중요한 가치관</span>
        </div>
      ) : null}
      {variant === 2 ? (
        <div className="ob-stat-chip">
          <strong>91,151건</strong>
          <span>2024 국내 이혼</span>
        </div>
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="ob-art__img"
        src={src}
        alt=""
        onError={(e) => {
          e.currentTarget.style.visibility = 'hidden';
        }}
      />
    </div>
  );
}
