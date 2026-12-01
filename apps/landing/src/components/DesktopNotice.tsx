import QRCode from 'qrcode'
import { useEffect, useState } from 'react'

const STORAGE_KEY = 'seoro-desktop-notice-dismissed'
const DESKTOP_QUERY = '(min-width: 900px)'
const PROD_LANDING = 'https://seoro.pages.dev/'

function mobileLandingUrl() {
  const origin = window.location.origin
  if (/localhost|127\.0\.0\.1/.test(origin)) return PROD_LANDING
  return `${origin.replace(/\/$/, '')}/`
}

/** Soft notice when the landing is viewed on a wide desktop viewport. */
export function DesktopNotice() {
  const [open, setOpen] = useState(false)
  const [qrSrc, setQrSrc] = useState('')
  const [pageUrl, setPageUrl] = useState(PROD_LANDING)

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

  useEffect(() => {
    if (!open) return
    const url = mobileLandingUrl()
    setPageUrl(url)
    let cancelled = false
    void QRCode.toDataURL(url, {
      width: 196,
      margin: 1,
      color: { dark: '#121826', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    }).then((dataUrl) => {
      if (!cancelled) setQrSrc(dataUrl)
    })
    return () => {
      cancelled = true
    }
  }, [open])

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
          가장 좋은 경험은 스마트폰 화면에서 확인하실 수 있습니다. 아래 QR을 스캔해
          바로 열어보세요.
        </p>
        <div className="desktop-notice__qr">
          {qrSrc ? (
            <img src={qrSrc} alt={`모바일 페이지 QR: ${pageUrl}`} width={168} height={168} />
          ) : (
            <div className="desktop-notice__qr-skel" aria-hidden="true" />
          )}
          <p className="desktop-notice__qr-caption">휴대폰 카메라로 스캔</p>
        </div>
        <button type="button" className="cta desktop-notice__cta" onClick={dismiss}>
          확인했습니다
        </button>
      </div>
    </div>
  )
}
