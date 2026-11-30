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

  // Multiple cards can only move together if all are face-up operation cards with the same value
  const first = slice[0]
  if (first.kind !== 'operation') {
    return []
  }

  if (
    slice.some(
      (c) => !c.faceUp || c.kind !== 'operation' || c.value !== first.value,
    )
  ) {
    return []
  }

  return slice
}

export function findEmptyFoundationSlot(state: GameState): number | null {
  const idx = state.foundations.findIndex((slot) => slot === null)
  return idx === -1 ? null : idx
}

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

  // Only a single top card can be placed onto a foundation slot
  if (source.type === 'tableau') {
    const col = state.tableau[source.columnIndex]
    if (!col || col.length === 0) return false
    if (source.cardIndex !== undefined && source.cardIndex !== col.length - 1) {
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
  return slot !== null && slot.targetCard.targetValue === card.value
}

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

  // Remove card from source
  let nextTableau = state.tableau
  let nextWaste = state.waste

  if (source.type === 'waste') {
    nextWaste = state.waste.slice(0, -1)
  } else {
    nextTableau = state.tableau.map((col, idx) => {
      if (idx !== source.columnIndex) {
        return col
      }
      const remaining = col.slice(0, -1)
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

  if (card.kind === 'target') {
    nextFoundations[slotIndex] = {
      targetCard: { ...card, faceUp: true },
      stackedCards: [],
    }
    addedScore = POINTS_FOR_TARGET
    targetPlaced = true
  } else {
    const existing = state.foundations[slotIndex]!
    const stackedOp: OperationCard = { ...card, faceUp: true, resultRevealed: true }
    const nextStacked = [...existing.stackedCards, stackedOp]
    const updatedFoundation: ActiveFoundation = {
      targetCard: existing.targetCard,
      stackedCards: nextStacked,
    }

    if (nextStacked.length >= existing.targetCard.requiredCards) {
      // Pile completed! Clear the slot so another Star Target card can use it
      nextFoundations[slotIndex] = null
      nextCompleted = [...state.completedFoundations, updatedFoundation]
      addedScore = POINTS_PER_STACK + BONUS_PER_CLEAR
      foundationCleared = true
    } else {
      nextFoundations[slotIndex] = updatedFoundation
      addedScore = POINTS_PER_STACK
    }
  }

  const won = nextCompleted.length >= state.totalTargets

  return {
    moved: true,
    foundationCleared,
    targetPlaced,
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

  const targetCol = state.tableau[targetColumnIndex]
  if (targetCol.length === 0) {
    return true
  }

  const targetTop = targetCol[targetCol.length - 1]
  const firstMoving = movingCards[0]

  return (
    targetTop.faceUp &&
    targetTop.kind === 'operation' &&
    firstMoving.kind === 'operation' &&
    targetTop.value === firstMoving.value
  )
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

export function drawFromStock(state: GameState): ActionResult {
  if (state.status !== 'playing' || state.stock.length === 0) {
    return { state, moved: false }
  }

  const snapshot = takeSnapshot(state)
  const [drawnCard, ...remainingStock] = state.stock
  const revealedCard: Card = { ...drawnCard, faceUp: true }

  return {
    moved: true,
    state: {
      ...state,
      stock: remainingStock,
      waste: [...state.waste, revealedCard],
      moves: state.moves + 1,
      history: [...state.history, snapshot],
    },
  }
}

export function canRecycleStock(state: GameState): boolean {
  if (state.status !== 'playing') {
    return false
  }
  if (state.stock.length > 0 || state.waste.length === 0) {
    return false
  }
  return state.recyclesLeft === null || state.recyclesLeft > 0
}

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

export function hasAvailableMoves(state: GameState): boolean {
  if (state.status !== 'playing') {
    return false
  }

  if (state.stock.length > 0 || canRecycleStock(state)) {
    return true
  }

  const sources: CardSource[] = [
    ...state.tableau.map((_, columnIndex): CardSource => ({ type: 'tableau', columnIndex })),
    { type: 'waste' },
  ]

  for (const source of sources) {
    for (let slot = 0; slot < state.foundations.length; slot++) {
      if (canPlaceOnFoundation(state, source, slot)) {
        return true
      }
    }
    for (let targetCol = 0; targetCol < state.tableau.length; targetCol++) {
      if (canMoveToTableau(state, source, targetCol)) {
        return true
      }
    }
  }

  return false
}
