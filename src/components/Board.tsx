import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { useState } from 'react'
import { canRecycleStock, type Card as CardModel, type CardSource, type GameState } from '../engine'
import { formatCardLabel, isSameSource, type GameFeedback } from '../hooks/useGame'
import { THEMES, type ThemeId } from '../theme'
import { Card, type DragCardData } from './Card'
import { EquationSlot } from './EquationSlot'
import { StockPile } from './StockPile'
import { TableauColumn } from './TableauColumn'

interface BoardProps {
  state: GameState
  theme: ThemeId
  selectedSource: CardSource | null
  selectedCard: CardModel | null
  feedback: GameFeedback | null
  onSelectWaste: () => void
  onTableauClick: (columnIndex: number, cardIndex?: number) => void
  onDropOnTableau: (source: CardSource, targetColumnIndex: number) => boolean
  onDropOnFoundation: (slotIndex: number, source: CardSource) => boolean
  onSelectFoundation: (slotIndex: number) => void
  onDrawOrRecycle: () => void
}

export function Board({
  state,
  theme,
  selectedSource,
  selectedCard,
  feedback,
  onSelectWaste,
  onTableauClick,
  onDropOnTableau,
  onDropOnFoundation,
  onSelectFoundation,
  onDrawOrRecycle,
}: BoardProps) {
  const [activeDrag, setActiveDrag] = useState<DragCardData | null>(null)
  const iconLabel = THEMES[theme].iconName

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 120, tolerance: 6 },
    }),
  )

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as DragCardData | undefined
    if (data) {
      setActiveDrag(data)
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const dragData = event.active.data.current as DragCardData | undefined
    const overData = event.over?.data.current as
      | { type: 'foundation'; slotIndex: number }
      | { type: 'tableau'; columnIndex: number }
      | undefined

    setActiveDrag(null)

    if (!dragData || !overData) return

    if (overData.type === 'foundation') {
      onDropOnFoundation(overData.slotIndex, dragData.source)
    } else if (overData.type === 'tableau') {
      onDropOnTableau(dragData.source, overData.columnIndex)
    }
  }

  const handleDragCancel = () => {
    setActiveDrag(null)
  }

  const highlightedCard = activeDrag?.cards[0] ?? selectedCard

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <main className="mx-auto flex w-full max-w-[36rem] flex-1 flex-col gap-3.5 px-2 py-3 sm:gap-5 sm:px-4 sm:py-6">
        {/* Status / Feedback live region */}
        <div className="min-h-8">
          <div
            aria-live="polite"
            style={!feedback && !highlightedCard ? { backgroundColor: 'var(--panel-bg)' } : undefined}
            className={[
              'flex items-center justify-center rounded-xl px-3 py-1.5 text-center text-[11px] font-medium sm:px-4 sm:py-2 sm:text-sm',
              feedback
                ? feedback.type === 'error'
                  ? 'bg-rose-950/75 text-rose-100 ring-1 ring-rose-400/50'
                  : feedback.type === 'success'
                    ? 'bg-emerald-950/70 text-emerald-100 ring-1 ring-emerald-300/40'
                    : 'bg-amber-950/55 text-amber-100 ring-1 ring-amber-300/40'
                : highlightedCard
                  ? 'bg-amber-950/55 text-amber-100 ring-1 ring-amber-300/40'
                  : 'text-slate-200/85 ring-1 ring-white/10',
            ].join(' ')}
          >
            {feedback
              ? feedback.message
              : highlightedCard
                ? highlightedCard.kind === 'target'
                  ? `Carta de ${iconLabel} (${highlightedCard.targetValue}) — colócala en un espacio vacío.`
                  : `Carta (${formatCardLabel(highlightedCard)}) — apílala en su pila objetivo o sobre otra igual.`
                : `Sube las cartas de ${iconLabel} arriba y apila las operaciones con el mismo resultado.`}
          </div>
        </div>

        {/* Top Row: Waste + Stock */}
        <section aria-label="Mazo y descarte">
          <StockPile
            stockCount={state.stock.length}
            waste={state.waste}
            theme={theme}
            canRecycle={canRecycleStock(state)}
            isWasteSelected={isSameSource(selectedSource, { type: 'waste' })}
            onDrawOrRecycle={onDrawOrRecycle}
            onSelectWaste={onSelectWaste}
          />
        </section>

        {/* Middle Row: 5 Foundation Slots (always 5 columns side-by-side) */}
        <section aria-label="Espacios objetivo" className="pt-1.5 sm:pt-2">
          <div className="grid grid-cols-5 items-start justify-items-center gap-1.5 sm:gap-4">
            {state.foundations.map((slot, slotIdx) => (
              <EquationSlot
                key={slotIdx}
                slotIndex={slotIdx}
                slot={slot}
                theme={theme}
                selectedCard={highlightedCard}
                isError={feedback?.type === 'error' && feedback.slotIndex === slotIdx}
                onSelect={onSelectFoundation}
              />
            ))}
          </div>
        </section>

        {/* Bottom Row: 5 Solitaire Tableau Columns (aligned directly below the 5 slots) */}
        <section aria-label="Columnas de cartas" className="pt-0.5 pb-8 sm:pt-1">
          <div className="grid grid-cols-5 items-start justify-items-center gap-1.5 sm:gap-4">
            {state.tableau.map((column, colIdx) => (
              <TableauColumn
                key={colIdx}
                columnIndex={colIdx}
                cards={column}
                theme={theme}
                selectedSource={selectedSource}
                onCardClick={(cardIdx) => onTableauClick(colIdx, cardIdx)}
              />
            ))}
          </div>
        </section>
      </main>

      {/* Floating card / stack preview while dragging */}
      <DragOverlay dropAnimation={null}>
        {activeDrag ? (
          <div className="pointer-events-none flex flex-col items-center">
            {activeDrag.cards.map((card, idx) => (
              <div
                key={card.id}
                style={{ zIndex: idx + 1 }}
                className={idx === 0 ? '' : '-mt-[4.35rem] sm:-mt-[6.25rem]'}
              >
                <Card
                  card={card}
                  theme={theme}
                  isOverlay
                  showCascadeHeader={
                    idx < activeDrag.cards.length - 1 && card.kind === 'operation'
                  }
                />
              </div>
            ))}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
