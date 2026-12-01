import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'

const steps = [
  {
    label: 'STEP 01',
    title: '둘만의 공간 만들기',
    body: '먼저 시작한 사람이 초대 QR 또는 번호를 만듭니다.',
    image: '/images/how-01-anim.svg',
    alt: '둘만의 공간과 초대 QR을 만드는 화면 일러스트',
  },
  {
    label: 'STEP 02',
    title: '상대방과 연결하기',
    body: '상대방이 초대에 참여하면 두 사람만의 공간이 완성됩니다.',
    image: '/images/how-02-anim.svg',
    alt: '상대방과 연결되어 공간이 완성되는 화면 일러스트',
  },
  {
    label: 'STEP 03',
    title: '확인 항목 선택하기',
    body: '각자 원하는 항목을 선택하고 함께 확인할 범위를 합의합니다.',
    image: '/images/how-03-anim.svg',
    alt: '확인 항목을 함께 선택하는 화면 일러스트',
  },
  {
    label: 'STEP 04',
    title: '각자의 자료 제출하기',
    body: '각자 자신의 자료를 제출하고 확인 결과를 살펴봅니다.',
    image: '/images/how-04-anim.svg',
    alt: '자료를 제출하고 결과를 확인하는 화면 일러스트',
  },
  {
    label: 'STEP 05',
    title: '서로 동의하고 결과 확인하기',
    body: '양쪽 모두 공개에 동의하면 서로의 결과를 함께 확인합니다.',
    image: '/images/how-05-anim.svg',
    alt: '서로 동의 후 결과를 확인하는 화면 일러스트',
  },
]

export function HowItWorks() {
  const [index, setIndex] = useState(0)
  const reduce = useReducedMotion()
  const step = steps[index]

  return (
    <div className="steps">
      <div className="steps__frame">
        <AnimatePresence mode="wait">
          <motion.div
            key={step.label}
            className="steps__slide"
            initial={reduce ? false : { opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? undefined : { opacity: 0, x: -24 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="steps__media">
              <img src={step.image} alt={step.alt} loading="lazy" />
            </div>
            <div>
              <p className="steps__label">{step.label}</p>
              <h3 className="steps__title">{step.title}</h3>
              <p className="steps__body">{step.body}</p>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="steps__nav">
        <div className="steps__dots" role="tablist" aria-label="이용 방법 단계">
          {steps.map((item, i) => (
            <button
              key={item.label}
              type="button"
              className={`steps__dot${i === index ? ' is-active' : ''}`}
              aria-label={`${item.label} 보기`}
              aria-selected={i === index}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
        <div className="steps__controls">
          <button
            type="button"
            className="icon-btn"
            aria-label="이전 단계"
            disabled={index === 0}
            onClick={() => setIndex((v) => Math.max(0, v - 1))}
          >
            ←
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="다음 단계"
            disabled={index === steps.length - 1}
            onClick={() => setIndex((v) => Math.min(steps.length - 1, v + 1))}
          >
            →
          </button>
        </div>
      </div>
    </div>
  )
}
