import { describe, expect, it } from 'vitest'
import {
  canMoveToTableau,
  canPlaceOnFoundation,
  canRecycleStock,
  createGame,
  DIFFICULTY_CONFIGS,
  drawFromStock,
  evaluateOperation,
  findEmptyFoundationSlot,
  hasAvailableMoves,
  moveToTableau,
  placeOnFoundation,
  recycleStock,
  undo,
  type Difficulty,
  type GameState,
  type Operator,
} from '../index'

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

function trySolveGame(initial: GameState): { final: GameState; maxActiveFoundations: number } {
  let state = initial
  let safety = 2000
  let maxActiveFoundations = 0

  while (state.status === 'playing' && safety > 0) {
    safety--
    let acted = false

    const activeNow = state.foundations.filter((slot) => slot !== null).length
    if (activeNow > maxActiveFoundations) {
      maxActiveFoundations = activeNow
    }

    // Prioritize placing Star Target cards first, then matching Operations from tableau
    for (let col = 0; col < state.tableau.length && !acted; col++) {
      for (let slot = 0; slot < state.foundations.length; slot++) {
        if (canPlaceOnFoundation(state, { type: 'tableau', columnIndex: col }, slot)) {
          state = placeOnFoundation(state, { type: 'tableau', columnIndex: col }, slot).state
          acted = true
          break
        }
      }
    }

    if (acted) continue

    // Try placing top card from waste onto any foundation slot
    for (let slot = 0; slot < state.foundations.length; slot++) {
      if (canPlaceOnFoundation(state, { type: 'waste' }, slot)) {
        state = placeOnFoundation(state, { type: 'waste' }, slot).state
        acted = true
        break
      }
    }

    if (acted) continue

    // Draw from stock or recycle
    if (state.stock.length > 0) {
      state = drawFromStock(state).state
    } else if (canRecycleStock(state)) {
      state = recycleStock(state).state
    } else {
      break
    }
  }

  return { final: state, maxActiveFoundations }
}

describe('equations & generator', () => {
  it('evaluates all four operators accurately', () => {
    expect(evaluateOperation(30, '-', 3)).toBe(27)
    expect(evaluateOperation(3, '+', 2)).toBe(5)
    expect(evaluateOperation(4, '×', 4)).toBe(16)
    expect(evaluateOperation(30, '÷', 6)).toBe(5)
  })

  it('uses 5 targets in easy, 6 in medium, and 7 in hard', () => {
    expect(DIFFICULTY_CONFIGS.easy.totalTargets).toBe(5)
    expect(DIFFICULTY_CONFIGS.medium.totalTargets).toBe(6)
    expect(DIFFICULTY_CONFIGS.hard.totalTargets).toBe(7)
  })

  it('respects operator difficulty distributions (easy +/-, medium ~25% ×, hard ~30% × and ~10% ÷)', () => {
    const measureDistribution = (difficulty: Difficulty) => {
      const counts: Record<Operator, number> = { '+': 0, '-': 0, '×': 0, '÷': 0 }
      let total = 0

      for (let seed = 1; seed <= 80; seed++) {
        const game = createGame(difficulty, createSeededRng(seed * 3571))
        const allCards = [...game.tableau.flat(), ...game.stock]
        for (const card of allCards) {
          if (card.kind === 'operation') {
            counts[card.expression.op]++
            total++
          }
        }
      }

      return {
        addPct: (counts['+'] / total) * 100,
        subPct: (counts['-'] / total) * 100,
        multPct: (counts['×'] / total) * 100,
        divPct: (counts['÷'] / total) * 100,
      }
    }

    const easy = measureDistribution('easy')
    expect(easy.multPct).toBe(0)
    expect(easy.divPct).toBe(0)

    const medium = measureDistribution('medium')
    expect(medium.divPct).toBe(0)
    expect(medium.multPct).toBeGreaterThanOrEqual(16)
    expect(medium.multPct).toBeLessThanOrEqual(32)

    const hard = measureDistribution('hard')
    expect(hard.multPct).toBeGreaterThan(medium.multPct)
    expect(hard.multPct).toBeGreaterThanOrEqual(20)
    expect(hard.multPct).toBeLessThanOrEqual(38)
    expect(hard.divPct).toBeGreaterThanOrEqual(6)
    expect(hard.divPct).toBeLessThanOrEqual(16)
  })

  it('starts with 5 empty foundation slots and at least 2 Target cards face-up in tableau', () => {
    const state = createGame('medium', createSeededRng(100))
    const config = DIFFICULTY_CONFIGS.medium

    expect(state.status).toBe('playing')
    expect(state.foundations).toHaveLength(config.foundationSlots)
    expect(state.foundations.every((slot) => slot === null)).toBe(true)
    expect(state.tableau).toHaveLength(config.tableauColumns)

    const topCards = state.tableau.map((col) => col[col.length - 1]).filter(Boolean)
    const faceUpTargets = topCards.filter((card) => card.kind === 'target')
    expect(faceUpTargets.length).toBeGreaterThanOrEqual(2)

    for (const col of state.tableau) {
      col.forEach((card, idx) => {
        expect(card.faceUp).toBe(idx === col.length - 1)
        if (card.kind === 'operation') {
          expect(
            evaluateOperation(card.expression.a, card.expression.op, card.expression.b),
          ).toBe(card.value)
        }
      })
    }

    for (const card of state.stock) {
      expect(card.faceUp).toBe(false)
      if (card.kind === 'operation') {
        expect(
          evaluateOperation(card.expression.a, card.expression.op, card.expression.b),
        ).toBe(card.value)
      }
    }
  })

  it.each<Difficulty>(['easy', 'medium', 'hard'])(
    'guarantees solvability and fills all 5 foundation slots across 50 seeded %s games',
    (difficulty) => {
      let reachedFiveSlotsCount = 0

      for (let seed = 1; seed <= 50; seed++) {
        const initial = createGame(difficulty, createSeededRng(seed * 7919))
        const { final, maxActiveFoundations } = trySolveGame(initial)
        if (final.status !== 'won') {
          throw new Error(
            `Stuck on ${difficulty} seed=${seed}: completed=${final.completedFoundations.length}/${DIFFICULTY_CONFIGS[difficulty].totalTargets}, foundations=${JSON.stringify(final.foundations.map((f) => (f ? `${f.targetCard.targetValue}(${f.stackedCards.length}/${f.targetCard.requiredCards})` : null)))}, tableauTop=${JSON.stringify(final.tableau.map((c) => c[c.length - 1]))}, stock=${final.stock.length}, waste=${final.waste.length}`,
          )
        }
        expect(final.status).toBe('won')
        expect(final.completedFoundations).toHaveLength(
          DIFFICULTY_CONFIGS[difficulty].totalTargets,
        )
        if (maxActiveFoundations === 5) {
          reachedFiveSlotsCount++
        }
      }

      // Most games should fill all 5 foundation slots during play
      expect(reachedFiveSlotsCount).toBeGreaterThanOrEqual(40)
    },
  )
})

describe('rules', () => {
  it('lifts a Target card into an empty slot, stacks matching ops, and clears the slot on completion', () => {
    const base = createGame('easy', createSeededRng(7))
    const custom: GameState = {
      ...base,
      totalTargets: 2,
      foundations: [null, null, null, null, null],
      completedFoundations: [],
      waste: [
        {
          kind: 'operation',
          id: 'op-2',
          value: 5,
          expression: { a: 30, op: '÷', b: 6 },
          faceUp: true,
          resultRevealed: false,
        },
        {
          kind: 'operation',
          id: 'op-1',
          value: 5,
          expression: { a: 3, op: '+', b: 2 },
          faceUp: true,
          resultRevealed: false,
        },
        {
          kind: 'target',
          id: 't-1',
          targetValue: 5,
          requiredCards: 2,
          faceUp: true,
        },
      ],
    }

    expect(findEmptyFoundationSlot(custom)).toBe(0)

    const r0 = placeOnFoundation(custom, { type: 'waste' }, 0)
    expect(r0.moved).toBe(true)
    expect(r0.targetPlaced).toBe(true)
    expect(r0.state.foundations[0]?.targetCard.targetValue).toBe(5)
    expect(r0.state.foundations[0]?.stackedCards).toHaveLength(0)

    const r1 = placeOnFoundation(r0.state, { type: 'waste' }, 0)
    expect(r1.moved).toBe(true)
    expect(r1.foundationCleared).toBe(false)
    expect(r1.state.foundations[0]?.stackedCards).toHaveLength(1)

    const r2 = placeOnFoundation(r1.state, { type: 'waste' }, 0)
    expect(r2.moved).toBe(true)
    expect(r2.foundationCleared).toBe(true)
    expect(r2.state.foundations[0]).toBeNull()
    expect(r2.state.completedFoundations).toHaveLength(1)
  })

  it('stacks matching operation cards in tableau, reveals results, and blocks stacking Target cards on ops', () => {
    const base = createGame('easy', createSeededRng(21))
    const custom: GameState = {
      ...base,
      tableau: [
        [
          {
            kind: 'operation',
            id: 'hidden',
            value: 5,
            expression: { a: 3, op: '+', b: 2 },
            faceUp: false,
            resultRevealed: false,
          },
          {
            kind: 'operation',
            id: 'op-a',
            value: 17,
            expression: { a: 15, op: '+', b: 2 },
            faceUp: true,
            resultRevealed: false,
          },
        ],
        [
          {
            kind: 'operation',
            id: 'op-b',
            value: 17,
            expression: { a: 11, op: '+', b: 6 },
            faceUp: true,
            resultRevealed: false,
          },
        ],
        [
          {
            kind: 'target',
            id: 'star-1',
            targetValue: 17,
            requiredCards: 3,
            faceUp: true,
          },
        ],
        [],
        [],
      ],
    }

    expect(canMoveToTableau(custom, { type: 'tableau', columnIndex: 2 }, 1)).toBe(false)

    const stacked = moveToTableau(custom, { type: 'tableau', columnIndex: 0 }, 1)
    expect(stacked.moved).toBe(true)
    expect(stacked.state.tableau[0][0].faceUp).toBe(true)
    expect(stacked.state.tableau[1]).toHaveLength(2)
    const bottom = stacked.state.tableau[1][0]
    const top = stacked.state.tableau[1][1]
    expect(bottom.kind === 'operation' && bottom.resultRevealed).toBe(true)
    expect(top.kind === 'operation' && top.resultRevealed).toBe(true)

    const movedRun = moveToTableau(
      stacked.state,
      { type: 'tableau', columnIndex: 1, cardIndex: 0 },
      3,
    )
    expect(movedRun.moved).toBe(true)
    expect(movedRun.state.tableau[1]).toHaveLength(0)
    expect(movedRun.state.tableau[3]).toHaveLength(2)
  })

  it('draws from stock, recycles waste, and supports undo', () => {
    const initial = createGame('hard', createSeededRng(55))
    expect(initial.recyclesLeft).toBeNull()
    expect(hasAvailableMoves(initial)).toBe(true)

    let state = initial
    const stockCount = state.stock.length
    expect(stockCount).toBeGreaterThan(0)

    for (let i = 0; i < stockCount; i++) {
      const res = drawFromStock(state)
      expect(res.moved).toBe(true)
      state = res.state
    }

    expect(state.stock).toHaveLength(0)
    expect(state.waste).toHaveLength(stockCount)

    const recycled = recycleStock(state)
    expect(recycled.moved).toBe(true)
    expect(recycled.state.stock).toHaveLength(stockCount)
    expect(recycled.state.waste).toHaveLength(0)

    const undone = undo(recycled.state)
    expect(undone.moved).toBe(true)
    expect(undone.state.stock).toHaveLength(0)
    expect(undone.state.waste).toHaveLength(stockCount)
  })
})
