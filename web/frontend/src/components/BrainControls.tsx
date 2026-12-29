import { useRef, useState, type RefObject } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import gsap from 'gsap'

// Keep the illustrated lesion on the near side of the brain.
const minimum = -58
const maximum = 34
const limit = gsap.utils.clamp(minimum, maximum)

export function BrainControls({ angle, redraw }: { angle: RefObject<number>, redraw: RefObject<() => void> }) {
  const origin = useRef({ x: 0, angle: 0 })
  const slider = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState(() => angle.current)
  function turn(value: number) {
    const next = limit(Math.round(value))
    if (next === angle.current) return
    angle.current = next
    setOffset(angle.current)
    redraw.current()
  }
  return <div className="rotation">
    <div ref={slider} className="drag-area" role="slider" aria-label="Rotate brain illustration" tabIndex={0}
      aria-valuemin={minimum} aria-valuemax={maximum} aria-valuenow={offset}
      aria-valuetext={offset === 0 ? 'Starting view' : Math.abs(offset) + ' degrees ' + (offset > 0 ? 'right' : 'left')}
      onKeyDown={event => {
        if (event.altKey || event.metaKey || event.ctrlKey) return
        switch (event.key) {
          case 'ArrowLeft': case 'ArrowDown': turn(offset - 5); break
          case 'ArrowRight': case 'ArrowUp': turn(offset + 5); break
          case 'Home': turn(minimum); break
          case 'End': turn(maximum); break
          case 'Escape': case 'Enter': turn(0); break
          default: return
        }
        event.preventDefault()
      }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return
        origin.current = { x: event.clientX, angle: angle.current }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
        turn(origin.current.angle + (event.clientX - origin.current.x) * .24)
      }} />
    <div className="angle-controls">
      <button type="button" aria-label="Rotate left" aria-disabled={offset === minimum} onClick={() => turn(offset - 15)}><ChevronLeft /></button>
      {offset === 0 ? <span>Drag to rotate</span> :
        <button type="button" className="reset-angle" onClick={() => {
          turn(0)
          slider.current?.focus({ preventScroll: true })
        }}><RotateCcw />Reset view</button>}
      <button type="button" aria-label="Rotate right" aria-disabled={offset === maximum} onClick={() => turn(offset + 15)}><ChevronRight /></button>
    </div>
  </div>
}
