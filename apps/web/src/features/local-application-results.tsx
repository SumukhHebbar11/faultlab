import type { ReactNode } from 'react'
import type { PortableResult } from '../../../../packages/contracts/src/portable-result.ts'
import type { PortableScenario } from '../../../../packages/contracts/src/portable-scenario.ts'
import type { StepObservation } from '../../../../packages/contracts/src/run.ts'
import { assertionPhase, changedFaultCheck } from '../../../../packages/contracts/src/timing.ts'
import { EvidenceTable, ms, resultLabel, verdictReasons } from './evidence-ui'
import { Field } from './scenario-fields'
import { stepLabels, type Variant } from './scenario-draft'

const setupCommands = [
  'npm.cmd ci --no-fund',
  'npx.cmd --no-install playwright install chromium --only-shell',
  'node apps/local/src/runner/compile.ts',
].join('\n')
const stockCommands = [
  'node examples/adapter-stock/run.ts broken ./faultlab-scenario.json | Set-Content -Encoding ascii broken-result.json',
  'node examples/adapter-stock/run.ts fixed ./faultlab-scenario.json | Set-Content -Encoding ascii fixed-result.json',
].join('\n')
const customScript = [
  "import { readFile, writeFile } from 'node:fs/promises'",
  "import { readPortableFile, runPortableScenario } from '../FaultLab/apps/adapter/index.ts'",
  '',
  "const file = name => new URL(name, import.meta.url)",
  "const scenario = await readPortableFile(file('./faultlab-scenario.json'))",
  'const report = await runPortableScenario(scenario, {',
  "  id: 'my-app',",
  '  assets: [',
  "    { pathname: '/', contentType: 'text/html', body: await readFile(file('./dist/index.html')) },",
  "    { pathname: '/assets/app.js', contentType: 'application/javascript',",
  "      body: await readFile(file('./dist/assets/app.js')) },",
  '  ],',
  "  endpoint: { pathname: '/api/stock', read: () => ({ status: 200, body: '{}' }) },",
  '})',
  "await writeFile(file('./faultlab-result.json'), JSON.stringify(report, null, 2), { flag: 'wx' })",
].join('\n')
const adapterReasons: Partial<typeof verdictReasons> = {
  SETUP_FAILED: 'Chromium or the registered preview could not be prepared.',
  CLEANUP_FAILED: 'The report says that adapter process cleanup could not be verified.',
}

export function AdapterInstructions() {
  return <section className="m4-panel" aria-labelledby="portable-execute">
    <h2 id="portable-execute">Run with the adapter</h2>
    <p className="m4-hint">Run these in a non-elevated PowerShell from the FaultLab source checkout on Windows 11 x64 with Node 24.18.0 and npm 11.5.2.</p>
    <details className="local-app-details">
      <summary>Set up the adapter</summary>
      <pre><code>{setupCommands}</code></pre>
    </details>
    <details className="local-app-details">
    <summary>Try the stock example</summary>
    <p className="m4-hint">Put the exported file in the checkout as <code>faultlab-scenario.json</code>. Use the default stock scenario to see Broken fail (expected exit 1) and Fixed pass.</p>
    <pre><code>{stockCommands}</code></pre>
    </details>
    <details className="local-app-details">
      <summary>Use your own trusted preview</summary>
      <p>In a project beside the FaultLab checkout, save this as <code>faultlab-run.mjs</code> next to your exported JSON.
        Replace the example project ID, built assets and synthetic GET handler to match your preview.
        Register every required asset explicitly, including built CSS and hashed filenames.
        For other API reads, add up to 16 exact paths with their own handlers in <code>supporting</code>.</p>
      <pre><code>{customScript}</code></pre>
      <p>Build your Broken preview normally, then run <code>node faultlab-run.mjs</code> from your project.
        Move <code>faultlab-result.json</code> aside as the Broken result, rebuild Fixed, and run the same command with the same scenario JSON.</p>
    </details>
    <details className="local-app-details" id="portable-support">
      <summary>TicketDesk example: register supporting GETs</summary>
      <p>Start with the built TicketDesk preview and its fictional ticket data. Set the exported scenario to GET <code>/api/tickets</code> so the list receives the HTTP error. In the script, let the stats and detail requests use normal seeded responses:</p>
      <pre><code>{`endpoint: { pathname: '/api/tickets', read: readTickets },
supporting: [
  { pathname: '/api/stats', read: readStats },
  { pathname: '/api/tickets/TD-1042', read: readFirstTicket },
],`}</code></pre>
      <p>Replace the read functions with your seeded handlers and enumerate any other detail paths the preview needs (up to 16 supporting paths). Do not use <code>:id</code> or a query string. Match the project ID in the script and form, and assert a visible error alert or Retry button.</p>
      <p>TicketDesk discarded the error body. Its verified replay used <code>errorBody: 'empty'</code> in the preview registration for both builds. A visible 503 without browser completion is not proof. See the developer adapter guide and TicketDesk replay in the source checkout for the complete example.</p>
    </details>
    <p className="m4-hint">Supported: one exact GET fault path, synthetic HTTP errors, click, synthetic fill, and visibility or text checks.
      No URLs, dev servers, redirects, authentication, scripts, other HTTP methods or other fault modes. Independent network confinement is unverified.</p>
  </section>
}

function Report({ variant, report }: { variant: Variant, report: PortableResult }) {
  const { confirmed, matched, expected } = report.faultCounts
  const verdict = report.verdict
  return <section className="local-app-report" aria-labelledby={variant + '-portable-report'}>
    <h4 id={variant + '-portable-report'}>{verdict?.kind.replaceAll('_', ' ') ?? (
      report.baseline === 'healthy' ? 'Healthy baseline' : 'Baseline assertion failed'
    )}</h4>
    {verdict && 'reason' in verdict && <p>{adapterReasons[verdict.reason] ?? verdictReasons[verdict.reason]}</p>}
    {report.mode === 'baseline' && <p>Baseline mode does not inject a fault.</p>}
    {report.schemaVersion !== 3 && <p>Historical verdict — post-fault timing was not verified.</p>}
    <p><strong>{confirmed}/{expected} confirmed</strong> · {matched} matched</p>
    <ul className="m4-proof">{report.faults.map(fault => fault.kind === 'httpError' && <li key={fault.match}>
      Match {fault.match}: Completed HTTP {fault.status} at {ms(fault.finishedAt)}
    </li>)}</ul>
    <p className="m4-hint">Reported Chromium: {report.browser} · Cleanup: {report.cleanup}</p>
    <p className="m4-hint">Build digest: <code className="local-app-digest">{report.buildDigest}</code></p>
    {report.schemaVersion !== 1 ? <p className="m4-hint">
      Supporting GETs: {report.execution.supporting.length} · Error body: {report.execution.errorBody}<br />
      Execution digest: <code className="local-app-digest">{report.executionDigest}</code>
    </p> : <p className="m4-hint">Historical result: execution configuration unavailable.</p>}
  </section>
}

function stepResult(row: StepObservation | undefined, report?: PortableResult) {
  if (!row) return '—'
  const label = resultLabel[row.outcome]
  if (row.outcome === 'error') return label + ': ' + row.reason.replaceAll('_', ' ').toLowerCase()
  if (row.outcome === 'notRun') return label + (row.reason === 'EARLIER_ASSERTION_FAILED' ? ': earlier required assertion failed' : ': execution stopped')
  if (row.outcome === 'actionCompleted') return label
  return label + ' · ' + (row.observed === '[redacted]' ? 'rendered text redacted' : row.observed)
    + ' · ' + assertionPhase(row, report?.faults ?? [])
}

function ReportComparison({ scenario, broken, fixed }: { scenario: PortableScenario, broken?: PortableResult, fixed?: PortableResult }) {
  const bothFaultRuns = broken?.mode === 'fault' && fixed?.mode === 'fault'
  const distinctBuilds = bothFaultRuns && broken.buildDigest !== fixed.buildDigest
  const hasIdentity = broken && fixed && broken.schemaVersion !== 1 && fixed.schemaVersion !== 1
  const sameExecution = hasIdentity && broken.executionDigest === fixed.executionDigest
  const current = broken?.schemaVersion === 3 && fixed?.schemaVersion === 3
  const improvement = current && sameExecution && distinctBuilds && broken.verdict?.kind === 'FAILED' && fixed.verdict?.kind === 'PASSED'
    && changedFaultCheck(broken.steps, broken.faults, fixed.steps, fixed.faults)
  return <>
    {broken && fixed && <div className="local-app-report" role="status">
      <h3>{improvement ? 'Reported FAILED → PASSED' : 'No reported Broken → Fixed improvement'}</h3>
      <p className="m4-hint">{!bothFaultRuns ? 'Compare two fault-mode reports, not a healthy baseline.'
        : !hasIdentity ? 'Legacy reports lack execution identity.'
        : !current ? 'Historical reports cannot verify post-fault timing. Rerun both builds.'
        : !sameExecution ? 'The execution configurations differ.'
        : !distinctBuilds ? 'Both reports identify the same preview build.'
        : improvement ? 'Both reports match this revision and execution configuration and report the required fault. This comparison is not authenticated.'
        : 'A required post-fault check must change from failed to passed, with confirmed faults on both builds.'}</p>
    </div>}
    <EvidenceTable name="Step comparison" headings={['Action or assertion', 'Broken', 'Fixed']}>
      {scenario.contract.steps.map((step, index) => <tr key={step.id}>
        <th scope="row">Step {index + 1} · {stepLabels[step.kind]}
          {'required' in step && <span className="m5-detail">{step.required ? 'Required' : 'Optional'}</span>}
          {step.kind === 'textEquals' && <span className="m5-detail">Expected: <q>{step.expected}</q></span>}
        </th>
        <td>{stepResult(broken?.steps[index], broken)}</td>
        <td>{stepResult(fixed?.steps[index], fixed)}</td>
      </tr>)}
    </EvidenceTable>
  </>
}

const variants = [{ id: 'broken', label: 'Broken' }, { id: 'fixed', label: 'Fixed' }] as const

export function PortableReports({ scenario, reports, onImport, messages }: {
  scenario: PortableScenario | undefined, reports: Partial<Record<Variant, PortableResult>>,
  onImport: (variant: Variant, file: File) => void,
  messages: Record<Variant, ReactNode>,
}) {
  return <section className="m4-panel" aria-labelledby="portable-import">
    <h2 id="portable-import">Import and compare results</h2>
    <p><strong>Imported reports — not authenticated evidence.</strong> FaultLab checks identity and consistency, not who produced the file or whether a browser actually ran.
      Imported results stay on this page; controller-generated demo evidence appears separately in Test Runs and Evidence Explorer.</p>
    <p className="m4-hint">A verdict is the reported outcome. To check a fix, use the same scenario file and look for a confirmed fault in both reports and a change from Failed to Passed.</p>
    {!scenario && <p className="m4-hint">Export or open the original scenario JSON before importing its results.</p>}
    <div className="m4-grid">
      {variants.map(({ id, label }) => {
        const report = reports[id]
        return <div className="local-app-report" key={id}>
          <h3>{label} build</h3>
          <Field path={id + '-portable-file'} label={'Import ' + label + ' result JSON'} errors={{}}>
            {props => <input {...props} type="file" accept=".json,application/json" disabled={!scenario} onChange={event => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) onImport(id, file)
            }} />}
          </Field>
          {messages[id]}
          {report && <Report variant={id} report={report} />}
        </div>
      })}
    </div>
    {scenario && (reports.broken || reports.fixed) && <ReportComparison scenario={scenario}
      {...(reports.broken && { broken: reports.broken })} {...(reports.fixed && { fixed: reports.fixed })} />}
  </section>
}
