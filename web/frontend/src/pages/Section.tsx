import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { sections } from '../navigation'

export function Section({ section }: { section: typeof sections[number] }) {
  const next = sections[sections.indexOf(section) + 1]
  return (
    <section className="chapter">
      <div className="eyebrow">{section.title}</div>
      <h1>{section.question}</h1>
      <p>{section.detail}</p>
      <p className="note">{section.scope}</p>
      <div className="actions">
        <Link className="action" to={next?.path ?? '/'}>
          {next?.title ?? 'Back home'} <ArrowRight />
        </Link>
      </div>
    </section>
  )
}
