import { useDraggable } from '@dnd-kit/core'
import type { Card as CardModel, CardSource } from '../engine'
import { getCardBackClass, getOperatorColorClass, type ThemeId } from '../theme'
import { TargetIcon } from './TargetIcon'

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
  onClick?: () => void
  labelContext?: string
  dragId?: string
  dragData?: DragCardData
  isOverlay?: boolean
}

export function Card({
  card,
  theme,
  selected = false,
  interactive = false,
  showCascadeHeader = false,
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
          'flex h-24 w-full max-w-[4.25rem] select-none items-center justify-center rounded-lg border-2 sm:h-36 sm:w-24 sm:max-w-none sm:rounded-xl',
          getCardBackClass(theme),
        ].join(' ')}
      >
        <TargetIcon
          theme={theme}
          muted
          className={
            theme === 'arcade'
              ? 'h-5 w-5 text-cyan-300/70 sm:h-7 sm:w-7'
              : theme === 'botanical'
                ? 'h-5 w-5 text-amber-200/50 sm:h-7 sm:w-7'
                : 'h-5 w-5 text-amber-300/45 sm:h-7 sm:w-7'
          }
        />
      </div>
    )
  }

  const baseClasses = [
    'paper-card relative flex h-24 w-full max-w-[4.25rem] select-none flex-col items-center justify-center rounded-lg border border-b-[3px] px-1.5 py-1 text-slate-900 transition-all duration-150 sm:h-36 sm:w-24 sm:max-w-none sm:rounded-xl sm:border-b-4 sm:px-2.5 sm:py-2',
    isOverlay
      ? 'w-[4.25rem] rotate-2 scale-105 cursor-grabbing border-amber-400 border-b-amber-500 shadow-2xl ring-2 ring-amber-300/65 sm:w-24 sm:ring-4'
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
        <div className="relative z-10 flex h-full w-full flex-col items-center justify-between py-0.5 tabular-nums">
          <span
            style={{ color: 'var(--target-accent)' }}
            className="text-[10px] leading-none font-extrabold tracking-wide sm:text-[11px]"
          >
            0/{card.requiredCards}
          </span>

          <span style={{ color: 'var(--target-accent)' }}>
            <TargetIcon theme={theme} className="h-7 w-7 sm:h-11 sm:w-11" />
          </span>

          <div
            style={{ borderColor: 'var(--target-divider)' }}
            className="w-full border-t-2 opacity-75"
          />

          <span
            style={{ color: 'var(--target-accent)' }}
            className="w-full pr-0.5 text-right text-lg leading-none font-black sm:pr-1 sm:text-[1.75rem]"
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
        aria-label={`Carta objetivo ${card.targetValue}, necesita ${card.requiredCards} cartas${labelContext ? ` (${labelContext})` : ''}`}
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
          className="absolute inset-x-0 top-0 z-20 flex items-center justify-center gap-0.5 rounded-t-[7px] border-b border-stone-300/80 bg-stone-100/95 px-1 py-0.5 text-[10px] leading-none font-extrabold text-slate-800 tabular-nums sm:gap-1 sm:rounded-t-[10px] sm:px-1.5 sm:text-xs"
        >
          <span>{a}</span>
          <span className={opColorClass}>{op}</span>
          <span>{b}</span>
        </div>
      )}

      <div className="relative z-10 flex w-full flex-col items-center tabular-nums">
        <div className="grid w-full grid-cols-[0.85rem_1fr] items-baseline gap-x-0.5 px-0.5 text-right text-base leading-tight font-extrabold text-slate-900 sm:grid-cols-[1.15rem_1fr] sm:text-[1.7rem]">
          <span aria-hidden="true" />
          <span>{a}</span>
          <span className={`text-center text-sm font-black sm:text-2xl ${opColorClass}`}>
            {op}
          </span>
          <span>{b}</span>
        </div>

        <div className="mt-1 w-full border-t-2 border-slate-800/80 sm:mt-1.5" />

        <div className="mt-0.5 flex h-5 w-full items-center justify-end pr-0.5 sm:mt-1 sm:h-7">
          {card.resultRevealed && (
            <span
              style={{ color: 'var(--revealed-result)' }}
              className="text-base leading-none font-black sm:text-[1.65rem]"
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
