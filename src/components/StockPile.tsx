import type { Card as CardModel } from '../engine'
import { getCardBackClass, type ThemeId } from '../theme'
import { Card } from './Card'
import { TargetIcon } from './TargetIcon'

interface StockPileProps {
  stockCount: number
  waste: CardModel[]
  theme: ThemeId
  canRecycle: boolean
  isWasteSelected: boolean
  onDrawOrRecycle: () => void
  onSelectWaste: () => void
}

const VISIBLE_WASTE_CARDS = 3

export function StockPile({
  stockCount,
  waste,
  theme,
  canRecycle,
  isWasteSelected,
  onDrawOrRecycle,
  onSelectWaste,
}: StockPileProps) {
  const visibleWaste = waste.slice(-VISIBLE_WASTE_CARDS)
  const stockDisabled = stockCount === 0 && !canRecycle

  const stockLabel =
    stockCount > 0
      ? `Robar carta del mazo (${stockCount} restantes)`
      : canRecycle
        ? 'Reciclar descarte al mazo'
        : 'Mazo vacío'

  return (
    <div className="flex w-full items-start justify-end gap-2 sm:gap-5">
      {/* Waste cards on the left of the stock, separated cleanly so all 3 equations are readable */}
      <div className="flex flex-col items-end gap-1">
        {visibleWaste.length > 0 ? (
          <div className="flex items-center justify-end gap-1.5 sm:gap-3">
            {visibleWaste.map((card, idx) => {
              const isTop = idx === visibleWaste.length - 1
              return (
                <div
                  key={card.id}
                  className={[
                    'relative w-[4rem] sm:w-24',
                    isTop ? '' : 'opacity-70',
                  ].join(' ')}
                >
                  <Card
                    card={card}
                    theme={theme}
                    interactive={isTop}
                    selected={isTop && isWasteSelected}
                    onClick={isTop ? onSelectWaste : undefined}
                    dragId={isTop ? `waste-${card.id}` : undefined}
                    dragData={
                      isTop
                        ? { source: { type: 'waste' }, cards: [card] }
                        : undefined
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
            className="flex h-24 w-[4rem] items-center justify-center rounded-lg border-2 border-dashed text-[10px] font-medium text-slate-300/55 sm:h-36 sm:w-24 sm:rounded-xl sm:text-xs"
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
            'relative flex h-24 w-[4rem] flex-col items-center justify-center gap-1 rounded-lg border-2 transition-all sm:h-36 sm:w-24 sm:rounded-xl',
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
                className="h-5 w-5 text-amber-200/60 sm:h-7 sm:w-7"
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
          ) : (
            <span className="text-[10px] font-medium sm:text-xs">Vacío</span>
          )}
        </button>
        <span className="text-[10px] font-medium text-slate-200/75 sm:text-[11px]">Mazo</span>
      </div>
    </div>
  )
}
