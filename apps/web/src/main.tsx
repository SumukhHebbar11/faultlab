import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { router } from '@/app/router'
import { initializeTheme } from '@/app/theme'
import './styles.css'

initializeTheme()
const mount = document.getElementById('root')
if (!mount) throw new Error('Missing FaultLab mount element.')

createRoot(mount).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
