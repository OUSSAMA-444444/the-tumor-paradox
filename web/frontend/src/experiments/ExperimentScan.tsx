import { useId, useState } from 'react'
import { ChevronsLeftRight } from 'lucide-react'
import { png, title, viewNames } from './api'
import type { Box, Heatmap, Input, Occlusion, View } from './api'

type Props = {
  input: Input
  example: boolean
  crop: Box | null
  view: View
  heat: Heatmap | null
  occlusion: Occlusion | null
}

export function ExperimentScan({ input, example, crop, view, heat, occlusion }: Props) {
  const { image, fill, width, height } = input
  const id = useId()
  const [x, y, w, h] = crop ?? [0, 0, width, height]
  const region = view === 'matched_control' ? occlusion?.control_xywh : input.roi
  // Open through the changed tissue even when it lies far from the center.
  const [split, setSplit] = useState(region ? Math.round((region[0] + region[2] / 2) * 100 / width) : 50)
  const [opacity, setOpacity] = useState(78)
  const [mark, setMark] = useState(true)
  const comparing = view === 'tumor_occluded' || view === 'matched_control'
  const control = view === 'matched_control' && occlusion
  const activation = view === 'gradcam' && heat
  const mask = control ? png(control.control_mask_png_base64) : input.maskImage
  const original = <image href={image} width={width} height={height} />
  return (
    <div className="experiment-scan">
      <div className="scan-heading">
        <span>{crop ? 'Tumor ROI' : 'Whole MRI'} · {w} × {h} px</span>
        {input.roi && <button type="button" aria-pressed={mark} onClick={() => setMark(!mark)}>
          <span />{input.contour ? 'Tumor contour' : 'Tumor mask'}
        </button>}
      </div>
      <div className="scan-field">
        <div className="scan-frame" style={{aspectRatio: w + ' / ' + h, width: 'min(100%, ' + w / h * 100 + 'cqh)'}}>
          <svg viewBox={[x,y,w,h].join(' ')} role="img" aria-label={input.name + ', ' + viewNames[view]}>
            <defs>
              <mask id={id + 'mask'} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
                {mask ? <image href={mask} width={width} height={height} /> : <path d={input.maskPath} fill="white" />}
              </mask>
              <clipPath id={id + 'after'}><rect x={x + w * split/100} y={y} width={w * (1 - split/100)} height={h} /></clipPath>
              <filter id={id + 'heat'} colorInterpolationFilters="sRGB" x="0%" y="0%" width="100%" height="100%">
                <feColorMatrix values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  1 0 0 0 0" />
                <feComponentTransfer>
                  <feFuncR type="table" tableValues="0 0 0.06 0.25 1" />
                  <feFuncG type="table" tableValues="0.15 0.4 0.8 1 1" />
                  <feFuncB type="table" tableValues="0.85 1 1 0.78 0.32" />
                  <feFuncA type="table" tableValues="0 0.42 0.8 1 1" />
                </feComponentTransfer>
              </filter>
            </defs>
            {original}
            {comparing && <g clipPath={'url(#' + id + 'after)'}>
              <rect width={width} height={height} mask={'url(#' + id + 'mask)'} fill={'rgb(' + [fill,fill,fill].join(' ') + ')'} />
            </g>}
            {activation && <image href={png(activation.heatmap_png_base64)} x={x} y={y} width={w} height={h} preserveAspectRatio="none"
              filter={'url(#' + id + 'heat)'} opacity={opacity / 100} />}
            {mark && input.contour && <path d={input.contour} stroke="var(--tumor)" strokeWidth={2}
              vectorEffect="non-scaling-stroke" fill="none" strokeLinejoin="round" />}
            {mark && input.maskImage && <mask id={id + 'upload'}>
              <image href={input.maskImage} width={width} height={height} />
            </mask>}
            {mark && input.maskImage && <rect width={width} height={height} fill="var(--tumor)" opacity=".32" mask={'url(#' + id + 'upload)'} />}
          </svg>
          {comparing && <>
            <div className="wipe-line" style={{ left: split + '%' }}><ChevronsLeftRight /></div>
            <input className="wipe-range" type="range" aria-label="Original and occluded split" value={split}
              onChange={e => setSplit(Number(e.target.value))} />
          </>}
        </div>
      </div>
      {activation ? <div className="heat-legend">
        <span>Grad-CAM · {title(activation.target)}</span><span>Low <i /> High</span>
        <label>Opacity <input type="range" value={opacity} onChange={e => setOpacity(Number(e.target.value))} /></label>
      </div> : comparing ? <div className="wipe-labels"><span>Original</span><span>{viewNames[view]}</span></div> :
          <p className="image-caption">{example && 'Training example · '}{input.name}</p>}
    </div>
  )
}
