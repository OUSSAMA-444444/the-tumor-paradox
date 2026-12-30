import { useState } from 'react'
import { Choices, Differences, Interpretation } from './Charts'
import { percent } from './metrics'
import data from './aggregates.json'

const conditions = { original: 'Original', tumor_occluded: 'Tumor hidden', matched_control: 'Control' }
const comparisons = {
  'tumor_occluded - original': 'Tumor − original',
  'matched_control - original': 'Control − original',
  'tumor_occluded - matched_control': 'Tumor − control',
}

export default function Occlusion() {
  const [id, setId] = useState<keyof typeof data.occlusion>('A1')
  const { scores, differences } = data.occlusion[id]
  const changes = differences['tumor_occluded - original']
  const rows = Object.entries(differences).map(([key, diff]) =>
    [comparisons[key as keyof typeof comparisons], diff.interval])
  return <>
    <div className="result-filters">
      <Choices label="Whole-slice model" items={['A1', 'A2']} active={id} onSelect={setId} />
      <p>Whole slice · {id === 'A1' ? 'Global average' : 'Spatial pyramid'} pooling</p>
    </div>
    <div className="result-panel">
      <section>
        <h2>Change in true-class probability</h2>
        <p>Each point shows the first condition minus the second, averaged across patients. Negative values indicate a lower probability for the known class.</p>
        <Differences rows={Object.fromEntries(rows)} extent={.65} digits={3} />
      </section>
      <section>
        <h2>Masking results <em>{id}</em></h2>
        <table className="score-table">
          <thead><tr><th>Input</th><th>True-class probability</th><th>Patient Macro F1</th><th>Slice Macro F1</th></tr></thead>
          <tbody>{Object.entries(scores).map(([key, score]) =>
            <tr key={key}><th scope="row">{conditions[key as keyof typeof conditions]}</th>
              <td>{score.probability.toFixed(3)}%</td><td>{percent(score.patientF1)}</td><td>{percent(score.sliceF1)}</td>
            </tr>)}</tbody>
        </table>
        <p role="status">Hiding the tumor changed <strong>{changes.patients} of 186 patient labels</strong> and <strong>{changes.slices} of 2,445 slice labels</strong> compared with the original.</p>
      </section>
    </div>
    <div className="result-columns">
      <section>
        <h2>What did the control hide?</h2>
        <p>We replaced the tumor pixels with the image foreground mean. For the control, we moved the same mask to the nearest non-tumor foreground region where it fit. This region could include tissue outside the skull.</p>
      </section>
      <Interpretation>For both models, hiding the tumor reduced the average true-class probability slightly less than the control did. Mask edges and nearby anatomy still provide clues. Unchanged patient labels cannot prove the models ignored the tumor.</Interpretation>
    </div>
  </>
}
