import { useState } from 'react'
import { createRoot } from 'react-dom/client'

declare const FIXED: boolean

function Stock() {
  const [message, setMessage] = useState('')
  const [sku, setSku] = useState('')

  async function check() {
    try {
      const response = await fetch('/api/stock?sku=' + encodeURIComponent(sku))
      const body = await response.json()
      if (!response.ok) throw new Error('HTTP error')
      setMessage(body.stock)
    } catch {
      setMessage(FIXED ? 'Unavailable. Try again.' : 'Sold out')
    }
  }

  return (
    <main>
      <h1>Stock checker</h1>
      <label>SKU <input type="text" data-synthetic value={sku} onChange={event => setSku(event.target.value)} /></label>
      <button type="button" onClick={() => void check()}>Check stock</button>
      {message && <p role="status" data-testid="stock">{message}</p>}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<Stock />)
