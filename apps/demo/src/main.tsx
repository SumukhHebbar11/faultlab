import { useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { bundledExamples, demoFeedback, type DemoPath } from '../../../packages/contracts/src/demo.ts'
import { analytics, productList, profile } from './sample-data.ts'
import './styles.css'

type Phase = 'idle' | 'loading' | 'slow' | 'ready' | 'empty' | 'http' | 'transport' | 'invalid'
const feedback: Record<Phase, string> = {
  idle: '', loading: demoFeedback.loading, slow: demoFeedback.slow, ready: '',
  empty: demoFeedback.emptyCatalogue, http: demoFeedback.catalogueUnavailable,
  transport: demoFeedback.transport, invalid: demoFeedback.invalidProfile,
}

function Fixture({ path, fixed }: { path: DemoPath; fixed: boolean }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [content, setContent] = useState<ReactNode>(null)
  const example = bundledExamples[path]
  const pending = phase === 'loading' || phase === 'slow'
  const failed = phase === 'http' || phase === 'transport' || phase === 'invalid'
  const message = phase === 'invalid' && path !== '/profile' ? demoFeedback.invalidResponse
    : phase === 'http' && path !== '/catalogue' ? demoFeedback.serviceUnavailable
    : phase === 'empty' && path === '/profile' ? demoFeedback.emptyProfile
    : phase === 'empty' && path === '/analytics' ? demoFeedback.emptyAnalytics : feedback[phase]

  function fail(reason: 'http' | 'transport' | 'invalid') {
    // The broken model forgets to leave loading on HTTP errors and conflates
    // other failures with a successful empty response.
    if (fixed) setPhase(reason)
    else if (reason !== 'http') setPhase('empty')
  }

  async function load() {
    setPhase('loading')
    const slowTimer = fixed && path === '/analytics' ? setTimeout(() => setPhase('slow'), 250) : undefined
    try {
      const response = await fetch(example.endpoint, { cache: 'no-store', credentials: 'omit', redirect: 'error' })
      const body = await response.text()
      if (!response.ok) return fail('http')
      let value: unknown
      try { value = JSON.parse(body) } catch { return fail('invalid') }
      const result = renderResult(path, value)
      if (result === undefined) return fail('invalid')
      setContent(result)
      setPhase(result === null ? 'empty' : 'ready')
    } catch {
      fail('transport')
    } finally {
      clearTimeout(slowTimer)
    }
  }

  const brand = { '/catalogue': 'Field Supply', '/profile': 'Northstar Workspace', '/analytics': 'Signal Desk' }[path]
  const description = {
    '/catalogue': 'Everyday essentials for work and travel.',
    '/profile': 'Review your account and workspace membership.',
    '/analytics': 'Track visits, orders and conversion for your storefront.',
  }[path]

  return <>
    <header className="bar"><strong>{brand}</strong><span>{fixed ? 'Corrected' : 'Broken'} fixture</span></header>
    <main>
      <h1>{example.name}</h1>
      <p>{description}</p>
      <section aria-label={example.name + ' data'}>
        <button aria-disabled={pending} className={failed ? 'retry' : undefined}
          onClick={() => { if (!pending) void load() }}>{failed ? 'Try again' : example.action}</button>
        <p role="status" className="feedback" data-testid="request-feedback" data-error={failed}>{message}</p>
        {phase === 'ready' && content}
      </section>
    </main>
  </>
}

function renderResult(path: DemoPath, value: unknown) {
  if (path === '/catalogue') {
    const parsed = productList.safeParse(value)
    if (!parsed.success) return undefined
    if (!parsed.data.length) return null
    return <ul className="products">{parsed.data.map(({ name, price }, index) => <li key={index}>
      <div className="swatch" data-product={name} aria-hidden="true" />
      <strong>{name}</strong><span>${price}.00</span>
    </li>)}</ul>
  }
  if (path === '/profile') {
    const parsed = profile.safeParse(value)
    if (!parsed.success) return undefined
    const { name, plan, workspace } = parsed.data
    return <div className="profile">
      <span className="avatar" aria-hidden="true">AF</span>
      <div><h2>{name}</h2><dl><div><dt>Workspace</dt><dd>{workspace}</dd></div><div><dt>Plan</dt><dd>{plan}</dd></div></dl></div>
    </div>
  }
  const parsed = analytics.safeParse(value)
  if (!parsed.success) return undefined
  const { visits, orders, conversion } = parsed.data
  return <><h2>Last 7 days</h2><dl className="metrics">
    <div><dt>Visits</dt><dd>{visits.toLocaleString('en-US')}</dd></div>
    <div><dt>Orders</dt><dd>{orders}</dd></div>
    <div><dt>Conversion</dt><dd>{conversion}</dd></div>
  </dl></>
}

const node = document.getElementById('fixture')!
const path = location.pathname
if (Object.hasOwn(bundledExamples, path)) {
  createRoot(node).render(<Fixture path={path as DemoPath} fixed={node.dataset.variant === 'fixed'} />)
}
