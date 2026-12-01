import { useState } from 'react'
import { FAQ_ITEMS } from '../support/faq'

export function FaqAccordion({ className = '' }: { className?: string }) {
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  return (
    <div className={`faq${className ? ` ${className}` : ''}`} role="list">
      {FAQ_ITEMS.map((item, index) => {
        const open = openFaq === index
        return (
          <div className={`faq__item${open ? ' is-open' : ''}`} key={item.q} role="listitem">
            <button
              type="button"
              className="faq__q"
              aria-expanded={open}
              onClick={() => setOpenFaq(open ? null : index)}
            >
              <span>{item.q}</span>
              <span className="faq__icon" aria-hidden>
                {open ? '−' : '+'}
              </span>
            </button>
            {open ? <p className="faq__a">{item.a}</p> : null}
          </div>
        )
      })}
    </div>
  )
}
