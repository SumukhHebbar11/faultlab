import { Moon, Sun } from 'lucide-react'
import { useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'

type Theme = 'light' | 'dark'
const themeKey = 'faultlab.theme.v1'
const media = window.matchMedia('(prefers-color-scheme: dark)')
const systemTheme = (): Theme => media.matches ? 'dark' : 'light'

function subscribe(callback: () => void) {
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function readTheme(): Theme | null {
  try {
    const preference = localStorage.getItem(themeKey)
    return preference === 'light' || preference === 'dark' ? preference : null
  } catch {
    return null
  }
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  const color = getComputedStyle(document.documentElement).getPropertyValue('--background').trim()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
}

export function initializeTheme() {
  applyTheme(readTheme() ?? systemTheme())
}

export function ThemeToggle() {
  const [preference, setPreference] = useState(readTheme)
  const defaultTheme = useSyncExternalStore(subscribe, systemTheme)
  const theme = preference ?? defaultTheme
  const next = theme === 'dark' ? 'light' : 'dark'
  const Icon = next === 'light' ? Sun : Moon

  useLayoutEffect(() => applyTheme(theme), [theme])

  function changeTheme() {
    setPreference(next)
    try {
      localStorage.setItem(themeKey, next)
    } catch {
      // The current tab can still change theme when storage is blocked.
    }
  }

  return (
    <Button variant="outline" onClick={changeTheme} aria-label={`Switch to ${next} theme`}>
      <Icon aria-hidden="true" data-icon="inline-start" />
      <span className="theme-label">{next === 'light' ? 'Light theme' : 'Dark theme'}</span>
    </Button>
  )
}
