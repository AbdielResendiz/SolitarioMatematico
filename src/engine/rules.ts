import type {
  ActiveFoundation,
  Card,
  CardSource,
  GameSnapshot,
  GameState,
  OperationCard,
} from './types'

export interface ActionResult {
  state: GameState
  moved: boolean
  foundationCleared?: boolean
  targetPlaced?: boolean
  /** Number of cards lifted by `placeOnFoundation` in one action (>1 when a same-value group rose together). */
  cardsMoved?: number
}

const POINTS_FOR_TARGET = 25
const POINTS_PER_STACK = 50
const BONUS_PER_CLEAR = 150

function cloneFoundation(f: ActiveFoundation): ActiveFoundation {
  return {
    targetCard: { ...f.targetCard },
    stackedCards: f.stackedCards.map((c) => ({ ...c })),
  }
}

function takeSnapshot(state: GameState): GameSnapshot {
  return {
    foundations: state.foundations.map((slot) => (slot ? cloneFoundation(slot) : null)),
    completedFoundations: state.completedFoundations.map(cloneFoundation),
    tableau: state.tableau.map((col) => col.map((card) => ({ ...card }))),
    stock: state.stock.map((card) => ({ ...card })),
    waste: state.waste.map((card) => ({ ...card })),
    score: state.score,
    moves: state.moves,
    recyclesLeft: state.recyclesLeft,
  }
}

export function getSourceCard(state: GameState, source: CardSource): Card | null {
  if (source.type === 'waste') {
    return state.waste.length > 0 ? state.waste[state.waste.length - 1] : null
  }

  const column = state.tableau[source.columnIndex]
  if (!column || column.length === 0) {
    return null
  }

  const idx = source.cardIndex ?? column.length - 1
  const card = column[idx]
  if (!card || !card.faceUp) {
    return null
  }

  return card
}

export function getMovableCards(state: GameState, source: CardSource): Card[] {
  if (source.type === 'waste') {
    const top = getSourceCard(state, source)
    return top ? [top] : []
  }

  const column = state.tableau[source.columnIndex]
  if (!column || column.length === 0) {
    return []
  }

  const startIndex = source.cardIndex ?? column.length - 1
  if (startIndex < 0 || startIndex >= column.length) {
    return []
  }

  const slice = column.slice(startIndex)
  if (slice.length === 0 || !slice[0].faceUp) {
    return []
  }

  if (slice.length === 1) {
    return slice
  }

  // A target card moves together with the operations stacked on it in the column
  const first = slice[0]
  if (first.kind === 'target') {
    const allMatch = slice
      .slice(1)
      .every((c) => c.faceUp && c.kind === 'operation' && c.value === first.targetValue)
    return allMatch ? slice : []
  }

  // Otherwise multiple cards can only move together if all are face-up operations with the same value

  if (
    slice.some(
      (c) => !c.faceUp || c.kind !== 'operation' || c.value !== first.value,
    )
  ) {
    return []
  }

  return slice
}

/** Index of the first empty usable foundation slot, or `null`. A locked bonus slot is never returned. */
export function findEmptyFoundationSlot(state: GameState): number | null {
  const idx = state.foundations.findIndex(
    (slot, i) => slot === null && (state.bonusSlotUnlocked || !isBonusSlot(state, i)),
  )
  return idx === -1 ? null : idx
}

/** Points deducted from the score when the bonus foundation slot is unlocked. */
export const BONUS_SLOT_COST = 100

/** Index of the bonus foundation slot: always the last one (`foundationSlots + 1` slots in total). */
export function getBonusSlotIndex(state: GameState): number {
  return state.foundations.length - 1
}

/** Whether `slotIndex` is the bonus slot (regardless of whether it is unlocked). */
export function isBonusSlot(state: GameState, slotIndex: number): boolean {
  return slotIndex === getBonusSlotIndex(state)
}

/** Whether the bonus slot can be unlocked now: the game is in progress and it is still locked. */
export function canUnlockBonusSlot(state: GameState): boolean {
  return state.status === 'playing' && !state.bonusSlotUnlocked
}

/**
 * Unlocks the bonus foundation slot for the rest of this game and deducts `BONUS_SLOT_COST` points
 * (the score may go negative). Same semantics as `unlockBonusColumn`: the amount is also deducted
 * from every snapshot in `history` so `undo` neither refunds it nor locks the slot again, and no
 * snapshot is added nor `moves` changed. Returns `{ moved: false }` if `canUnlockBonusSlot` is false.
 */
export function unlockBonusSlot(state: GameState): ActionResult {
  if (!canUnlockBonusSlot(state)) {
    return { state, moved: false }
  }

  return {
    moved: true,
    state: {
      ...state,
      bonusSlotUnlocked: true,
      score: state.score - BONUS_SLOT_COST,
      history: state.history.map((snapshot) => ({
        ...snapshot,
        score: snapshot.score - BONUS_SLOT_COST,
      })),
    },
  }
}

/**
 * Returns the group of operation cards that lifts together to a foundation when
 * dragging from a tableau column: the contiguous run at the END of the column of
 * face-up operation cards sharing the same `value`.
 *
 * The chosen card (`source.cardIndex`, or the last card if omitted) must be part of
 * that run, so grabbing the top card or the first card of the run yields the same group.
 * Returns `null` if the source is not a tableau operation card, if the chosen card is
 * face-down, or if any card below-or-after it breaks the run (different value/kind/face-down).
 * Capacity of the destination pile is NOT applied here; see `placeOnFoundation`.
 *
 * @returns `startIndex` (column index of the first card in the run) and `cards` (the run, in column order).
 */
export function getFoundationGroup(
  state: GameState,
  source: CardSource,
): { startIndex: number; cards: OperationCard[] } | null {
  if (source.type !== 'tableau') {
    return null
  }

  const column = state.tableau[source.columnIndex]
  if (!column || column.length === 0) {
    return null
  }

  const chosenIndex = source.cardIndex ?? column.length - 1
  const chosen = column[chosenIndex]
  if (!chosen || !chosen.faceUp || chosen.kind !== 'operation') {
    return null
  }

  const matches = (c: Card): c is OperationCard =>
    c.faceUp && c.kind === 'operation' && c.value === chosen.value

  // Everything from the chosen card to the end must belong to the run
  for (let i = chosenIndex; i < column.length; i++) {
    if (!matches(column[i])) {
      return null
    }
  }

  // Extend the run downwards past the chosen card
  let startIndex = chosenIndex
  while (startIndex > 0 && matches(column[startIndex - 1])) {
    startIndex--
  }

  return { startIndex, cards: column.slice(startIndex) as OperationCard[] }
}

/**
 * Whether the card(s) at `source` can be placed on foundation slot `slotIndex`.
 * Target cards need an empty slot; operations need an active slot with matching
 * `targetValue` and spare capacity. The bonus slot rejects everything while locked. Tableau operations may lift as a same-value group.
 * A tableau target may have operations of its value stacked on it: they rise with it.
 */
export function canPlaceOnFoundation(
  state: GameState,
  source: CardSource,
  slotIndex: number,
): boolean {
  if (state.status !== 'playing') {
    return false
  }

  if (slotIndex < 0 || slotIndex >= state.foundations.length) {
    return false
  }

  if (isBonusSlot(state, slotIndex) && !state.bonusSlotUnlocked) {
    return false
  }

  if (source.type === 'tableau') {
    const col = state.tableau[source.columnIndex]
    if (!col || col.length === 0) return false
    // A target card lifts from the top of a column, or together with the operations of its value
    // stacked on it (see `getMovableCards`)
    const chosen = col[source.cardIndex ?? col.length - 1]
    if (chosen?.kind === 'target' && getMovableCards(state, source).length === 0) {
      return false
    }
  }

  const card = getSourceCard(state, source)
  if (!card) {
    return false
  }

  const slot = state.foundations[slotIndex]

  if (card.kind === 'target') {
    return slot === null
  }

  // Operation card requires an active foundation with matching targetValue
  if (slot === null || slot.targetCard.targetValue !== card.value) {
    return false
  }

  // From the tableau, the chosen card must belong to the trailing same-value run
  if (source.type === 'tableau' && getFoundationGroup(state, source) === null) {
    return false
  }

  return slot.targetCard.requiredCards - slot.stackedCards.length > 0
}

/**
 * Places the source card(s) on a foundation slot as a single action (one snapshot, one move).
 * From the tableau, a same-value group (see `getFoundationGroup`) lifts together, taking
 * `min(group size, requiredCards - stackedCards.length)` cards from the end of the column;
 * the rest stay. Scores `POINTS_PER_STACK` per card lifted plus one completion bonus.
 * A tableau target rises with the operations stacked on it in the column: it opens the pile with
 * them already stacked (`POINTS_FOR_TARGET` plus `POINTS_PER_STACK` each), and if they are all its
 * required cards the pile completes and clears at once (with the completion bonus).
 * The new top card of the source column is flipped face-up, as before.
 * Returns `{ moved: false }` if the placement is invalid.
 */
export function placeOnFoundation(
  state: GameState,
  source: CardSource,
  slotIndex: number,
): ActionResult {
  if (!canPlaceOnFoundation(state, source, slotIndex)) {
    return { state, moved: false }
  }

  const card = getSourceCard(state, source)!
  const snapshot = takeSnapshot(state)

  // Operation cards from the tableau lift as a group, capped by the pile's spare capacity
  let groupCards: OperationCard[] = []
  if (source.type === 'tableau' && card.kind === 'operation') {
    const existingSlot = state.foundations[slotIndex]!
    const capacity = existingSlot.targetCard.requiredCards - existingSlot.stackedCards.length
    const group = getFoundationGroup(state, source)!
    groupCards = group.cards.slice(-capacity)
  }
  // A tableau target takes the operations stacked on it
  const targetGroup = card.kind === 'target' ? getMovableCards(state, source) : []
  const liftedCount =
    source.type !== 'tableau' ? 1 : card.kind === 'operation' ? groupCards.length : targetGroup.length

  // Remove card(s) from source
  let nextTableau = state.tableau
  let nextWaste = state.waste

  if (source.type === 'waste') {
    nextWaste = state.waste.slice(0, -1)
  } else {
    nextTableau = state.tableau.map((col, idx) => {
      if (idx !== source.columnIndex) {
        return col
      }
      const remaining = col.slice(0, col.length - liftedCount)
      if (remaining.length > 0) {
        const lastIdx = remaining.length - 1
        remaining[lastIdx] = { ...remaining[lastIdx], faceUp: true }
      }
      return remaining
    })
  }

  const nextFoundations = [...state.foundations]
  let nextCompleted = state.completedFoundations
  let addedScore = 0
  let foundationCleared = false
  let targetPlaced = false
  let cardsMoved = 1

  if (card.kind === 'target') {
    const carried = targetGroup
      .slice(1)
      .map((op): OperationCard => ({ ...(op as OperationCard), faceUp: true, resultRevealed: true }))
    const opened: ActiveFoundation = { targetCard: { ...card, faceUp: true }, stackedCards: carried }
    addedScore = POINTS_FOR_TARGET + POINTS_PER_STACK * carried.length
    if (carried.length >= card.requiredCards) {
      nextFoundations[slotIndex] = null
      nextCompleted = [...state.completedFoundations, opened]
      addedScore += BONUS_PER_CLEAR
      foundationCleared = true
    } else {
      nextFoundations[slotIndex] = opened
    }
    targetPlaced = true
    cardsMoved = 1 + carried.length
  } else {
    const existing = state.foundations[slotIndex]!
    const liftedOps: OperationCard[] = source.type === 'tableau' ? groupCards : [card]
    const stackedOps = liftedOps.map(
      (op): OperationCard => ({ ...op, faceUp: true, resultRevealed: true }),
    )
    const nextStacked = [...existing.stackedCards, ...stackedOps]
    const updatedFoundation: ActiveFoundation = {
      targetCard: existing.targetCard,
      stackedCards: nextStacked,
    }

    if (nextStacked.length >= existing.targetCard.requiredCards) {
      // Pile completed! Clear the slot so another Star Target card can use it
      nextFoundations[slotIndex] = null
      nextCompleted = [...state.completedFoundations, updatedFoundation]
      addedScore = POINTS_PER_STACK * stackedOps.length + BONUS_PER_CLEAR
      foundationCleared = true
    } else {
      nextFoundations[slotIndex] = updatedFoundation
      addedScore = POINTS_PER_STACK * stackedOps.length
    }
    cardsMoved = stackedOps.length
  }

  const won = nextCompleted.length >= state.totalTargets

  return {
    moved: true,
    foundationCleared,
    targetPlaced,
    cardsMoved,
    state: {
      ...state,
      foundations: nextFoundations,
      completedFoundations: nextCompleted,
      tableau: nextTableau,
      waste: nextWaste,
      score: state.score + addedScore,
      moves: state.moves + 1,
      status: won ? 'won' : 'playing',
      history: [...state.history, snapshot],
    },
  }
}

/** Points deducted from the score when the bonus column is unlocked. */
export const BONUS_COLUMN_COST = 100

/** Index of the bonus column: always the last tableau column (`tableauColumns + 1` columns in total). */
export function getBonusColumnIndex(state: GameState): number {
  return state.tableau.length - 1
}

/** Whether `columnIndex` is the bonus column (regardless of whether it is unlocked). */
export function isBonusColumn(state: GameState, columnIndex: number): boolean {
  return columnIndex === getBonusColumnIndex(state)
}

/** Whether the bonus column can be unlocked now: the game is in progress and it is still locked. */
export function canUnlockBonusColumn(state: GameState): boolean {
  return state.status === 'playing' && !state.bonusColumnUnlocked
}

/**
 * Unlocks the bonus column for the rest of this game and deducts `BONUS_COLUMN_COST` points
 * (the score may go negative). The same amount is deducted from every snapshot in `history`, so
 * `undo` never gives the points back, and the column stays unlocked after an undo. It is not an
 * undoable action itself: no snapshot is added and `moves` does not change.
 * Returns `{ moved: false }` if `canUnlockBonusColumn` is false.
 */
export function unlockBonusColumn(state: GameState): ActionResult {
  if (!canUnlockBonusColumn(state)) {
    return { state, moved: false }
  }

  return {
    moved: true,
    state: {
      ...state,
      bonusColumnUnlocked: true,
      score: state.score - BONUS_COLUMN_COST,
      history: state.history.map((snapshot) => ({
        ...snapshot,
        score: snapshot.score - BONUS_COLUMN_COST,
      })),
    },
  }
}

/**
 * Whether the card(s) at `source` can move to tableau column `targetColumnIndex`.
 * A non-empty column only accepts operations whose value equals its face-up top operation, or the
 * `targetValue` of its face-up top target card (a same-value group moves together). An EMPTY column
 * accepts any movable card or group (a target card alone or with the operations stacked on it, a
 * single operation, or a same-value group of operations).
 * The bonus column rejects everything while locked; once unlocked it follows the same rules.
 */
export function canMoveToTableau(
  state: GameState,
  source: CardSource,
  targetColumnIndex: number,
): boolean {
  if (state.status !== 'playing') {
    return false
  }

  if (targetColumnIndex < 0 || targetColumnIndex >= state.tableau.length) {
    return false
  }

  if (source.type === 'tableau' && source.columnIndex === targetColumnIndex) {
    return false
  }

  const movingCards = getMovableCards(state, source)
  if (movingCards.length === 0) {
    return false
  }

  if (isBonusColumn(state, targetColumnIndex) && !state.bonusColumnUnlocked) {
    return false
  }

  const targetCol = state.tableau[targetColumnIndex]
  if (targetCol.length === 0) {
    return true
  }

  const targetTop = targetCol[targetCol.length - 1]
  const firstMoving = movingCards[0]
  if (!targetTop.faceUp || firstMoving.kind !== 'operation') {
    return false
  }

  // Operations stack on an equal result, or on the target card of their value
  return targetTop.kind === 'target'
    ? targetTop.targetValue === firstMoving.value
    : targetTop.value === firstMoving.value
}

export function moveToTableau(
  state: GameState,
  source: CardSource,
  targetColumnIndex: number,
): ActionResult {
  if (!canMoveToTableau(state, source, targetColumnIndex)) {
    return { state, moved: false }
  }

  const movingCards = getMovableCards(state, source)
  const snapshot = takeSnapshot(state)
  const isStackingOnMatch = state.tableau[targetColumnIndex].length > 0

  const preparedMoving: Card[] = movingCards.map((c) =>
    c.kind === 'operation'
      ? { ...c, faceUp: true, resultRevealed: isStackingOnMatch ? true : c.resultRevealed }
      : { ...c, faceUp: true },
  )

  let nextWaste = state.waste
  if (source.type === 'waste') {
    nextWaste = state.waste.slice(0, -1)
  }

  const nextTableau = state.tableau.map((col, idx) => {
    if (source.type === 'tableau' && idx === source.columnIndex) {
      const startIndex = source.cardIndex ?? col.length - 1
      const remaining = col.slice(0, startIndex)
      if (remaining.length > 0) {
        const lastIdx = remaining.length - 1
        remaining[lastIdx] = { ...remaining[lastIdx], faceUp: true }
      }
      return remaining
    }

    if (idx === targetColumnIndex) {
      const updatedTarget = isStackingOnMatch
        ? col.map((c, i) =>
            i === col.length - 1 && c.kind === 'operation'
              ? { ...c, resultRevealed: true }
              : c,
          )
        : col
      return [...updatedTarget, ...preparedMoving]
    }

    return col
  })

  return {
    moved: true,
    state: {
      ...state,
      tableau: nextTableau,
      waste: nextWaste,
      moves: state.moves + 1,
      history: [...state.history, snapshot],
    },
  }
}

/**
 * Draws `min(drawCount, stock.length)` cards from the front of the stock onto the waste, face-up,
 * as a single action (one snapshot, one move). They keep their stock order, so the last one drawn
 * ends on top of the waste and is the only playable one. Returns `{ moved: false }` if the stock is empty.
 */
export function drawFromStock(state: GameState): ActionResult {
  if (state.status !== 'playing' || state.stock.length === 0) {
    return { state, moved: false }
  }

  const snapshot = takeSnapshot(state)
  const count = Math.min(Math.max(1, state.drawCount), state.stock.length)
  const drawnCards: Card[] = state.stock.slice(0, count).map((card) => ({ ...card, faceUp: true }))

  return {
    moved: true,
    state: {
      ...state,
      stock: state.stock.slice(count),
      waste: [...state.waste, ...drawnCards],
      moves: state.moves + 1,
      history: [...state.history, snapshot],
    },
  }
}

/**
 * Whether the waste can be turned back into the stock: the stock is empty, the waste is not,
 * and `recyclesLeft` is `null` (unlimited) or above zero.
 */
export function canRecycleStock(state: GameState): boolean {
  if (state.status !== 'playing') {
    return false
  }
  if (state.stock.length > 0 || state.waste.length === 0) {
    return false
  }
  return state.recyclesLeft === null || state.recyclesLeft > 0
}

/**
 * Turns the waste back into the stock (face-down) and spends one recycle if they are limited.
 * The waste order (oldest first) becomes the stock order (first to draw), so the next pass
 * draws the cards in the same order, and with the same grouping, as the first one.
 * Returns `{ moved: false }` when `canRecycleStock` is false.
 */
export function recycleStock(state: GameState): ActionResult {
  if (!canRecycleStock(state)) {
    return { state, moved: false }
  }

  const snapshot = takeSnapshot(state)
  const recycledStock = state.waste.map((card) => ({ ...card, faceUp: false }))

  return {
    moved: true,
    state: {
      ...state,
      stock: recycledStock,
      waste: [],
      recyclesLeft: state.recyclesLeft === null ? null : state.recyclesLeft - 1,
      moves: state.moves + 1,
      history: [...state.history, snapshot],
    },
  }
}

export function undo(state: GameState): ActionResult {
  if (state.history.length === 0) {
    return { state, moved: false }
  }

  const previous = state.history[state.history.length - 1]

  return {
    moved: true,
    state: {
      ...state,
      ...previous,
      status: 'playing',
      history: state.history.slice(0, -1),
    },
  }
}

/**
 * Index of a target card in column `columnIndex` that is covered only by operations of its value
 * (so it can move or rise together with them), or `null`. A target on top of the column is not
 * "covered" and returns `null`.
 */
export function getCoveredTargetIndex(state: GameState, columnIndex: number): number | null {
  const column = state.tableau[columnIndex]
  if (!column || column.length < 2) return null
  const group = getFoundationGroup(state, { type: 'tableau', columnIndex })
  if (!group || group.startIndex === 0) return null
  const below = column[group.startIndex - 1]
  return below.faceUp && below.kind === 'target' && below.targetValue === group.cards[0].value
    ? group.startIndex - 1
    : null
}

/**
 * Whether moving `source` (a tableau card or group) onto the empty column `targetCol` changes nothing
 * useful: it uncovers no face-down card (it moves the whole column, or the card below is face-up).
 */
function isPointlessRelocation(state: GameState, source: CardSource, targetCol: number): boolean {
  if (source.type !== 'tableau' || state.tableau[targetCol].length > 0) {
    return false
  }
  const column = state.tableau[source.columnIndex]
  const startIndex = column.length - getMovableCards(state, source).length
  return startIndex === 0 || column[startIndex - 1].faceUp
}

/**
 * Whether any action is left: drawing, recycling, placing on a foundation or moving between columns.
 * Unlocking the bonus column is not counted (the UI uses `canUnlockBonusColumn`). Moving cards from a
 * tableau column to an empty one only counts if it uncovers a face-down card; moving a column's
 * whole content (or cards resting on a face-up one) just relocates it, so it is not a real move.
 * Each column is tried both with its top card and with its maximal same-value group (see
 * `getFoundationGroup`), since moving the whole group may uncover a card the top card alone would not.
 */
export function hasAvailableMoves(state: GameState): boolean {
  if (state.status !== 'playing') {
    return false
  }

  if (state.stock.length > 0 || canRecycleStock(state)) {
    return true
  }

  const sources: CardSource[] = [{ type: 'waste' }]
  state.tableau.forEach((column, columnIndex) => {
    sources.push({ type: 'tableau', columnIndex })
    const group = getFoundationGroup(state, { type: 'tableau', columnIndex })
    if (group && group.startIndex < column.length - 1) {
      sources.push({ type: 'tableau', columnIndex, cardIndex: group.startIndex })
    }
    const targetIndex = getCoveredTargetIndex(state, columnIndex)
    if (targetIndex !== null) {
      sources.push({ type: 'tableau', columnIndex, cardIndex: targetIndex })
    }
  })

  for (const source of sources) {
    for (let slot = 0; slot < state.foundations.length; slot++) {
      if (canPlaceOnFoundation(state, source, slot)) {
        return true
      }
    }
    for (let targetCol = 0; targetCol < state.tableau.length; targetCol++) {
      if (!canMoveToTableau(state, source, targetCol)) {
        continue
      }
      if (!isPointlessRelocation(state, source, targetCol)) {
        return true
      }
    }
  }

  return false
}
