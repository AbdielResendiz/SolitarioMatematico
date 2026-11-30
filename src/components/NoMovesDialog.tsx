import { useEffect, useId, useRef } from 'react'
import { BONUS_COLUMN_COST, BONUS_SLOT_COST } from '../engine'

interface NoMovesDialogProps {
  isOpen: boolean
  canUndo: boolean
  /** Whether the paid 6th column can still be unlocked; hides its button otherwise. */
  canUnlockBonusColumn: boolean
  onUndo: () => void
  /** Must go through the same confirmation flow as clicking the locked column. */
  onUnlockBonusColumn: () => void
  /** Whether the paid 6th foundation space can still be unlocked; hides its button otherwise. */
  canUnlockBonusSlot: boolean
  /** Must go through the same confirmation flow as clicking the locked space. */
  onUnlockBonusSlot: () => void
  onNewGame: () => void
  /** Escape: the player may close the dialog to look at the board; the parent decides when it reappears. */
  onDismiss: () => void
}

/**
 * Modal shown when the game is still `playing` but `hasAvailableMoves` is false.
 * Offers undo, unlocking the bonus space and/or column (when possible) and a new game.
 */
export function NoMovesDialog({
  isOpen,
  canUndo,
  canUnlockBonusColumn,
  onUndo,
  onUnlockBonusColumn,
  canUnlockBonusSlot,
  onUnlockBonusSlot,
  onNewGame,
  onDismiss,
}: NoMovesDialogProps) {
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
        if (isOpen) onDismiss()
      }}
      style={{ backgroundColor: 'var(--hud-bg)', borderColor: 'var(--hud-border)' }}
      className="m-auto w-[min(92vw,26rem)] rounded-2xl border p-6 text-slate-100 shadow-2xl backdrop-blur-md"
    >
      <div className="flex flex-col items-center text-center">
        <span aria-hidden="true" className="text-4xl">
          🧩
        </span>
        <h1 id={titleId} className="mt-2 text-2xl font-extrabold text-amber-300">
          Sin movimientos
        </h1>
        <p className="mt-2 text-sm text-slate-200/80">
          Ya no quedan jugadas posibles en el tablero. Puedes probar otra salida o empezar de
          nuevo.
        </p>

        <div className="mt-6 flex w-full flex-col gap-2.5">
          {canUndo && (
            <button
              type="button"
              autoFocus
              onClick={onUndo}
              className="min-h-11 w-full cursor-pointer rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
            >
              Deshacer último movimiento
            </button>
          )}
          {canUnlockBonusSlot && (
            <button
              type="button"
              autoFocus={!canUndo}
              onClick={onUnlockBonusSlot}
              className="min-h-11 w-full cursor-pointer rounded-xl border border-amber-300/40 bg-amber-400/15 px-4 py-2.5 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-400/25"
            >
              Desbloquear 6º espacio (−{BONUS_SLOT_COST} pts)
            </button>
          )}
          {canUnlockBonusColumn && (
            <button
              type="button"
              autoFocus={!canUndo && !canUnlockBonusSlot}
              onClick={onUnlockBonusColumn}
              className="min-h-11 w-full cursor-pointer rounded-xl border border-amber-300/40 bg-amber-400/15 px-4 py-2.5 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-400/25"
            >
              Desbloquear 6ª columna (−{BONUS_COLUMN_COST} pts)
            </button>
          )}
          <button
            type="button"
            autoFocus={!canUndo && !canUnlockBonusSlot && !canUnlockBonusColumn}
            onClick={onNewGame}
            className="min-h-11 w-full cursor-pointer rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
          >
            Nueva partida
          </button>
        </div>
      </div>
    </dialog>
  )
}
