/**
 * Difficulty simulator: a greedy "casual" player. The bounded solver and its move helpers live in
 * `solver.ts` (production code, used by `createGame`) and are re-exported here for the dev tools.
 *
 * It never re-implements game rules: moves come from `listMoves` and are applied with the engine.
 * The player never unlocks the bonus slot/column. Not exported from `index.ts` (dev tool).
 */
import { applyMove, listMoves, scoreMove, sortMoves, stateKey } from './solver'
import type { GameState } from './types'

export {
  applyMove,
  listMoves,
  scoreMove,
  solve,
  stateKey,
  type Move,
  type SolveResult,
} from './solver'

/** Deterministic PRNG (mulberry32). Same seed -> same sequence of floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Result of a casual game. `actions` counts the engine moves made (`state.moves`). */
export interface CasualResult {
  won: boolean
  actions: number
  state: GameState
}

/**
 * Greedy casual player: no undo, no hidden-card knowledge. Each turn it takes the best-scored
 * move (see `scoreMove`) whose resulting state has not been seen before, skipping clearly
 * bad moves (score < -10, e.g. a pointless drop in an empty column). Stops when won, stuck
 * (every move leads to a visited state) or after `maxActions` actions.
 */
export function playCasual(initial: GameState, options: { maxActions?: number } = {}): CasualResult {
  const maxActions = options.maxActions ?? 1500
  let state: GameState = { ...initial, history: [] }
  const visited = new Set<string>([stateKey(state)])

  while (state.status === 'playing' && state.moves - initial.moves < maxActions) {
    const candidates = sortMoves(state, listMoves(state, { prune: true }))
    let next: GameState | null = null
    for (const move of candidates) {
      if (scoreMove(state, move) < -10) continue
      const applied = applyMove(state, move)
      if (!applied) continue
      const key = stateKey(applied)
      if (visited.has(key)) continue
      visited.add(key)
      next = applied
      break
    }
    if (!next) break
    state = next
  }

  return { won: state.status === 'won', actions: state.moves, state }
}
