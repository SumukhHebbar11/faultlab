import { ArrowRight, Clock3, LockKeyhole, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'
import { destinations } from '@/app/destinations'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
export { ScenarioBuilder } from './scenario-builder'
export { RunDetails } from './run-monitor'
export { TestRuns } from './run-list'

const placeholders = {
  library: {
    description: 'Browse saved scenarios and replay an exact revision.',
    title: 'No saved scenarios',
    detail: 'Saving and opening revisions isn’t connected yet. Editing a saved scenario will create a new revision without changing earlier runs.',
    next: 'builder',
  },
  evidence: {
    description: 'Inspect what Chromium observed during a run.',
    title: 'No evidence to inspect',
    detail: 'Completed runs will link to fault proof, assertion outcomes, and available network, console, and screenshot evidence.',
    next: 'runs',
  },
  comparison: {
    description: 'Compare outcomes from two runs of the same saved revision.',
    title: 'No runs to compare',
    detail: 'Comparison will require two completed runs with identical revision identity and digest. A missing fault won’t count as a verified fix.',
    next: 'runs',
  },
} as const

function FeaturePage({ destination }: { destination: keyof typeof placeholders }) {
  const page = placeholders[destination]
  const { label, icon } = destinations[destination]
  const next = destinations[page.next]
  return (
    <>
      <PageHeader title={label} description={page.description} />
      <Empty icon={icon} title={page.title} description={page.detail}>
        <Button asChild variant="outline">
          <Link to={next.path}>{next.label} <ArrowRight aria-hidden="true" data-icon="inline-end" /></Link>
        </Button>
      </Empty>
    </>
  )
}

export function ScenarioLibrary() { return <FeaturePage destination="library" /> }
export function EvidenceExplorer() { return <FeaturePage destination="evidence" /> }
export function Comparison() { return <FeaturePage destination="comparison" /> }

export function DemoPlayground() {
  return (
    <>
      <PageHeader title="Demo Playground" description="An owned fixture for testing how a frontend responds to failure." />
      <section className="detail-panel" aria-labelledby="guided-demo">
        <header>
          <span className="feature-icon"><destinations.demo.icon aria-hidden="true" /></span>
          <div>
            <h2 id="guided-demo">Guided fail-to-fix example</h2>
            <p>The interactive demo isn’t connected to this console yet.</p>
          </div>
          <Badge variant="outline"><Clock3 aria-hidden="true" /> Not available yet</Badge>
        </header>
        <dl className="detail-list">
          <div><dt>Broken variant</dt><dd>Shows how a frontend can fail to communicate a service error.</dd></div>
          <div><dt>Fixed variant</dt><dd>Shows a recovery state under the same request fault and assertions.</dd></div>
        </dl>
      </section>
    </>
  )
}

export function Settings() {
  return (
    <>
      <PageHeader title="Settings" description="Review the console’s test scope and appearance." />
      <section className="detail-panel" aria-labelledby="target-policy">
        <header>
          <span className="feature-icon"><ShieldCheck aria-hidden="true" /></span>
          <div>
            <h2 id="target-policy">Target Policy</h2>
            <p>These restrictions cannot be changed from the console.</p>
          </div>
        </header>
        <dl className="detail-list">
          <div><dt>Allowed target</dt><dd>FaultLab’s bundled fixture</dd></div>
          <div><dt>User-supplied targets</dt><dd><Badge variant="warning"><LockKeyhole aria-hidden="true" /> Disabled</Badge></dd></div>
          <div><dt>Independent Chromium egress confinement</dt><dd>Not verified</dd></div>
        </dl>
      </section>
      <section className="detail-panel" aria-labelledby="appearance">
        <header>
          <span className="feature-icon"><destinations.settings.icon aria-hidden="true" /></span>
          <div>
            <h2 id="appearance">Appearance</h2>
            <p>Use the theme switch in the top bar. Your selection is saved in this browser.</p>
          </div>
        </header>
      </section>
    </>
  )
}
