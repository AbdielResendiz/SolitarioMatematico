import { useDroppable } from '@dnd-kit/core'
import type { Card as CardModel, CardSource } from '../engine'
import type { ThemeId } from '../theme'
import { Card } from './Card'

interface TableauColumnProps {
  columnIndex: number
  cards: CardModel[]
  theme: ThemeId
  selectedSource: CardSource | null
  onCardClick: (cardIndex?: number) => void
}

export function TableauColumn({
  columnIndex,
  cards,
  theme,
  selectedSource,
  onCardClick,
}: TableauColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `tableau-${columnIndex}`,
    data: { type: 'tableau', columnIndex },
  })

  const hasSelectedOther =
    selectedSource !== null &&
    !(selectedSource.type === 'tableau' && selectedSource.columnIndex === columnIndex)

  if (cards.length === 0) {
    return (
      <button
        ref={setNodeRef}
        type="button"
        onClick={() => onCardClick()}
        aria-label={`Columna ${columnIndex + 1} vacía${hasSelectedOther ? ', mover carta aquí' : ''}`}
        style={
          !isOver && !hasSelectedOther
            ? { backgroundColor: 'var(--slot-bg)', borderColor: 'var(--slot-border)' }
            : undefined
        }
        className={[
          'flex h-24 w-full max-w-[4.25rem] items-center justify-center rounded-lg border-2 border-dashed text-[10px] font-semibold transition-all sm:h-36 sm:w-24 sm:max-w-none sm:rounded-xl sm:text-xs',
          isOver
            ? 'scale-105 cursor-pointer border-amber-300 bg-amber-300/20 text-amber-100 ring-2 ring-amber-300/45 sm:ring-4'
            : hasSelectedOther
              ? 'cursor-pointer border-amber-300/80 bg-amber-300/10 text-amber-200 hover:bg-amber-300/20'
              : 'cursor-default text-slate-300/45',
        ].join(' ')}
      >
        {isOver || hasSelectedOther ? 'Soltar' : 'Vacía'}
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
        'flex w-full flex-col items-center rounded-xl transition-all sm:rounded-2xl sm:p-0.5',
        isOver ? 'ring-2 ring-amber-300/65 sm:ring-4' : '',
      ].join(' ')}
    >
      {cards.map((card, idx) => {
        const isTop = idx === cards.length - 1
        const prevCard = idx > 0 ? cards[idx - 1] : null
        const isSelected = selectedStartIndex !== null && idx >= selectedStartIndex

        const overlapClass =
          idx === 0
            ? ''
            : prevCard?.faceUp
              ? '-mt-[4.35rem] sm:-mt-[6.25rem]'
              : '-mt-[5.15rem] sm:-mt-[7rem]'

        const movableSlice = card.faceUp ? cards.slice(idx) : []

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
              showCascadeHeader={card.faceUp && !isTop && card.kind === 'operation'}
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
