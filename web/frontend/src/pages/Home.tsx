import { ArrowRight, ChevronDown } from 'lucide-react'
import { Link } from 'react-router'

export function Home() {
  return (
    <>
      <section className="opening" aria-labelledby="project-title">
        <img className="anatomy" src="/brain.webp" fetchPriority="high"
          width="1536" height="1024" alt="Illustration of a blue brain with a tumor highlighted in coral." />
        <div className="title-block">
          <h1 id="project-title">The Tumor Paradox</h1>
          <p>Can AI Be Right Without Looking at the Tumor?</p>
        </div>
        <a className="explore" href="#study">
          <span><ChevronDown size={25} strokeWidth={1.4} /></span>
          Scroll to explore
        </a>
      </section>
      <section className="chapter" id="study" tabIndex={-1} aria-labelledby="study-title">
        <div className="eyebrow">ENSA Tétouan &nbsp; / &nbsp; Medical AI</div>
        <h2 id="study-title">A correct prediction still leaves a question.</h2>
        <p>Did the model recognize the tumor, use the anatomy around it, or find a shortcut in the image? We compare four classifiers on 3,064 MRI slices from 233 patients.</p>
        <div className="actions">
          <Link className="action" to="/models">Explore models <ArrowRight /></Link>
          <Link className="text-link" to="/results">View results</Link>
        </div>
        <small>The opening illustration is synthetic. It depicts no patient data.</small>
      </section>
    </>
  )
}
