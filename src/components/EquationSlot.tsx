import { useDroppable } from '@dnd-kit/core'
import { BONUS_SLOT_COST, type FoundationSlot } from '../engine'
import { getOperatorColorClass, type ThemeId } from '../theme'
import { BonusPlaceholder, ExtraTag } from './BonusPlaceholder'
import { TargetIcon } from './TargetIcon'

interface EquationSlotProps {
  slotIndex: number
  slot: FoundationSlot
  theme: ThemeId
  /**
   * True when the card(s) currently dragged or selected can legally go on this slot
   * (`canPlaceOnFoundation`). Only then is the slot highlighted as a destination.
   */
  acceptsSource: boolean
  /** True for the extra 6th space (locked until the player pays for it). */
  isBonus?: boolean
  /** Locked bonus space: rejects drops and a click asks to unlock it. */
  isLocked?: boolean
  isError: boolean
  onSelect: (slotIndex: number) => void
}

/**
 * One foundation space at the top: an empty drop zone waiting for a target card,
 * or the active pile showing its progress and last stacked equation.
 * The locked bonus space renders as a "+" placeholder instead.
 */
export function EquationSlot({
  slotIndex,
  slot,
  theme,
  acceptsSource,
  isBonus = false,
  isLocked = false,
  isError,
  onSelect,
}: EquationSlotProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `foundation-${slotIndex}`,
    data: { type: 'foundation', slotIndex },
    disabled: isLocked,
  })

  if (isLocked) {
    return (
      <BonusPlaceholder
        label={`Espacio extra bloqueado. Desbloquear por ${BONUS_SLOT_COST} puntos`}
        badge={`−${BONUS_SLOT_COST}`}
        onClick={() => onSelect(slotIndex)}
      />
    )
  }

  // Empty foundation slot waiting for a Target card
  if (!slot) {
    const invitesTarget = acceptsSource

    return (
      <div className="relative">
        {isBonus && <ExtraTag />}
        <button
          ref={setNodeRef}
          type="button"
          onClick={() => onSelect(slotIndex)}
          aria-label={`Espacio objetivo ${slotIndex + 1}${isBonus ? ' extra' : ''} vacío${invitesTarget ? ', colocar carta objetivo aquí' : ''}`}
          style={{
            backgroundColor: isError ? undefined : 'var(--slot-bg)',
            borderColor: isError || invitesTarget ? undefined : 'var(--slot-border)',
          }}
          className={[
            'flex h-(--card-h) w-(--card-w) max-w-full select-none flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-2 transition duration-150 sm:gap-[calc(var(--card-u)*0.5)] sm:rounded-xl sm:px-[calc(var(--card-u)*0.75)]',
            isError
              ? 'animate-shake cursor-pointer border-rose-400 bg-rose-950/50'
              : isOver && acceptsSource
                ? 'scale-105 cursor-pointer border-amber-300 bg-amber-400/20 ring-2 ring-amber-300/50 sm:ring-4'
                : invitesTarget
                  ? 'cursor-pointer border-amber-300/90 ring-2 ring-amber-300/40 hover:-translate-y-0.5'
                  : 'cursor-pointer hover:border-amber-200/45',
          ].join(' ')}
        >
          <span
            style={{ color: invitesTarget ? '#fcd34d' : 'var(--slot-icon)' }}
            className="transition-colors"
          >
            <TargetIcon theme={theme} muted={!invitesTarget} className="h-7 w-7 sm:size-[calc(var(--card-u)*2.75)]" />
          </span>
          <div
            aria-hidden="true"
            style={{ borderColor: invitesTarget ? 'rgb(252 211 77 / 0.7)' : 'var(--slot-border)' }}
            className="w-full border-t-2"
          />
        </button>
      </div>
    )
  }

  const { targetCard, stackedCards } = slot
  const count = stackedCards.length
  const latestOp = count > 0 ? stackedCards[count - 1] : null
  const invitesOp = acceptsSource

  const accessibleName = latestOp
    ? `Pila ${targetCard.targetValue}, progreso ${count} de ${targetCard.requiredCards}, última carta ${latestOp.expression.a} ${latestOp.expression.op} ${latestOp.expression.b}`
    : `Pila objetivo ${targetCard.targetValue}, progreso 0 de ${targetCard.requiredCards}`

  return (
    <div
      ref={setNodeRef}
      className={[
        'relative flex w-(--card-w) max-w-full flex-col items-center',
        isBonus ? 'rounded-lg ring-1 ring-amber-300/25 sm:rounded-xl' : '',
      ].join(' ')}
    >
      {/* Top progress pill badge when 1+ cards have been stacked */}
      {count > 0 && (
        <span
          aria-hidden="true"
          style={{
            backgroundColor: 'var(--pill-bg)',
            color: 'var(--pill-text)',
            borderColor: 'var(--pill-border)',
          }}
          className="absolute -top-2.5 z-20 rounded-full border px-2 py-0.2 text-[10px] font-extrabold shadow-sm tabular-nums sm:-top-3 sm:px-2.5 sm:py-0.5 sm:text-[11px]"
        >
          {count}/{targetCard.requiredCards}
        </span>
      )}

      <button
        type="button"
        onClick={() => onSelect(slotIndex)}
        aria-label={accessibleName}
        className={[
          'paper-card relative flex h-(--card-h) w-full select-none flex-col items-center justify-between rounded-lg border border-b-[3px] px-1 py-1 text-slate-900 shadow-[0_4px_12px_rgba(0,0,0,0.26)] tabular-nums transition duration-150 sm:rounded-xl sm:border-b-4 sm:px-[calc(var(--card-u)*0.625)] sm:py-[calc(var(--card-u)*0.5)] sm:shadow-[0_6px_16px_rgba(0,0,0,0.28)]',
          isError
            ? 'animate-shake cursor-pointer border-rose-400 border-b-rose-500 ring-2 ring-rose-400/60'
            : isOver && acceptsSource
              ? 'scale-105 cursor-pointer border-amber-400 border-b-amber-500 ring-2 ring-amber-300/70 sm:ring-4'
              : invitesOp
                ? 'cursor-pointer border-amber-300 hover:-translate-y-0.5 hover:ring-2 hover:ring-amber-300/50'
                : 'cursor-pointer hover:border-amber-300/80',
        ].join(' ')}
      >
        <span
          aria-hidden="true"
          className={[
            'paper-card-inner pointer-events-none absolute inset-[3px] rounded-[6px] sm:inset-1 sm:rounded-[9px]',
            theme === 'botanical' ? 'border-double border sm:border-2' : 'border',
          ].join(' ')}
        />

        {latestOp ? (
          <div className="relative z-10 flex h-full w-full flex-col items-center justify-center pt-0.5 sm:pt-[calc(var(--card-u)*0.25)]">
            <div className="grid w-full grid-cols-[0.7rem_1fr] items-baseline gap-x-0.5 px-0.5 text-right text-sm leading-tight font-extrabold text-slate-900 sm:grid-cols-[calc(var(--card-u)*1.15)_1fr] sm:text-[calc(var(--card-u)*1.7)]">
              <span aria-hidden="true" />
              <span>{latestOp.expression.a}</span>
              <span
                className={`text-center text-xs font-black sm:text-[calc(var(--card-u)*1.5)] ${getOperatorColorClass(latestOp.expression.op, theme)}`}
              >
                {latestOp.expression.op}
              </span>
              <span>{latestOp.expression.b}</span>
            </div>

            <div className="my-1 w-full border-t-2 border-slate-800/80 sm:my-[calc(var(--card-u)*0.375)]" />

            <span
              style={{ color: 'var(--target-accent)' }}
              className="w-full pr-0.5 text-right text-lg leading-none font-black sm:text-[calc(var(--card-u)*1.75)]"
            >
              {targetCard.targetValue}
            </span>
          </div>
        ) : (
          <div className="relative z-10 flex h-full w-full flex-col items-center justify-between py-0.5">
            <span
              style={{ color: 'var(--target-accent)' }}
              className="text-[10px] leading-none font-extrabold tracking-wide sm:text-[calc(var(--card-u)*0.6875)]"
            >
              0/{targetCard.requiredCards}
            </span>

            <span style={{ color: 'var(--target-accent)' }}>
              <TargetIcon theme={theme} className="h-7 w-7 sm:size-[calc(var(--card-u)*2.75)]" />
            </span>

            <div
              style={{ borderColor: 'var(--target-divider)' }}
              className="w-full border-t-2 opacity-75"
            />

            <span
              style={{ color: 'var(--target-accent)' }}
              className="w-full pr-0.5 text-right text-lg leading-none font-black sm:pr-[calc(var(--card-u)*0.25)] sm:text-[calc(var(--card-u)*1.75)]"
            >
              {targetCard.targetValue}
            </span>
          </div>
        )}
      </button>
    </div>
  )
}
