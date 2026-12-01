import { useMemo, useState, type FormEvent } from 'react'

const SUPPORT_EMAIL = 'cokwcc@gmail.com'

type SupportPageProps = {
  logoSrc: string
  onBack: () => void
}

type InquiryDraft = {
  name: string
  email: string
  subject: string
  message: string
}

export function SupportPage({ logoSrc, onBack }: SupportPageProps) {
  const [draft, setDraft] = useState<InquiryDraft>({
    name: '',
    email: '',
    subject: '',
    message: '',
  })
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  const canSubmit = useMemo(() => {
    return (
      draft.name.trim() &&
      draft.email.trim() &&
      draft.subject.trim() &&
      draft.message.trim()
    )
  }, [draft])

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!canSubmit) {
      setError('필수 항목을 모두 입력해 주세요.')
      return
    }
    const body = [
      `이름: ${draft.name.trim()}`,
      `회신 이메일: ${draft.email.trim()}`,
      '',
      draft.message.trim(),
    ].join('\n')
    const mailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
      `[SEORO 문의] ${draft.subject.trim()}`,
    )}&body=${encodeURIComponent(body)}`
    window.location.href = mailto
    setSent(true)
  }

  return (
    <div className="support">
      <header className="legal__header">
        <a
          className="logo"
          href="#top"
          onClick={(e) => {
            e.preventDefault()
            onBack()
          }}
        >
          <img src={logoSrc} alt="" width={28} height={28} />
          SEORO
        </a>
        <button type="button" className="legal__back" onClick={onBack}>
          ← 랜딩으로
        </button>
      </header>

      <div className="support__inner">
        <h1 className="support__title">고객문의</h1>
        <p className="support__lead">
          남겨 주신 내용은 메일로 전달됩니다. 영업일 기준 순차적으로 답변드립니다. 자주
          묻는 내용은{' '}
          <a className="support__inline-link" href="#faq">
            자주 하는 질문
          </a>
          을 먼저 확인해 보세요.
        </p>

        <div className="inquiry" role="region" aria-label="고객문의">
          <div className="inquiry__board">
            {sent ? (
              <div className="inquiry__done">
                <strong>메일 작성 창을 열었습니다.</strong>
                <p>
                  메일을 보내시면 접수가 완료됩니다. 메일 앱이 열리지 않으면{' '}
                  <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
                  으로 직접 보내 주세요.
                </p>
                <button
                  type="button"
                  className="cta"
                  onClick={() => {
                    setSent(false)
                    setDraft({ name: '', email: '', subject: '', message: '' })
                  }}
                >
                  다른 문의 작성
                </button>
              </div>
            ) : (
              <form className="inquiry__form" onSubmit={onSubmit}>
                <label className="inquiry__field">
                  <span>이름</span>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                    required
                    autoComplete="name"
                  />
                </label>
                <label className="inquiry__field">
                  <span>회신 이메일</span>
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                    required
                    autoComplete="email"
                  />
                </label>
                <label className="inquiry__field">
                  <span>제목</span>
                  <input
                    value={draft.subject}
                    onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
                    required
                  />
                </label>
                <label className="inquiry__field">
                  <span>문의 내용</span>
                  <textarea
                    rows={7}
                    value={draft.message}
                    onChange={(e) => setDraft((d) => ({ ...d, message: e.target.value }))}
                    required
                  />
                </label>
                {error ? <p className="inquiry__error">{error}</p> : null}
                <button className="cta cta--lg" type="submit" disabled={!canSubmit}>
                  문의 보내기
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
