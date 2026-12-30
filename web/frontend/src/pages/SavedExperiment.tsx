import { Link } from 'react-router'
import { ArrowRight } from 'lucide-react'
import Occlusion from '../results/Occlusion'
import '../styles/results.css'

export default function SavedExperiment() {
  return <article className="research-results">
    <div className="result-header">
      <h1>What happens when we hide the tumor?</h1>
    </div>
    <div className="development-scope">
      <strong>Recorded experiment · Development data</strong>
      <p>Switch between the two whole-slice models to compare saved results from 186 training patients.</p>
      <Link className="text-link" to="/experiments">Run your own experiment</Link>
    </div>
    <Occlusion />
    <div className="result-source">
      <Link to="/results" className="text-link">Compare all four models <ArrowRight size={18} /></Link>
    </div>
  </article>
}
