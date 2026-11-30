import { useEffect, useId, useRef, type ReactNode } from 'react'

interface ConfirmDialogProps {
  isOpen: boolean
  title: string
  /** Body of the dialog: explain what will happen and what it costs. */
  children: ReactNode
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  /** Called by the cancel button and by Escape (native dialog close). */
  onCancel: () => void
}

/**
 * Modal confirmation built on the native `<dialog>` (focus trap, Escape, top layer).
 * Focus starts on "Cancelar" so a stray Enter never confirms a costly action.
 * `isOpen` drives the dialog; closing it natively (Escape) reports through `onCancel`.
 */
export function ConfirmDialog({
  isOpen,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancelar',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (isOpen && !dialog.open) {
      dialog.showModal()
    } else if (!isOpen && dialog.open) {
      dialog.close()
    }
  }, [isOpen])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // Native close (Escape) must leave the parent state in sync; programmatic closes arrive with isOpen=false
      onClose={() => {
        if (isOpen) onCancel()
      }}
      style={{ backgroundColor: 'var(--hud-bg)', borderColor: 'var(--hud-border)' }}
      className="m-auto w-[min(92vw,26rem)] rounded-2xl border p-6 text-slate-100 shadow-2xl backdrop-blur-md"
    >
      <div className="flex flex-col items-center text-center">
        <h1 id={titleId} className="text-2xl font-extrabold text-amber-300">
          {title}
        </h1>
        <div className="mt-3 text-sm leading-relaxed text-slate-200/85">{children}</div>

        <div className="mt-6 flex w-full flex-col-reverse gap-2.5 sm:flex-row">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="min-h-11 flex-1 cursor-pointer rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-11 flex-1 cursor-pointer rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}
