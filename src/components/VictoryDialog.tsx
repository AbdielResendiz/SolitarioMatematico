import { useEffect, useId, useRef } from 'react'
import type { Difficulty } from '../engine'

interface VictoryDialogProps {
  isOpen: boolean
  score: number
  moves: number
  difficulty: Difficulty
  onPlayAgain: () => void
  onNextDifficulty?: () => void
}

export function VictoryDialog({
  isOpen,
  score,
  moves,
  difficulty,
  onPlayAgain,
  onNextDifficulty,
}: VictoryDialogProps) {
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

  const nextLabel =
    difficulty === 'easy' ? 'Probar Medio' : difficulty === 'medium' ? 'Probar Difícil' : null

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      style={{ backgroundColor: 'var(--hud-bg)', borderColor: 'var(--hud-border)' }}
      className="m-auto w-[min(92vw,26rem)] rounded-2xl border p-6 text-slate-100 shadow-2xl backdrop-blur-md"
    >
      <div className="flex flex-col items-center text-center">
        <span aria-hidden="true" className="text-4xl">
          🎉
        </span>
        <h1 id={titleId} className="mt-2 text-2xl font-extrabold text-amber-300">
          ¡Nivel completado!
        </h1>
        <p className="mt-2 text-sm text-slate-200/80">
          Completaste todas las pilas objetivo del tablero.
        </p>

        <div className="mt-5 grid w-full grid-cols-2 gap-3 rounded-xl bg-black/30 p-4 ring-1 ring-white/10">
          <div>
            <p className="text-xs text-slate-300/75">Puntuación</p>
            <p className="text-2xl font-extrabold text-white">{score}</p>
          </div>
          <div>
            <p className="text-xs text-slate-300/75">Movimientos</p>
            <p className="text-2xl font-extrabold text-white">{moves}</p>
          </div>
        </div>

        <form method="dialog" className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            autoFocus
            onClick={onPlayAgain}
            className="min-h-11 flex-1 cursor-pointer rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
          >
            Jugar de nuevo
          </button>
          {nextLabel && onNextDifficulty && (
            <button
              type="button"
              onClick={onNextDifficulty}
              className="min-h-11 flex-1 cursor-pointer rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
            >
              {nextLabel}
            </button>
          )}
        </form>
      </div>
    </dialog>
  )
}
