import { Clock3, LockKeyhole, ShieldCheck } from 'lucide-react'
import { destinations } from '@/app/destinations'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { StorageSettings } from './storage-settings'
export { ScenarioBuilder } from './scenario-builder'
export { RunDetails } from './run-monitor'
export { TestRuns } from './run-list'
export { EvidenceExplorer } from './evidence-explorer'
export { Comparison } from './comparison'
export { ScenarioLibrary, ScenarioDetails } from './scenario-library'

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
      <PageHeader title="Settings" description="Manage local storage and default capture preferences." />
      <div className="m4-stack">
      <StorageSettings />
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
      </div>
    </>
  )
}
