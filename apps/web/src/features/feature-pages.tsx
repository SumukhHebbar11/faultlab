import { LockKeyhole, ShieldCheck } from 'lucide-react'
import { destinations } from '@/app/destinations'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { StorageSettings } from './storage-settings'
import { capabilitiesSchema } from '../../../../packages/contracts/src/api.ts'
import { useEvidenceRequest } from './evidence-ui'
export { ScenarioBuilder } from './scenario-builder'
export { RunDetails } from './run-monitor'
export { TestRuns } from './run-list'
export { EvidenceExplorer } from './evidence-explorer'
export { Comparison } from './comparison'
export { ScenarioLibrary, ScenarioDetails } from './scenario-library'
export { DemoPlayground } from './demo-playground'

export function Settings() {
  const capabilities = useEvidenceRequest('/capabilities', capabilitiesSchema)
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
          <div><dt>Chromium headless shell</dt><dd><span role="status">
            {!capabilities ? 'Checking installation…' : !capabilities.data ? 'Installation status unavailable'
              : capabilities.data.browserInstalled ? 'Installed' : 'Not installed'}
          </span></dd></div>
          <div><dt>Allowed targets</dt><dd>FaultLab’s bundled fixtures</dd></div>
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
