import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { locatorRoleSchema } from '../../../../packages/contracts/src/scenario.ts'
import { Button } from '@/components/ui/button'
import { stepLabels, type DraftStep } from './scenario-draft'

export type Errors = Record<string, string>
type FieldProps = { id: string, 'aria-invalid': boolean, 'aria-describedby'?: string }

export function Field({ path, label, errors, help, children }: { path: string, label: string, errors: Errors,
  help?: string, children: (props: FieldProps) => ReactNode }) {
  const error = errors[path]
  const hint = error ?? help
  return <div className="m4-field">
    <label htmlFor={path}>{label}</label>
    {children({ id: path, 'aria-invalid': !!error, ...(hint && { 'aria-describedby': `${path}-hint` }) })}
    {hint && <p className={error ? 'm4-error' : 'm4-hint'} id={`${path}-hint`}>{hint}</p>}
  </div>
}

export function StepEditor({ step, index, total, errors, update, move, remove,
  fillHelp = 'Audited fixture fields only: Note or memo. Do not enter credentials.' }: { step: DraftStep, index: number, total: number,
  errors: Errors, fillHelp?: string, update: (patch: Partial<DraftStep>) => void, move: (direction: -1 | 1) => void, remove: () => void }) {
  const prefix = `steps.${index}`
  const assertion = step.kind !== 'click' && step.kind !== 'fill'
  return <li className="m4-step">
    <fieldset>
      <legend id={`step-${step.id}`} tabIndex={-1}>Step {index + 1} <span>{stepLabels[step.kind]}</span></legend>
      <div className="m4-step-actions">
        <Button type="button" variant="outline" aria-label={`Move step ${index + 1} up`} disabled={index === 0} onClick={() => move(-1)}><ArrowUp aria-hidden="true" /></Button>
        <Button type="button" variant="outline" aria-label={`Move step ${index + 1} down`} disabled={index === total - 1} onClick={() => move(1)}><ArrowDown aria-hidden="true" /></Button>
        <Button type="button" variant="outline" aria-label={`Remove step ${index + 1}`} onClick={remove}><Trash2 aria-hidden="true" /></Button>
      </div>
      <div className="m4-grid">
        <Field path={`${prefix}.kind`} label="Step type" errors={errors}>{props => <select {...props} value={step.kind} onChange={e => {
          const kind = e.target.value as DraftStep['kind']
          update(kind === 'fill' ? { kind, role: 'textbox' } : { kind })
        }}>{Object.entries(stepLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>}</Field>
        <Field path={`${prefix}.locator.kind`} label="Locator type" errors={errors}>{props => <select {...props} value={step.locatorKind} onChange={e => update({ locatorKind: e.target.value as DraftStep['locatorKind'] })}>
          <option value="role">Role and exact name</option><option value="testId">Exact test ID</option>
        </select>}</Field>
        {step.locatorKind === 'role' ? <>
          <Field path={`${prefix}.locator.role`} label="Role" errors={errors}>{props => <select {...props} value={step.role} onChange={e => update({ role: e.target.value as DraftStep['role'] })}>
            {(step.kind === 'fill' ? ['textbox'] : locatorRoleSchema.options).map(role => <option key={role}>{role}</option>)}
          </select>}</Field>
          <Field path={`${prefix}.locator.name`} label="Exact accessible name" errors={errors}>{props => <input {...props} value={step.name} onChange={e => update({ name: e.target.value })} />}</Field>
        </> : <Field path={`${prefix}.locator.value`} label="Exact test ID" errors={errors}>{props => <input {...props} value={step.testId} onChange={e => update({ testId: e.target.value })} />}</Field>}
        {step.kind === 'fill' && <Field path={`${prefix}.value`} label="Synthetic text" help={fillHelp} errors={errors}>{props => <input {...props} value={step.value} onChange={e => update({ value: e.target.value })} />}</Field>}
        {step.kind === 'textEquals' && <Field path={`${prefix}.expected`} label="Expected text" errors={errors}>{props => <input {...props} value={step.expected} onChange={e => update({ expected: e.target.value })} />}</Field>}
        {assertion && <>
          <Field path={`${prefix}.timeoutMs`} label="Assertion deadline (ms)" errors={errors}>{props => <input {...props} type="number" min={100} max={8000} value={step.deadline} onChange={e => update({ deadline: e.target.value })} />}</Field>
          <label className="m4-check"><input type="checkbox" checked={step.required} onChange={e => update({ required: e.target.checked })} /> Required assertion</label>
        </>}
      </div>
    </fieldset>
  </li>
}
