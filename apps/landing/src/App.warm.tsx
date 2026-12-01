import './App.css'
import { HowItWorks } from './components/HowItWorks'
import { PromiseFlow } from './components/PromiseFlow'
import { Reveal } from './components/Reveal'

const images = {
  hero: '/images/hero.png',
  empathy: '/images/empathy.png',
  reframe: '/images/reframe.png',
  difference: '/images/difference.png',
}

function App() {
  return (
    <div className="site">
      <header className="header">
        <a className="logo" href="#top">
          SEORO
        </a>
        <a className="cta" href="#start">
          우리, 함께 시작하기
        </a>
      </header>

      <main id="top">
        {/* 01 HERO */}
        <section className="hero" aria-label="SEORO 소개">
          <div className="hero__media" aria-hidden="true">
            <img
              src={images.hero}
              alt=""
              fetchPriority="high"
            />
            <div className="hero__veil" />
          </div>
          <div className="hero__content">
            <Reveal>
              <p className="hero__brand">SEORO</p>
              <h1 className="hero__title">결혼 결심전, 서로를 위해</h1>
              <p className="hero__sub">
                중요한 사실을 공유하고, 더 깊은 관계를 시작하는 방법.
              </p>
              <div className="hero__actions">
                <a className="cta cta--lg" href="#start">
                  우리, 함께 시작하기
                </a>
              </div>
              <p className="hero__note">사랑하는 것과 평생을 함께할 준비는 다릅니다.</p>
            </Reveal>
          </div>
        </section>

        {/* 02 공감 */}
        <section className="section" aria-labelledby="empathy-title">
          <div className="section__inner">
            <Reveal>
              <p className="eyebrow">Empathy</p>
              <h2 id="empathy-title" className="heading">
                서로에 대해 얼마나 알고 있을까요?
              </h2>
              <p className="lead">
                평생 함께 가야 할 미래! 사랑도 중요하지만
                <br />
                함께 살아가기 위해 꼭 필요한 현실도 중요합니다.
              </p>
              <ul className="list-plain">
                <li>경제적인 상황</li>
                <li>신체적인 사항</li>
                <li>살아온 이력</li>
                <li>평생을 함께 하는데 중요한 사실들</li>
              </ul>
              <p className="emphasis">사랑이 모든 것을 자연스럽게 알게 해주지는 않습니다.</p>
            </Reveal>
            <Reveal delay={0.1}>
              <img
                className="editorial empathy-image"
                src={images.empathy}
                alt="소파에 앉아 서로를 바라보며 웃는 커플"
                loading="lazy"
              />
            </Reveal>
          </div>
        </section>

        {/* 03 문제의식 전환 */}
        <section className="section tone" aria-labelledby="reframe-title">
          <div className="section__inner split">
            <Reveal>
              <p className="eyebrow">Reframe</p>
              <h2 id="reframe-title" className="heading">
                확인하는 것과 의심하는 것은 다릅니다.
              </h2>
              <p className="lead">
                중요할수록 숨김없이 이야기할 수 있는 관계가 더 깊고 단단합니다.
                <br />
                한 사람의 의심이 아닌, 서로가 같은 마음으로 공유하는 것.
              </p>
              <p className="emphasis">
                의심이 아니라, 평생 나를 믿고 함께 갈 상대를 위한 배려입니다.
              </p>
            </Reveal>
            <Reveal delay={0.08}>
              <img
                className="editorial"
                src={images.reframe}
                alt="테이블 위에서 손을 맞잡은 두 사람"
                loading="lazy"
              />
            </Reveal>
          </div>
        </section>

        {/* 04 차별성 */}
        <section className="section" aria-labelledby="diff-title">
          <div className="section__inner split">
            <Reveal>
              <p className="eyebrow">Difference</p>
              <h2 id="diff-title" className="heading heading--wide">
                서로가 같이 확인합니다.
              </h2>
              <ul className="list-plain">
                <li>서로 확인하고 싶은 항목을 함께 선택합니다.</li>
                <li>각자 자신의 자료와 결과를 확인하고, 공개 여부도 스스로 결정합니다.</li>
                <li>양쪽 모두 공개에 동의해야 서로의 결과를 확인할 수 있습니다.</li>
              </ul>
              <p className="heading heading--wide" style={{ marginTop: '1.75rem' }}>
                서로에게 투명해 지는 것
              </p>
              <p className="muted" style={{ marginTop: '0.75rem' }}>
                이것이 SEORO가 생각하는 깊고 단단한 관계로의 시작입니다.
              </p>
            </Reveal>
            <Reveal delay={0.1}>
              <img
                className="editorial"
                src={images.difference}
                alt="두 사람이 함께 문서를 들고 있는 손"
                loading="lazy"
              />
            </Reveal>
          </div>
        </section>

        {/* 05 이용 방법 */}
        <section className="section tone" aria-labelledby="how-title">
          <div className="section__inner">
            <Reveal>
              <p className="eyebrow">How it works</p>
              <h2 id="how-title" className="heading heading--wide">
                진짜 우리가 되는 과정
              </h2>
            </Reveal>
            <Reveal delay={0.08}>
              <HowItWorks />
            </Reveal>
          </div>
        </section>

        {/* 06 개인정보와 동의 */}
        <section className="section" aria-labelledby="privacy-title">
          <div className="section__inner">
            <Reveal>
              <p className="eyebrow">Consent</p>
              <h2 id="privacy-title" className="heading">
                서로의 동의가 먼저입니다.
              </h2>
              <p className="lead">
                확인의 방식보다 중요한 것은, 누가 무엇을 볼 수 있는지를 스스로 정하는 권리입니다.
              </p>
            </Reveal>
            <Reveal delay={0.08}>
              <div className="principles">
                <div>
                  <p className="principle__index">01</p>
                  <h3 className="principle__title">개인별 관리</h3>
                  <p className="principle__body">
                    각자의 자료는 개인별 공간에서 관리합니다.
                  </p>
                </div>
                <div>
                  <p className="principle__index">02</p>
                  <h3 className="principle__title">본인 먼저 확인</h3>
                  <p className="principle__body">
                    자신의 결과를 먼저 확인하고, 상대에게 공개할지는 스스로 결정합니다.
                  </p>
                </div>
                <div>
                  <p className="principle__index">03</p>
                  <h3 className="principle__title">서로가 동의할때만</h3>
                  <p className="principle__body">
                    두 사람 모두 공개에 동의해야 상호 결과를 확인할 수 있습니다.
                  </p>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 07 약속 기능 */}
        <section className="section tone tone--deep" aria-labelledby="promise-title">
          <div className="section__inner">
            <Reveal>
              <p className="eyebrow">Promise</p>
              <h2 id="promise-title" className="heading heading--wide">
                행복한 관계를 위한 약속
              </h2>
              <p className="lead">
                확인은 끝이 아니라 더 깊은 관계로 나아가는 시작입니다. SEORO에서는 관계를
                위한 약속을 정하고 서명하여 기록으로 남길 수 있습니다.
              </p>
            </Reveal>
            <Reveal delay={0.08}>
              <PromiseFlow />
            </Reveal>
          </div>
        </section>

        {/* 08 FINAL CTA */}
        <section className="section final" id="start" aria-labelledby="final-title">
          <Reveal>
            <p className="final__brand">SEORO</p>
            <h2 id="final-title" className="final__title">
              진짜 우리가 되는
              <br />
              깊은 사랑의 시작
            </h2>
            <div className="final__actions">
              <a className="cta cta--lg" href="#start">
                우리, 함께 시작하기
              </a>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="footer">
        <span className="brand-mark">SEORO</span>
        <span>서로를 투명하게 확인하는 것에서 시작합니다.</span>
      </footer>
    </div>
  )
}

export default App
