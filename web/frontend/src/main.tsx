import { lazy, StrictMode, Suspense, useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './styles/theme.css'
import './styles/layout.css'
import { Header } from './components/Header'
import { sections } from './navigation'

const Home = lazy(() => import('./pages/Home'))
const MriLab = lazy(() => import('./pages/MriLab'))
const Models = lazy(() => import('./pages/Models'))
const Experiments = lazy(() => import('./pages/Experiments'))
const SavedExperiment = lazy(() => import('./pages/SavedExperiment'))
const Results = lazy(() => import('./pages/Results'))
const About = lazy(() => import('./pages/About'))

// Mount only once the route is ready, so deep links can focus the actual chapter.
function Page() {
  const { pathname, key } = useLocation()
  const main = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const current = sections.find(section => section.path === pathname)
    const title = pathname === '/experiments/recorded' ? 'Recorded experiment' : current?.title
    const prefix = pathname === '/' ? '' : (title ?? 'Page not found') + ' · '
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
    <main id="main" ref={main} tabIndex={-1}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/mri-lab" element={<MriLab />} />
        <Route path="/models" element={<Models />} />
        <Route path="/experiments" element={<Experiments />} />
        <Route path="/experiments/recorded" element={<SavedExperiment />} />
        <Route path="/results" element={<Results />} />
        <Route path="/about" element={<About />} />
        <Route path="*" element={<section className="chapter">
          <h1>Page not found</h1><Link className="text-link" to="/">Back home</Link>
        </section>} />
      </Routes>
    </main>
  )
}

function App() {
  const { pathname } = useLocation()
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <Header />
      <Suspense key={pathname} fallback={<p role="status" className="chapter">Loading…</p>}>
        <Page />
      </Suspense>
      <footer>Research prototype — not for clinical diagnosis.</footer>
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>,
)
