import {
  Activity, BookOpen, FlaskConical, GitCompareArrows, LayoutDashboard, Monitor, ScanSearch, Settings, SlidersHorizontal,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

type Destination = { path: string; label: string; icon: LucideIcon; group: 'Workspace' | 'Results' | 'Tools' }

export const destinations = {
  dashboard: { path: '/', label: 'Dashboard', icon: LayoutDashboard, group: 'Workspace' },
  builder: { path: '/scenarios/new', label: 'Scenario Builder', icon: SlidersHorizontal, group: 'Workspace' },
  library: { path: '/scenarios', label: 'Scenario Library', icon: BookOpen, group: 'Workspace' },
  runs: { path: '/runs', label: 'Test Runs', icon: Activity, group: 'Results' },
  evidence: { path: '/evidence', label: 'Evidence Explorer', icon: ScanSearch, group: 'Results' },
  comparison: { path: '/compare', label: 'Comparison', icon: GitCompareArrows, group: 'Results' },
  demo: { path: '/demo', label: 'Demo Playground', icon: FlaskConical, group: 'Tools' },
  localApplications: { path: '/local-applications', label: 'Local Applications', icon: Monitor, group: 'Tools' },
  settings: { path: '/settings', label: 'Settings', icon: Settings, group: 'Tools' },
} satisfies Record<string, Destination>

export type DestinationId = keyof typeof destinations
export const destinationGroups = ['Workspace', 'Results', 'Tools'] as const
export const destinationEntries = Object.entries(destinations) as [DestinationId, Destination][]
