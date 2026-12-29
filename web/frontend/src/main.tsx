import { lazy, StrictMode, Suspense, useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './styles/theme.css'
import './styles/layout.css'
import { Header } from './components/Header'
import { Home } from './pages/Home'
import { sections } from './navigation'

const MriLab = lazy(() => import('./pages/MriLab'))
const Models = lazy(() => import('./pages/Models'))
const Experiments = lazy(() => import('./pages/Experiments'))
const Results = lazy(() => import('./pages/Results'))
const About = lazy(() => import('./pages/About'))

function App() {
  const { pathname, key } = useLocation()
  const main = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const current = sections.find(section => section.path === pathname)
    const prefix = pathname === '/' ? '' : (current?.title ?? 'Page not found') + ' · '
    document.title = prefix + 'The Tumor Paradox'
    const target = document.getElementById(window.location.hash.slice(1))
    if (target) {
      target.scrollIntoView()
      target.focus({ preventScroll: true })
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' })
      main.current?.focus({ preventScroll: true })
    }
  }, [pathname, key])

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <Header />
      <main id="main" ref={main} tabIndex={-1} key={pathname}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/mri-lab" element={<Suspense fallback={<p className="chapter">Loading MRI Lab…</p>}><MriLab /></Suspense>} />
          <Route path="/models" element={<Suspense fallback={<p className="chapter">Loading models…</p>}><Models /></Suspense>} />
          <Route path="/experiments" element={<Suspense fallback={<p className="chapter">Loading experiments…</p>}><Experiments /></Suspense>} />
          <Route path="/results" element={<Suspense fallback={<p className="chapter">Loading results…</p>}><Results /></Suspense>} />
          <Route path="/about" element={<Suspense fallback={<p className="chapter">Loading about…</p>}><About /></Suspense>} />
          <Route path="*" element={<section className="chapter">
            <h1>Page not found</h1><Link className="text-link" to="/">Back home</Link>
          </section>} />
        </Routes>
      </main>
      <footer>Research prototype — not for clinical diagnosis.</footer>
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>,
)
