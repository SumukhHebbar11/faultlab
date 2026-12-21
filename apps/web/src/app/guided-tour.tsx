import { Compass } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useLocation } from 'react-router'
import { detailedChapters } from './detailed-chapters'
import { Button } from '@/components/ui/button'

const preferenceKey = 'faultlab.tour.v1'
const demoDraft = '/scenarios/new?template=catalogue-503'
const local = '/local-applications'

const paths = {
  demo: [
    ['/demo', 'tour-demo-picker', 'Select an application', 'Choose a bundled example. Each has a broken and fixed version. Load a template to start with an editable scenario.'],
    [demoDraft, 'fault-title', 'Configure a failure', 'A fault is the failure you simulate. This template sends a 503 “service unavailable” response when the demo calls its catalogue endpoint.'],
    [demoDraft, 'steps', 'Define expectations', 'An action does something, like clicking a button. An assertion checks what appears afterward, such as a recovery message.'],
    [demoDraft, 'tour-run-controls', 'Execute the scenario', 'Run scenario saves an exact copy of the test (a revision) and opens the live monitor. Start with Broken. This tour never runs it for you.'],
    ['/evidence', 'evidence-runs', 'Inspect the results', 'Open a completed run to see the confirmed fault and the first failed check. The verdict is the overall result; missing fault proof cannot pass.'],
    ['/compare', 'compare-select', 'Verify the fix', 'No results yet? After Finish, open Demo Playground → Product catalogue → Load HTTP 503 template. Run Broken, inspect the failed feedback check, then replay its unchanged revision on Fixed. Choose Compare with source run and check for a completed 503 on both sides.'],
  ],
  local: [
    [local, 'portable-start', 'Prepare your local application', 'Use a preview build you trust and synthetic test data. Your test script registers the built files and one fault-eligible GET and any supporting GETs. There is no URL to enter.'],
    [local, 'portable-author', 'Configure a failure', 'Use the exact GET path your preview calls, such as /api/stock. Pick the HTTP error the adapter should return instead of a normal response.'],
    [local, 'portable-steps', 'Define expectations', 'List what to click or fill and what the screen should show. Export scenario JSON to keep an exact copy of the test.'],
    [local, 'portable-execute', 'Run from your terminal', 'Open the adapter instructions to try the stock example or wire in your own trusted preview. Your script runs the test; the console only exchanges files.'],
    [local, 'portable-import', 'Inspect imported results', 'Import the JSON your script produced. FaultLab checks that it matches the scenario, not who made it. It stays separate from controller run history.'],
    [local, 'portable-revision', 'Check the fix against the same test', 'Rebuild your preview with the fix, rerun the same scenario JSON, then import the Fixed result beside Broken. Look for confirmed faults and a reported failure turning into a pass.'],
  ],
} as const

export function shouldOfferTour() {
  try {
    return !['finished', 'skipped'].includes(localStorage.getItem(preferenceKey) ?? '')
  } catch {
    return true
  }
}

export function saveTourPreference(outcome: 'finished' | 'skipped') {
  try {
    localStorage.setItem(preferenceKey, outcome)
  } catch {
    // The tour stays closed for this visit even if preferences cannot be saved.
  }
}

export function TourTrigger({ onClick }: { onClick: () => void }) {
  return <Button className="tour-trigger" variant="ghost" onClick={onClick} aria-label="Help">
    <Compass aria-hidden="true" /><span className="theme-label">Help</span>
  </Button>
}

export function GuidedTour({ onDismiss, onNavigate }: {
  onDismiss: (outcome: 'finished' | 'skipped', fromHistory?: boolean) => void
  onNavigate: (destination: string) => void
}) {
  const [mode, setMode] = useState<'quick' | 'detailed'>()
  const [path, setPath] = useState<keyof typeof paths>('demo')
  const [index, setIndex] = useState(-1)
  const { pathname, search } = useLocation()
  const dialog = useRef<HTMLDialogElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const spotlight = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const steps = mode === 'detailed' ? detailedChapters : paths[path]
  const step = steps[index]
  const route = pathname + search
  const targetId = step?.[0] === route ? step[1] : undefined

  useLayoutEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    return () => modal.close()
  }, [])

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [mode, index, route])

  useLayoutEffect(() => {
    const panel = card.current!
    const light = spotlight.current!
    const anchor = targetId ? document.getElementById(targetId) : null
    const element = anchor?.matches('h2') ? anchor.closest('section') ?? anchor : anchor
    light.hidden = true
    panel.removeAttribute('style')
    if (!element) return
    function position() {
      if (!element) return
      const rect = element.getBoundingClientRect()
      const viewport = document.documentElement
      const gap = 14
      const top = Math.max(rect.top - 7, 0)
      const left = Math.max(rect.left - 7, 0)
      const bottom = Math.min(rect.bottom + 7, top + 210, viewport.clientHeight)
      const right = Math.min(rect.right + 7, viewport.clientWidth)
      light.hidden = bottom <= top || right <= left
      Object.assign(light.style, { top: `${top}px`, left: `${left}px`, width: `${right - left}px`, height: `${bottom - top}px` })
      const { offsetWidth: width, offsetHeight: height } = panel
      const maxLeft = viewport.clientWidth - width - gap
      const maxTop = viewport.clientHeight - height - gap
      const beside = viewport.clientWidth >= 800 && right + gap <= maxLeft
      const x = beside ? right + gap : Math.min(left, maxLeft)
      let y = beside ? top : bottom + gap
      if (y > maxTop && top - height - gap >= gap) y = top - height - gap
      Object.assign(panel.style, { left: `${Math.max(gap, x)}px`, top: `${Math.max(gap, Math.min(y, maxTop))}px`, transform: 'none' })
    }

    function reveal() {
      element?.scrollIntoView({ block: 'start', behavior: 'instant' })
      position()
    }

    reveal()
    const observer = new ResizeObserver(position)
    observer.observe(panel)
    observer.observe(document.getElementById('main-content')!)
    window.addEventListener('resize', reveal)
    window.addEventListener('scroll', position)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', reveal)
      window.removeEventListener('scroll', position)
    }
  }, [targetId])

  useLayoutEffect(() => {
    const leave = () => onDismiss('skipped', true)
    window.addEventListener('popstate', leave)
    return () => window.removeEventListener('popstate', leave)
  }, [onDismiss])

  function go(next: number) {
    setIndex(next)
    const destination = steps[next]?.[0]
    if (destination && destination !== route) onNavigate(destination)
  }

  function forward() {
    if (index === steps.length - 1) onDismiss('finished')
    else go(index + 1)
  }

  function keyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Tab') {
      const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:checked, select')
      const edge = event.shiftKey ? controls[0] : controls[controls.length - 1]
      if (event.target === edge || (event.shiftKey && event.target === heading.current)) {
        event.preventDefault()
        const next = event.shiftKey ? controls[controls.length - 1] : controls[0]
        next?.focus()
      }
      return
    }
    if (!step || event.target instanceof HTMLSelectElement || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'ArrowRight' && index < steps.length - 1) {
      event.preventDefault()
      forward()
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault()
      go(index - 1)
    }
  }

  function startDetailed() {
    setMode('detailed')
    setIndex(0)
    if (route !== detailedChapters[0][0]) onNavigate(detailedChapters[0][0])
  }

  return <dialog ref={dialog} className="tour-dialog" aria-labelledby="tour-heading" aria-describedby="tour-copy"
    onKeyDown={keyDown} onCancel={event => { event.preventDefault(); onDismiss('skipped') }}>
    <div ref={spotlight} className="tour-spotlight" data-target={targetId} hidden aria-hidden="true" />
    <div className="tour-card" ref={card}>
      {step && <div className="tour-progress">
        <span>{mode === 'detailed' ? 'Chapter' : 'Step'} {index + 1} of {steps.length}</span>
        <progress aria-label="Tour progress" value={index + 1} max={steps.length} />
      </div>}
      <h2 id="tour-heading" ref={heading} tabIndex={-1}>{step?.[2] ?? (mode === 'quick' ? 'Quick Tour' : 'Welcome to FaultLab')}</h2>
      <p id="tour-copy">{step?.[3] ?? 'See how your interface responds when a request fails. Choose how to get started.'}</p>
      {!step && mode === 'quick' && <fieldset className="tour-paths">
        <legend className="sr-only">Choose a tour path</legend>
        <label><input type="radio" name="tour-path" checked={path === 'demo'} onChange={() => setPath('demo')} />
          <span><strong>Learn with a bundled demo</strong><small>Use a built-in React example. No setup needed.</small></span></label>
        <label><input type="radio" name="tour-path" checked={path === 'local'} onChange={() => setPath('local')} />
          <span><strong>Test your own trusted local application</strong><small>Use the developer adapter from your terminal.</small></span></label>
      </fieldset>}
      {!mode ? <div className="tour-choices">
        <Button onClick={() => setMode('quick')}>Quick Tour</Button>
        <Button variant="outline" onClick={startDetailed}>Detailed Tour</Button>
        <Button variant="ghost" onClick={() => onDismiss('skipped')}>Explore independently</Button>
      </div> : <>
        {mode === 'detailed' && <div className="m4-field tour-chapter">
          <label htmlFor="tour-chapter">Chapter</label>
          <select id="tour-chapter" value={index} onChange={event => go(Number(event.target.value))}>
            {detailedChapters.map((chapter, position) => <option key={chapter[2]} value={position}>{chapter[2]}</option>)}
          </select>
        </div>}
        {!step && <p className="m4-hint">Tours do not save or run tests.</p>}
        <div className="tour-actions">
          <Button variant="ghost" onClick={() => onDismiss('skipped')}>Skip</Button>
          {mode === 'detailed' && <Button variant="ghost" onClick={() => go(0)}>Restart</Button>}
          <Button variant="outline" disabled={mode === 'detailed' && index === 0} onClick={() => {
            if (!step) setMode(undefined)
            else go(index - 1)
          }}>Back</Button>
          <Button onClick={forward}>{!step ? 'Start' : index === steps.length - 1 ? 'Finish' : 'Next'}</Button>
        </div>
      </>}
    </div>
  </dialog>
}
