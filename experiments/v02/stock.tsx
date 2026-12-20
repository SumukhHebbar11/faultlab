// Independent preview entry. No FaultLab code, controller, or scenario data.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'

declare const FIXED: boolean

function Stock() {
  const [result, setResult] = useState('')
  async function load() {
    try {
      const response = await fetch('/api/stock')
      const data = await response.json()
      setResult(response.ok ? data.stock : FIXED ? 'Unavailable. Try again.' : 'Sold out')
    } catch {
      setResult('Connection lost')
    }
  }

  // Synthetic negative controls, not actions accepted from the scenario.
  async function boundaries() {
    const other = document.body.dataset.sink!
    const registration = await navigator.serviceWorker.register('/sw.js').catch(() => null)
    const ws = new WebSocket(other.replace('http:', 'ws:') + '/socket')
    const closed = new Promise<void>(resolve => { ws.onclose = () => resolve() })
    const cross = await fetch(other + '/api/stock', { mode: 'no-cors' }).then(() => false, () => true)
    const post = await fetch('/api/stock', { method: 'POST' }).then(() => false, () => true)
    const codes = []
    for (const path of ['/same', '/away', '/offhost']) codes.push((await fetch(path)).status)
    await closed
    setResult([!registration, cross, post, ...codes].join(','))
  }

  return <>
    <button onClick={load}>Check stock</button>
    <button onClick={boundaries}>Boundaries</button>
    <output data-testid="stock">{result}</output>
  </>
}
createRoot(document.getElementById('root')!).render(<Stock />)
