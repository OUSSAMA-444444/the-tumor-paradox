import { localWorkspace } from '../platform'
import { closeBrowser } from '../experiments/browser'
import { useEffect, useRef, useState } from 'react'
import { Check, FlaskConical, LoaderCircle, Play, ScanLine, UploadCloud, X } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { examples } from '../components/Slice'
import { ExperimentScan } from '../experiments/ExperimentScan'
import { GuidedExperiment } from '../experiments/GuidedExperiment'
import { Scores } from '../experiments/Scores'
import { api, browserExamples, preview, readUpload, title } from '../experiments/api'
import type { Catalog, ExampleInfo, Heatmap, Input, Model, Occlusion, Prediction, Upload, View } from '../experiments/api'
import { guidedExperiment } from '../navigation'
import '../styles/lab.css'
import '../styles/experiments.css'

const demoExample = 'Meningioma'
const demoModels: Model[] = ['A1', 'B1', 'MNV3']

async function predict(source: Input['source'], models: Model[], signal: AbortSignal) {
  return models.length === 1
    ? [await api<Prediction>('predict', signal, { model: models[0], source })]
    : api<Prediction[]>('compare', signal, { models, source })
}

function approvedExamples(info: ExampleInfo[]): Input[] {
  return info.flatMap(entry => {
    const sample = examples.find(item => item.name.toLowerCase() === entry.label)
    if (!sample?.image || !entry.has_mask || sample.width !== entry.width || sample.height !== entry.height) return []
    return [{ ...sample, source: { example: entry.id }, image: sample.image, maskPath: sample.mask }]
  })
}

export default function Experiments() {
  const { state } = useLocation()
  const [query] = useSearchParams()
  const guided = query.get('demo') === '1'
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [inputs, setInputs] = useState<Input[]>([])
  const [input, setInput] = useState<Input | null>(null)
  const [uploadMode, setUploadMode] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [models, setModels] = useState<Model[]>(['A1'])
  const [results, setResults] = useState<Prediction[]>([])
  const [model, setModel] = useState<Model>('A1')
  const [view, setView] = useState<View>('original')
  const [occlusion, setOcclusion] = useState<Occlusion | null>(null)
  const [heat, setHeat] = useState<Heatmap | null>(null)
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState('Connecting')
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [drag, setDrag] = useState(false)
  const request = useRef<AbortController | null>(null)
  const upload = useRef<HTMLInputElement>(null)
  const mask = useRef<HTMLInputElement>(null)
  const workspace = useRef<HTMLDivElement>(null)
  const alert = useRef<HTMLDivElement>(null)
  const current = results.find(r => r.model === model)
  const activeROI = current ? current.roi_xywh : (models.length && models.every(name => name.startsWith('B')) ? input?.roi : null)
  const hasMask = Boolean(input?.roi)
  const enabled = !busy && Boolean(catalog)
  const custom = uploadMode && input && 'image_base64' in input.source ? input.source : null
  const canPredict = Boolean(input && models.length && (!custom || confirmed))
  const comparedDemo = input?.name === demoExample && !uploadMode
    && results.some(result => result.model === 'A1') && results.some(result => result.model === 'B1')

  async function perform(message: string, work: (signal: AbortSignal) => Promise<void>) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(message)
    setError('')
    try {
      await work(controller.signal)
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Request failed. Try again.')
    } finally {
      if (!controller.signal.aborted) setBusy('')
    }
  }

  useEffect(() => {
    perform(localWorkspace ? 'Connecting' : 'Loading examples', async signal => {
      const [config, list] = await Promise.all([
        api<Catalog>('models', signal), localWorkspace ? api<ExampleInfo[]>('examples', signal) : null,
      ])
      if (signal.aborted) return
      setCatalog(config)
      let available: Input[]
      try {
        available = list ? approvedExamples(list) : await browserExamples(config.class_order, signal)
      } catch {
        if (signal.aborted) return
        setUploadMode(true)
        throw Error('Could not load the examples. Choose Examples to retry or upload your own MRI.')
      }
      if (signal.aborted) return
      const selected = available.find(item => item.name === (guided ? demoExample : state?.example)) ?? available[0]
      setInputs(available)
      selectInput(selected ?? null)
      const requested = config.models.find(item => item.id === state?.model)
      if (requested && selected?.roi) setModels([requested.id])
      setUploadMode(!selected)
      if (guided && selected?.roi) {
        const selection = demoModels.filter(id => config.models.some(item => item.id === id))
        setModels(selection)
        setBusy('Running the guided comparison')
        const predictions = await predict(selected.source, selection, signal)
        if (!signal.aborted) showPredictions(predictions)
      }
    })
    return () => { request.current?.abort(); closeBrowser() }
  }, [retry, state, guided])

  useEffect(() => {
    if (error) alert.current?.scrollIntoView({block: 'nearest'})
  }, [error])

  function clearAnalysis() {
    setView('original')
    setOcclusion(null)
    setHeat(null)
    setError('')
  }

  function selectInput(next: Input | null, keepConfirmation = false) {
    setInput(next)
    setResults([])
    clearAnalysis()
    if (!keepConfirmation) setConfirmed(false)
    if (!next?.roi) setModels(prev => prev.filter(id => id.startsWith('A')))
  }

  function selectModel(id: Model) {
    clearAnalysis()
    setResults([])
    setModels(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id])
  }

  function updateFiles(files: FileList | null, isMask = false) {
    if (!files?.length || !enabled) return
    const file = files[0]
    const count = files.length
    if (!isMask) selectInput(null)
    perform('Checking image', async signal => {
      if (count !== 1) throw new Error('Choose one file at a time.')
      const data = await readUpload(file, isMask)
      if (signal.aborted) return
      const source = isMask && custom ? { image_base64: custom.image_base64, mask_base64: data } : { image_base64: data }
      const next = await preview(source, signal)
      if (!signal.aborted) selectInput(next, isMask)
    })
  }

  function removeMask(source: Upload) {
    perform('Removing mask', async signal => {
      const next = await preview({ image_base64: source.image_base64 }, signal)
      if (!signal.aborted) selectInput(next, true)
    })
  }

  function showPredictions(predictions: Prediction[]) {
    clearAnalysis()
    setResults(predictions)
    setModel(predictions[0].model)
    setLabel(predictions[0].predicted_class)
  }

  function run() {
    if (!input || !canPredict || !enabled) return
    perform('Running prediction', async signal => {
      const predictions = await predict(input.source, models, signal)
      if (signal.aborted) return
      showPredictions(predictions)
      if (matchMedia('(max-width: 900px)').matches) workspace.current?.scrollIntoView({ block: 'start' })
    })
  }

  function explain(target: string) {
    if (!input || !current) return
    perform('Mapping ' + title(target), async signal => {
      const map = await api<Heatmap>('gradcam', signal, { model, target, source: input.source })
      if (signal.aborted) return
      setHeat(map)
      setLabel(target)
      setView('gradcam')
    })
  }

  function hide(id = model) {
    const prediction = results.find(result => result.model === id)
    if (!input || !prediction || !enabled) return
    if (occlusion?.original.model === id) { setView('tumor_occluded'); return }
    perform('Comparing masks', async signal => {
      const comparison = await api<Occlusion>('occlusion', signal, { model: id, source: input.source })
      if (signal.aborted) return
      setModel(id)
      if (model !== id) setLabel(prediction.predicted_class)
      setOcclusion(comparison)
      setView('tumor_occluded')
    })
  }

  return (
    <section className="experiments" aria-labelledby="experiments-title">
      <div className="exp-heading">
        <h1 id="experiments-title">Experiments</h1>
        <span data-online={Boolean(catalog)}>{catalog ? (localWorkspace ? 'Local inference · ' + catalog.device.toUpperCase() : 'On device · ONNX') : busy || 'Offline'}</span>
      </div>
      {!guided && <Link className="text-link exp-guide-start" to={guidedExperiment}>Try the guided demo</Link>}
      {error && <div ref={alert} className="exp-error" role="alert">
        <span>{error}</span>
        {!catalog ? <button type="button" onClick={() => setRetry(retry + 1)}>Retry</button> :
          <button type="button" aria-label="Dismiss error" onClick={() => setError('')}><X /></button>}
      </div>}
      <div className="exp-layout">
        <fieldset className="exp-setup" disabled={!enabled}>
          <legend>MRI input</legend>
          <div className="exp-tabs">
            <button type="button" aria-pressed={!uploadMode} disabled={localWorkspace && !inputs.length} onClick={() => {
              if (!inputs.length) { setRetry(value => value + 1); return }
              if (uploadMode) { setUploadMode(false); selectInput(inputs[0]) }
            }}>Examples</button>
            <button type="button" aria-pressed={uploadMode} onClick={() => {
              if (!uploadMode) { setUploadMode(true); selectInput(null) }
            }}>Upload</button>
          </div>
          {!uploadMode ? <div className="exp-samples">
            {inputs.map(item => <button key={item.name} type="button" aria-label={item.name} title={item.name}
              aria-pressed={item === input} onClick={() => selectInput(item)}>
              <img src={item.image} alt="" />
            </button>)}
            {input && <span className="sample-label" aria-live="polite">{input.name} · Expert mask</span>}
          </div> : <div className="exp-upload">
            <input hidden ref={upload} aria-label="MRI file" type="file" accept=".png,.jpeg,.jpg,image/png,image/jpeg"
              onChange={e => { updateFiles(e.target.files); e.target.value = '' }} />
            <input hidden ref={mask} aria-label="Mask file" type="file" accept=".png,image/png"
              onChange={e => { updateFiles(e.target.files, true); e.target.value = '' }} />
            <button type="button" className="drop-zone" data-drag={drag}
              onDragOver={e => { e.preventDefault(); setDrag(true) }}
              onDragLeave={() => setDrag(false)}
              onDrop={e => { e.preventDefault(); setDrag(false); updateFiles(e.dataTransfer.files) }}
              onClick={() => upload.current?.click()}>
              <UploadCloud />{custom ? 'Replace MRI' : 'Drop MRI or browse'}
            </button>
            <p className="experiment-note">Grayscale PNG or JPEG · 9–512 px per side · 1 MiB max. Remove identifiers first.</p>
            {custom && <>
              <p className="experiment-note" id="upload-scope">The file checks screen out incompatible images. You must verify that the image is a brain MRI before running the models.</p>
              <label className="exp-confirm">
                <input type="checkbox" checked={confirmed} aria-describedby="upload-scope" onChange={event => {
                  setConfirmed(event.target.checked)
                  if (!event.target.checked) {
                    setResults([])
                    clearAnalysis()
                  }
                }} />
                This is a de-identified brain MRI slice.
              </label>
              <div className="file-tools">
                <button type="button" onClick={() => mask.current?.click()}>{hasMask ? 'Replace mask' : 'Add expert mask'}</button>
                <button type="button" onClick={() => selectInput(null)}>Remove MRI</button>
              </div>
              {hasMask ? <button className="remove-mask" type="button" onClick={() => removeMask(custom)}>Remove mask</button> :
                <p className="experiment-note">Add an aligned binary PNG mask to use the crop models or run the masking experiment.</p>}
            </>}
          </div>}
          <div className="exp-model-title"><h2>Models</h2>
            <button type="button" disabled={!input} onClick={() => {
              clearAnalysis()
              setResults([])
              setModels(catalog!.models.filter(m => hasMask || m.input_kind === 'whole').map(m => m.id))
            }}>Select all</button>
          </div>
          <div className="exp-model-list">
            {catalog?.models.map(item => <button className="exp-model" type="button" key={item.id}
              disabled={item.input_kind === 'roi' && !hasMask} aria-pressed={models.includes(item.id)} onClick={() => selectModel(item.id)}>
              <strong>{item.id}</strong>
              <span>{item.id === 'MNV3' ? 'MobileNetV3-Small' : item.input_kind === 'whole' ? 'Whole MRI' : 'Tumor ROI'}
                <small>{item.id === 'MNV3' ? 'Fine-tuned · Tumor ROI' : item.pooling === 'aap' ? 'Global average' : 'Spatial pyramid'}</small></span>
              <i>{models.includes(item.id) && <Check />}</i>
            </button>)}
          </div>
          <button type="button" className="action run-model" disabled={!canPredict} onClick={run}>
            {busy ? <><LoaderCircle className="exp-spin" />{busy}…</> :
              <><Play />{models.length > 1 ? 'Compare ' + models.length + ' models' : 'Run Prediction'}</>}
          </button>
          {!models.length && <p className="experiment-note">Choose at least one model.</p>}
        </fieldset>
        <div className="exp-workspace" ref={workspace}>
          {guided && <GuidedExperiment compared={comparedDemo} busy={busy}
            occlusion={occlusion?.original.model === 'A1' ? occlusion : null} view={view}
            onTumor={() => hide('A1')} onControl={() => setView('matched_control')} />}
          <div className="scan-panel">
            {input ? <ExperimentScan key={input.name + model + view} input={input} example={!uploadMode} crop={activeROI ?? null}
              view={view} heat={heat} occlusion={occlusion} /> :
              <div className="exp-empty"><ScanLine /><h2>{uploadMode ? 'Choose an MRI slice' : 'MRI preview'}</h2>
                <p>{uploadMode ? 'Select a de-identified grayscale PNG or JPEG. Add an aligned mask to compare every model or hide the tumor.' : localWorkspace ? 'Connect to the local API to begin.' : 'Choose an example with an expert mask.'}</p>
              </div>}
            {current && <div className="analysis-tools">
              <button type="button" aria-pressed={view === 'original'} disabled={!!busy} onClick={() => setView('original')}>Original</button>
              <button type="button" aria-pressed={view === 'gradcam'} disabled={!!busy} onClick={() => explain(label)}>Grad-CAM</button>
              {model.startsWith('A') && hasMask && <>
                <button type="button" disabled={!!busy} aria-pressed={view === 'tumor_occluded'} onClick={() => hide()}>Hide tumor</button>
                {occlusion && <button type="button" disabled={!!busy} aria-pressed={view === 'matched_control'}
                  onClick={() => setView('matched_control')}>Control</button>}
              </>}
            </div>}
            {busy && <div className="exp-progress" role="status"><LoaderCircle className="exp-spin" /> {busy}…</div>}
          </div>
          <fieldset disabled={!!busy} className="exp-results">
            {current ? <Scores active={current} predictions={results} view={view} occlusion={occlusion} selectedClass={label}
              onClass={next => { if (view === 'gradcam') explain(next); else setLabel(next) }}
              onModel={next => {
                clearAnalysis()
                setModel(next)
                setLabel(results.find(result => result.model === next)!.predicted_class)
              }}
              onView={setView} /> : <div className="exp-question">
              <FlaskConical />
              <h2>What changes when you hide the tumor?</h2>
              <p>Run A1 or A2 on a whole slice. Hide the tumor, then compare the score with a control that hides the same number of pixels elsewhere.</p>
              <p>Choose multiple models to compare their predictions on the same slice.</p>
              {!localWorkspace && <p>Files stay on this device. The first run downloads the runtime and selected models.</p>}
              <Link to="/models" className="text-link">Explore the models</Link>
            </div>}
            {current && custom && <p className="experiment-note">These models always score the same three tumor types. A high score cannot confirm that the image is an MRI or that a tumor is present.</p>}
          </fieldset>
          {current && <p className="exp-context">
            {view === 'gradcam' ? 'Brighter regions contribute more to this Grad-CAM map. Attribution alone cannot establish what caused a prediction.' :
              occlusion && view !== 'original' ? 'Drag the divider to compare the two views. The control covers nonzero pixels outside the tumor, which can include areas outside the skull. Masking can introduce artificial edges.' :
              occlusion ? 'Select Tumor hidden or Control hidden to inspect the corresponding scores and compare the images.' :
              model === 'MNV3' ? 'MobileNetV3-Small uses an expert-guided crop. The highlighted area is resized to 128 × 128 pixels before classification.' :
              current.roi_xywh ? 'This model uses an expert-guided crop with a 20% margin. Use A1 or A2 to test tumor hiding on the whole slice.' :
              hasMask ? 'Choose Hide tumor to compare three runs with the same whole-image model, or select a class and inspect its Grad-CAM map.' :
                'An aligned expert mask is required for tumor hiding. Grad-CAM is available on the full image.'}
          </p>}
        </div>
      </div>
      <div className="exp-foot">
        <Link to="/experiments/recorded">View the recorded masking experiment</Link>
        <p>These models classify three known tumor types. They cannot determine whether a tumor is present.</p>
        {uploadMode ? <p>Converted images may change scores. MATLAB files require the verified dataset loader. Images stay in memory on this device.</p> :
          <p>Examples were used in training. Display contrast is adjusted per slice. <a href="https://figshare.com/articles/dataset/brain_tumor_dataset/1512427">Jun Cheng, Brain Tumor Dataset</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>}
      </div>
    </section>
  )
}
