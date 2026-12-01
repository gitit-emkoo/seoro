import { useEffect, useState } from 'react'
import './App.css'
import { DesktopNotice } from './components/DesktopNotice'
import { EmpathySection } from './components/EmpathySection'
import { FaqAccordion } from './components/FaqAccordion'
import { HowItWorks } from './components/HowItWorks'
import { LoopVideo } from './components/LoopVideo'
import { NotFoundPage } from './components/NotFoundPage'
import { PromiseFlow } from './components/PromiseFlow'
import { Reveal } from './components/Reveal'
import { LegalPage } from './legal/LegalPage'
import {
  privacyIntro,
  privacyMeta,
  privacySections,
  termsMeta,
  termsSections,
} from './legal/content'
import {
  applyDocumentSeo,
  migrateHashRoute,
  routeFromLocation,
  type Route,
} from './routing'
import { SupportPage } from './support/SupportPage'

const images = {
  hero: {
    video: '/images/hero.mp4',
    poster: '/images/seoro_bg.png',
  },
  empathy: {
    video: '/images/empathy.mp4',
    poster: '/images/empathy.png',
  },
  reframe: {
    video: '/images/reframe.mp4',
    poster: '/images/reframe.png',
  },
  difference: {
    video: '/images/difference.mp4',
    poster: '/images/difference.png',
  },
  logo: '/seoro_logo.png',
}

function scrollToHashTarget() {
  const id = window.location.hash.replace(/^#/, '')
  if (!id || id === 'top') {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  requestAnimationFrame(() => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

/** C · Clear Careful + 히어로 seoro_bg */
function App() {
  const [route, setRoute] = useState<Route>(() => {
    if (typeof window === 'undefined') return 'home'
    migrateHashRoute()
    return routeFromLocation()
  })

  useEffect(() => {
    const sync = () => {
      migrateHashRoute()
      const next = routeFromLocation()
      setRoute(next)
      applyDocumentSeo(next)
      if (next !== 'home') {
        window.scrollTo({ top: 0 })
        return
      }
      scrollToHashTarget()
    }
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    sync()
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('popstate', sync)
    }
  }, [])

  useEffect(() => {
    applyDocumentSeo(route)
    if (route !== 'home') {
      window.scrollTo({ top: 0 })
      return
    }
    scrollToHashTarget()
  }, [route])

  function goHome() {
    window.history.pushState(null, '', '/')
    setRoute('home')
    applyDocumentSeo('home')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (route === 'terms') {
    return (
      <>
        <DesktopNotice />
        <LegalPage
          title={termsMeta.title}
          effectiveDate={termsMeta.effectiveDate}
          sections={termsSections}
          logoSrc={images.logo}
          onBack={goHome}
        />
      </>
    )
  }

  if (route === 'privacy') {
    return (
      <>
        <DesktopNotice />
        <LegalPage
          title={privacyMeta.title}
          effectiveDate={privacyMeta.effectiveDate}
          intro={privacyIntro}
          sections={privacySections}
          logoSrc={images.logo}
          onBack={goHome}
        />
      </>
    )
  }

  if (route === 'contact') {
    return (
      <>
        <DesktopNotice />
        <SupportPage logoSrc={images.logo} onBack={goHome} />
      </>
    )
  }

  if (route === 'notfound') {
    return (
      <>
        <DesktopNotice />
        <NotFoundPage logoSrc={images.logo} onHome={goHome} />
      </>
    )
  }

  return (
    <div className="site">
      <DesktopNotice />
      <header className="header">
        <a className="logo" href="#top">
          <img src={images.logo} alt="" width={28} height={28} />
          SEORO
        </a>
        <a className="cta" href="#start">
          우리, 함께 시작하기
        </a>
      </header>

      <main id="top">
        <section className="hero" aria-label="SEORO 소개">
          <div className="hero__media" aria-hidden="true">
            <LoopVideo
              className="hero__video"
              src={images.hero.video}
              poster={images.hero.poster}
              alt=""
            />
          </div>
          <div className="hero__veil" aria-hidden="true" />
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

        <EmpathySection
          videoSrc={images.empathy.video}
          posterSrc={images.empathy.poster}
        />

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
                한 사람의 호기심이 아닌, 서로가 같은 마음으로 공유하는 것.
              </p>
              <p className="emphasis">
                의심이 아니라, 평생 나를 믿고 함께 갈 상대를 위한 배려입니다.
              </p>
            </Reveal>
            <Reveal delay={0.08}>
              <LoopVideo
                className="editorial"
                src={images.reframe.video}
                poster={images.reframe.poster}
                alt="테이블 위에서 손을 맞잡은 두 사람"
              />
            </Reveal>
          </div>
        </section>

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
              <LoopVideo
                className="editorial"
                src={images.difference.video}
                poster={images.difference.poster}
                alt="두 사람이 함께 문서를 들고 있는 손"
              />
            </Reveal>
          </div>
        </section>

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

        <section className="section" id="faq" aria-labelledby="faq-title">
          <div className="section__inner section__inner--narrow">
            <Reveal>
              <p className="eyebrow">FAQ</p>
              <h2 id="faq-title" className="heading heading--wide">
                자주 하는 질문
              </h2>
              <p className="lead">
                서비스 이용 전에 많이 궁금해하시는 내용입니다. 더 궁금한 점은{' '}
                <a className="inline-link" href="/contact">
                  고객문의
                </a>
                로 남겨 주세요.
              </p>
            </Reveal>
            <Reveal delay={0.08}>
              <FaqAccordion />
            </Reveal>
          </div>
        </section>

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
        <div className="footer__shell">
          <div className="footer__nav-band">
            <div className="footer__brand">
              <a className="brand-mark" href="#top">
                <img src={images.logo} alt="" width={22} height={22} />
                SEORO
              </a>
              <p className="footer__tagline">
                서로를 투명하게 확인하는 것에서 시작합니다.
              </p>
            </div>

            <nav className="footer__nav" aria-label="푸터 바로가기">
              <div className="footer__nav-group">
                <p className="footer__nav-label">서비스</p>
                <div className="footer__nav-links">
                  <a href="#top">소개</a>
                  <a href="#start">시작하기</a>
                </div>
              </div>
              <div className="footer__nav-group">
                <p className="footer__nav-label">고객지원</p>
                <div className="footer__nav-links">
                  <a href="#faq">자주 하는 질문</a>
                  <a className="footer__nav-cta" href="/contact">
                    고객문의
                  </a>
                </div>
              </div>
            </nav>
          </div>

          <div className="footer__policy-band">
            <nav className="footer__policy" aria-label="약관">
              <a href="/terms">이용약관</a>
              <span className="footer__dot" aria-hidden>
                ·
              </span>
              <a href="/privacy">개인정보처리방침</a>
              <span className="footer__dot" aria-hidden>
                ·
              </span>
              <a href="mailto:cokwcc@gmail.com">이메일 문의</a>
            </nav>
          </div>

          <div className="footer__biz-band">
            <p className="footer__biz-label">사업자 정보</p>
            <p className="footer__biz-text">
              <span>상호 KWCC(주)</span>
              <span>대표 구은모</span>
              <span>경기도 화성시 동탄대로 646-2, A-907호</span>
              <span>
                이메일{' '}
                <a href="mailto:cokwcc@gmail.com">cokwcc@gmail.com</a>
              </span>
              <span>
                전화 <a href="tel:010-9142-4876">010-9142-4876</a>
              </span>
              <span>사업자등록번호 849-81-02606</span>
              <span>통신판매업 신고번호 제2023-화성동탄-1798호</span>
              <span>
                개인정보보호책임자 구은모 (
                <a href="mailto:cokwcc@gmail.com">cokwcc@gmail.com</a>)
              </span>
            </p>
            <p className="footer__copy">
              © {new Date().getFullYear()} SEORO. All rights reserved.
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default App
