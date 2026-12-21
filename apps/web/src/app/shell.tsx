import { ChevronRight, HardDrive, Menu, ShieldCheck } from 'lucide-react'
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, Outlet, useLocation, useNavigate, useMatches, useNavigation } from 'react-router'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { destinationEntries, destinationGroups, destinations, type DestinationId } from './destinations'
import { ThemeToggle } from './theme'
import { GuidedTour, saveTourPreference, shouldOfferTour, TourTrigger } from './guided-tour'

import type { TourEditor } from './tour-editor'

export type RouteMeta = { title: string; destination?: DestinationId; parent?: DestinationId }

export function ScopeBanner({ portable = false }: { portable?: boolean } = {}) {
  return (
    <Alert role="note">
      <ShieldCheck aria-hidden="true" />
      {portable
        ? <p><strong>Developer-side adapter</strong><span>File exchange only. The controller still runs bundled demos only.</span></p>
        : <p><strong>Bundled demo only</strong><span>User-supplied targets are disabled.</span></p>}
    </Alert>
  )
}

function Breadcrumb({ meta }: { meta: RouteMeta }) {
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <ol>
        <li>{meta.destination === 'dashboard' ? 'Console' : <Link to="/">Console</Link>}</li>
        {meta.parent && (
          <li>
            <ChevronRight aria-hidden="true" />
            <Link to={destinations[meta.parent].path}>{destinations[meta.parent].label}</Link>
          </li>
        )}
        <li aria-current="page"><ChevronRight aria-hidden="true" />{meta.title}</li>
      </ol>
    </nav>
  )
}

function Sidebar({ active, onCurrentPageSelected }: { active: DestinationId | undefined; onCurrentPageSelected: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const { pathname } = useLocation()

  function select(path: string) {
    setExpanded(false)
    if (expanded && path === pathname) onCurrentPageSelected()
  }

  function dismiss(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && expanded) {
      event.preventDefault()
      setExpanded(false)
      toggle.current?.focus()
    }
  }

  return (
    <aside className="rail" onKeyDown={dismiss}>
      <div className="rail-top">
        <Link to="/" className="wordmark" translate="no" onClick={() => select('/')}>
          <img src="/faultlab.svg" alt="" width="32" height="32" />
          FaultLab
        </Link>
        <Button
          ref={toggle}
          className="menu-toggle"
          variant="ghost"
          aria-expanded={expanded}
          aria-controls="primary-navigation"
          onClick={() => setExpanded(!expanded)}
        >
          <Menu aria-hidden="true" data-icon="inline-start" /> Menu
        </Button>
      </div>
      <nav id="primary-navigation" className="primary-nav" data-expanded={expanded} aria-label="Primary">
        {destinationGroups.map((group) => (
          <div className="nav-group" key={group}>
            <p>{group}</p>
            <ul>
              {destinationEntries.filter(([, item]) => item.group === group).map(([id, { path, label, icon: Icon }]) => (
                <li key={id}>
                  <Link
                    to={path}
                    aria-current={active === id ? (pathname === path ? 'page' : 'location') : undefined}
                    onClick={() => select(path)}
                  >
                    <Icon aria-hidden="true" />{label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="rail-footer"><HardDrive aria-hidden="true" /> Local workspace</div>
    </aside>
  )
}

export function RouteLoading() {
  return (
    <div className="route-loading" role="status">
      <p>Loading page…</p>
      <Skeleton className="h-8 w-44 max-w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  )
}

export function Shell() {
  const meta = useMatches().at(-1)?.handle as RouteMeta | undefined
  const navigation = useNavigation()
  const location = useLocation()
  const previousPath = useRef(location.pathname)
  const main = useRef<HTMLElement>(null)
  const [tourOpen, setTourOpen] = useState(shouldOfferTour)
  const navigate = useNavigate()
  const editor = useRef<TourEditor>({})
  const tourOrigin = useRef({ key: location.key, trigger: null as HTMLElement | null, editor: false })
  const tourNavigated = useRef(false)
  const restoreTourFocus = useRef(false)
  const returningToEditor = useRef(false)

  function navigateTour(destination: string) {
    const replace = tourNavigated.current
    tourNavigated.current = true
    void navigate(destination, { replace, state: { previewOf: tourOrigin.current.key } })
  }

  const dismissTour = useCallback((outcome: 'finished' | 'skipped', fromHistory = false) => {
    saveTourPreference(outcome)
    restoreTourFocus.current = true
    returningToEditor.current = tourOrigin.current.editor && tourNavigated.current && !fromHistory
    if (returningToEditor.current) void navigate(-1)
    if (!tourNavigated.current) delete editor.current.saved
    setTourOpen(false)
  }, [navigate])
  useLayoutEffect(() => {
    const focusMoved = previousPath.current !== location.pathname
    previousPath.current = location.pathname
    if (tourOpen) return
    if (restoreTourFocus.current) {
      const { key, trigger } = tourOrigin.current
      if (returningToEditor.current && key !== location.key) return
      returningToEditor.current = false
      restoreTourFocus.current = false
      const destination = key === location.key && trigger?.isConnected ? trigger : main.current
      destination?.focus({ preventScroll: true })
    } else if (focusMoved) {
      main.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
  }, [location.pathname, location.key, tourOpen])

  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <Sidebar active={meta?.destination} onCurrentPageSelected={() => main.current?.focus()} />
      <header className="topbar">
        <Breadcrumb meta={meta ?? { title: 'FaultLab' }} />
        <div className="topbar-actions">
          <TourTrigger onClick={() => {
            const capture = editor.current.capture
            if (capture) editor.current.saved = { key: location.key, value: capture() }
            else delete editor.current.saved
            tourOrigin.current = { key: location.key, trigger: document.activeElement as HTMLElement, editor: Boolean(capture) }
            // Reserve one history entry before enabling chapter controls. Even
            // Back from Help or a same-page Quick Tour returns to the editor.
            tourNavigated.current = Boolean(capture)
            if (capture) {
              void Promise.resolve(navigate(location.pathname + location.search + location.hash,
                { state: location.state })).then(() => setTourOpen(true))
            } else setTourOpen(true)
          }} />
          <ThemeToggle />
        </div>
      </header>
      <main id="main-content" className="workspace" ref={main} tabIndex={-1}>
        <div className="workspace-content">
          <ScopeBanner portable={meta?.destination === 'localApplications'} />
          {navigation.state === 'loading' && <p className="route-pending" role="status">Loading page…</p>}
          {/* A preview and its origin may render the same editor/template.
              Never reuse the preview's state on return to the original entry. */}
          <Outlet key={location.state?.previewOf ?? 'workspace'} context={editor.current} />
        </div>
      </main>
      {tourOpen && <GuidedTour onDismiss={dismissTour} onNavigate={navigateTour} />}
    </div>
  )
}
