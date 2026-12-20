import { readPortableFile, runPortableScenario } from '../../apps/adapter/index.ts'
import { stockPreview } from './preview.ts'

const [, , variant, scenarioPath, ...extra] = process.argv
if ((variant !== 'baseline' && variant !== 'broken' && variant !== 'fixed') || extra.length) {
  console.error('Usage: node examples/adapter-stock/run.ts baseline|broken|fixed [scenario.json]')
  process.exitCode = 2
} else {
  const baseline = variant === 'baseline'
  const file = scenarioPath ?? new URL(baseline ? './healthy.json' : './stock.json', import.meta.url)
  const scenario = await readPortableFile(file)
  const { project } = await stockPreview(variant === 'fixed')
  const stop = new AbortController()
  const cancel = () => stop.abort()
  process.once('SIGINT', cancel)
  const result = await runPortableScenario(scenario, project, {
    mode: baseline ? 'baseline' : 'fault', signal: stop.signal,
  }).finally(() => process.off('SIGINT', cancel))
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = result.verdict?.kind === 'PASSED' || result.baseline === 'healthy' ? 0
    : result.verdict?.kind === 'FAILED' || result.baseline === 'assertionFailed' ? 1 : 2
}
