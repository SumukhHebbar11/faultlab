import type { Settings } from '../../../../packages/contracts/src/settings.ts'

type Diagnostic = { id: string, finishedAt: number, bytes: number }

export function selectRemovals(records: readonly Diagnostic[], limits: Settings['retention'], now: number) {
  const cutoff = now - limits.days * 86400000
  const oldest = records.slice().sort((a, b) => a.finishedAt - b.finishedAt || a.id.localeCompare(b.id))
  let count = oldest.length
  let bytes = oldest.reduce((sum, record) => sum + record.bytes, 0)
  const ids: string[] = []
  for (const record of oldest) {
    if (record.finishedAt > cutoff && count <= limits.runs && bytes <= limits.bytes) break
    ids.push(record.id)
    count--
    bytes -= record.bytes
  }
  return ids
}
