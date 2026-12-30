import { useId } from 'react'
import { useLocation } from 'react-router'

export interface Example {
  name: string
  width: number
  height: number
  roi: [number, number, number, number]
  image?: string
  mask: string
  contour: string
  fill: number
  area?: number
}

const outline = 'M190 105 Q194 93 205 93 Q217 93 220 102 Q227 107 227 116 Q227 133 212 135 Q206 138 201 138 Q186 136 186 119 Q186 111 190 105Z'
const demo: Example = {
  name: 'Atlas illustration', width: 320, height: 320,
  mask: outline, contour: outline, fill: 105, roi: [177, 84, 59, 63],
}

// Keep the optional, local-only pixel data out of production bundles.
const local = import.meta.env.DEV
  ? import.meta.glob<Example[]>('../examples.local/slices.json', { eager: true, import: 'default' }) : {}
export const examples = Object.values(local)[0] ?? [demo]

export function useInitialExample() {
  const { state } = useLocation()
  return examples.find(example => example.name === state?.example) ?? examples[0]
}

export type Mode = 'original' | 'mask' | 'contour' | 'only' | 'roi' | 'hidden'

interface Props {
  sample: Example
  mode?: Mode
  mask?: boolean
  contour?: boolean
  opacity?: number
  aligned?: boolean
}

// All layers use native pixel coordinates. Only the SVG viewport scales.
export function Slice({ sample, mode = 'original', mask, contour, opacity = 1, aligned }: Props) {
  const clip = useId()
  const { width, height, roi, image } = sample
  const crop = mode === 'roi'
  const frame = crop && !aligned ? roi : [0, 0, width, height]
  return (
    <svg viewBox={frame.join(' ')} aria-hidden="true" className="slice">
      <defs>
        <clipPath id={clip}>
          {mode === 'only' ? <path d={sample.mask} /> :
            crop ? <rect x={roi[0]} y={roi[1]} width={roi[2]} height={roi[3]} /> :
              <rect width={width} height={height} />}
        </clipPath>
      </defs>
      <g clipPath={'url(#' + clip + ')'}>
        {image ? <image href={image} width={width} height={height} /> : <>
          <image href="/sections.webp" y={-4 * height} width={width} height={7 * height} />
          <path d={sample.mask} fill="#efefef" />
        </>}
        {mode === 'hidden' && <path d={sample.mask} fill={'rgb(' + Array(3).fill(sample.fill).join(' ') + ')'} />}
        {mask && <path d={sample.mask} fill="var(--tumor)" opacity={opacity} />}
        {contour && <path d={sample.contour} stroke="var(--tumor)" strokeWidth={2.5}
          strokeLinejoin="round" opacity={opacity} fill="none" vectorEffect="non-scaling-stroke" />}
      </g>
    </svg>
  )
}
