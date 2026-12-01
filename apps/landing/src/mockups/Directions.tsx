import { useState, type ReactNode } from 'react'
import './directions.css'

const images = {
  empathy: '/images/empathy.png',
  reframe: '/images/reframe.png',
  difference: '/images/difference.png',
  logo: '/seoro_logo.png',
}

type Dir = 'a' | 'b' | 'c'

const META: Record<
  Dir,
  { name: string; refs: string; blurb: string }
> = {
  a: {
    name: 'A · Document Authority',
    refs: 'Docusign / Ironclad',
    blurb: '흰 문서면 · 잉크 네이비 · 헤어라인 · 실드 마크',
  },
  b: {
    name: 'B · Firm Weight',
    refs: '법무법인 톤 / Droit',
    blurb: '다크 네이비 · 묵직한 고딕 · 실드 히어로',
  },
  c: {
    name: 'C · Clear Careful',
    refs: '로톡 / 1Password / 제공 참조컷',
    blurb: '쿨 그레이 · 커플 실사 · 실드 블루',
  },
}

function Brand() {
  return (
    <a className="mock__brand" href="#top">
      <img src={images.logo} alt="" />
      SEORO
    </a>
  )
}

function Steps() {
  return (
    <div className="mock__timeline" aria-label="이용 방법">
      <div className="mock__step" data-n="1">
        <h3>항목을 함께 고릅니다</h3>
        <p>서로 확인하고 싶은 항목을 함께 선택합니다.</p>
      </div>
      <div className="mock__step" data-n="2">
        <h3>각자 준비하고 먼저 봅니다</h3>
        <p>각자 자신의 자료와 결과를 확인하고, 공개 여부도 스스로 결정합니다.</p>
      </div>
      <div className="mock__step" data-n="3">
        <h3>서로 동의할 때만 열어 봅니다</h3>
        <p>양쪽 모두 공개에 동의해야 서로의 결과를 확인할 수 있습니다.</p>
      </div>
    </div>
  )
}

function Principles() {
  return (
    <div className="mock__principles">
      <div className="mock__principle">
        <strong>01</strong>
        <h3>개인별 관리</h3>
        <p>각자의 자료는 개인별 공간에서 관리합니다.</p>
      </div>
      <div className="mock__principle">
        <strong>02</strong>
        <h3>본인 먼저 확인</h3>
        <p>자신의 결과를 먼저 확인하고, 상대에게 공개할지는 스스로 결정합니다.</p>
      </div>
      <div className="mock__principle">
        <strong>03</strong>
        <h3>서로가 동의할때만</h3>
        <p>두 사람 모두 공개에 동의해야 상호 결과를 확인할 수 있습니다.</p>
      </div>
    </div>
  )
}

function MockBody({
  heroExtra,
  sectionClass = '',
}: {
  heroExtra?: ReactNode
  sectionClass?: string
}) {
  return (
    <>
      <header className="mock__header">
        <Brand />
        <a className="mock__cta" href="#start">
          우리, 함께 시작하기
        </a>
      </header>

      {heroExtra}

      <section className={`mock__section ${sectionClass}`} aria-labelledby="empathy-title">
        <div className="mock__inner mock__split">
          <div>
            <p className="mock__label">Empathy</p>
            <h2 id="empathy-title" className="mock__h2">
              서로에 대해 얼마나 알고 있을까요?
            </h2>
            <p className="mock__lead">
              평생 함께 가야 할 미래! 사랑도 중요하지만
              <br />
              함께 살아가기 위해 꼭 필요한 현실도 중요합니다.
            </p>
            <ul className="mock__list">
              <li>경제적인 상황</li>
              <li>신체적인 사항</li>
              <li>살아온 이력</li>
              <li>평생을 함께 하는데 중요한 사실들</li>
            </ul>
            <p className="mock__emphasis">사랑이 모든 것을 자연스럽게 알게 해주지는 않습니다.</p>
          </div>
          <img
            className="mock__img"
            src={images.empathy}
            alt="소파에 앉아 서로를 바라보며 웃는 커플"
          />
        </div>
      </section>

      <section className={`mock__section ${sectionClass}`} aria-labelledby="reframe-title">
        <div className="mock__inner mock__split">
          <div>
            <p className="mock__label">Reframe</p>
            <h2 id="reframe-title" className="mock__h2">
              확인하는 것과 의심하는 것은 다릅니다.
            </h2>
            <p className="mock__lead">
              중요할수록 숨김없이 이야기할 수 있는 관계가 더 깊고 단단합니다.
              <br />
              한 사람의 호기심이 아닌, 서로가 같은 마음으로 공유하는 것.
            </p>
            <p className="mock__emphasis">
              의심이 아니라, 평생 나를 믿고 함께 갈 상대를 위한 배려입니다.
            </p>
          </div>
          <img
            className="mock__img"
            src={images.reframe}
            alt="테이블 위에서 손을 맞잡은 두 사람"
          />
        </div>
      </section>

      <section className={`mock__section ${sectionClass}`} aria-labelledby="diff-title">
        <div className="mock__inner mock__split">
          <div>
            <p className="mock__label">Difference</p>
            <h2 id="diff-title" className="mock__h2">
              서로가 같이 확인합니다.
            </h2>
            <ul className="mock__list">
              <li>서로 확인하고 싶은 항목을 함께 선택합니다.</li>
              <li>각자 자신의 자료와 결과를 확인하고, 공개 여부도 스스로 결정합니다.</li>
              <li>양쪽 모두 공개에 동의해야 서로의 결과를 확인할 수 있습니다.</li>
            </ul>
            <p className="mock__emphasis" style={{ marginTop: '1.5rem' }}>
              서로에게 투명해 지는 것
            </p>
            <p className="mock__lead" style={{ marginTop: '0.5rem' }}>
              이것이 SEORO가 생각하는 깊고 단단한 관계로의 시작입니다.
            </p>
          </div>
          <img
            className="mock__img"
            src={images.difference}
            alt="두 사람이 함께 문서를 들고 있는 손"
          />
        </div>
      </section>

      <section className={`mock__section ${sectionClass}`} aria-labelledby="how-title">
        <div className="mock__inner">
          <p className="mock__label">How it works</p>
          <h2 id="how-title" className="mock__h2">
            진짜 우리가 되는 과정
          </h2>
          <Steps />
        </div>
      </section>

      <section className={`mock__section ${sectionClass}`} aria-labelledby="privacy-title">
        <div className="mock__inner">
          <p className="mock__label">Consent</p>
          <h2 id="privacy-title" className="mock__h2">
            서로의 동의가 먼저입니다.
          </h2>
          <p className="mock__lead">
            확인의 방식보다 중요한 것은, 누가 무엇을 볼 수 있는지를 스스로 정하는 권리입니다.
          </p>
          <Principles />
        </div>
      </section>

      <section className={`mock__section ${sectionClass}`} aria-labelledby="promise-title">
        <div className="mock__inner">
          <p className="mock__label">Promise</p>
          <h2 id="promise-title" className="mock__h2">
            행복한 관계를 위한 약속
          </h2>
          <p className="mock__lead">
            확인은 끝이 아니라 더 깊은 관계로 나아가는 시작입니다. SEORO에서는 관계를 위한
            약속을 정하고 서명하여 기록으로 남길 수 있습니다.
          </p>
        </div>
      </section>

      <section className="mock__section mock__final" id="start" aria-labelledby="final-title">
        <div className="mock__inner">
          <p className="mock__label">SEORO</p>
          <h2 id="final-title" className="mock__h2">
            진짜 우리가 되는
            <br />
            깊은 사랑의 시작
          </h2>
          <div style={{ marginTop: 24 }}>
            <a className="mock__cta mock__cta--lg" href="#start">
              우리, 함께 시작하기
            </a>
          </div>
        </div>
      </section>

      <footer className="mock__footer">
        <span>SEORO</span>
        <span>서로를 투명하게 확인하는 것에서 시작합니다.</span>
      </footer>
    </>
  )
}

function DirectionA() {
  return (
    <div className="mock dir-a" id="top">
      <MockBody
        sectionClass="mock__tone"
        heroExtra={
          <section className="mock__hero" aria-label="SEORO 소개">
            <div>
              <p className="mock__label">SEORO</p>
              <h1 className="mock__h1">결혼 결심전, 서로를 위해</h1>
              <p className="mock__lead">
                중요한 사실을 공유하고, 더 깊은 관계를 시작하는 방법.
              </p>
              <div style={{ marginTop: 24, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <a className="mock__cta mock__cta--lg" href="#start">
                  우리, 함께 시작하기
                </a>
              </div>
              <p className="mock__lead" style={{ marginTop: 16, fontSize: '0.95rem' }}>
                사랑하는 것과 평생을 함께할 준비는 다릅니다.
              </p>
            </div>
            <div className="mock__doc" aria-hidden>
              <p className="mock__doc-meta">Mutual verification · Record</p>
              <p style={{ margin: 0, fontWeight: 700, fontSize: '1.15rem' }}>
                서로의 동의 아래 확인되는 기록
              </p>
              <p className="mock__lead" style={{ marginTop: 12 }}>
                항목 선택 → 본인 확인 → 상호 동의 → 결과 공유
              </p>
              <img
                src={images.logo}
                alt=""
                style={{ width: 56, marginTop: 28, opacity: 0.95 }}
              />
            </div>
          </section>
        }
      />
    </div>
  )
}

function DirectionB() {
  return (
    <div className="mock dir-b" id="top">
      <MockBody
        heroExtra={
          <section className="mock__hero" aria-label="SEORO 소개">
            <div className="mock__hero-bg" aria-hidden />
            <div className="mock__hero-content">
              <p className="mock__label">SEORO</p>
              <h1 className="mock__h1">결혼 결심전, 서로를 위해</h1>
              <p className="mock__lead">
                중요한 사실을 공유하고, 더 깊은 관계를 시작하는 방법.
              </p>
              <div style={{ marginTop: 24 }}>
                <a className="mock__cta mock__cta--lg" href="#start">
                  우리, 함께 시작하기
                </a>
              </div>
              <p className="mock__lead" style={{ marginTop: 16, fontSize: '0.95rem' }}>
                사랑하는 것과 평생을 함께할 준비는 다릅니다.
              </p>
            </div>
          </section>
        }
      />
    </div>
  )
}

function DirectionC() {
  return (
    <div className="mock dir-c" id="top">
      <MockBody
        sectionClass="mock__panel"
        heroExtra={
          <section className="mock__hero" aria-label="SEORO 소개">
            <div className="mock__hero-bg" aria-hidden />
            <div className="mock__hero-content">
              <p className="mock__label">SEORO</p>
              <h1 className="mock__h1">결혼 결심전, 서로를 위해</h1>
              <p className="mock__lead">
                중요한 사실을 공유하고, 더 깊은 관계를 시작하는 방법.
              </p>
              <div style={{ marginTop: 24 }}>
                <a className="mock__cta mock__cta--lg" href="#start">
                  우리, 함께 시작하기
                </a>
              </div>
              <p className="mock__lead" style={{ marginTop: 16, fontSize: '0.95rem' }}>
                사랑하는 것과 평생을 함께할 준비는 다릅니다.
              </p>
            </div>
          </section>
        }
      />
    </div>
  )
}

/** 선택용 3모형. 최종 랜딩 교체 금지 — 사용자가 고를 때까지. */
export function Directions() {
  const [dir, setDir] = useState<Dir>('a')

  return (
    <div className="chooser">
      <div className="chooser__bar">
        <div>
          <h1>SEORO 랜딩 방향 — 하나 골라 주세요</h1>
          <p>
            텍스트는 현행 유지 · 최종 구현은 선택 후 · AI-룩 금지 적용 · 근거는 DESIGN.md
          </p>
        </div>
        <div className="chooser__tabs" role="tablist">
          {(Object.keys(META) as Dir[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={dir === key}
              className={dir === key ? 'chooser__tab is-on' : 'chooser__tab'}
              onClick={() => {
                setDir(key)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
            >
              {META[key].name}
            </button>
          ))}
        </div>
      </div>
      <p
        style={{
          margin: 0,
          padding: '10px 20px',
          fontSize: '0.82rem',
          color: 'rgba(244,246,249,0.7)',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        지금 보는 모형: <strong style={{ color: '#fff' }}>{META[dir].name}</strong>
        {' · '}참조 {META[dir].refs}
        {' · '}
        {META[dir].blurb}
      </p>
      <div className="chooser__stage">
        {dir === 'a' ? <DirectionA /> : null}
        {dir === 'b' ? <DirectionB /> : null}
        {dir === 'c' ? <DirectionC /> : null}
      </div>
    </div>
  )
}
