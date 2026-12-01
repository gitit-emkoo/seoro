import { motion, useReducedMotion } from 'framer-motion'
import { LoopVideo } from './LoopVideo'
import { Reveal } from './Reveal'

const items = [
  '경제적인 상황',
  '신체적인 사항',
  '살아온 이력',
  '평생을 함께 하는데 중요한 사실들',
]

const ease = [0.22, 1, 0.36, 1] as const

export function EmpathySection({
  videoSrc,
  posterSrc,
}: {
  videoSrc: string
  posterSrc: string
}) {
  const reduce = useReducedMotion()

  return (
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
            함께 살아가기 위해 꼭 필요한 사실도 중요합니다.
          </p>
        </Reveal>

        <motion.ul
          className="list-plain empathy-list"
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.35 }}
          variants={{
            hidden: {},
            show: {
              transition: {
                staggerChildren: reduce ? 0 : 0.14,
                delayChildren: reduce ? 0 : 0.2,
              },
            },
          }}
        >
          {items.map((label) => (
            <motion.li
              key={label}
              variants={{
                hidden: reduce ? { opacity: 1, x: 0 } : { opacity: 0, x: -14 },
                show: {
                  opacity: 1,
                  x: 0,
                  transition: { duration: 0.55, ease },
                },
              }}
            >
              {label}
            </motion.li>
          ))}
        </motion.ul>

        <Reveal delay={0.55}>
          <p className="emphasis">사랑이 모든 것을 자연스럽게 알게 해주지는 않습니다.</p>
        </Reveal>

        <motion.div
          className="empathy-media"
          initial={reduce ? false : { opacity: 0, scale: 1.04, clipPath: 'inset(12% 8% 12% 8%)' }}
          whileInView={{ opacity: 1, scale: 1, clipPath: 'inset(0% 0% 0% 0%)' }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.9, delay: reduce ? 0 : 0.45, ease }}
        >
          <LoopVideo
            className="editorial empathy-image"
            src={videoSrc}
            poster={posterSrc}
            alt="소파에 앉아 서로를 바라보며 웃는 커플"
          />
        </motion.div>
      </div>
    </section>
  )
}
