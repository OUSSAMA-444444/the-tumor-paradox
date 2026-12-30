import { useState } from 'react'
import { ArrowRight, Layers3, ScanLine } from 'lucide-react'
import { Link } from 'react-router'
import { examples, Slice, useInitialExample } from '../components/Slice'
import type { Mode } from '../components/Slice'
import { Viewer } from '../components/Viewer'
import '../styles/lab.css'

const modes = {
  original: 'Original MRI', mask: 'Expert tumor mask', contour: 'Tumor contour',
  only: 'Tumor only', roi: 'Tumor-centered ROI', hidden: 'Tumor hidden',
}

function Toggle({ label, checked, change }: { label: string, checked: boolean, change: () => void }) {
  return <button type="button" className="switch-row" role="switch" aria-checked={checked} onClick={change}>
    {label}<span />
  </button>
}

export default function MriLab() {
  const [sample, setSample] = useState(useInitialExample())
  const [mode, setMode] = useState<Mode>('contour')
  const [mask, setMask] = useState(false)
  const [contour, setContour] = useState(true)
  const [opacity, setOpacity] = useState(90)
  const real = Boolean(sample.image)
  const views = real ? modes : { ...modes, original: 'Original illustration', mask: 'Simulated mask' }
  const [, , w, h] = sample.roi
  const explanation = {
    original: real ? 'Grayscale intensities use a separate contrast window for each slice.' : 'This cross-section comes from the homepage atlas. The marked region is simulated.',
    mask: 'The filled area marks every pixel inside the ' + (real ? 'expert annotation.' : 'simulated region.'),
    contour: 'The coral line follows the mask boundary so you can inspect the tissue inside and around it.',
    only: 'Pixels outside the mask are removed from view. The tumor stays in its original position.',
    roi: real ? 'B1 and B2 use this rectangular crop. It includes a 20% margin on each side, clipped at the image edges.' : 'This example crop illustrates how an input can retain tissue around a marked region.',
    hidden: real ? 'The mask is filled with the slice’s foreground mean, equivalent to zero after normalization.' : 'A flat gray fill hides the simulated region.',
  }
  function selectMode(next: Mode) {
    setMode(next)
    setMask(next === 'mask')
    setContour(next === 'contour')
    if (opacity === 0) setOpacity(90)
  }
  function toggleLayer(layer: 'mask' | 'contour') {
    const showMask = layer === 'mask' ? !mask : mask
    const showContour = layer === 'contour' ? !contour : contour
    setMask(showMask)
    setContour(showContour)
    if (mode === 'original' || mode === 'mask' || mode === 'contour') {
      setMode(showMask ? 'mask' : showContour ? 'contour' : 'original')
    }
    if (!opacity) setOpacity(90)
  }
  return (
    <section className="lab" aria-labelledby="lab-title">
      <div className="lab-heading">
        <h1 id="lab-title">MRI Lab</h1>
        <span>{real ? 'Development examples' : 'Illustration only · No patient data'}</span>
      </div>
      <div className="workspace">
        <div className="panel source">
          <h2><ScanLine />{real ? 'Select a slice' : 'Atlas demo'}</h2>
          {real ? <>
            <div className="thumbnails">
              {examples.map((item, i) => (
                <button type="button" key={item.name} aria-label={'Example ' + (i + 1) + ', ' + item.name}
                  title={item.name} aria-pressed={item === sample} onClick={() => setSample(item)}>
                  <Slice sample={item} />
                </button>
              ))}
            </div>
            <select aria-label="Tumor category" value={sample.name}
              onChange={event => setSample(examples[event.target.selectedIndex])}>
              {examples.map(item => <option key={item.name}>{item.name}</option>)}
            </select>
          </> : <p>The controls use a simulated tumor on an illustrative cross-section.</p>}
        </div>
        <div className="panel layers">
          <h2><Layers3 />Layers</h2>
          <label className="view-choice">Visualization
            <select value={mode} onChange={event => selectMode(event.target.value as Mode)}>
              {Object.entries(views).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select>
          </label>
          <Toggle label="Tumor mask" checked={mask} change={() => toggleLayer('mask')} />
          <Toggle label="Contour" checked={contour} change={() => toggleLayer('contour')} />
          <label className="opacity">Overlay opacity <output>{opacity}%</output>
            <input aria-label="Overlay opacity" type="range" value={opacity} disabled={!mask && !contour}
              onChange={event => setOpacity(Number(event.target.value))} />
          </label>
        </div>
        <Viewer sample={sample} mode={mode} mask={mask} contour={contour}
          opacity={opacity / 100} caption={views[mode]} />
        <aside className="panel details" aria-live="polite">
          <h2>Slice details</h2>
          <dl>
            <div><dt>{real ? 'Tumor class' : 'Source'}</dt><dd>{sample.name}</dd></div>
            <div><dt>Image</dt><dd>{sample.width} × {sample.height} px</dd></div>
            {real && <div><dt>Mask area</dt><dd>{sample.area?.toLocaleString('en-US')} px</dd></div>}
            <div><dt>ROI</dt><dd>{w} × {h} px</dd></div>
          </dl>
          <h3>{views[mode]}</h3>
          <p>{explanation[mode]}</p>
          <p className="lab-limit">{real ? 'Labels come from the dataset. ' : ''}No model predictions are shown.</p>
          <div className="lab-actions">
            {real && <Link className="action" to="/experiments" state={{example: sample.name}}>Run an experiment <ArrowRight /></Link>}
            <Link className="text-link" to="/models" state={{example: sample.name}}>Explore models <ArrowRight /></Link>
          </div>
        </aside>
      </div>
      <p className="lab-credit">{real ? <>
        <a href="https://figshare.com/articles/dataset/brain_tumor_dataset/1512427">Jun Cheng, Brain Tumor Dataset</a>
        {' · '}<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
        {' · '}Display contrast adjusted per slice. Overlays derived from expert masks.
      </> : <a href="https://github.com/StarKnightt/brain-explorer/blob/master/THIRD_PARTY_NOTICES.md">Adapted from the Brain Explorer atlas</a>}</p>
    </section>
  )
}
