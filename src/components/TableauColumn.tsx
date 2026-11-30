import { useDroppable } from '@dnd-kit/core'
import { BONUS_COLUMN_COST, type Card as CardModel, type CardSource } from '../engine'
import type { ThemeId } from '../theme'
import { BonusPlaceholder, ExtraTag } from './BonusPlaceholder'
import { Card } from './Card'

interface TableauColumnProps {
  columnIndex: number
  cards: CardModel[]
  theme: ThemeId
  selectedSource: CardSource | null
  /**
   * True when the card(s) currently dragged or selected can legally land here
   * (`canMoveToTableau`). Only then is the column highlighted as a destination.
   */
  acceptsSource: boolean
  /** True for the extra 6th column (locked until the player pays for it). */
  isBonus?: boolean
  /** Locked bonus column: rejects drops and a click asks to unlock it. */
  isLocked?: boolean
  /** Click on the empty column (no `cardIndex`) or on one of its cards. */
  onCardClick: (cardIndex?: number) => void
}

/**
 * One tableau column: a droppable stack of overlapping cards, an empty drop zone,
 * or (for the bonus column) a locked placeholder.
 * The destination highlight depends on `acceptsSource`, not just on the pointer hovering it,
 * so an empty column never looks like a valid target for a card the engine would reject.
 */
export function TableauColumn({
  columnIndex,
  cards,
  theme,
  selectedSource,
  acceptsSource,
  isBonus = false,
  isLocked = false,
  onCardClick,
}: TableauColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `tableau-${columnIndex}`,
    data: { type: 'tableau', columnIndex },
    disabled: isLocked,
  })

  const isTarget = acceptsSource && isOver

  if (isLocked) {
    return (
      <BonusPlaceholder
        label={`Columna extra bloqueada. Desbloquear por ${BONUS_COLUMN_COST} puntos`}
        badge={`−${BONUS_COLUMN_COST}`}
        onClick={() => onCardClick()}
      />
    )
  }

  if (cards.length === 0) {
    return (
      <button
        ref={setNodeRef}
        type="button"
        onClick={() => onCardClick()}
        aria-label={`Columna ${columnIndex + 1}${isBonus ? ' extra' : ''} vacía${acceptsSource ? ', mover carta aquí' : ''}`}
        style={
          !isTarget && !acceptsSource
            ? { backgroundColor: 'var(--slot-bg)', borderColor: 'var(--slot-border)' }
            : undefined
        }
        className={[
          'flex h-(--card-h) w-(--card-w) max-w-full items-center justify-center rounded-lg border-2 border-dashed text-[10px] font-semibold transition-all sm:rounded-xl sm:text-xs',
          isTarget
            ? 'scale-105 cursor-pointer border-amber-300 bg-amber-300/20 text-amber-100 ring-2 ring-amber-300/45 sm:ring-4'
            : acceptsSource
              ? 'cursor-pointer border-amber-300/80 bg-amber-300/10 text-amber-200 hover:bg-amber-300/20'
              : isBonus
                ? 'cursor-default border-amber-300/35 text-amber-200/60'
                : 'cursor-default text-slate-300/45',
        ].join(' ')}
      >
        {acceptsSource ? 'Soltar' : isBonus ? 'Extra' : 'Vacía'}
      </button>
    )
  }

  const selectedStartIndex =
    selectedSource?.type === 'tableau' && selectedSource.columnIndex === columnIndex
      ? (selectedSource.cardIndex ?? cards.length - 1)
      : null

  return (
    <div
      ref={setNodeRef}
      className={[
        'relative flex w-full flex-col items-center rounded-xl transition-all sm:rounded-2xl sm:p-0.5',
        isTarget
          ? 'ring-2 ring-amber-300/65 sm:ring-4'
          : acceptsSource
            ? 'ring-2 ring-amber-300/30'
            : isBonus
              ? 'ring-1 ring-amber-300/25'
              : '',
      ].join(' ')}
    >
      {isBonus && <ExtraTag />}
      {cards.map((card, idx) => {
        const isTop = idx === cards.length - 1
        const prevCard = idx > 0 ? cards[idx - 1] : null
        const isSelected = selectedStartIndex !== null && idx >= selectedStartIndex

        const overlapClass =
          idx === 0 ? '' : prevCard?.faceUp ? 'card-overlap' : 'card-overlap-down'

        const movableSlice = card.faceUp ? cards.slice(idx) : []
        // Operations of its value stacked on a target card in this column count as its progress
        const progress =
          card.kind === 'target' &&
          movableSlice
            .slice(1)
            .every((c) => c.faceUp && c.kind === 'operation' && c.value === card.targetValue)
            ? movableSlice.length - 1
            : 0

        return (
          <div
            key={card.id}
            style={{ zIndex: idx + 1 }}
            className={`relative flex w-full justify-center ${overlapClass}`}
          >
            <Card
              card={card}
              theme={theme}
              interactive={card.faceUp}
              selected={isSelected}
              showCascadeHeader={card.faceUp && !isTop}
              progress={progress}
              onClick={card.faceUp ? () => onCardClick(idx) : undefined}
              dragId={card.faceUp ? `tableau-${columnIndex}-${card.id}` : undefined}
              dragData={
                card.faceUp
                  ? {
                      source: { type: 'tableau', columnIndex, cardIndex: idx },
                      cards: movableSlice,
                    }
                  : undefined
              }
              labelContext={`columna ${columnIndex + 1}`}
            />
          </div>
        )
      })}
    </div>
  )
}
