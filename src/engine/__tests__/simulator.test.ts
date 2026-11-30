import { describe, expect, it } from 'vitest'
import { createGame, type Card, type Difficulty, type GameState } from '../index'
import { applyMove, listMoves, mulberry32, playCasual, solve } from '../simulator'

/** Hand-built game: 1 target (needs 2 cards), one operation buried under it, one in column 1. */
function trivialGame(): GameState {
  const target: Card = { kind: 'target', id: 't1', targetValue: 7, requiredCards: 2, faceUp: true }
  const op = (id: string, faceUp: boolean): Card => ({
    kind: 'operation',
    id,
    value: 7,
    expression: { a: 3, op: '+', b: 4 },
    faceUp,
    resultRevealed: false,
  })
  // Start from a generated game so any engine-level fields (e.g. draw size) are carried over
  return {
    ...createGame('easy', mulberry32(1)),
    totalTargets: 1,
    status: 'playing',
    // One normal slot plus the locked bonus slot (always last)
    foundations: [null, null],
    bonusSlotUnlocked: false,
    bonusColumnUnlocked: false,
    completedFoundations: [],
    // Two normal columns plus the empty, locked bonus column (always last)
    tableau: [[op('a', false), target], [op('b', true)], []],
    stock: [],
    waste: [],
    score: 0,
    moves: 0,
    recyclesLeft: 0,
    history: [],
  }
}

describe('mulberry32', () => {
  it('is deterministic per seed and stays in [0, 1)', () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    const seqA = Array.from({ length: 20 }, () => a())
    const seqB = Array.from({ length: 20 }, () => b())
    expect(seqA).toEqual(seqB)
    expect(seqA.every((x) => x >= 0 && x < 1)).toBe(true)
    expect(mulberry32(43)()).not.toBe(seqA[0])
  })
})

describe('listMoves', () => {
  it('only returns moves the engine accepts', () => {
    const difficulties: Difficulty[] = ['easy', 'medium', 'hard']
    for (const difficulty of difficulties) {
      for (const prune of [false, true]) {
        let state = createGame(difficulty, mulberry32(7))
        for (let step = 0; step < 25 && state.status === 'playing'; step++) {
          const moves = listMoves(state, { prune })
          expect(moves.length).toBeGreaterThan(0)
          for (const move of moves) {
            expect(applyMove(state, move)).not.toBeNull()
          }
          state = applyMove(state, moves[step % moves.length])!
        }
      }
    }
  })
})

describe('solver and casual player', () => {
  it('solve wins a trivial hand-built game', () => {
    expect(solve(trivialGame()).result).toBe('win')
  })

  it('casual player wins a trivial hand-built game', () => {
    const result = playCasual(trivialGame())
    expect(result.won).toBe(true)
    expect(result.actions).toBe(3)
  })

  it('solve reports a loss when the game cannot be won', () => {
    const game = trivialGame()
    const unwinnable: GameState = { ...game, tableau: [game.tableau[0], [], []] }
    expect(solve(unwinnable).result).toBe('loss')
  })

  it('solve returns unknown when the node limit is hit', () => {
    expect(solve(createGame('hard', mulberry32(1)), { nodeLimit: 2 }).result).toBe('unknown')
  })
})
