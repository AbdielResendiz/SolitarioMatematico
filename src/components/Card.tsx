import { useDraggable } from '@dnd-kit/core'
import type { Card as CardModel, CardSource } from '../engine'
import { getCardBackClass, getOperatorColorClass, type ThemeId } from '../theme'
import { TargetIcon } from './TargetIcon'

/** Payload attached to a draggable card: where it comes from and the stack that travels with it. */
export interface DragCardData {
  source: CardSource
  cards: CardModel[]
}

interface CardProps {
  card: CardModel
  theme: ThemeId
  selected?: boolean
  interactive?: boolean
  showCascadeHeader?: boolean
  /** Target cards only: operations already stacked on it (shown as `progress/requiredCards`). */
  progress?: number
  onClick?: () => void
  labelContext?: string
  dragId?: string
  dragData?: DragCardData
  isOverlay?: boolean
}

/**
 * A single card (face-down back, target or operation). Sized by the board CSS variables
 * (`--card-w`, `--card-h`) so it shrinks to fit 6 columns on small phones.
 * It is a button (and draggable when `dragId` is set) only if `interactive` and not `isOverlay`;
 * `showCascadeHeader` prints the expression in a top strip so it stays readable when covered by the next card.
 */
export function Card({
  card,
  theme,
  selected = false,
  interactive = false,
  showCascadeHeader = false,
  progress = 0,
  onClick,
  labelContext,
  dragId,
  dragData,
  isOverlay = false,
}: CardProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: dragId ?? `static-${card.id}`,
    data: dragData,
    disabled: !dragId || !interactive || isOverlay,
  })

  if (!card.faceUp) {
    return (
      <div
        aria-hidden="true"
        className={[
          'flex h-(--card-h) w-(--card-w) max-w-full select-none items-center justify-center rounded-lg border-2 sm:rounded-xl',
          getCardBackClass(theme),
        ].join(' ')}
      >
        <TargetIcon
          theme={theme}
          muted
          className={
            theme === 'arcade'
              ? 'h-5 w-5 text-cyan-300/70 sm:size-[calc(var(--card-u)*1.75)]'
              : theme === 'botanical'
                ? 'h-5 w-5 text-amber-200/50 sm:size-[calc(var(--card-u)*1.75)]'
                : 'h-5 w-5 text-amber-300/45 sm:size-[calc(var(--card-u)*1.75)]'
          }
        />
      </div>
    )
  }

  const baseClasses = [
    'paper-card relative flex h-(--card-h) w-(--card-w) max-w-full select-none flex-col items-center justify-center rounded-lg border border-b-[3px] px-1 py-1 text-slate-900 transition duration-150 sm:rounded-xl sm:border-b-4 sm:px-[calc(var(--card-u)*0.625)] sm:py-[calc(var(--card-u)*0.5)]',
    isOverlay
      ? 'rotate-2 scale-105 cursor-grabbing border-amber-400 border-b-amber-500 shadow-2xl ring-2 ring-amber-300/65 sm:ring-4'
      : selected
        ? '-translate-y-1 border-amber-400 border-b-amber-500 shadow-xl ring-2 ring-amber-300/65 sm:-translate-y-1.5 sm:ring-4'
        : 'shadow-[0_4px_12px_rgba(0,0,0,0.26)] hover:-translate-y-0.5 hover:border-amber-400 sm:shadow-[0_6px_16px_rgba(0,0,0,0.28)]',
    isDragging ? 'opacity-25' : '',
    interactive && !isOverlay ? 'cursor-grab active:cursor-grabbing' : 'cursor-default',
  ].join(' ')

  const innerFrame = (
    <span
      aria-hidden="true"
      className={[
        'paper-card-inner pointer-events-none absolute inset-[3px] rounded-[6px] sm:inset-1 sm:rounded-[9px]',
        theme === 'botanical' ? 'border-double border sm:border-2' : 'border',
      ].join(' ')}
    />
  )

  if (card.kind === 'target') {
    const targetContent = (
      <>
        {innerFrame}

        {showCascadeHeader && (
          <div
            aria-hidden="true"
            style={{ color: 'var(--target-accent)' }}
            className="absolute inset-x-0 top-0 z-20 flex items-center justify-center gap-1 whitespace-nowrap rounded-t-[7px] border-b border-stone-300/80 bg-stone-100/95 px-0.5 py-0.5 text-[10px] leading-none font-extrabold tabular-nums sm:rounded-t-[10px] sm:px-[calc(var(--card-u)*0.375)] sm:text-[calc(var(--card-u)*0.75)]"
          >
            <TargetIcon theme={theme} className="h-3 w-3 sm:size-[calc(var(--card-u)*0.875)]" />
            <span>{card.targetValue}</span>
            <span className="opacity-75">
              {progress}/{card.requiredCards}
            </span>
          </div>
        )}

        <div className="relative z-10 flex h-full w-full flex-col items-center justify-between py-0.5 tabular-nums">
          <span
            style={{ color: 'var(--target-accent)' }}
            className="text-[10px] leading-none font-extrabold tracking-wide sm:text-[calc(var(--card-u)*0.6875)]"
          >
            {progress}/{card.requiredCards}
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
            {card.targetValue}
          </span>
        </div>
      </>
    )

    if (!interactive || isOverlay) {
      return <div className={baseClasses}>{targetContent}</div>
    }

    return (
      <button
        ref={dragId ? setNodeRef : undefined}
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        aria-label={`Carta objetivo ${card.targetValue}, ${progress} de ${card.requiredCards} cartas${labelContext ? ` (${labelContext})` : ''}`}
        className={baseClasses}
        {...(dragId ? { ...attributes, ...listeners } : {})}
      >
        {targetContent}
      </button>
    )
  }

  const { a, op, b } = card.expression
  const opColorClass = getOperatorColorClass(op, theme)

  const opContent = (
    <>
      {innerFrame}

      {showCascadeHeader && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 z-20 flex items-center justify-center gap-px whitespace-nowrap rounded-t-[7px] border-b border-stone-300/80 bg-stone-100/95 px-0.5 py-0.5 text-[10px] leading-none font-extrabold text-slate-800 tabular-nums sm:gap-[calc(var(--card-u)*0.25)] sm:rounded-t-[10px] sm:px-[calc(var(--card-u)*0.375)] sm:text-[calc(var(--card-u)*0.75)]"
        >
          <span>{a}</span>
          <span className={opColorClass}>{op}</span>
          <span>{b}</span>
        </div>
      )}

      <div className="relative z-10 flex w-full flex-col items-center tabular-nums">
        <div className="grid w-full grid-cols-[0.7rem_1fr] items-baseline gap-x-0.5 px-0.5 text-right text-sm leading-tight font-extrabold text-slate-900 sm:grid-cols-[calc(var(--card-u)*1.15)_1fr] sm:text-[calc(var(--card-u)*1.7)]">
          <span aria-hidden="true" />
          <span>{a}</span>
          <span className={`text-center text-xs font-black sm:text-[calc(var(--card-u)*1.5)] ${opColorClass}`}>
            {op}
          </span>
          <span>{b}</span>
        </div>

        <div className="mt-1 w-full border-t-2 border-slate-800/80 sm:mt-[calc(var(--card-u)*0.375)]" />

        <div className="mt-0.5 flex h-5 w-full items-center justify-end pr-0.5 sm:mt-[calc(var(--card-u)*0.25)] sm:h-[calc(var(--card-u)*1.75)]">
          {card.resultRevealed && (
            <span
              style={{ color: 'var(--revealed-result)' }}
              className="text-sm leading-none font-black sm:text-[calc(var(--card-u)*1.65)]"
            >
              {card.value}
            </span>
          )}
        </div>
      </div>
    </>
  )

  if (!interactive || isOverlay) {
    return <div className={baseClasses}>{opContent}</div>
  }

  return (
    <button
      ref={dragId ? setNodeRef : undefined}
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={`Carta ${a} ${op} ${b}${card.resultRevealed ? ` igual a ${card.value}` : ''}${labelContext ? ` (${labelContext})` : ''}`}
      className={baseClasses}
      {...(dragId ? { ...attributes, ...listeners } : {})}
    >
      {opContent}
    </button>
  )
}
