import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'

const promiseImage = '/images/promise-02-anim.svg'
const promiseAlt = '약속 문서에 서명하는 과정 일러스트'

const stages = [
  {
    id: 'define',
    num: '01',
    title: '약속',
    body: '함께 지키고 싶은 관계의 약속을 서로 이야기하며 정합니다.',
    image: promiseImage,
    alt: promiseAlt,
  },
  {
    id: 'sign',
    num: '02',
    title: '서명',
    body: '정해진 약속에 각자 서명하며, 말로만 끝나지 않는 다짐을 만듭니다.',
    image: promiseImage,
    alt: promiseAlt,
  },
  {
    id: 'record',
    num: '03',
    title: '인증된 기록',
    body: '약속은 SEORO에 기록되어, 관계를 위한 다짐으로 쌓여갑니다.',
    image: promiseImage,
    alt: promiseAlt,
  },
]

export function PromiseFlow() {
  const [active, setActive] = useState(0)
  const reduce = useReducedMotion()
  const stage = stages[active]

  return (
    <div className="promise">
      <div className="promise__tabs" role="tablist" aria-label="약속 기능 과정">
        {stages.map((item, i) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            className={`promise__tab${i === active ? ' is-active' : ''}`}
            aria-selected={i === active}
            onClick={() => setActive(i)}
          >
            {item.title}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.article
          key={stage.id}
          className="promise__item"
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -12 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        >
          <p className="promise__num">{stage.num}</p>
          <div>
            <h3 className="promise__title">{stage.title}</h3>
            <p className="promise__body">{stage.body}</p>
          </div>
          <div className="promise__media">
            <img src={stage.image} alt={stage.alt} loading="lazy" />
          </div>
        </motion.article>
      </AnimatePresence>
    </div>
  )
}
