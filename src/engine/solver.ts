/**
 * Bounded solver with perfect information, used by `createGame` to verify that a deal can be won
 * and by the difficulty simulator.
 *
 * It never re-implements game rules. Candidate moves are generated structurally and then
 * validated with the engine's `can*` functions and applied with the engine's actions, so any
 * rule change in `rules.ts` is picked up automatically.
 *
 * The solver never unlocks the bonus slot/column (`unlockBonusSlot`/`unlockBonusColumn`): they are
 * not moves here. While locked, the engine rejects them in `can*`, so `listMoves` never offers
 * them; a `win` therefore means the deal can be won WITHOUT paying for the bonus slot or column.
 * The unlock flags are primitive state fields and enter `stateKey` through its generic extras.
 */
import {
  type ActionResult,
  canMoveToTableau,
  canPlaceOnFoundation,
  canRecycleStock,
  drawFromStock,
  getCoveredTargetIndex,
  getFoundationGroup,
  getSourceCard,
  moveToTableau,
  placeOnFoundation,
  recycleStock,
} from './rules'
import type { Card, CardSource, GameState } from './types'

/** A single player action. Sources/targets follow the engine's `CardSource` conventions. */
export type Move =
  | { kind: 'foundation'; source: CardSource; slot: number }
  | { kind: 'tableau'; source: CardSource; target: number }
  | { kind: 'draw' }
  | { kind: 'recycle' }

/** Outcome of the bounded solver; `unknown` means the node limit was reached. */
export type SolveResult = 'win' | 'loss' | 'unknown'

/** Index in its column of the first card a tableau move/placement takes (the last card if omitted). */
function tableauStart(state: GameState, source: CardSource): number {
  if (source.type !== 'tableau') return -1
  return source.cardIndex ?? state.tableau[source.columnIndex].length - 1
}

/**
 * Lists every legal action in `state`, each validated with the engine (`can*` functions;
 * draw is checked by running the engine action).
 *
 * @param options.prune When true, drops obviously useless or symmetric moves: moving a whole
 *   column to an empty column, and duplicates that differ only in which empty
 *   foundation slot / empty column is the destination. Default false (every legal move).
 */
export function listMoves(state: GameState, options: { prune?: boolean } = {}): Move[] {
  const prune = options.prune ?? false
  const moves: Move[] = []
  if (state.status !== 'playing') return moves

  // A target covered only by operations of its value rises (or moves) together with them
  const coveredTargets: CardSource[] = state.tableau.flatMap((_, columnIndex): CardSource[] => {
    const cardIndex = getCoveredTargetIndex(state, columnIndex)
    return cardIndex === null ? [] : [{ type: 'tableau', columnIndex, cardIndex }]
  })

  const sources: CardSource[] = [
    ...state.tableau.map((_, columnIndex): CardSource => ({ type: 'tableau', columnIndex })),
    ...coveredTargets,
    { type: 'waste' },
  ]

  // Column/waste -> foundation (top card; tableau operations lift their whole same-value run;
  // a covered target lifts with the operations on it)
  for (const source of sources) {
    let emptySlotUsed = false
    for (let slot = 0; slot < state.foundations.length; slot++) {
      if (!canPlaceOnFoundation(state, source, slot)) continue
      if (prune && state.foundations[slot] === null) {
        if (emptySlotUsed) continue
        emptySlotUsed = true
      }
      moves.push({ kind: 'foundation', source, slot })
    }
  }

  // Column/waste -> column. Candidate group starts: the trailing same-value run of operations.
  const tableauSources: CardSource[] = []
  state.tableau.forEach((col, columnIndex) => {
    if (col.length === 0) return
    const last = col.length - 1
    let start = last
    const top = col[last]
    if (top.kind === 'operation') {
      while (start > 0) {
        const prev = col[start - 1]
        if (!(prev.faceUp && prev.kind === 'operation' && prev.value === top.value)) break
        start--
      }
    }
    for (let i = start; i <= last; i++) {
      tableauSources.push({ type: 'tableau', columnIndex, cardIndex: i })
    }
  })
  tableauSources.push(...coveredTargets, { type: 'waste' })

  for (const source of tableauSources) {
    let emptyColUsed = false
    for (let target = 0; target < state.tableau.length; target++) {
      if (!canMoveToTableau(state, source, target)) continue
      if (prune && state.tableau[target].length === 0) {
        // Whole column to an empty column changes nothing; empty columns are interchangeable
        if (source.type === 'tableau' && tableauStart(state, source) === 0) continue
        if (emptyColUsed) continue
        emptyColUsed = true
      }
      moves.push({ kind: 'tableau', source, target })
    }
  }

  if (drawFromStock(state).moved) moves.push({ kind: 'draw' })
  if (canRecycleStock(state)) moves.push({ kind: 'recycle' })

  return moves
}

/**
 * Applies `move` with the engine and returns the new state with `history` cleared
 * (the simulator never undoes, and this keeps states light), or `null` if the engine rejects it.
 */
export function applyMove(state: GameState, move: Move): GameState | null {
  let result: ActionResult
  switch (move.kind) {
    case 'foundation':
      result = placeOnFoundation(state, move.source, move.slot)
      break
    case 'tableau':
      result = moveToTableau(state, move.source, move.target)
      break
    case 'draw':
      result = drawFromStock(state)
      break
    case 'recycle':
      result = recycleStock(state)
      break
  }
  return result.moved ? { ...result.state, history: [] } : null
}

/** Whether the card under the lifted card(s) of `move` is face-down (the move flips it up). */
function revealsCard(state: GameState, move: Move): boolean {
  if (move.kind === 'draw' || move.kind === 'recycle' || move.source.type !== 'tableau') {
    return false
  }
  const col = state.tableau[move.source.columnIndex]
  let start = tableauStart(state, move.source)
  if (move.kind === 'foundation') {
    start = getFoundationGroup(state, move.source)?.startIndex ?? start
  }
  return start > 0 && !col[start - 1].faceUp
}

/**
 * Heuristic desirability of a move (higher is better), using only what a player can see.
 * Foundation moves first, then moves that uncover face-down cards or stack on a match,
 * then drawing; recycling is the last resort. Pointless moves (e.g. dropping a card
 * in an empty column without revealing anything) are strongly negative.
 */
export function scoreMove(state: GameState, move: Move): number {
  if (move.kind === 'draw') return 0
  if (move.kind === 'recycle') return -5

  const reveal = revealsCard(state, move) ? 50 : 0
  if (move.kind === 'foundation') {
    const card = getSourceCard(state, move.source)
    // Prefer the first target card of a column that hides more cards beneath it
    return (card?.kind === 'target' ? 100 : 90) + reveal
  }

  const targetEmpty = state.tableau[move.target].length === 0
  if (targetEmpty) return reveal - 30
  if (move.source.type === 'waste') return 25
  const start = tableauStart(state, move.source)
  const moving = state.tableau[move.source.columnIndex].length - start
  return reveal + 20 + 2 * moving + (start === 0 ? 15 : 0)
}

/** Moves sorted by `scoreMove` descending (stable). */
export function sortMoves(state: GameState, moves: Move[]): Move[] {
  return moves
    .map((move, i) => ({ move, i, score: scoreMove(state, move) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((entry) => entry.move)
}

/**
 * How soon the operations worth `value` could be played: exposed ones (top of a column or of the
 * waste) count most, then other face-up ones, then those still in the waste or stock.
 */
function readiness(state: GameState, value: number): number {
  let score = 0
  for (const col of state.tableau) {
    col.forEach((card, i) => {
      if (card.kind !== 'operation' || !card.faceUp || card.value !== value) return
      score += i === col.length - 1 ? 8 : 2
    })
  }
  state.waste.forEach((card, i) => {
    if (card.kind === 'operation' && card.value === value) {
      score += i === state.waste.length - 1 ? 8 : 1
    }
  })
  for (const card of state.stock) {
    if (card.kind === 'operation' && card.value === value) score += 1
  }
  return score
}

/**
 * Search-order score of a move (higher is tried first). Unlike `scoreMove` (what a casual player
 * would do), opening a target is ranked by how ready its operations are: opening the wrong target
 * first is what makes the search wander, because only a few slots exist.
 */
function searchScore(state: GameState, move: Move): number {
  if (move.kind === 'foundation') {
    const card = getSourceCard(state, move.source)
    if (card?.kind === 'target') return 500 + readiness(state, card.targetValue)
  }
  return scoreMove(state, move)
}

const KEY_IGNORED_FIELDS = new Set([
  'score',
  'moves',
  'history',
  'difficulty',
  'totalTargets',
  'status',
  'foundations',
  'completedFoundations',
  'tableau',
  'stock',
  'waste',
  'recyclesLeft',
])

/** Compact card token: operations are interchangeable by value, `~` marks face-down. */
function cardToken(card: Card, withFace: boolean): string {
  const face = withFace && !card.faceUp ? '~' : ''
  return card.kind === 'target' ? `${face}T${card.targetValue}` : `${face}${card.value}`
}

/**
 * Memo key of a state: foundations, completed count, tableau (with face-down marks), stock,
 * waste, recycles left and any other primitive engine field. Ignores score, moves and history.
 */
export function stateKey(state: GameState): string {
  const foundations = state.foundations
    .map((slot) => (slot ? `${slot.targetCard.targetValue}:${slot.stackedCards.length}` : '-'))
    .join(',')
  const tableau = state.tableau.map((col) => col.map((c) => cardToken(c, true)).join(' ')).join('/')
  const stock = state.stock.map((c) => cardToken(c, false)).join(' ')
  const waste = state.waste.map((c) => cardToken(c, false)).join(' ')
  let extras = ''
  for (const [field, value] of Object.entries(state)) {
    if (KEY_IGNORED_FIELDS.has(field)) continue
    if (value === null || typeof value !== 'object') extras += `|${field}=${String(value)}`
  }
  return `${foundations}|${state.completedFoundations.length}|${tableau}|${stock}|${waste}|${state.recyclesLeft}${extras}`
}

/** Last tableau->tableau move, used to avoid undoing it right away. */
interface LastMove {
  fromColumn: number
  toColumn: number
  landIndex: number
  revealed: boolean
}

interface Frame {
  state: GameState
  moves: Move[]
  next: number
}

/** Builds a search frame: pruned, heuristically ordered moves; forced foundation plays collapse the branch. */
function makeFrame(state: GameState, last: LastMove | null, directOnly: boolean): Frame {
  let moves = listMoves(state, { prune: true })
  if (directOnly) moves = moves.filter((m) => m.kind !== 'tableau' || revealsCard(state, m))

  // Lifting an operation onto its pile is never worse than waiting: play it as the only option
  const forced = moves.find(
    (m) => m.kind === 'foundation' && getSourceCard(state, m.source)?.kind === 'operation',
  )
  if (forced) {
    moves = [forced]
  } else {
    if (last && !last.revealed) {
      // Skip moving the same cards straight back when the first move uncovered nothing
      moves = moves.filter(
        (m) =>
          !(
            m.kind === 'tableau' &&
            m.source.type === 'tableau' &&
            m.source.columnIndex === last.toColumn &&
            m.target === last.fromColumn &&
            m.source.cardIndex === last.landIndex
          ),
      )
    }
    moves = moves
      .map((move, i) => ({ move, i, score: searchScore(state, move) }))
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .map((entry) => entry.move)
  }
  return { state, moves, next: 0 }
}

/**
 * Bounded DFS with perfect information and a visited-state memo (see `stateKey`).
 * Counts every newly visited state as a node; returns `unknown` when `nodeLimit` is exceeded.
 * `win` is a proof: it was reached by applying engine moves, never unlocking the bonus slot or
 * column. `loss` means the reachable space was fully explored without winning (up to the
 * pruning in `makeFrame`, which assumes lifting operations onto their pile is always safe).
 *
 * @param options.nodeLimit Maximum number of distinct states to visit (default 20000).
 * @param options.directOnly When true, column-to-column moves are only searched if they uncover a
 *   face-down card. Much faster, and a `win` is still a real proof, but `loss` then only means
 *   "no win with those moves". `createGame` uses it to verify deals.
 */
export function solve(
  initial: GameState,
  options: { nodeLimit?: number; directOnly?: boolean } = {},
): { result: SolveResult; nodes: number } {
  const nodeLimit = options.nodeLimit ?? 20000
  const directOnly = options.directOnly ?? false
  const root: GameState = { ...initial, history: [] }
  if (root.status === 'won') return { result: 'win', nodes: 1 }

  const visited = new Set<string>([stateKey(root)])
  const stack: Frame[] = [makeFrame(root, null, directOnly)]
  let nodes = 1

  while (stack.length > 0) {
    const frame = stack[stack.length - 1]
    if (frame.next >= frame.moves.length) {
      stack.pop()
      continue
    }
    const move = frame.moves[frame.next++]
    const next = applyMove(frame.state, move)
    if (!next) continue
    const key = stateKey(next)
    if (visited.has(key)) continue
    visited.add(key)
    nodes++
    if (nodes > nodeLimit) return { result: 'unknown', nodes }
    if (next.status === 'won') return { result: 'win', nodes }

    let last: LastMove | null = null
    if (move.kind === 'tableau' && move.source.type === 'tableau') {
      last = {
        fromColumn: move.source.columnIndex,
        toColumn: move.target,
        landIndex: frame.state.tableau[move.target].length,
        revealed: revealsCard(frame.state, move),
      }
    }
    stack.push(makeFrame(next, last, directOnly))
  }

  return { result: 'loss', nodes }
}
