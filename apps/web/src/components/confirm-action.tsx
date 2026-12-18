import { useId, useRef } from 'react'
import { Button } from './ui/button'

export function ConfirmAction({ label, title, detail, disabled, confirm }: {
  label: string, title: string, detail: string, disabled: boolean, confirm: () => void,
}) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  return <>
    <Button type="button" variant="outline" disabled={disabled} onClick={() => {
      dialog.current?.showModal()
      cancel.current?.focus()
    }}>{label}</Button>
    <dialog ref={dialog} className="m6-dialog" aria-labelledby={id} aria-describedby={id + '-detail'}>
      <h2 id={id}>{title}</h2>
      <p id={id + '-detail'}>{detail}</p>
      <div className="m5-toolbar">
        <Button type="button" ref={cancel} variant="outline" onClick={() => dialog.current?.close()}>Cancel</Button>
        <Button type="button" onClick={() => { dialog.current?.close(); confirm() }}>{label}</Button>
      </div>
    </dialog>
  </>
}
