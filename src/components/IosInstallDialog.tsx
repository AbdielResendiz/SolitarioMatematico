import { useEffect, useId, useRef } from 'react'

interface IosInstallDialogProps {
  isOpen: boolean
  onClose: () => void
}

/** Square-with-arrow "Compartir" glyph, drawn like the iOS share button. */
function ShareIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="mx-0.5 inline-block h-5 w-5 -translate-y-0.5 align-middle text-sky-300"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3v12" />
      <path d="m8 7 4-4 4 4" />
      <path d="M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" />
    </svg>
  )
}

/**
 * iOS has no install prompt: the only way to install a web app is from the browser's
 * share sheet. This dialog walks the player through it.
 */
export function IosInstallDialog({ isOpen, onClose }: IosInstallDialogProps) {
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
      onClose={() => {
        if (isOpen) onClose()
      }}
      style={{ backgroundColor: 'var(--hud-bg)', borderColor: 'var(--hud-border)' }}
      className="m-auto w-[min(92vw,26rem)] rounded-2xl border p-6 text-slate-100 shadow-2xl backdrop-blur-md"
    >
      <div className="flex flex-col items-center text-center">
        <h1 id={titleId} className="text-2xl font-extrabold text-amber-300">
          Instalar en iPhone
        </h1>
        <ol className="mt-4 flex list-decimal flex-col gap-2.5 pl-5 text-left text-sm leading-relaxed text-slate-200/85">
          <li>
            Abre este juego en <strong className="text-white">Safari</strong>.
          </li>
          <li>
            Toca el botón <strong className="text-white">Compartir</strong>
            <ShareIcon />
            (abajo o arriba de la pantalla; en iOS reciente puede estar dentro del menú{' '}
            <strong className="text-white">···</strong>).
          </li>
          <li>
            Elige <strong className="text-white">“Agregar a pantalla de inicio”</strong>. Si no la
            ves, desliza la lista hacia abajo o toca <strong className="text-white">“Ver más”</strong>.
          </li>
          <li>
            Toca <strong className="text-white">Agregar</strong>. El juego aparecerá como una app.
          </li>
        </ol>

        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="mt-6 min-h-11 w-full cursor-pointer rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
        >
          Entendido
        </button>
      </div>
    </dialog>
  )
}
