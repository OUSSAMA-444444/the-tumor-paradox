import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Pause, Play } from 'lucide-react'
import { BrainControls } from './BrainControls'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'

gsap.registerPlugin(ScrollTrigger, useGSAP)
const BrainScene = lazy(() => import('../scenes/BrainScene'))

let webGL: boolean | undefined
function supportsWebGL() {
  if (webGL === undefined) {
    const context = document.createElement('canvas').getContext('webgl2')
    webGL = Boolean(context)
    context?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  return webGL
}

class SceneBoundary extends Component<{ children: ReactNode, onFailure: () => void }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onFailure() }
  render() { return this.state.failed ? null : this.props.children }
}

export function BrainStage() {
  const stage = useRef<HTMLDivElement>(null)
  const progress = useRef(0)
  const angle = useRef(0)
  const redraw = useRef<() => void>(() => {})
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(true)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  const onReady = useCallback(() => setReady(true), [])
  const onFailure = useCallback(() => setFailed(true), [])
  const animate = !failed && !reduced && supportsWebGL()

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => { setReady(false); setReduced(preference.matches) }
    preference.addEventListener('change', update)
    let onscreen = true
    const refresh = () => setVisible(onscreen && !document.hidden)
    const observer = new IntersectionObserver(([entry]) => {
      onscreen = entry.isIntersecting
      refresh()
    })
    observer.observe(stage.current!)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      preference.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', refresh)
      observer.disconnect()
    }
  }, [])

  useGSAP(() => {
    const el = stage.current!
    const parent = el.parentElement!
    const chapters = parent.querySelectorAll<HTMLElement>('.story-step')
    // Measure the actual copy, since narrow screens can make steps taller.
    const offsets = () => Array.from(chapters, chapter => chapter.offsetTop)
    let stops = offsets()
    const playhead = { offset: 0 }
    gsap.to(playhead, {
      offset: () => Math.max(0, parent.offsetHeight - window.innerHeight), ease: 'none',
      onUpdate: update,
      scrollTrigger: {
        trigger: parent, start: 'top top', end: 'bottom bottom',
        invalidateOnRefresh: true, scrub: animate ? .26 : true,
        onRefresh() { stops = offsets(); update() },
      },
    })
    function update() {
      const offset = playhead.offset
      const [first, second, third] = stops
      if (offset < first) progress.current = offset / first * 1.55
      else if (offset < second) progress.current = 1.55 + (offset - first) / (second - first)
      else progress.current = 2.55 + Math.min(1, (offset - second) / (third - second))
      const intro = gsap.utils.clamp(0, 1, 1 - progress.current * 3.2)
      parent.style.setProperty('--intro', String(intro))
      parent.toggleAttribute('data-reading', intro === 0)
      el.toggleAttribute('data-sections', progress.current >= .95)
      el.style.setProperty('--poster-opacity', String(1 - Math.min(1, progress.current * 1.65)))
      el.style.setProperty('--stack-opacity', String(Math.min(1, Math.max(0, (progress.current - .9) * 2))))
      redraw.current()
    }
    update()
  }, { scope: stage, dependencies: [animate], revertOnUpdate: true })

  return (
    <div className="stage" ref={stage} data-live={animate && ready} data-static={!animate}>
      <img className="anatomy" src="/brain.webp" fetchPriority="high"
        width="1536" height="1024" alt="Illustrative brain with a tumor highlighted in coral." />
      <div className="stage-canvas" aria-hidden="true">
        {animate && (
          <SceneBoundary onFailure={onFailure}>
            <Suspense fallback={null}>
              <BrainScene active={visible} paused={paused} redraw={redraw}
                angle={angle} progress={progress} onReady={onReady} onFailure={onFailure} />
            </Suspense>
          </SceneBoundary>
        )}
      </div>
      {animate && ready && <BrainControls angle={angle} redraw={redraw} />}
      <span className="illustration-note">{animate && ready ? '3D illustration' : 'Illustrative anatomy'}</span>
      <div className="slice-caption">Illustrative cross-sections</div>
      {!reduced && !failed && (ready || paused) && (
        <button className="motion" type="button" aria-label={paused ? 'Resume animation' : 'Pause animation'}
          onClick={() => { setPaused(!paused) }}>
          {paused ? <Play size={16}/> : <Pause size={16}/>}
        </button>
      )}
    </div>
  )
}
