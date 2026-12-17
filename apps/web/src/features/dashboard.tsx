import { ArrowDown, ArrowRight, CircleHelp, ClipboardCheck, GitCompareArrows, ListChecks, Radio } from 'lucide-react'
import { Link } from 'react-router'
import { destinations } from '@/app/destinations'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'

const workflow = [
  { icon: Radio, title: 'Declare the fault', description: 'Match one endpoint and specify how it fails.' },
  { icon: ClipboardCheck, title: 'Assert the behaviour', description: 'Check what users actually see in the browser.' },
  { icon: GitCompareArrows, title: 'Replay the same revision', description: 'Compare evidence before and after a fix.' },
] as const

const shortcuts = [
  { ...destinations.library, detail: 'Find saved scenario revisions.' },
  { ...destinations.evidence, detail: 'Inspect fault proof and assertions.' },
  { ...destinations.comparison, detail: 'Compare two runs of one revision.' },
] as const

export function Dashboard() {
  return (
    <>
      <PageHeader title="Dashboard" />
      <section className="intro-panel" aria-labelledby="intro-title">
        <div className="intro-copy">
          <div className="intro-kicker"><span aria-hidden="true" /> Frontend resilience testing</div>
          <h2 id="intro-title">Break it before your users do.</h2>
          <p>Design how to test frontend failures, verify what the browser observed, and replay the same scenario after a fix.</p>
          <div className="flex flex-wrap gap-2.5">
            <Button asChild>
              <Link to={destinations.demo.path}>Explore demo <ArrowRight aria-hidden="true" data-icon="inline-end" /></Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={destinations.builder.path}>Open Scenario Builder</Link>
            </Button>
          </div>
        </div>
        <div className="workflow">
          <h3><ListChecks aria-hidden="true" /> How FaultLab works</h3>
          <ol>
            {workflow.map(({ icon: Icon, title, description }) => (
              <li key={title}>
                <span className="workflow-icon"><Icon aria-hidden="true" /></span>
                <div><strong>{title}</strong><p>{description}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <ul className="shortcut-grid" aria-label="Workspace shortcuts">
        {shortcuts.map(({ path, label, icon: Icon, detail }) => (
          <li key={path}>
            <Link className="shortcut" to={path}>
              <span className="feature-icon"><Icon aria-hidden="true" /></span>
              <span className="shortcut-copy"><strong>{label}</strong><span>{detail}</span></span>
              <ArrowRight className="shortcut-arrow" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      <section className="activity-panel" aria-labelledby="activity-title">
        <header>
          <h2 id="activity-title">Recent test runs</h2>
          <Button variant="ghost" asChild>
            <Link to={destinations.runs.path}>View test runs <ArrowRight aria-hidden="true" data-icon="inline-end" /></Link>
          </Button>
        </header>
        <div className="activity-empty">
          <span className="feature-icon"><ArrowDown aria-hidden="true" /></span>
          <div>
            <h3>Runs in this session</h3>
            <p>Open Test Runs to resume monitoring or review a result. Restarting the controller clears temporary runs.</p>
          </div>
        </div>
      </section>
      <p className="workspace-note"><CircleHelp aria-hidden="true" /> The bundled fixture is enabled. User-supplied targets and durable evidence are unavailable.</p>
    </>
  )
}
