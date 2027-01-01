import { lazy, startTransition, Suspense, useState, ViewTransition } from 'react'
import { ArrowUpRight } from 'lucide-react'
import Classification from '../results/Classification'
import { test as mobileNetTest } from '../experiments/mobilenet.json'
import { percent } from '../results/metrics'
import { report, repository } from '../navigation'
import '../styles/results.css'

const GradCam = lazy(() => import('../results/GradCam'))
const Occlusion = lazy(() => import('../results/Occlusion'))
const analyses = ['Classification', 'Grad-CAM', 'Occlusion'] as const

export default function Results() {
  const [analysis, setAnalysis] = useState<typeof analyses[number]>('Classification')
  const classification = analysis === 'Classification'
  return <div className="research-results">
    <div className="result-header">
      <h1>Research results</h1>
      <div role="group" aria-label="Analysis">
        {analyses.map(name => <button key={name} aria-pressed={analysis === name}
          onClick={() => startTransition(() => setAnalysis(name))}>{name}</button>)}
      </div>
    </div>
    {!classification && <div className="development-scope">
      <strong>Development only</strong>
      <p>All 186 patients (2,445 slices) in this analysis were part of the final models’ training data.</p>
    </div>}
    <Suspense fallback={<p>Loading analysis…</p>}>
      <ViewTransition key={analysis} default="none" enter="analysis-in" exit="analysis-out">
        <div>{classification ? <>
          <Classification />
          <section className="paired-results">
            <h2>MobileNetV3-Small fine-tuning</h2>
            <p>On the compact experiment's test set ({mobileNetTest.patients} patients, {mobileNetTest.slices} slices), the fine-tuned model correctly classified {mobileNetTest.correct} patients using expert crops.</p>
            <table className="score-table">
              <thead><tr><th>Accuracy</th><th>Macro F1</th></tr></thead>
              <tbody><tr><td>{percent(100 * mobileNetTest.accuracy)}</td><td>{percent(100 * mobileNetTest.macroF1)}</td></tr></tbody>
            </table>
            <p>The A1–B2 results above use a different patient split. Comparing the two sets of scores would mix the effects of the model and the test cohort.</p>
            <a className="text-link" href={repository + '/tree/main/fine_tuning'}>Fine-tuning protocol and checkpoint <ArrowUpRight size={17} /></a>
          </section>
        </> : analysis === 'Grad-CAM' ? <GradCam /> : <Occlusion />}</div>
      </ViewTransition>
    </Suspense>
    <div className="result-source">
      <a className="text-link" href={report}>Read the report (PDF) <ArrowUpRight size={17} /></a>
      <a className="text-link" href={repository + (classification ? '#classification-results' : '/blob/main/notebooks/phase_7_attribution_occlusion.ipynb')}>
        {classification ? 'Study design and results' : 'Attribution and occlusion notebook'} <ArrowUpRight size={17} />
      </a>
    </div>
  </div>
}
