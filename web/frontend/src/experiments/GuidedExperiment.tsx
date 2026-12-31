import { Link } from 'react-router'
import { percent, title, type Occlusion, type View } from './api'

type Props = {
  compared: boolean
  busy: string
  occlusion: Occlusion | null
  view: View
  onTumor: () => void
  onControl: () => void
}

export function GuidedExperiment({ compared, busy, occlusion, view, onTumor, onControl }: Props) {
  const target = occlusion?.original.predicted_class
  const masked = occlusion && view === 'tumor_occluded'
  const control = occlusion && view === 'matched_control'

  return <section className="exp-guide" aria-labelledby="exp-guide-title">
    <div className="exp-guide-heading">
      <h2 id="exp-guide-title">Guided experiment</h2>
      <Link className="text-link" to="/experiments">Exit guided demo</Link>
    </div>
    {!compared ? <p role="status">{busy ? 'Preparing the example and its predictions…' :
      'Choose the annotated meningioma example and run A1 and B1 to continue.'}</p> :
      control && target ? <div aria-live="polite">
        <h3>3. Compare with the control</h3>
        <p>For {title(target)}, A1 scored {percent(occlusion.original.probabilities[target])} on the original slice,
          {' '}{percent(occlusion.tumor_occluded.probabilities[target])} with the tumor hidden, and
          {' '}{percent(occlusion.matched_control.probabilities[target])} with the control hidden.</p>
        <p>The control hides the same number of pixels elsewhere. This lets you compare the effect of hiding the tumor with the effect of masking tissue elsewhere on this slice.</p>
        <Link className="text-link" to="/results">Explore the full study results</Link>
      </div> : masked ? <div aria-live="polite">
        <h3>2. Hide the tumor</h3>
        <p>Drag the divider to see the area that was hidden. The same model scored the original and masked versions.</p>
        <button type="button" className="action" disabled={!!busy} onClick={onControl}>Show the matched control</button>
      </div> : <div>
        <h3>1. Compare a whole slice and a crop</h3>
        <p>A1 sees the whole MRI. B1 sees an expert-guided crop and uses the same pooling method. Select a result to inspect its input and scores, then hide the tumor to see how A1 responds.</p>
        <button type="button" className="action" disabled={!!busy} onClick={onTumor}>Hide the tumor in this example</button>
      </div>}
  </section>
}
