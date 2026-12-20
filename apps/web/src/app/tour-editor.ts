import { useLayoutEffect, useState } from 'react'
import { useLocation, useOutletContext } from 'react-router'

export type TourEditor = {
  capture?: () => unknown
  saved?: { key: string; value: unknown }
}

// Only the editor that launched a tour is captured, in memory, for its return visit.
export function useTourEditor<T>(capture: () => T) {
  const editor = useOutletContext<TourEditor>()
  const { key } = useLocation()
  const [restored] = useState(() => editor.saved?.key === key ? editor.saved.value as T : undefined)
  useLayoutEffect(() => {
    if (restored && editor.saved?.value === restored) delete editor.saved
    editor.capture = capture
    return () => { delete editor.capture }
  })
  return restored
}
