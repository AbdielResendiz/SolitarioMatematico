import type { Card as CardModel } from '../engine'
import { getCardBackClass, type ThemeId } from '../theme'
import { Card } from './Card'
import { TargetIcon } from './TargetIcon'

interface StockPileProps {
  stockCount: number
  waste: CardModel[]
  /** Cards turned per draw; above 1 the waste is shown as a 3-card fan. */
  drawCount: number
  /** Recycles left (`null` = unlimited). */
  recyclesLeft: number | null
  theme: ThemeId
  canRecycle: boolean
  isWasteSelected: boolean
  onDrawOrRecycle: () => void
  onSelectWaste: () => void
}

/**
 * Stock (draw pile) and waste. The waste shows its last cards cascaded diagonally
 * (3 when drawing several at a time, 2 otherwise); only the top one is interactive and draggable.
 * The stock shows the remaining recycles ("↻ 2") and, once empty with no recycles left, "Sin reciclados".
 */
export function StockPile({
  stockCount,
  waste,
  drawCount,
  recyclesLeft,
  theme,
  canRecycle,
  isWasteSelected,
  onDrawOrRecycle,
  onSelectWaste,
}: StockPileProps) {
  const fanSize = drawCount > 1 ? 3 : 2
  const visibleWaste = waste.slice(-fanSize)
  // Anchor the top card to the last fan slot so it never moves while older cards appear
  const firstSlot = fanSize - visibleWaste.length
  const stockDisabled = stockCount === 0 && !canRecycle
  const outOfRecycles = stockCount === 0 && !canRecycle && waste.length > 0 && recyclesLeft === 0
  const drawAmount = Math.min(Math.max(1, drawCount), stockCount)
  const recyclesText = recyclesLeft === null ? '∞' : String(recyclesLeft)

  const stockLabel =
    stockCount > 0
      ? `Robar ${drawAmount} ${drawAmount === 1 ? 'carta' : 'cartas'} del mazo (${stockCount} restantes)`
      : canRecycle
        ? `Reciclar descarte al mazo${recyclesLeft === null ? '' : ` (quedan ${recyclesLeft})`}`
        : outOfRecycles
          ? 'Mazo vacío, sin reciclados restantes'
          : 'Mazo vacío'

  return (
    <div className="flex w-full items-end justify-end gap-2 sm:gap-[calc(var(--card-u)*1.25)]">
      {/* Waste: last cards cascaded, top one playable */}
      <div className="flex flex-col items-center gap-1">
        {visibleWaste.length > 0 ? (
          <div
            className="relative"
            style={{
              width: `calc(var(--card-w) + ${fanSize - 1} * var(--fan-dx))`,
              height: `calc(var(--card-h) + ${fanSize - 1} * var(--card-peek))`,
            }}
          >
            {visibleWaste.map((card, idx) => {
              const isTop = idx === visibleWaste.length - 1
              const slot = firstSlot + idx
              return (
                <div
                  key={card.id}
                  style={{
                    left: `calc(${slot} * var(--fan-dx))`,
                    top: `calc(${slot} * var(--card-peek))`,
                    zIndex: idx + 1,
                  }}
                  className={['absolute', isTop ? '' : 'brightness-90'].join(' ')}
                >
                  <Card
                    card={card}
                    theme={theme}
                    interactive={isTop}
                    selected={isTop && isWasteSelected}
                    showCascadeHeader={!isTop && card.kind === 'operation'}
                    onClick={isTop ? onSelectWaste : undefined}
                    dragId={isTop ? `waste-${card.id}` : undefined}
                    dragData={
                      isTop ? { source: { type: 'waste' }, cards: [card] } : undefined
                    }
                    labelContext="descarte"
                  />
                </div>
              )
            })}
          </div>
        ) : (
          <div
            aria-label="Pila de descarte vacía"
            style={{
              backgroundColor: 'var(--slot-bg)',
              borderColor: 'var(--slot-border)',
            }}
            className="flex h-(--card-h) w-(--card-w) items-center justify-center rounded-lg border-2 border-dashed text-[10px] font-medium text-slate-300/55 sm:rounded-xl sm:text-xs"
          >
            Descarte
          </div>
        )}
        <span className="text-[10px] font-medium text-slate-200/75 sm:text-[11px]">
          Descarte ({waste.length})
        </span>
      </div>

      {/* Stock pile on the right */}
      <div className="flex flex-col items-center gap-1">
        <button
          type="button"
          onClick={onDrawOrRecycle}
          disabled={stockDisabled}
          aria-label={stockLabel}
          style={
            stockCount === 0
              ? { backgroundColor: 'var(--slot-bg)', borderColor: 'var(--slot-border)' }
              : undefined
          }
          className={[
            'relative flex h-(--card-h) w-(--card-w) flex-col items-center justify-center gap-1 rounded-lg border-2 px-0.5 text-center transition sm:rounded-xl',
            stockCount > 0
              ? [getCardBackClass(theme), 'cursor-pointer hover:-translate-y-0.5'].join(' ')
              : canRecycle
                ? 'cursor-pointer border-dashed border-amber-300/70 text-amber-200 hover:bg-amber-400/10'
                : 'cursor-not-allowed border-dashed text-slate-300/40',
          ].join(' ')}
        >
          {stockCount > 0 ? (
            <>
              <TargetIcon
                theme={theme}
                muted
                className="h-5 w-5 text-amber-200/60 sm:size-[calc(var(--card-u)*1.75)]"
              />
              <span className="rounded-full bg-slate-950/75 px-2 py-0.5 text-[11px] font-extrabold text-amber-200 shadow ring-1 ring-amber-300/30 sm:px-2.5 sm:text-xs">
                {stockCount}
              </span>
            </>
          ) : canRecycle ? (
            <>
              <span aria-hidden="true" className="text-xl sm:text-2xl">
                ↻
              </span>
              <span className="text-[10px] font-semibold sm:text-xs">Reciclar</span>
            </>
          ) : outOfRecycles ? (
            <span className="text-[8px] leading-tight font-semibold tracking-tight break-words sm:text-xs sm:tracking-normal">
              Sin reciclados
            </span>
          ) : (
            <span className="text-[10px] font-medium sm:text-xs">Vacío</span>
          )}

          {/* Remaining recycles badge */}
          <span
            aria-hidden="true"
            className={[
              'absolute -top-2 -right-1.5 rounded-full px-1.5 py-0.5 text-[10px] leading-none font-extrabold tabular-nums shadow ring-1 sm:-top-2.5 sm:-right-2 sm:px-2 sm:text-[11px]',
              recyclesLeft === 0
                ? 'bg-slate-800 text-slate-300 ring-slate-500/50'
                : 'bg-amber-300 text-slate-950 ring-amber-100/60',
            ].join(' ')}
          >
            ↻ {recyclesText}
          </span>
        </button>
        <span className="text-[10px] font-medium text-slate-200/75 sm:text-[11px]">
          Mazo{drawCount > 1 ? ` (+${drawCount})` : ''}
        </span>
      </div>
    </div>
  )
}
