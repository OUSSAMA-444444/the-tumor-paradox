import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { Menu, X } from 'lucide-react'
import { repository, sections } from '../navigation'

const links = [{ path: '/', title: 'Home' }, ...sections]

export function Header() {
  const [expanded, setExpanded] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const location = useLocation()

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => setExpanded(false), [location])

  return (
    <header
      className={scrolled || expanded ? 'site-header solid' : 'site-header'}
      onKeyDown={event => {
        if (event.key === 'Escape' && expanded) {
          setExpanded(false)
          trigger.current?.focus()
        }
      }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false)
      }}
    >
      <Link to="/" className="brand">
        <img src="/brain.svg" alt="" width="50" height="44" />
        The Tumor Paradox
      </Link>
      <button
        ref={trigger}
        type="button"
        className="menu-toggle"
        aria-label={expanded ? 'Close menu' : 'Open menu'}
        aria-controls="primary"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <X /> : <Menu />}
      </button>
      <nav id="primary" aria-label="Main" className={expanded ? 'open' : ''}>
        {links.map(({ path, title }) => (
          <NavLink key={path} to={path} end={path !== '/experiments'}>{title}</NavLink>
        ))}
      </nav>
      <a className="github" href={repository} aria-label="GitHub repository" target="_blank" rel="noopener noreferrer">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 .7a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2.16c-3.21.7-3.89-1.36-3.89-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.71.08-.71 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.74.4-1.25.73-1.54-2.56-.29-5.25-1.28-5.25-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.76 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.77.11 3.06a4.46 4.46 0 0 1 1.19 3.1c0 4.43-2.7 5.4-5.27 5.69.42.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .7Z"/>
        </svg>
      </a>
    </header>
  )
}
