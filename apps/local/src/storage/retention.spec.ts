import { expect, it } from 'vitest'
import { selectRemovals } from './retention.ts'

const day = 86400000
const now = 40 * day
const limits = { days: 30, runs: 2, bytes: 100 }
const item = (id: string, age: number, bytes: number) => ({ id, finishedAt: now - age * day, bytes })

it('expires diagnostics at the age cutoff and then enforces count and byte limits oldest first', () => {
  const records = [item('recent', 1, 90), item('expired', 30, 1),
    item('middle', 2, 15), item('old', 3, 1)]
  expect(selectRemovals(records, limits, now)).toEqual(['expired', 'old', 'middle'])
  expect(selectRemovals(records, { ...limits, bytes: 200 }, now)).toEqual(['expired', 'old'])
  expect(selectRemovals(records, { ...limits, runs: 10, bytes: 200 }, now)).toEqual(['expired'])
})

it('uses a stable ID tie breaker, retains the exact limit and does not mutate its inputs', () => {
  const records = Object.freeze([item('b', 2, 50), item('a', 2, 50)])
  expect(selectRemovals(records, limits, now)).toEqual([])
  expect(selectRemovals(records, { ...limits, runs: 1 }, now)).toEqual(['a'])
  expect(records.map(record => record.id)).toEqual(['b', 'a'])
})
