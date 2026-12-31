import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowLeft, ArrowRight, ScanLine } from 'lucide-react'
import { Slice, useInitialExample } from '../components/Slice'
import { localWorkspace } from '../platform'
import mobileNet from '../experiments/mobilenet.json'
import '../styles/lab.css'
import '../styles/models.css'

const ids = ['A1', 'A2', 'B1', 'B2', 'MNV3'] as const
const channels = [16, 32, 64, 128]
const strides = [2, 2, 2, 1]

type Catalog = {
  device: 'cpu' | 'cuda'
  models: { id: string, parameters: number, epoch: number, margin_percent: number | null, pooling: string }[]
}

function CheckpointStatus({ id, total }: { id: string, total: number }) {
  const [catalog, setCatalog] = useState<Catalog | null>()
  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      try {
        const response = await fetch('/api/models', { signal: controller.signal })
        if (!response.ok) throw new Error()
        const body: Catalog = await response.json()
        if (!Array.isArray(body.models) || !['cpu', 'cuda'].includes(body.device)) throw new Error()
        setCatalog(body)
      } catch {
        if (!controller.signal.aborted) setCatalog(null)
      }
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const checkpoint = catalog?.models.find(model => model.id === id)
  const matches = checkpoint && checkpoint.parameters === total &&
    checkpoint.margin_percent === (id[0] === 'B' ? 20 : null) &&
    checkpoint.pooling === (id[1] === '1' ? 'aap' : 'spp')
  return <p className="checkpoint-status" role="status" data-ready={Boolean(matches)}>
    {catalog === undefined ? 'Checking local checkpoints…' :
      matches ? 'Checkpoint verified · Epoch ' + checkpoint.epoch + ' · ' + catalog?.device.toUpperCase() :
        catalog ? 'Checkpoint does not match this diagram' : 'Local inference unavailable'}
  </p>
}

function format(count: number) {
  return count.toLocaleString('en-US')
}

function tensor(...values: number[]) {
  return values.join(' × ')
}

function architecture(height: number, width: number, pyramid: boolean) {
  const descriptor = pyramid ? 640 : 128
  const blocks = channels.map((out, i) => {
    const previous = channels[i - 1] ?? 1
    const stride = strides[i]
    height = Math.ceil(height / stride)
    width = Math.ceil(width / stride)
    return {
      label: 'Block ' + (i + 1),
      title: 'Convolutional block ' + (i + 1),
      shape: tensor(out, height, width),
      params: 9 * (previous * out + out * out) + 4 * out,
      detail: 'Two 3 × 3 convolutions use strides ' + stride + ' and 1, each followed by eight-group normalization and ReLU. ' +
        (i === 3 ? 'This last block preserves the grid and supplies the features used for Grad-CAM.' :
          'The first convolution halves each spatial dimension, rounding up.'),
    }
  })
  return [
    ...blocks,
    {
      label: 'Pooling', title: pyramid ? 'Spatial pyramid pooling' : 'Global average pooling',
      shape: descriptor + ' values', params: 0,
      detail: pyramid ?
        'Each of the 128 maps contributes its global average and four averages from a 2 × 2 grid. Concatenating these levels preserves coarse spatial information.' :
        'Each of the 128 maps becomes one average over its full grid. The classifier receives one value per channel without an explicit position.',
    },
    {
      label: 'Head', title: 'Linear classification head', shape: descriptor + ' → 3', params: descriptor * 3 + 3,
      detail: 'Each class has ' + descriptor + ' learned weights and one bias. The head returns three raw scores called logits. The spatial pyramid adds 1,536 head parameters compared with global pooling.',
    },
    {
      label: 'Softmax', title: 'Three class probabilities', shape: '3 classes', params: 0,
      detail: 'After the model returns its logits, softmax converts them to scores that sum to one, in order of meningioma, glioma and pituitary tumor. These classifiers cannot determine tumor presence. No prediction is being run.',
    },
  ]
}

function mobileNetArchitecture() {
  const headParams = 577 * 3
  return [
    {
      label: 'Preprocess', title: 'Crop and normalize',
      shape: tensor(3, mobileNet.inputSize, mobileNet.inputSize), params: 0,
      detail: 'Window the nonzero intensities at the 1st and 99th percentiles. Center a crop around the mask with a 20% margin on each side, resize to 128 × 128, then repeat the grayscale values across three channels and apply ImageNet normalization.',
    },
    {
      label: 'Frozen encoder', title: 'ImageNet feature blocks',
      shape: tensor(48, 8, 8), params: mobileNet.frozenParameters,
      detail: 'The first nine feature modules kept their ImageNet weights. Inverted residual blocks use depthwise convolutions, with squeeze-and-excitation in selected blocks.',
    },
    {
      label: 'Fine-tuned blocks', title: 'Adapt features to MRI',
      shape: tensor(576, 4, 4), params: mobileNet.model.parameters - mobileNet.frozenParameters - headParams,
      detail: 'After training the new classifier with the backbone frozen, we unfroze the final feature modules and trained them with a lower learning rate than the classifier.',
    },
    {
      label: 'Pooling', title: 'Global average pooling',
      shape: '576 values', params: 0,
      detail: 'Each of the 576 final feature maps is averaged over its 4 × 4 grid. These maps also supply the Grad-CAM view in Experiments.',
    },
    {
      label: 'Head', title: 'Linear classification head',
      shape: '576 → 3', params: headParams,
      detail: 'The new head predicts meningioma, glioma or pituitary tumor. Softmax converts the three logits to scores for this slice.',
    },
  ]
}

// A diagram of map stacks and descriptors, independent of model weights.
function Diagram({ index, pyramid }: { index: number, pyramid: boolean }) {
  if (index <= 5) {
    const depth = index + 1
    const side = 72 - (index - 2) * 8
    return <svg viewBox="0 0 100 100" aria-hidden="true">
      {Array.from({length: depth}, (_, i) => (
        <g key={i} transform={'translate(' + (50 - side / 2 + (i - (depth - 1) / 2) * 7) + ' 50) skewY(-13)'}>
          <rect y={-side*.39} width={side} height={side} rx="2" fill="#092e49" stroke="#4dcdff" />
          {i === depth - 1 && <svg y={-side*.39} width={side} height={side} viewBox="0 0 80 80">
            {Array.from({length: 64}, (_, j) => <rect key={j} x={j%8*10+1} y={Math.floor(j/8)*10+1}
              width="8" height="8" fill="#4defff" opacity={.08 + .8*Math.sin((j%8)**2*.17 + Math.floor(j/8)*.6 + index)**4} />)}
          </svg>}
        </g>
      ))}
    </svg>
  }
  if (index === 6) return <svg viewBox="0 0 100 100" aria-hidden="true">
    <rect x={pyramid ? 11 : 24} y={pyramid ? 18 : 24} width="52" height="52" rx="3" fill="#0a4354" stroke="#3cf8ff" />
    {pyramid && [0,1,2,3].map(i => <rect key={i} x={38 + i%2*26} y={33 + Math.floor(i/2)*26}
      width="25" height="25" rx="2" fill="#066e96" stroke="#74ffff" />)}
  </svg>
  return <svg viewBox="0 0 100 100" aria-hidden="true">
    {[0,1,2].map(i => <g key={i}>
      {index === 7 && Array.from({length: 7}, (_, j) => <g key={j}>
        <path d={'M22 ' + (14 + j*12) + ' L75 ' + (24 + i*26)} stroke="#33baf9" strokeOpacity=".6" />
        <circle cx="22" cy={14+j*12} r="3" fill="#8ceeff" />
      </g>)}
      <circle cx={index === 7 ? 75 : 50} cy={24+i*26} r="8" stroke="#57ffff" fill="#094d63" />
    </g>)}
  </svg>
}

export default function Models() {
  const sample = useInitialExample()
  const [model, setModel] = useState<typeof ids[number]>('A1')
  const [step, setStep] = useState(0)
  const mobile = model === 'MNV3'
  const roi = model.startsWith('B') || mobile
  const pyramid = model.endsWith('2')
  const width = roi ? sample.roi[2] : sample.width
  const height = roi ? sample.roi[3] : sample.height
  const input = {
    label: 'MRI input', title: roi ? 'Expert-guided input' : 'Whole MRI slice',
    shape: tensor(1, sample.height, sample.width), params: 0,
    detail: roi ? 'An expert mask locates the tumor and defines the crop. The network receives only MRI intensities.' :
      'The model sees the full single-channel image, including surrounding anatomy. It requires no tumor mask. Select a tumor ROI model to see how an expert annotation changes the field of view.',
  }
  const stages = mobile ? [input, ...mobileNetArchitecture()] : [
    input, {
      label: 'Preprocess', title: roi ? 'Normalize, then crop' : 'Normalize the slice',
      shape: tensor(1, height, width), params: 0,
      detail: 'Nonzero pixels are standardized using the slice mean and standard deviation over the foreground. Background stays zero. ' +
        (roi ? 'The tumor bounding box expands by 20% per side, rounded up and clipped at the image edges. The crop retains its native resolution.' :
          'The whole slice keeps its native resolution. The input is a single float32 channel.'),
    },
    ...architecture(height, width, pyramid),
  ]
  const active = stages[step]
  const total = stages.reduce((sum, stage) => sum + stage.params, 0)
  return (
    <section className="models" aria-labelledby="models-title">
      <div className="models-heading">
        <h1 id="models-title">Model architecture</h1>
        <Link className="text-link" state={{example: sample.name}} to="/mri-lab"><ScanLine />MRI Lab</Link>
      </div>
      <div className="model-choice" role="group" aria-label="Select model">
        {ids.map(id => <button key={id} type="button" aria-pressed={id === model} onClick={() => { setModel(id); setStep(0) }}>
          <strong>{id}</strong><span>{id === 'MNV3' ? 'MobileNetV3-Small' : id[0] === 'A' ? 'Whole MRI' : 'Tumor ROI'}
            <small>{id === 'MNV3' ? 'Fine-tuned' : id[1] === '1' ? 'Global average' : 'Spatial pyramid'}</small></span>
        </button>)}
      </div>
      <div className="architecture">
        <div className="architecture-title">
          <h2>{mobile ? 'MobileNetV3-Small · Fine-tuned tumor ROI' : `${model} · ${roi ? 'Tumor ROI' : 'Whole MRI'} + ${pyramid ? 'Spatial pyramid pooling' : 'Global average pooling'}`}</h2>
          <span><strong>{format(total)}</strong> parameters</span>
        </div>
        {import.meta.env.DEV && !mobile && <CheckpointStatus id={model} total={total} />}
        <div className="flow" data-mobile={mobile} role="group" aria-label="Architecture stages">
          {stages.map(({label, shape}, i) => (
            <button type="button" key={label} aria-pressed={i === step} onClick={() => setStep(i)}>
              <span className="diagram">{i < 2 ? <Slice sample={sample} mode={roi && i === 1 ? 'roi' : 'original'}
                contour={roi && i === 0} /> : <Diagram index={mobile && i >= 4 ? i + 2 : i} pyramid={pyramid} />}</span>
              <strong>{label}</strong>
              <small>{shape}</small>
            </button>
          ))}
        </div>
        <p className="diagram-note">{sample.image ? sample.name + ' development slice' : 'Atlas illustration with example dimensions'}.
          {' '}Feature maps{mobile ? ' and the example crop are' : ' are'} illustrative. Dimensions follow channels × height × width.</p>
      </div>
      {mobile && !localWorkspace && <Link className="text-link" state={{ model, example: sample.name }} to="/experiments">Try MobileNetV3-Small</Link>}
      <div className="stage-info">
        <div aria-live="polite">
          <div className="stage-count">Stage {step + 1} of {stages.length}</div>
          <h2>{active.title}</h2>
          <p>{active.detail}</p>
        </div>
        <dl>
          <div><dt>Output</dt><dd>{active.shape}</dd></div>
          <div><dt>Stage parameters</dt><dd>{format(active.params)}</dd></div>
        </dl>
        <div className="stage-actions">
          <button type="button" aria-label="Previous stage" disabled={step === 0} onClick={() => setStep(step - 1)}><ArrowLeft /></button>
          <button type="button" aria-label="Next stage" disabled={step === stages.length - 1} onClick={() => setStep(step + 1)}><ArrowRight /></button>
        </div>
      </div>
      {sample.image && <p className="lab-credit">Display examples adapted with contrast windowing and optional cropping from{' '}
        <a href="https://figshare.com/articles/dataset/brain_tumor_dataset/1512427">Jun Cheng, Brain Tumor Dataset</a>
        {' · '}<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>}
    </section>
  )
}
