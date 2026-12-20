import { CircleAlert, MapPinOff } from 'lucide-react'
import { createBrowserRouter, Link, type RouteObject } from 'react-router'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Empty } from '@/components/ui/empty'
import { destinations, type DestinationId } from './destinations'
import { RouteLoading, ScopeBanner, Shell, type RouteMeta } from './shell'

function ProblemPage({ missing }: { missing?: boolean }) {
  return (
    <>
      <PageHeader title={missing ? 'Page Not Found' : 'Page Unavailable'} />
      <Empty
        icon={missing ? MapPinOff : CircleAlert}
        title={missing ? 'This route doesn’t exist' : 'The page couldn’t load'}
        description={missing ? 'Check the address or return to the dashboard.' : 'Return to the dashboard or reload the page to try again.'}
      >
        <Button asChild variant="outline"><Link to="/">Back to Dashboard</Link></Button>
      </Empty>
    </>
  )
}

function RouteError() { return <ProblemPage /> }
function NotFound() { return <ProblemPage missing /> }
function ShellError() {
  return <main className="workspace-content p-6"><ScopeBanner /><RouteError /></main>
}

type FeatureModule = typeof import('@/features/feature-pages')

function feature(destination: DestinationId, name: keyof FeatureModule, path?: string, override?: Pick<RouteMeta, 'title' | 'parent'>): RouteObject {
  const meta: RouteMeta = { title: destinations[destination].label, destination, ...override }
  return {
    path: path ?? destinations[destination].path,
    handle: meta,
    lazy: async () => ({ Component: (await import('@/features/feature-pages'))[name] }),
    HydrateFallback: RouteLoading,
    ErrorBoundary: RouteError,
  }
}

export const router = createBrowserRouter([{
  Component: Shell,
  ErrorBoundary: ShellError,
  children: [
    { index: true, lazy: async () => ({ Component: (await import('@/features/dashboard')).Dashboard }),
      HydrateFallback: RouteLoading, ErrorBoundary: RouteError, handle: { destination: 'dashboard', title: 'Dashboard' } satisfies RouteMeta },
    feature('builder', 'ScenarioBuilder'),
    feature('builder', 'ScenarioBuilder', '/scenarios/:id/edit', { title: 'Scenario Builder', parent: 'library' }),
    feature('library', 'ScenarioLibrary'),
    feature('library', 'ScenarioDetails', '/scenarios/:id', { title: 'Scenario Details', parent: 'library' }),
    feature('runs', 'TestRuns'),
    feature('runs', 'RunDetails', '/runs/:id', { title: 'Run Details', parent: 'runs' }),
    feature('evidence', 'EvidenceExplorer'),
    feature('comparison', 'Comparison'),
    feature('demo', 'DemoPlayground'),
    { path: destinations.localApplications.path,
      lazy: async () => ({ Component: (await import('@/features/local-applications')).LocalApplications }),
      HydrateFallback: RouteLoading, ErrorBoundary: RouteError,
      handle: { destination: 'localApplications', title: destinations.localApplications.label } satisfies RouteMeta },
    feature('settings', 'Settings'),
    { path: '*', Component: NotFound, handle: { title: 'Page Not Found' } satisfies RouteMeta },
  ],
}])
