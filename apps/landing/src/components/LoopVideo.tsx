import { useReducedMotion } from 'framer-motion'
import { useEffect, useRef } from 'react'

type Props = {
  src: string
  poster: string
  alt: string
  className?: string
}

const FADE_SEC = 0.45
const PRIME_LEAD = 0.5

function easeInOut(t: number) {
  return t * t * (3 - 2 * t)
}

function waitSeeked(video: HTMLVideoElement) {
  return new Promise<void>((resolve) => {
    if (Math.abs(video.currentTime) < 0.001 && video.readyState >= 2) {
      resolve()
      return
    }
    const done = () => {
      video.removeEventListener('seeked', done)
      resolve()
    }
    video.addEventListener('seeked', done)
  })
}

/**
 * Ambient loop with dual-video crossfade.
 * Primes the next clip early so the handoff does not freeze on the last frame.
 */
export function LoopVideo({ src, poster, alt, className }: Props) {
  const reduce = useReducedMotion()
  const aRef = useRef<HTMLVideoElement>(null)
  const bRef = useRef<HTMLVideoElement>(null)
  const activeRef = useRef<'a' | 'b'>('a')
  const transitioningRef = useRef(false)
  const primingRef = useRef(false)
  const primedRef = useRef(false)

  useEffect(() => {
    if (reduce) return
    const a = aRef.current
    const b = bRef.current
    if (!a || !b) return

    a.style.opacity = '1'
    b.style.opacity = '0'
    activeRef.current = 'a'
    transitioningRef.current = false
    primingRef.current = false
    primedRef.current = false

    let raf = 0
    let alive = true

    const frontEl = () => (activeRef.current === 'a' ? a : b)
    const backEl = () => (activeRef.current === 'a' ? b : a)

    const safePlay = (video: HTMLVideoElement) => {
      const result = video.play()
      if (result && typeof result.catch === 'function') result.catch(() => {})
    }

    const primeBack = () => {
      if (primingRef.current || primedRef.current || transitioningRef.current) return
      primingRef.current = true
      const bk = backEl()
      bk.pause()
      bk.style.opacity = '0'
      try {
        bk.currentTime = 0
      } catch {
        primingRef.current = false
        return
      }
      void waitSeeked(bk).then(() => {
        if (!alive) return
        // Hold on decoded first frame; play() starts only when fade begins.
        primingRef.current = false
        primedRef.current = true
      })
    }

    const tick = () => {
      if (!alive) return

      const f = frontEl()
      const bk = backEl()
      const duration = f.duration

      if (Number.isFinite(duration) && duration > 0) {
        const fade = Math.min(FADE_SEC, duration / 3)
        const remaining = f.ended ? 0 : Math.max(0, duration - f.currentTime)

        if (!transitioningRef.current && remaining <= fade + PRIME_LEAD) {
          primeBack()
        }

        if (!transitioningRef.current && remaining <= fade) {
          transitioningRef.current = true
          if (!primedRef.current) {
            try {
              bk.currentTime = 0
            } catch {
              /* ignore */
            }
          }
          bk.style.opacity = '0'
          safePlay(bk)
        }

        if (transitioningRef.current) {
          const progress =
            fade <= 0 ? 1 : Math.max(0, Math.min(1, 1 - remaining / fade))
          const eased = easeInOut(progress)
          f.style.opacity = String(1 - eased)
          bk.style.opacity = String(eased)

          if (progress >= 1) {
            f.pause()
            f.style.opacity = '0'
            bk.style.opacity = '1'
            try {
              f.currentTime = 0
            } catch {
              /* ignore */
            }
            activeRef.current = activeRef.current === 'a' ? 'b' : 'a'
            transitioningRef.current = false
            primingRef.current = false
            primedRef.current = false
            safePlay(bk)
          }
        } else if (f.paused && !f.ended) {
          safePlay(f)
        }
      }

      raf = requestAnimationFrame(tick)
    }

    safePlay(a)
    raf = requestAnimationFrame(tick)

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      a.pause()
      b.pause()
    }
  }, [reduce, src])

  if (reduce) {
    return <img className={className} src={poster} alt={alt} loading="lazy" />
  }

  const frameClass = ['loop-video', className].filter(Boolean).join(' ')

  return (
    <div className={frameClass} role="img" aria-label={alt}>
      <img className="loop-video__poster" src={poster} alt="" aria-hidden="true" />
      <video
        ref={aRef}
        className="loop-video__media"
        src={src}
        muted
        playsInline
        preload="auto"
      />
      <video
        ref={bRef}
        className="loop-video__media"
        src={src}
        muted
        playsInline
        preload="auto"
      />
    </div>
  )
}
