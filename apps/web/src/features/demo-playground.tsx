import { Activity, ArrowRight, Package, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { bundledExamples, type DemoPath } from '../../../../packages/contracts/src/demo.ts'
import { demoTemplates } from '../../../../packages/contracts/src/demo-templates.ts'
import fixtureSource from '../../../demo/src/main.tsx?raw'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'

const lessons = {
  '/catalogue': {
    icon: Package, focus: 'Error recovery',
    broken: ['The loading state never clears after a 503.', 'An aborted request looks like an empty catalogue.'],
    fixed: 'Distinguish service errors from connection failures, explain what happened, and offer a retry.',
    templates: [{ key: 'catalogue-503', label: 'HTTP 503' }, { key: 'catalogue-abort', label: 'Network abort' }],
  },
  '/profile': {
    icon: UserRound, focus: 'Response validation',
    broken: ['A 200 response with the wrong shape looks like a missing profile.'],
    fixed: 'Validate the payload before rendering. Report unusable data instead of showing a misleading empty state.',
    templates: [{ key: 'profile-override', label: 'Response override' }],
  },
  '/analytics': {
    icon: Activity, focus: 'Slow response feedback',
    broken: ['A slow report leaves only a generic loading message until the response arrives.'],
    fixed: 'Acknowledge that the request is still in progress, then show the report when valid data arrives.',
    templates: [{ key: 'analytics-delay', label: 'Response delay' }],
  },
} as const
const examplePaths: DemoPath[] = ['/catalogue', '/profile', '/analytics']

export function DemoPlayground() {
  const [selected, select] = useState<DemoPath>('/catalogue')
  const lesson = lessons[selected]
  const example = bundledExamples[selected]

  return <>
    <PageHeader title="Demo Playground" description="Run the same controlled failure against broken and corrected React implementations." />
    <div className="m4-stack">
      <fieldset className="m7-example-picker" id="tour-demo-picker">
        <legend>Choose a bundled example</legend>
        <div className="m7-example-grid">
          {examplePaths.map(path => {
            const { icon: Icon, focus } = lessons[path]
            return <label key={path} className="m7-example">
              <input type="radio" name="example" value={path} checked={selected === path} onChange={() => select(path)} />
              <Icon aria-hidden="true" />
              <span><strong>{bundledExamples[path].name}</strong><small>{focus}</small></span>
            </label>
          })}
        </div>
      </fieldset>
      <section className="m4-panel m7-lesson" aria-labelledby="lesson-title">
        <div className="m4-heading-row"><h2 id="lesson-title">{example.name}</h2>
          <code>GET {example.endpoint}</code></div>
        <div className="m4-grid items-start">
          <div className="m4-stack">
            <details key={selected} className="m7-inspect">
              <summary>Inspect broken implementation</summary>
              <ul>{lesson.broken.map(text => <li key={text}>{text}</li>)}</ul>
              <details className="m4-preview"><summary>React fixture source (both variants)</summary><pre>{fixtureSource}</pre></details>
            </details>
            <div className="m7-pattern"><h3>Corrected pattern</h3><p>{lesson.fixed}</p></div>
          </div>
          <div className="m7-templates">
            {lesson.templates.map(({ key, label }) => <div className="m7-template" key={key}>
              <h3>{label}</h3><p>{demoTemplates[key].description}</p>
              <Button asChild variant={key === lesson.templates[0].key ? 'default' : 'outline'}>
                <Link to={`/scenarios/new?template=${key}`}>Load {label} template <ArrowRight aria-hidden="true" /></Link>
              </Button>
            </div>)}
          </div>
        </div>
      </section>
      <section className="m4-panel" aria-labelledby="next-actions">
        <h2 id="next-actions">From failure to verified fix</h2>
        <ol className="m7-flow">
          <li><strong>Run the broken variant</strong><span>Loading a template creates an editable draft. Run it to save the revision and launch Chromium.</span></li>
          <li><strong>Inspect real evidence</strong><span>Check the confirmed fault and look at the first failed assertion in Evidence Explorer.</span></li>
          <li><strong>Replay and compare</strong><span>Replay the revision on Fixed, then choose Compare with source run. The contract stays unchanged.</span></li>
        </ol>
      </section>
    </div>
  </>
}
