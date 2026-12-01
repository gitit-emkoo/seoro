type NotFoundPageProps = {
  logoSrc: string
  onHome: () => void
}

export function NotFoundPage({ logoSrc, onHome }: NotFoundPageProps) {
  return (
    <div className="notfound">
      <header className="legal__header">
        <a
          className="logo"
          href="/"
          onClick={(e) => {
            e.preventDefault()
            onHome()
          }}
        >
          <img src={logoSrc} alt="" width={28} height={28} />
          SEORO
        </a>
      </header>

      <main className="notfound__main">
        <p className="notfound__code">404</p>
        <h1 className="notfound__title">페이지를 찾을 수 없습니다</h1>
        <p className="notfound__body">
          주소가 바뀌었거나, 잘못된 링크일 수 있습니다.
        </p>
        <div className="notfound__actions">
          <a
            className="cta"
            href="/"
            onClick={(e) => {
              e.preventDefault()
              onHome()
            }}
          >
            홈으로 돌아가기
          </a>
          <a className="notfound__secondary" href="/contact">
            고객문의
          </a>
        </div>
      </main>
    </div>
  )
}
