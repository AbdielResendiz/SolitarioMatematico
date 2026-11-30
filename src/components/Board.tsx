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
import { useState, type CSSProperties } from 'react'
import {
  canMoveToTableau,
  canPlaceOnFoundation,
  canRecycleStock,
  isBonusColumn,
  isBonusSlot,
  type Card as CardModel,
  type CardSource,
  type GameState,
} from '../engine'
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
  /** Playing but no move left: the status line says so (the dialog may have been dismissed). */
  isStuck?: boolean
  onSelectWaste: () => void
  onTableauClick: (columnIndex: number, cardIndex?: number) => void
  onDropOnTableau: (source: CardSource, targetColumnIndex: number) => boolean
  onDropOnFoundation: (slotIndex: number, source: CardSource) => boolean
  onSelectFoundation: (slotIndex: number) => void
  onDrawOrRecycle: () => void
}

/**
 * Inline grid template with `count` equal columns that can shrink below their content (no horizontal overflow).
 * Both rows use it, so foundation spaces sit exactly above tableau columns.
 */
function gridColumns(count: number): CSSProperties {
  return { gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }
}

/**
 * The whole play area: status line, stock/waste, foundation spaces and tableau columns,
 * wrapped in the drag-and-drop context. Grids follow the real sizes in `state`
 * (`foundations.length`, `tableau.length`). Destinations are highlighted only when the engine
 * accepts the dragged or selected card there (`canPlaceOnFoundation` / `canMoveToTableau`).
 */
export function Board({
  state,
  theme,
  selectedSource,
  selectedCard,
  feedback,
  isStuck = false,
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

  // What would be moved: the card being dragged, or else the selected one
  const activeSource = activeDrag?.source ?? selectedSource
  const columnCount = state.tableau.length
  const emptyColumnRule = state.bonusColumnUnlocked
    ? `Una columna vacía solo acepta cartas de ${iconLabel} (salvo la columna extra).`
    : `Una columna vacía solo acepta cartas de ${iconLabel}.`

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <main className="mx-auto flex w-full max-w-[42rem] flex-1 flex-col gap-3.5 px-(--board-pad) py-3 sm:gap-5 sm:py-6">
        {/* Status / Feedback live region */}
        <div className="min-h-8">
          <div
            aria-live="polite"
            style={!feedback && !highlightedCard && !isStuck ? { backgroundColor: 'var(--panel-bg)' } : undefined}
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
                  : isStuck
                    ? 'bg-rose-950/75 text-rose-100 ring-1 ring-rose-400/50'
                    : 'text-slate-200/85 ring-1 ring-white/10',
            ].join(' ')}
          >
            {feedback
              ? feedback.message
              : highlightedCard
                ? highlightedCard.kind === 'target'
                  ? `Carta de ${iconLabel} (${highlightedCard.targetValue}) — colócala en un espacio vacío de arriba o en una columna vacía.`
                  : `Carta (${formatCardLabel(highlightedCard)}) — apílala en su pila objetivo o sobre otra igual${state.bonusColumnUnlocked ? ', o llévala a la columna extra vacía' : ''}. ${emptyColumnRule}`
                : isStuck
                  ? 'Sin movimientos disponibles: deshaz una jugada o empieza otra partida.'
                  : `Sube las cartas de ${iconLabel} arriba y apila las operaciones con el mismo resultado. ${emptyColumnRule}`}
          </div>
        </div>

        {/* Top Row: Waste + Stock */}
        <section aria-label="Mazo y descarte">
          <StockPile
            stockCount={state.stock.length}
            waste={state.waste}
            drawCount={state.drawCount}
            recyclesLeft={state.recyclesLeft}
            theme={theme}
            canRecycle={canRecycleStock(state)}
            isWasteSelected={isSameSource(selectedSource, { type: 'waste' })}
            onDrawOrRecycle={onDrawOrRecycle}
            onSelectWaste={onSelectWaste}
          />
        </section>

        {/* Middle Row: foundation spaces (last one may be the locked bonus space), same grid as the columns below */}
        <section aria-label="Espacios objetivo" className="pt-1.5 sm:pt-2">
          <div
            style={gridColumns(columnCount)}
            className="grid items-start justify-items-center gap-(--grid-gap)"
          >
            {state.foundations.map((slot, slotIdx) => {
              const isBonus = isBonusSlot(state, slotIdx)
              return (
                <div key={slotIdx} className="flex w-full justify-center">
                  <EquationSlot
                    slotIndex={slotIdx}
                    slot={slot}
                    theme={theme}
                    acceptsSource={
                      activeSource !== null && canPlaceOnFoundation(state, activeSource, slotIdx)
                    }
                    isBonus={isBonus}
                    isLocked={isBonus && !state.bonusSlotUnlocked}
                    isError={feedback?.type === 'error' && feedback.slotIndex === slotIdx}
                    onSelect={onSelectFoundation}
                  />
                </div>
              )
            })}
          </div>
        </section>

        {/* Bottom Row: tableau columns (the last one may be the locked bonus column) */}
        <section aria-label="Columnas de cartas" className="pt-2 pb-8 sm:pt-3">
          <div
            style={gridColumns(columnCount)}
            className="grid items-start justify-items-center gap-(--grid-gap)"
          >
            {state.tableau.map((column, colIdx) => {
              const isBonus = isBonusColumn(state, colIdx)
              return (
                <TableauColumn
                  key={colIdx}
                  columnIndex={colIdx}
                  cards={column}
                  theme={theme}
                  selectedSource={selectedSource}
                  acceptsSource={
                    activeSource !== null && canMoveToTableau(state, activeSource, colIdx)
                  }
                  isBonus={isBonus}
                  isLocked={isBonus && !state.bonusColumnUnlocked}
                  onCardClick={(cardIdx) => onTableauClick(colIdx, cardIdx)}
                />
              )
            })}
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
                className={idx === 0 ? '' : 'card-overlap'}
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
