import { useEffect, useState } from 'react'

const STORAGE_KEY = 'seoro-desktop-notice-dismissed'
const DESKTOP_QUERY = '(min-width: 900px)'

/** Soft notice when the landing is viewed on a wide desktop viewport. */
export function DesktopNotice() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY)

    const sync = () => {
      const dismissed = sessionStorage.getItem(STORAGE_KEY) === '1'
      setOpen(mq.matches && !dismissed)
    }

    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  function dismiss() {
    sessionStorage.setItem(STORAGE_KEY, '1')
    setOpen(false)
  }

  if (!open) return null

  return (
    <div className="desktop-notice" role="dialog" aria-modal="true" aria-labelledby="desktop-notice-title">
      <div className="desktop-notice__backdrop" onClick={dismiss} />
      <div className="desktop-notice__panel">
        <p className="desktop-notice__eyebrow">SEORO</p>
        <h2 id="desktop-notice-title" className="desktop-notice__title">
          이 페이지는 모바일에 최적화되어 있습니다
        </h2>
        <p className="desktop-notice__body">
          가장 좋은 경험은 스마트폰 화면에서 확인하실 수 있습니다. PC에서는 미리보기로
          참고해 주세요.
        </p>
        <button type="button" className="cta desktop-notice__cta" onClick={dismiss}>
          확인했습니다
        </button>
      </div>
    </div>
  )
}
