import { ArrowDown, ArrowUp } from 'lucide-react'
import type { Model, Occlusion, Prediction, View } from './api'
import { modelName, percent, title, viewNames } from './api'

type Props = {
  predictions: Prediction[]
  active: Prediction
  view: View
  occlusion: Occlusion | null
  selectedClass: string
  onClass: (label: string) => void
  onModel: (model: Model) => void
  onView: (view: View) => void
}

function difference(value: number) {
  const points = Math.abs(value) * 100
  return <span className="score-delta">
    {value > 0 ? <ArrowUp aria-label="Increase" /> : value < 0 ? <ArrowDown aria-label="Decrease" /> : null}
    {points > 0 && points < .01 ? '<0.01' : points.toFixed(2)} pp
  </span>
}

export function Scores({ predictions, active, view, occlusion, selectedClass, onClass, onModel, onView }: Props) {
  const visible = occlusion && (view === 'tumor_occluded' || view === 'matched_control') ? occlusion[view] : active
  const predicted = visible.predicted_class
  const different = predictions.some(p => p.predicted_class !== predictions[0].predicted_class)
  return <>
    {predictions.length > 1 && <div className="model-results">
      <h2>{different ? 'Models disagree' : 'Models agree'}</h2>
      {occlusion && <small>Original inputs</small>}
      {predictions.map(p => <button key={p.model} type="button" title={modelName(p.model)} aria-pressed={p.model === active.model} onClick={() => onModel(p.model)}>
        <b>{p.model}</b><span>{title(p.predicted_class)}</span><span>{percent(p.probabilities[p.predicted_class])}</span>
      </button>)}
    </div>}
    <div className="score-header" aria-live="polite">
      <span>{modelName(active.model)} · {view === 'gradcam' ? 'Original' : viewNames[view]}</span>
      <span>{visible.inference_ms.toFixed(1)} ms</span>
      <h2>{title(predicted)}</h2><strong>{percent(visible.probabilities[predicted])}</strong>
    </div>
    {predicted !== active.predicted_class && <p className="experiment-note">Prediction changed from {title(active.predicted_class)} to {title(predicted)}.</p>}
    <div className="score-bars" role="group" aria-label="Select a class to inspect">
      {Object.entries(visible.probabilities).map(([label, score]) => <button key={label} type="button"
        aria-pressed={label === selectedClass} onClick={() => onClass(label)} title={(score*100).toPrecision(5) + '%'}>
        <span>{title(label)}</span><span>{percent(score)}</span>
        <span className="track"><i style={{ transform: `scaleX(${score})` }}/></span>
      </button>)}
    </div>
    {!occlusion && <p className="experiment-note">Select a score to inspect that class with Grad-CAM or track it across views.</p>}
    {occlusion && <div className="effects">
      <h3>{title(selectedClass)} score</h3>
      {(['original','tumor_occluded','matched_control'] as const).map(key => {
        const score = occlusion[key].probabilities[selectedClass]
        return <button key={key} type="button" aria-pressed={key === view} onClick={() => onView(key)}>
          <span>{viewNames[key]}</span><span>{(score * 100).toFixed(2)}%</span>
          {key === 'original' ? <span>Baseline</span> : difference(score - occlusion.original.probabilities[selectedClass])}
        </button>
      })}
      <p className="experiment-note">Changes are in percentage points (pp). Both masks cover {occlusion.pixels_per_mask.toLocaleString('en-US')} pixels.</p>
    </div>}
    <p className="experiment-note">Scores are uncalibrated and apply to this slice only.</p>
  </>
}
