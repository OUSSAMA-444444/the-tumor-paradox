import { useEffect, useRef, useState } from 'react'
import { Columns2, GripVertical, Maximize, Minimize, Minus, Plus, RotateCcw } from 'lucide-react'
import { Slice } from './Slice'
import type { Example, Mode } from './Slice'

interface Props {
  sample: Example
  mode: Mode
  caption: string
  mask: boolean
  contour: boolean
  opacity: number
}

const initial = { zoom: 1, x: 0, y: 0 }

function clamp(value: number, zoom: number) {
  const extent = (zoom - 1) * 50
  return Math.max(-extent, Math.min(extent, value))
}

export function Viewer({ caption, ...layers }: Props) {
  const { mode, sample } = layers
  const container = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number, y: number } | null>(null)
  const [view, setView] = useState(initial)
  const [compare, setCompare] = useState(false)
  const [position, setPosition] = useState<number>()
  const [center, setCenter] = useState(50)
  const split = position ?? center
  const [full, setFull] = useState(false)
  const { zoom, x, y } = view
  const comparing = compare && mode !== 'original'
  const crop = mode === 'roi'
  useEffect(() => {
    if (!comparing) return
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      // Account for the letterboxing around the SVG's native coordinate system.
      const scale = Math.min(width / sample.width, height / sample.height)
      const offset = sample.roi[0] + sample.roi[2] / 2 - sample.width / 2
      if (width) setCenter(Math.round(50 + 100 * offset * scale / width))
    })
    observer.observe(viewport.current!)
    return () => observer.disconnect()
  }, [sample, comparing])
  useEffect(() => {
    setView(initial)
    setPosition(undefined)
  }, [sample, crop, comparing])
  useEffect(() => {
    if (mode === 'original') setCompare(false)
  }, [mode])
  useEffect(() => {
    const node = container.current!
    const onFull = () => setFull(document.fullscreenElement === node)
    document.addEventListener('fullscreenchange', onFull)
    return () => document.removeEventListener('fullscreenchange', onFull)
  }, [])
  useEffect(() => {
    if (!full) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) setFull(false)
    }
    window.addEventListener('keydown', escape)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', escape)
    }
  }, [full])

  async function toggleFullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (full) setFull(false)
    else {
      try { await container.current!.requestFullscreen() }
      catch { setFull(true) } // Embedded browsers can restrict native fullscreen.
    }
  }
  function changeZoom(step: number) {
    const next = Math.min(5, Math.max(1, zoom + step))
    setView({ zoom: next, x: clamp(x, next), y: clamp(y, next) })
  }
  const transform = { transform: 'translate(' + x + '%, ' + y + '%) scale(' + zoom + ')' }
  const arrows: Record<string, number[]> = {
    ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5],
  }
  const fullscreenLabel = full ? 'Exit fullscreen' : 'Fullscreen'
  return (
    <div className="viewer" ref={container} data-full={full}>
      <div className="viewport" ref={viewport} data-zoomed={zoom > 1} tabIndex={0} role="group"
        aria-label={sample.name + ', ' + caption + '. Use plus and minus to zoom, arrow keys to pan.'}
        onKeyDown={event => {
          if (event.ctrlKey || event.metaKey || event.altKey) return
          if (event.key === '+' || event.key === '=') changeZoom(.25)
          if (event.key === '-') changeZoom(-.25)
          if (zoom > 1 && Object.hasOwn(arrows, event.key)) {
            event.preventDefault()
            const [dx, dy] = arrows[event.key]
            setView({ zoom, x: clamp(x + dx, zoom), y: clamp(y + dy, zoom) })
          }
        }}
        onPointerDown={event => {
          if (zoom === 1 || !event.isPrimary || event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { x: event.clientX, y: event.clientY }
        }}
        onPointerMove={event => {
          if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
          const dx = (event.clientX - drag.current.x) / event.currentTarget.clientWidth * 100
          const dy = (event.clientY - drag.current.y) / event.currentTarget.clientHeight * 100
          drag.current = { x: event.clientX, y: event.clientY }
          setView(v => ({ ...v, x: clamp(v.x + dx, v.zoom), y: clamp(v.y + dy, v.zoom) }))
        }}
        onLostPointerCapture={() => { drag.current = null }}>
        <div className="slice-transform" style={transform}><Slice {...layers} aligned={comparing} /></div>
        {comparing && <div className="before" style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}>
          <div className="slice-transform" style={transform}><Slice sample={sample} /></div>
        </div>}
      </div>
      <div className="view-labels">
        {comparing && <span>Original</span>}
        <span>{caption}</span>
      </div>
      {comparing && <>
        <div className="divider" style={{ left: split + '%' }}><GripVertical /></div>
        <input type="range" className="split" aria-label="Comparison position" value={split}
          onChange={event => setPosition(Number(event.target.value))} />
      </>}
      <div className="controls" role="group" aria-label="Viewer controls">
        <button type="button" aria-label="Zoom out" title="Zoom out" disabled={zoom === 1}
          onClick={() => changeZoom(-.25)}><Minus /></button>
        <output aria-label="Zoom">{Math.round(zoom * 100)}%</output>
        <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom === 5}
          onClick={() => changeZoom(.25)}><Plus /></button>
        <button type="button" aria-label="Reset view" title="Reset view" onClick={() => {
          setView(initial)
          setPosition(undefined)
        }}><RotateCcw /></button>
        <button type="button" className="compare" aria-label="Compare with original" title="Compare with original"
          aria-pressed={comparing} disabled={mode === 'original'} onClick={() => setCompare(!compare)}>
          <Columns2 /><span>Compare</span>
        </button>
        <button type="button" aria-label={fullscreenLabel} title={fullscreenLabel}
          onClick={toggleFullscreen}>{full ? <Minimize /> : <Maximize />}</button>
      </div>
      <div className="pan-hint">{zoom > 1 ? 'Drag or use arrow keys to pan' : 'Zoom in to pan'}</div>
    </div>
  )
}
