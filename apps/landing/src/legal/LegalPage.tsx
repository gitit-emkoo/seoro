import type { LegalBlock, LegalSection } from './content'

type LegalPageProps = {
  title: string
  effectiveDate: string
  intro?: LegalBlock[]
  sections: LegalSection[]
  logoSrc: string
  onBack: () => void
}

function Blocks({ blocks }: { blocks: LegalBlock[] }) {
  return (
    <>
      {blocks.map((block, i) => {
        if (block.type === 'p') {
          return (
            <p className="legal__p" key={i}>
              {block.text}
            </p>
          )
        }
        if (block.type === 'h3') {
          return (
            <h3 className="legal__h3" key={i}>
              {block.text}
            </h3>
          )
        }
        if (block.type === 'ul') {
          return (
            <ul className="legal__ul" key={i}>
              {block.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )
        }
        return (
          <p className="legal__meta" key={i}>
            {block.text}
          </p>
        )
      })}
    </>
  )
}

export function LegalPage({
  title,
  effectiveDate,
  intro,
  sections,
  logoSrc,
  onBack,
}: LegalPageProps) {
  return (
    <div className="legal">
      <header className="legal__header">
        <a className="logo" href="#top" onClick={(e) => { e.preventDefault(); onBack() }}>
          <img src={logoSrc} alt="" width={28} height={28} />
          SEORO
        </a>
        <button type="button" className="legal__back" onClick={onBack}>
          ← 랜딩으로
        </button>
      </header>

      <article className="legal__article">
        <h1 className="legal__title">{title}</h1>
        <p className="legal__date">{effectiveDate}</p>
        {intro ? <Blocks blocks={intro} /> : null}
        {sections.map((section) => (
          <section className="legal__section" key={section.title}>
            <h2 className="legal__section-title">{section.title}</h2>
            <Blocks blocks={section.blocks} />
          </section>
        ))}
      </article>
    </div>
  )
}
