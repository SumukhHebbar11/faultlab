import { Link } from 'react-router'
import { executionDuration, type RunManifest } from '../../../../packages/contracts/src/run.ts'
import type { RunSummary as Summary } from '../../../../packages/contracts/src/api.ts'
import { Badge } from '@/components/ui/badge'
import { temporalRunner } from '../../../../packages/contracts/src/timing.ts'

export function RunVerdict({ manifest }: { manifest: RunManifest }) {
  if (manifest.phase !== 'finished') return <Badge variant="outline">{manifest.phase}</Badge>
  const { kind } = manifest.verdict
  if (manifest.versions.runner !== temporalRunner) return <Badge variant="outline">Historical · {kind.replace('_', ' ')}</Badge>
  return <Badge variant={kind === 'PASSED' ? 'success' : kind === 'INCONCLUSIVE' ? 'warning' : 'destructive'}>
    {kind.replace('_', ' ')}
  </Badge>
}

export function RunSummary({ run }: { run: Summary }) {
  const { manifest, title, assertions } = run
  const elapsed = executionDuration(manifest)
  return <>
    <div className="m4-heading-row">
      <Link className="m4-link m6-title" to={`/runs/${manifest.runId}`}>{title}</Link><RunVerdict manifest={manifest} />
    </div>
    <p className="m4-hint"><span className="capitalize">{manifest.target.variant}</span> · Revision {manifest.revisionId.slice(0, 8)} ·
      {' '}<time dateTime={manifest.acceptedAt}>{new Date(manifest.acceptedAt).toLocaleString()}</time>
      {elapsed === null ? manifest.phase === 'finished' && ' · Duration unavailable' : ` · ${(elapsed / 1000).toFixed(1)} s`}</p>
    <p className="m4-hint">{manifest.faultCounts.confirmed}/{manifest.faultCounts.expected} faults confirmed
      {assertions && ` · ${assertions.passed} of ${assertions.total} assertions passed, ${assertions.failed} failed`}</p>
  </>
}
