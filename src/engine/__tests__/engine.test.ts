import { describe, expect, it } from 'vitest'
import {
  BONUS_COLUMN_COST,
  BONUS_SLOT_COST,
  canMoveToTableau,
  canPlaceOnFoundation,
  canRecycleStock,
  canUnlockBonusColumn,
  canUnlockBonusSlot,
  createGame,
  createGameWithInfo,
  DIFFICULTY_CONFIGS,
  drawFromStock,
  evaluateOperation,
  findEmptyFoundationSlot,
  getBonusColumnIndex,
  getBonusSlotIndex,
  getSourceCard,
  hasAvailableMoves,
  isBonusColumn,
  isBonusSlot,
  moveToTableau,
  placeOnFoundation,
  recycleStock,
  undo,
  unlockBonusColumn,
  unlockBonusSlot,
  type Card,
  type CardSource,
  type Difficulty,
  type FoundationSlot,
  type GameState,
  type Operator,
  type OperationCard,
  type TargetCard,
} from '../index'
import { solve } from '../solver'

/** Builds an operation card for hand-made states (the expression is a placeholder worth `value`). */
function makeOp(id: string, value: number, faceUp = true): OperationCard {
  return {
    kind: 'operation',
    id,
    value,
    expression: { a: value - 1, op: '+', b: 1 },
    faceUp,
    resultRevealed: false,
  }
}

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

/**
 * Plays the "canonical line" the generator guarantees: operations first (anywhere they fit),
 * then the exposed target with the LOWEST index (target ids are `target-<n>`), and draws or
 * recycles only when nothing else can be placed. It is not a general solver: it only checks
 * that the deal can be won by following the order it was built for.
 */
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

    // Operations from the tableau or the waste onto any matching open pile
    const opSources: CardSource[] = [
      ...state.tableau.map((_, columnIndex): CardSource => ({ type: 'tableau', columnIndex })),
      { type: 'waste' },
    ]
    for (const source of opSources) {
      if (getSourceCard(state, source)?.kind !== 'operation') continue
      for (let slot = 0; slot < state.foundations.length; slot++) {
        if (canPlaceOnFoundation(state, source, slot)) {
          state = placeOnFoundation(state, source, slot).state
          acted = true
          break
        }
      }
      if (acted) break
    }

    if (acted) continue

    // Open the exposed target with the lowest index, if a slot is free
    const emptySlot = findEmptyFoundationSlot(state)
    if (emptySlot !== null) {
      let best: { source: CardSource; index: number } | null = null
      for (const source of opSources) {
        const card = getSourceCard(state, source)
        if (card?.kind !== 'target') continue
        const index = Number(card.id.split('-')[1])
        if (best === null || index < best.index) {
          best = { source, index }
        }
      }
      if (best) {
        state = placeOnFoundation(state, best.source, emptySlot).state
        continue
      }
    }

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

  it('uses 8 targets in easy and medium, and 9 in hard, always more than foundation slots', () => {
    expect(DIFFICULTY_CONFIGS.easy.totalTargets).toBe(8)
    expect(DIFFICULTY_CONFIGS.medium.totalTargets).toBe(8)
    expect(DIFFICULTY_CONFIGS.hard.totalTargets).toBe(9)
    for (const config of Object.values(DIFFICULTY_CONFIGS)) {
      expect(config.totalTargets).toBeGreaterThan(config.foundationSlots)
    }
  })

  it('limits recycles and draws 3 only in hard', () => {
    expect(DIFFICULTY_CONFIGS.easy).toMatchObject({ maxRecycles: 3, drawCount: 1 })
    expect(DIFFICULTY_CONFIGS.medium).toMatchObject({ maxRecycles: 2, drawCount: 1 })
    expect(DIFFICULTY_CONFIGS.hard).toMatchObject({ maxRecycles: 1, drawCount: 3 })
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

  it('starts with all foundation slots empty and 1 to maxOpeningTargets Target cards face-up', () => {
    const state = createGame('medium', createSeededRng(100))
    const config = DIFFICULTY_CONFIGS.medium

    expect(state.status).toBe('playing')
    expect(state.foundations).toHaveLength(config.foundationSlots + 1)
    expect(state.foundations.every((slot) => slot === null)).toBe(true)
    expect(state.tableau).toHaveLength(config.tableauColumns + 1)

    const topCards = state.tableau.map((col) => col[col.length - 1]).filter(Boolean)
    const faceUpTargets = topCards.filter((card) => card.kind === 'target')
    expect(faceUpTargets.length).toBeGreaterThanOrEqual(1)
    expect(faceUpTargets.length).toBeLessThanOrEqual(config.maxOpeningTargets)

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
    'the ordered deal is winnable by construction and fills all foundation slots across 50 seeded %s games',
    (difficulty) => {
      const slots = DIFFICULTY_CONFIGS[difficulty].foundationSlots
      let reachedAllSlotsCount = 0

      for (let seed = 1; seed <= 50; seed++) {
        const initial = createGame(difficulty, createSeededRng(seed * 7919), {
          overrides: { dealDisorder: 0 },
        })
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
        if (maxActiveFoundations === slots) {
          reachedAllSlotsCount++
        }
      }

      // Most games should fill all foundation slots during play
      expect(reachedAllSlotsCount).toBeGreaterThanOrEqual(40)
    },
  )
})

describe('rules', () => {
  it('lifts a Target card into an empty slot, stacks matching ops, and clears the slot on completion', () => {
    const base = createGame('easy', createSeededRng(7))
    const custom: GameState = {
      ...base,
      totalTargets: 2,
      foundations: base.foundations.map(() => null),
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
        [
          {
            kind: 'operation',
            id: 'op-c',
            value: 17,
            expression: { a: 10, op: '+', b: 7 },
            faceUp: true,
            resultRevealed: false,
          },
        ],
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
    expect(movedRun.state.tableau[3].map((c) => c.id)).toEqual(['op-c', 'op-b', 'op-a'])
  })

  describe('lifting a same-value group to a foundation', () => {
    const op = (id: string, value: number, faceUp = true): OperationCard => ({
      kind: 'operation',
      id,
      value,
      expression: { a: value - 1, op: '+', b: 1 },
      faceUp,
      resultRevealed: false,
    })

    /** Column 0 = `column`, a foundation on slot 0 for target 5 needing `required` cards with `stacked` already placed. */
    const buildState = (column: OperationCard[], required: number, stacked = 0): GameState => {
      const base = createGame('easy', createSeededRng(3))
      return {
        ...base,
        totalTargets: 2,
        tableau: base.tableau.map((_, i) => (i === 0 ? column : [])),
        foundations: [
          {
            targetCard: { kind: 'target', id: 't', targetValue: 5, requiredCards: required, faceUp: true },
            stackedCards: Array.from({ length: stacked }, (_, i) => ({
              ...op(`s${i}`, 5),
              resultRevealed: true,
            })),
          },
          ...base.foundations.slice(1).map(() => null),
        ],
        completedFoundations: [],
        waste: [],
        score: 0,
        moves: 0,
        history: [],
      }
    }

    it('lifts the whole group when dropping the top card', () => {
      const state = buildState([op('hidden', 9, false), op('a', 5), op('b', 5), op('c', 5)], 5)
      const result = placeOnFoundation(state, { type: 'tableau', columnIndex: 0 }, 0)

      expect(result.moved).toBe(true)
      expect(result.cardsMoved).toBe(3)
      expect(result.foundationCleared).toBe(false)
      expect(result.state.foundations[0]?.stackedCards.map((c) => c.id)).toEqual(['a', 'b', 'c'])
      expect(result.state.foundations[0]?.stackedCards.every((c) => c.resultRevealed)).toBe(true)
      expect(result.state.tableau[0].map((c) => c.id)).toEqual(['hidden'])
      expect(result.state.tableau[0][0].faceUp).toBe(true)
      expect(result.state.moves).toBe(1)
      expect(result.state.score).toBe(3 * 50)
      expect(result.state.history).toHaveLength(1)

      const undone = undo(result.state)
      expect(undone.state.tableau[0].map((c) => c.id)).toEqual(['hidden', 'a', 'b', 'c'])
      expect(undone.state.tableau[0][0].faceUp).toBe(false)
      expect(undone.state.foundations[0]?.stackedCards).toHaveLength(0)
      expect(undone.state.score).toBe(0)
      expect(undone.state.moves).toBe(0)
    })

    it('lifts the whole group when grabbing the first card of the group', () => {
      const state = buildState([op('hidden', 9, false), op('a', 5), op('b', 5), op('c', 5)], 5)
      const source = { type: 'tableau', columnIndex: 0, cardIndex: 1 } as const

      expect(canPlaceOnFoundation(state, source, 0)).toBe(true)
      const result = placeOnFoundation(state, source, 0)

      expect(result.cardsMoved).toBe(3)
      expect(result.state.foundations[0]?.stackedCards.map((c) => c.id)).toEqual(['a', 'b', 'c'])
      expect(result.state.tableau[0].map((c) => c.id)).toEqual(['hidden'])
      expect(result.state.moves).toBe(1)
      expect(result.state.score).toBe(150)
    })

    it('lifts the whole group when grabbing a middle card of the group', () => {
      const state = buildState([op('a', 5), op('b', 5), op('c', 5)], 5)
      const result = placeOnFoundation(state, { type: 'tableau', columnIndex: 0, cardIndex: 1 }, 0)

      expect(result.cardsMoved).toBe(3)
      expect(result.state.tableau[0]).toHaveLength(0)
    })

    it('lifts only what fits when the group exceeds the remaining capacity, and completes the pile once', () => {
      // Needs 3 in total, 1 already stacked, so only 2 of the 4 grouped cards fit
      const state = buildState(
        [op('x', 9), op('a', 5), op('b', 5), op('c', 5), op('d', 5)],
        3,
        1,
      )
      const result = placeOnFoundation(state, { type: 'tableau', columnIndex: 0 }, 0)

      expect(result.moved).toBe(true)
      expect(result.cardsMoved).toBe(2)
      expect(result.foundationCleared).toBe(true)
      expect(result.state.foundations[0]).toBeNull()
      expect(result.state.completedFoundations).toHaveLength(1)
      expect(result.state.completedFoundations[0].stackedCards.map((c) => c.id)).toEqual([
        's0',
        'c',
        'd',
      ])
      // The cards that did not fit stay in the column, in order
      expect(result.state.tableau[0].map((c) => c.id)).toEqual(['x', 'a', 'b'])
      expect(result.state.moves).toBe(1)
      expect(result.state.score).toBe(2 * 50 + 150)
      expect(result.state.history).toHaveLength(1)
    })

    it('rejects a chosen card with a different-valued card on top of it', () => {
      const state = buildState([op('a', 5), op('b', 5), op('top', 9)], 5)

      expect(canPlaceOnFoundation(state, { type: 'tableau', columnIndex: 0, cardIndex: 1 }, 0)).toBe(
        false,
      )
      expect(
        placeOnFoundation(state, { type: 'tableau', columnIndex: 0, cardIndex: 1 }, 0).moved,
      ).toBe(false)
      // The top card has another value, so it does not match the pile either
      expect(canPlaceOnFoundation(state, { type: 'tableau', columnIndex: 0 }, 0)).toBe(false)
    })

    it('does not extend the group across a face-down or different-valued card', () => {
      const state = buildState([op('a', 5, false), op('b', 7), op('c', 5), op('d', 5)], 5)
      const result = placeOnFoundation(state, { type: 'tableau', columnIndex: 0 }, 0)

      expect(result.cardsMoved).toBe(2)
      expect(result.state.tableau[0].map((c) => c.id)).toEqual(['a', 'b'])
    })
  })

  it('draws from stock, recycles waste, and supports undo', () => {
    const initial = createGame('hard', createSeededRng(55))
    expect(initial.recyclesLeft).toBe(1)
    expect(initial.drawCount).toBe(3)
    expect(hasAvailableMoves(initial)).toBe(true)

    let state = initial
    const stockCount = state.stock.length
    expect(stockCount).toBeGreaterThan(0)

    for (let i = 0; i < Math.ceil(stockCount / 3); i++) {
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
    expect(recycled.state.recyclesLeft).toBe(0)

    const undone = undo(recycled.state)
    expect(undone.moved).toBe(true)
    expect(undone.state.stock).toHaveLength(0)
    expect(undone.state.waste).toHaveLength(stockCount)
    expect(undone.state.recyclesLeft).toBe(1)
    expect(undone.state.drawCount).toBe(3)
  })

  describe('draw 3 and limited recycles', () => {
    const stockOf = (count: number, drawCount: number, recyclesLeft: number | null): GameState => ({
      ...createGame('easy', createSeededRng(9)),
      drawCount,
      recyclesLeft,
      stock: Array.from({ length: count }, (_, i) => makeOp(`s${i + 1}`, 5, false)),
      waste: [],
      history: [],
      moves: 0,
    })
    const ids = (cards: readonly { id: string }[]) => cards.map((c) => c.id)

    it('moves 3 cards face-up in order, as a single action with a single undo', () => {
      const state = stockOf(7, 3, 1)
      const drawn = drawFromStock(state)

      expect(drawn.moved).toBe(true)
      expect(ids(drawn.state.waste)).toEqual(['s1', 's2', 's3'])
      expect(drawn.state.waste.every((c) => c.faceUp)).toBe(true)
      expect(ids(drawn.state.stock)).toEqual(['s4', 's5', 's6', 's7'])
      expect(drawn.state.moves).toBe(1)
      expect(drawn.state.history).toHaveLength(1)
      // Only the last card drawn is playable
      expect(getSourceCard(drawn.state, { type: 'waste' })?.id).toBe('s3')

      const undone = undo(drawn.state)
      expect(ids(undone.state.stock)).toEqual(['s1', 's2', 's3', 's4', 's5', 's6', 's7'])
      expect(undone.state.waste).toHaveLength(0)
      expect(undone.state.moves).toBe(0)
      expect(undone.state.history).toHaveLength(0)
      expect(undone.state.drawCount).toBe(3)
    })

    it('draws only what is left when the stock has fewer than 3 cards', () => {
      let state = stockOf(7, 3, 1)
      state = drawFromStock(drawFromStock(state).state).state
      expect(state.stock).toHaveLength(1)

      const last = drawFromStock(state)
      expect(last.moved).toBe(true)
      expect(ids(last.state.waste)).toEqual(['s1', 's2', 's3', 's4', 's5', 's6', 's7'])
      expect(last.state.stock).toHaveLength(0)
      expect(drawFromStock(last.state).moved).toBe(false)
    })

    it('still draws one card at a time when drawCount is 1', () => {
      const drawn = drawFromStock(stockOf(4, 1, null))
      expect(ids(drawn.state.waste)).toEqual(['s1'])
      expect(drawn.state.stock).toHaveLength(3)
    })

    it('recycles in the same order, so the second pass draws the same groups as the first', () => {
      const initial = stockOf(7, 3, 1)
      let state = initial
      const firstPassGroups: string[][] = []
      while (state.stock.length > 0) {
        state = drawFromStock(state).state
        firstPassGroups.push(ids(state.waste.slice(-3)))
      }

      const recycled = recycleStock(state).state
      expect(ids(recycled.stock)).toEqual(ids(initial.stock))
      expect(recycled.stock.every((c) => !c.faceUp)).toBe(true)

      const secondPassGroups: string[][] = []
      let again = recycled
      while (again.stock.length > 0) {
        again = drawFromStock(again).state
        secondPassGroups.push(ids(again.waste.slice(-3)))
      }
      expect(secondPassGroups).toEqual(firstPassGroups)
    })

    it('runs out of recycles: canRecycleStock turns false and recycleStock is rejected', () => {
      let state = stockOf(4, 3, 1)
      state = drawFromStock(drawFromStock(state).state).state
      expect(canRecycleStock(state)).toBe(true)

      state = recycleStock(state).state
      expect(state.recyclesLeft).toBe(0)
      state = drawFromStock(drawFromStock(state).state).state

      expect(state.stock).toHaveLength(0)
      expect(canRecycleStock(state)).toBe(false)
      const rejected = recycleStock(state)
      expect(rejected.moved).toBe(false)
      expect(rejected.state).toBe(state)
    })

    it('never runs out of recycles when they are unlimited', () => {
      let state = stockOf(2, 1, null)
      for (let i = 0; i < 5; i++) {
        state = recycleStock(drawFromStock(drawFromStock(state).state).state).state
        expect(state.recyclesLeft).toBeNull()
      }
    })
  })

  describe('empty columns', () => {
    const base = createGame('easy', createSeededRng(4))
    const target = (id: string): TargetCard => ({
      kind: 'target',
      id,
      targetValue: 9,
      requiredCards: 4,
      faceUp: true,
    })
    /** Column 0 is empty; the next columns are `rest`, followed by the (locked) bonus column. Foundations are empty and the waste is `waste`. */
    const withEmptyFirstColumn = (rest: Card[][], waste: Card[] = []): GameState => ({
      ...base,
      tableau: [[], ...rest, []],
      foundations: base.foundations.map(() => null),
      stock: [],
      waste,
      history: [],
    })

    it('accepts any card: single operations, operation groups and target cards', () => {
      const state = withEmptyFirstColumn(
        [
          [makeOp('a', 5), makeOp('b', 5)],
          [makeOp('hidden', 7, false), target('t1')],
          [makeOp('single', 8)],
        ],
        [makeOp('w', 6)],
      )

      // Single operation, operation group, and operation from the waste
      expect(canMoveToTableau(state, { type: 'tableau', columnIndex: 3 }, 0)).toBe(true)
      expect(canMoveToTableau(state, { type: 'tableau', columnIndex: 1, cardIndex: 0 }, 0)).toBe(true)
      expect(canMoveToTableau(state, { type: 'tableau', columnIndex: 1 }, 0)).toBe(true)
      expect(canMoveToTableau(state, { type: 'waste' }, 0)).toBe(true)

      const single = moveToTableau(state, { type: 'tableau', columnIndex: 3 }, 0)
      expect(single.moved).toBe(true)
      expect(single.state.tableau[0].map((c) => c.id)).toEqual(['single'])

      const group = moveToTableau(state, { type: 'tableau', columnIndex: 1, cardIndex: 0 }, 0)
      expect(group.moved).toBe(true)
      expect(group.state.tableau[0].map((c) => c.id)).toEqual(['a', 'b'])

      const fromWaste = moveToTableau(state, { type: 'waste' }, 0)
      expect(fromWaste.moved).toBe(true)
      expect(fromWaste.state.tableau[0].map((c) => c.id)).toEqual(['w'])

      // A target card on top of a column is accepted and reveals the card below it
      expect(canMoveToTableau(state, { type: 'tableau', columnIndex: 2 }, 0)).toBe(true)
      const moved = moveToTableau(state, { type: 'tableau', columnIndex: 2 }, 0)
      expect(moved.moved).toBe(true)
      expect(moved.state.tableau[0].map((c) => c.id)).toEqual(['t1'])
      expect(moved.state.tableau[2].map((c) => c.id)).toEqual(['hidden'])
      expect(moved.state.tableau[2][0].faceUp).toBe(true)
    })

    it('accepts a target card from the waste', () => {
      const state = withEmptyFirstColumn([[makeOp('a', 5)]], [target('t-waste')])
      const moved = moveToTableau(state, { type: 'waste' }, 0)
      expect(moved.moved).toBe(true)
      expect(moved.state.tableau[0].map((c) => c.id)).toEqual(['t-waste'])
      expect(moved.state.waste).toHaveLength(0)
    })

    it('does not count relocating a lone target to an empty column as an available move', () => {
      // All slots busy with other piles, so the target cannot go up; nothing to draw or recycle
      const busy = base.foundations.map(
        (): FoundationSlot => ({
          targetCard: { kind: 'target', id: 'busy', targetValue: 99, requiredCards: 4, faceUp: true },
          stackedCards: [],
        }),
      )
      const lone = { ...withEmptyFirstColumn([[target('t1')]]), foundations: busy }
      expect(canMoveToTableau(lone, { type: 'tableau', columnIndex: 1 }, 0)).toBe(true)
      expect(hasAvailableMoves(lone)).toBe(false)

      // With a card beneath it, moving the target uncovers something, so it is a real move
      const covering = {
        ...withEmptyFirstColumn([[makeOp('x', 5, false), target('t1')]]),
        foundations: busy,
      }
      expect(hasAvailableMoves(covering)).toBe(true)
    })
  })
})

describe('createGame respects the difficulty config', () => {
  const difficulties: Difficulty[] = ['easy', 'medium', 'hard']
  const targetIndex = (card: TargetCard) => Number(card.id.split('-')[1])

  it.each(difficulties)('builds the configured board in %s for several seeds', (difficulty) => {
    const config = DIFFICULTY_CONFIGS[difficulty]

    for (let seed = 1; seed <= 20; seed++) {
      const game = createGame(difficulty, createSeededRng(seed * 104729))
      const label = `${difficulty} seed=${seed}`

      expect(game.tableau, label).toHaveLength(config.tableauColumns + 1)
      expect(game.foundations, label).toHaveLength(config.foundationSlots + 1)
      expect(game.totalTargets, label).toBe(config.totalTargets)
      expect(game.drawCount, label).toBe(config.drawCount)
      expect(game.recyclesLeft, label).toBe(config.maxRecycles)

      const allCards = [...game.tableau.flat(), ...game.stock]
      const targets = allCards.filter((c): c is TargetCard => c.kind === 'target')
      const ops = allCards.filter((c): c is OperationCard => c.kind === 'operation')
      const distractors = ops.filter((c) => c.id.startsWith('op-distractor-'))
      const requiredTotal = targets.reduce((sum, t) => sum + t.requiredCards, 0)

      expect(targets, label).toHaveLength(config.totalTargets)
      expect(distractors, label).toHaveLength(config.distractorCards)
      expect(allCards.length, label).toBe(
        config.totalTargets + requiredTotal + config.distractorCards,
      )
      expect(new Set(allCards.map((c) => c.id)).size, label).toBe(allCards.length)

      // Every target has exactly its required cards, all with its value, and no stock target
      expect(new Set(targets.map((t) => t.targetValue)).size, label).toBe(targets.length)
      expect(
        game.stock.some((c) => c.kind === 'target'),
        label,
      ).toBe(false)
      for (const t of targets) {
        expect(t.requiredCards, label).toBeGreaterThanOrEqual(config.minCardsPerTarget)
        expect(t.requiredCards, label).toBeLessThanOrEqual(config.maxCardsPerTarget)
        const matching = ops.filter((o) => o.value === t.targetValue && !distractors.includes(o))
        expect(matching, `${label} target ${t.targetValue}`).toHaveLength(t.requiredCards)
      }

      // Only the top card of each (non-empty) column is face-up; the stock is face-down
      // The last column is the empty bonus column; the normal ones are never empty
      expect(game.tableau[game.tableau.length - 1], label).toHaveLength(0)
      for (const col of game.tableau.slice(0, -1)) {
        expect(col.length, label).toBeGreaterThan(0)
        expect(col.filter((c) => c.faceUp), label).toHaveLength(1)
        expect(col[col.length - 1].faceUp, label).toBe(true)
      }
      expect(
        game.stock.every((c) => !c.faceUp),
        label,
      ).toBe(true)
    }
  })

  it('deals exactly 5/6/7/7/8 cards in easy and medium (also in the ordered deal), with a stock left', () => {
    for (const difficulty of ['easy', 'medium'] as const) {
      expect(DIFFICULTY_CONFIGS[difficulty].columnSizes).toEqual([5, 6, 7, 7, 8])
      for (let seed = 1; seed <= 40; seed++) {
        for (const overrides of [{}, { dealDisorder: 0 }]) {
          const game = createGame(difficulty, createSeededRng(seed * 2741), { overrides })
          const label = `${difficulty} seed=${seed} disorder=${JSON.stringify(overrides)}`
          expect(game.tableau.slice(0, -1).map((col) => col.length), label).toEqual([5, 6, 7, 7, 8])
          expect(game.stock.length, label).toBeGreaterThan(0)
        }
      }
    }
    // Hard has no fixed sizes and keeps the staircase
    expect(DIFFICULTY_CONFIGS.hard.columnSizes).toBeUndefined()
  })

  it('opens with at most maxOpeningTargets targets face-up and always offers a first move', () => {
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      const config = DIFFICULTY_CONFIGS[difficulty]
      for (let seed = 1; seed <= 15; seed++) {
        const game = createGame(difficulty, createSeededRng(seed * 4177))
        const label = `${difficulty} seed=${seed}`
        const faceUpTargets = game.tableau.filter((col) => col[col.length - 1]?.kind === 'target')

        expect(faceUpTargets.length, label).toBeLessThanOrEqual(config.maxOpeningTargets)
        // Drawing always counts as a move (a depth swap may bury every target)
        expect(hasAvailableMoves(game), label).toBe(true)
        expect(game.stock.length, label).toBeGreaterThan(0)
      }
    }
  })

  it('is deterministic: the same seed gives the same deal, retries included', () => {
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      for (const seed of [1, 2, 3]) {
        const first = createGameWithInfo(difficulty, createSeededRng(seed * 911))
        const second = createGameWithInfo(difficulty, createSeededRng(seed * 911))
        expect(second.state).toEqual(first.state)
        expect(second.attempts).toBe(first.attempts)
        expect(second.usedFallback).toBe(first.usedFallback)
      }
    }
  })

  it('every deal is proven winnable by the solver (or is the ordered fallback)', () => {
    const seedsPerDifficulty: Record<Difficulty, number> = { easy: 15, medium: 15, hard: 6 }
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      for (let seed = 1; seed <= seedsPerDifficulty[difficulty]; seed++) {
        const info = createGameWithInfo(difficulty, createSeededRng(seed * 6007))
        if (info.usedFallback) continue
        // Same search createGame used to accept it, so it must win again
        const proof = solve(info.state, { nodeLimit: 1500, directOnly: true })
        expect(proof.result, `${difficulty} seed=${seed}`).toBe('win')
      }
    }
  })

  it('dealDisorder 0 gives the ordered deal: first try, no solver, winning line works', () => {
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      const config = DIFFICULTY_CONFIGS[difficulty]
      for (let seed = 1; seed <= 8; seed++) {
        const info = createGameWithInfo(difficulty, createSeededRng(seed * 523), {
          overrides: { dealDisorder: 0 },
        })
        expect(info.attempts).toBe(1)
        expect(info.usedFallback).toBe(false)
        const faceUpTargets = info.state.tableau.filter(
          (col) => col[col.length - 1]?.kind === 'target',
        )
        expect(faceUpTargets.length).toBeLessThanOrEqual(config.maxOpeningTargets)
        expect(trySolveGame(info.state).final.status, `${difficulty} seed=${seed}`).toBe('won')
      }
    }
  })

  it('solve with directOnly only proves wins the engine accepts, and never unlocks the bonus', () => {
    const state = createGame('easy', createSeededRng(77))
    expect(solve(state, { nodeLimit: 1500, directOnly: true }).result).toBe('win')
    expect(state.bonusColumnUnlocked).toBe(false)
    expect(state.bonusSlotUnlocked).toBe(false)
  })

  it('keeps the stock playable: only first-wave ops, and distractors never bury a solution card', () => {
    const config = DIFFICULTY_CONFIGS.hard
    const isDistractor = (c: Card) => c.id.startsWith('op-distractor-')

    for (let seed = 1; seed <= 20; seed++) {
      const game = createGame('hard', createSeededRng(seed * 977))
      const firstWaveValues = new Set(
        game.tableau
          .flat()
          .filter((c): c is TargetCard => c.kind === 'target')
          .filter((t) => targetIndex(t) <= config.foundationSlots)
          .map((t) => t.targetValue),
      )

      for (const card of game.stock) {
        const ok = isDistractor(card) || (card.kind === 'operation' && firstWaveValues.has(card.value))
        expect(ok, `seed=${seed} card=${card.id}`).toBe(true)
      }

      // In each group of `drawCount` cards, no distractor comes after a solution card
      for (let start = 0; start < game.stock.length; start += config.drawCount) {
        const group = game.stock.slice(start, start + config.drawCount)
        const firstSolution = group.findIndex((c) => !isDistractor(c))
        if (firstSolution !== -1) {
          expect(group.slice(firstSolution).some(isDistractor), `seed=${seed} group=${start}`).toBe(
            false,
          )
        }
      }
    }
  })
})

describe('bonus column', () => {
  const base = createGame('easy', createSeededRng(12))
  const bonusIndex = getBonusColumnIndex(base)
  const target = (id: string): TargetCard => ({
    kind: 'target',
    id,
    targetValue: 9,
    requiredCards: 4,
    faceUp: true,
  })
  /** Hand-made state: `columns` fill the first columns, the rest (including the bonus column) stay empty. */
  const withColumns = (columns: Card[][], overrides: Partial<GameState> = {}): GameState => ({
    ...base,
    tableau: base.tableau.map((_, i) => columns[i] ?? []),
    foundations: base.foundations.map(() => null),
    stock: [],
    waste: [],
    history: [],
    ...overrides,
  })
  const busyFoundations = base.foundations.map(
    (): FoundationSlot => ({
      targetCard: { kind: 'target', id: 'busy', targetValue: 99, requiredCards: 4, faceUp: true },
      stackedCards: [],
    }),
  )

  it('is the extra last column: empty, locked, and only the normal columns are dealt', () => {
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      const game = createGame(difficulty, createSeededRng(5))
      expect(game.tableau).toHaveLength(DIFFICULTY_CONFIGS[difficulty].tableauColumns + 1)
      expect(getBonusColumnIndex(game)).toBe(DIFFICULTY_CONFIGS[difficulty].tableauColumns)
      expect(isBonusColumn(game, getBonusColumnIndex(game))).toBe(true)
      expect(isBonusColumn(game, 0)).toBe(false)
      expect(game.tableau[getBonusColumnIndex(game)]).toHaveLength(0)
      expect(game.bonusColumnUnlocked).toBe(false)
      expect(canUnlockBonusColumn(game)).toBe(true)
    }
  })

  it('rejects every card while locked', () => {
    const state = withColumns([[makeOp('a', 5)], [target('t1')], [makeOp('b', 5), makeOp('c', 5)]], {
      waste: [makeOp('w', 6)],
    })

    expect(canMoveToTableau(state, { type: 'tableau', columnIndex: 0 }, bonusIndex)).toBe(false)
    expect(canMoveToTableau(state, { type: 'tableau', columnIndex: 1 }, bonusIndex)).toBe(false)
    expect(canMoveToTableau(state, { type: 'tableau', columnIndex: 2, cardIndex: 0 }, bonusIndex)).toBe(
      false,
    )
    expect(canMoveToTableau(state, { type: 'waste' }, bonusIndex)).toBe(false)
    const rejected = moveToTableau(state, { type: 'tableau', columnIndex: 1 }, bonusIndex)
    expect(rejected.moved).toBe(false)
    expect(rejected.state).toBe(state)
  })

  it('unlocking deducts 100 points, keeps moves and history length, and cannot be repeated', () => {
    const drawn = drawFromStock({ ...base, score: 300 }).state
    const unlocked = unlockBonusColumn(drawn)

    expect(BONUS_COLUMN_COST).toBe(100)
    expect(unlocked.moved).toBe(true)
    expect(unlocked.state.bonusColumnUnlocked).toBe(true)
    expect(unlocked.state.score).toBe(200)
    expect(unlocked.state.moves).toBe(drawn.moves)
    expect(unlocked.state.history).toHaveLength(drawn.history.length)
    expect(canUnlockBonusColumn(unlocked.state)).toBe(false)
    expect(unlockBonusColumn(unlocked.state).moved).toBe(false)
  })

  it('undo neither gives the points back nor locks the column again', () => {
    let state: GameState = { ...base, score: 300 }
    state = drawFromStock(state).state
    state = unlockBonusColumn(state).state
    expect(state.score).toBe(200)

    const undone = undo(state)
    expect(undone.moved).toBe(true)
    expect(undone.state.bonusColumnUnlocked).toBe(true)
    expect(undone.state.score).toBe(200)
    expect(undone.state.history).toHaveLength(0)
  })

  it('lets the score go negative and refuses to unlock a finished game', () => {
    expect(unlockBonusColumn({ ...base, score: 0 }).state.score).toBe(-100)
    expect(canUnlockBonusColumn({ ...base, status: 'won' })).toBe(false)
    expect(unlockBonusColumn({ ...base, status: 'won' }).moved).toBe(false)
  })

  it('when unlocked and empty, accepts an operation, a group and a target (tableau or waste)', () => {
    const state = withColumns(
      [
        [makeOp('hidden', 7, false), makeOp('a', 5), makeOp('b', 5)],
        [target('t1')],
        [makeOp('single', 8)],
      ],
      { bonusColumnUnlocked: true, waste: [makeOp('w', 6)] },
    )

    const single = moveToTableau(state, { type: 'tableau', columnIndex: 2 }, bonusIndex)
    expect(single.moved).toBe(true)
    expect(single.state.tableau[bonusIndex].map((c) => c.id)).toEqual(['single'])

    const group = moveToTableau(state, { type: 'tableau', columnIndex: 0, cardIndex: 1 }, bonusIndex)
    expect(group.moved).toBe(true)
    expect(group.state.tableau[bonusIndex].map((c) => c.id)).toEqual(['a', 'b'])
    expect(group.state.tableau[0].map((c) => c.id)).toEqual(['hidden'])
    expect(group.state.tableau[0][0].faceUp).toBe(true)

    const lifted = moveToTableau(state, { type: 'tableau', columnIndex: 1 }, bonusIndex)
    expect(lifted.moved).toBe(true)
    expect(lifted.state.tableau[bonusIndex].map((c) => c.id)).toEqual(['t1'])

    const fromWaste = moveToTableau(state, { type: 'waste' }, bonusIndex)
    expect(fromWaste.moved).toBe(true)
    expect(fromWaste.state.tableau[bonusIndex].map((c) => c.id)).toEqual(['w'])
    expect(fromWaste.state.waste).toHaveLength(0)
  })

  it('normal empty columns also accept operations after unlocking', () => {
    const state = withColumns([[makeOp('a', 5)], []], { bonusColumnUnlocked: true })
    expect(canMoveToTableau(state, { type: 'tableau', columnIndex: 0 }, 1)).toBe(true)
    expect(canMoveToTableau(state, { type: 'tableau', columnIndex: 0 }, bonusIndex)).toBe(true)
  })

  it('with cards in it, applies the normal same-result rule and can be emptied normally', () => {
    const state = withColumns([[makeOp('a', 5)], [makeOp('b', 6)], [target('t1')], [makeOp('c', 5)]], {
      bonusColumnUnlocked: true,
    })
    const inBonus = moveToTableau(state, { type: 'tableau', columnIndex: 3 }, bonusIndex).state

    expect(canMoveToTableau(inBonus, { type: 'tableau', columnIndex: 0 }, bonusIndex)).toBe(true)
    expect(canMoveToTableau(inBonus, { type: 'tableau', columnIndex: 1 }, bonusIndex)).toBe(false)
    expect(canMoveToTableau(inBonus, { type: 'tableau', columnIndex: 2 }, bonusIndex)).toBe(false)

    // Taking cards out of the bonus column works like any other column
    const out = moveToTableau(inBonus, { type: 'tableau', columnIndex: bonusIndex }, 0)
    expect(out.moved).toBe(true)
    expect(out.state.tableau[0].map((c) => c.id)).toEqual(['a', 'c'])
    expect(out.state.tableau[bonusIndex]).toHaveLength(0)

    // ...and its cards can go up to a foundation
    const withPile: GameState = {
      ...inBonus,
      foundations: [
        { targetCard: { ...target('p'), targetValue: 5 }, stackedCards: [] },
        ...inBonus.foundations.slice(1),
      ],
    }
    expect(canPlaceOnFoundation(withPile, { type: 'tableau', columnIndex: bonusIndex }, 0)).toBe(true)
  })

  it('hasAvailableMoves ignores unlocking and moves that only relocate a whole column', () => {
    const noMoves = (columns: Card[][], overrides: Partial<GameState> = {}): GameState =>
      withColumns(columns, { foundations: busyFoundations, ...overrides })

    // Locked bonus column and nothing else to do
    expect(hasAvailableMoves(noMoves([[makeOp('a', 5)]]))).toBe(false)
    // Unlocked: moving the whole column to the bonus column is not a real move
    expect(hasAvailableMoves(noMoves([[makeOp('a', 5)]], { bonusColumnUnlocked: true }))).toBe(false)
    // ...nor is moving it back out of the bonus column to a normal empty one (a target only)
    expect(
      hasAvailableMoves(noMoves([[], [], [], [], [], [target('t1')]], { bonusColumnUnlocked: true })),
    ).toBe(false)
    // Moving a card resting on a face-up one uncovers nothing new either
    expect(
      hasAvailableMoves(noMoves([[makeOp('a', 5), makeOp('b', 5)]], { bonusColumnUnlocked: true })),
    ).toBe(false)

    // Uncovering a face-down card is a real move
    expect(
      hasAvailableMoves(
        noMoves([[makeOp('hidden', 7, false), makeOp('a', 5)]], { bonusColumnUnlocked: true }),
      ),
    ).toBe(true)
    // ...also into an empty normal column while the bonus column is locked
    expect(hasAvailableMoves(noMoves([[makeOp('hidden', 7, false), makeOp('a', 5)]]))).toBe(true)
    // ...but not with the bonus column locked and no empty normal column
    const full = base.tableau.slice(0, -1).map((_, i) => [makeOp(`x${i}`, 30 + i)])
    full[0] = [makeOp('hidden', 7, false), makeOp('a', 5)]
    expect(hasAvailableMoves(noMoves(full))).toBe(false)
  })

  it('hasAvailableMoves tries the whole same-value group, which may uncover a face-down card', () => {
    const noMoves = (columns: Card[][]): GameState =>
      withColumns(columns, {
        foundations: busyFoundations,
        bonusColumnUnlocked: true,
        recyclesLeft: 0,
      })

    // Top card alone would uncover a face-up card, but the group of two uncovers the hidden one
    const groupUncovers = noMoves([[makeOp('hidden', 3, false), makeOp('a', 7), makeOp('b', 7)]])
    expect(groupUncovers.stock).toHaveLength(0)
    expect(canRecycleStock(groupUncovers)).toBe(false)
    expect(hasAvailableMoves(groupUncovers)).toBe(true)

    // The group is the whole column, so moving it only relocates it
    expect(hasAvailableMoves(noMoves([[makeOp('a', 7), makeOp('b', 7)]]))).toBe(false)
  })
})

describe('bonus foundation slot', () => {
  const base = createGame('easy', createSeededRng(14))
  const bonusSlot = getBonusSlotIndex(base)
  const target = (id: string, targetValue = 5, requiredCards = 2): TargetCard => ({
    kind: 'target',
    id,
    targetValue,
    requiredCards,
    faceUp: true,
  })
  /** Waste holding `cards` (last is the top) and empty foundations. */
  const withWaste = (cards: Card[], overrides: Partial<GameState> = {}): GameState => ({
    ...base,
    waste: cards,
    foundations: base.foundations.map(() => null),
    history: [],
    ...overrides,
  })
  /** Every normal slot busy with an unrelated pile, so only the bonus slot could take a target. */
  const normalSlotsBusy = (): FoundationSlot[] =>
    base.foundations.map((_, i) =>
      i === bonusSlot
        ? null
        : { targetCard: target(`busy-${i}`, 99, 4), stackedCards: [] },
    )

  it('is the extra last slot: empty, locked, and rejects a target', () => {
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      const game = createGame(difficulty, createSeededRng(5))
      const config = DIFFICULTY_CONFIGS[difficulty]
      expect(game.foundations).toHaveLength(config.foundationSlots + 1)
      expect(getBonusSlotIndex(game)).toBe(config.foundationSlots)
      expect(isBonusSlot(game, config.foundationSlots)).toBe(true)
      expect(isBonusSlot(game, 0)).toBe(false)
      expect(game.foundations[config.foundationSlots]).toBeNull()
      expect(game.bonusSlotUnlocked).toBe(false)
      expect(canUnlockBonusSlot(game)).toBe(true)
    }

    const state = withWaste([target('t1')])
    expect(canPlaceOnFoundation(state, { type: 'waste' }, bonusSlot)).toBe(false)
    const rejected = placeOnFoundation(state, { type: 'waste' }, bonusSlot)
    expect(rejected.moved).toBe(false)
    expect(rejected.state).toBe(state)
  })

  it('findEmptyFoundationSlot ignores the locked bonus slot', () => {
    const allNormalBusy = withWaste([], { foundations: normalSlotsBusy() })
    expect(findEmptyFoundationSlot(allNormalBusy)).toBeNull()
    expect(findEmptyFoundationSlot({ ...allNormalBusy, bonusSlotUnlocked: true })).toBe(bonusSlot)
    expect(findEmptyFoundationSlot(base)).toBe(0)
  })

  it('unlocking deducts 100 points, undo does not refund them, and it cannot be repeated', () => {
    let state: GameState = { ...base, score: 300 }
    state = drawFromStock(state).state
    const unlocked = unlockBonusSlot(state)

    expect(BONUS_SLOT_COST).toBe(100)
    expect(unlocked.moved).toBe(true)
    expect(unlocked.state.bonusSlotUnlocked).toBe(true)
    expect(unlocked.state.score).toBe(200)
    expect(unlocked.state.moves).toBe(state.moves)
    expect(unlocked.state.history).toHaveLength(state.history.length)
    expect(canUnlockBonusSlot(unlocked.state)).toBe(false)
    expect(unlockBonusSlot(unlocked.state).moved).toBe(false)

    const undone = undo(unlocked.state)
    expect(undone.state.bonusSlotUnlocked).toBe(true)
    expect(undone.state.score).toBe(200)

    expect(unlockBonusSlot({ ...base, score: 0 }).state.score).toBe(-100)
    expect(unlockBonusSlot({ ...base, status: 'won' }).moved).toBe(false)
  })

  it('unlocking the slot and the column are independent', () => {
    const slotOnly = unlockBonusSlot({ ...base, score: 500 }).state
    expect(slotOnly.bonusColumnUnlocked).toBe(false)
    const both = unlockBonusColumn(slotOnly).state
    expect(both.bonusSlotUnlocked).toBe(true)
    expect(both.bonusColumnUnlocked).toBe(true)
    expect(both.score).toBe(300)
  })

  it('when unlocked, takes a target and its operations and completes the pile', () => {
    const state = withWaste(
      [makeOp('o2', 5), makeOp('o1', 5), target('t1')],
      { foundations: normalSlotsBusy(), bonusSlotUnlocked: true, totalTargets: 2 },
    )

    const placed = placeOnFoundation(state, { type: 'waste' }, bonusSlot)
    expect(placed.moved).toBe(true)
    expect(placed.targetPlaced).toBe(true)
    expect(placed.state.foundations[bonusSlot]?.targetCard.id).toBe('t1')

    const first = placeOnFoundation(placed.state, { type: 'waste' }, bonusSlot)
    expect(first.moved).toBe(true)
    expect(first.foundationCleared).toBe(false)

    const done = placeOnFoundation(first.state, { type: 'waste' }, bonusSlot)
    expect(done.foundationCleared).toBe(true)
    expect(done.state.foundations[bonusSlot]).toBeNull()
    expect(done.state.completedFoundations).toHaveLength(1)
  })

  it('hasAvailableMoves does not count unlocking the slot as a move', () => {
    const stuck = withWaste([], {
      foundations: normalSlotsBusy(),
      stock: [],
      tableau: base.tableau.map(() => []),
      recyclesLeft: 0,
    })
    expect(canUnlockBonusSlot(stuck)).toBe(true)
    expect(hasAvailableMoves(stuck)).toBe(false)

    // A target that only the unlocked bonus slot could take becomes a real move
    const withTarget: GameState = {
      ...stuck,
      tableau: stuck.tableau.map((_, i) => (i === 0 ? [target('t1')] : [])),
    }
    expect(hasAvailableMoves(withTarget)).toBe(false)
    expect(hasAvailableMoves({ ...withTarget, bonusSlotUnlocked: true })).toBe(true)
  })
})

describe('stacking on a target card in the tableau', () => {
  const base = createGame('easy', createSeededRng(31))
  const target6 = (requiredCards = 4): TargetCard => ({
    kind: 'target',
    id: 't6',
    targetValue: 6,
    requiredCards,
    faceUp: true,
  })
  /** `columns` fill the first columns (the rest stay empty); empty foundations, stock and waste. */
  const withColumns = (columns: Card[][], overrides: Partial<GameState> = {}): GameState => ({
    ...base,
    tableau: base.tableau.map((_, i) => columns[i] ?? []),
    foundations: base.foundations.map(() => null),
    completedFoundations: [],
    stock: [],
    waste: [],
    history: [],
    score: 0,
    ...overrides,
  })

  it('accepts operations (single, group or from the waste) whose value is the target value', () => {
    const state = withColumns(
      [
        [makeOp('hidden', 9, false), target6()],
        [makeOp('h2', 3, false), makeOp('a', 6), makeOp('b', 6)],
        [makeOp('other', 7)],
      ],
      { waste: [makeOp('w', 6)] },
    )

    expect(canMoveToTableau(state, { type: 'tableau', columnIndex: 2 }, 0)).toBe(false)
    expect(canMoveToTableau(state, { type: 'waste' }, 0)).toBe(true)

    const group = moveToTableau(state, { type: 'tableau', columnIndex: 1, cardIndex: 1 }, 0)
    expect(group.moved).toBe(true)
    expect(group.state.tableau[0].map((c) => c.id)).toEqual(['hidden', 't6', 'a', 'b'])
    expect(group.state.tableau[0].slice(2).every((c) => c.kind === 'operation' && c.resultRevealed)).toBe(
      true,
    )
    expect(group.state.tableau[1][0].faceUp).toBe(true)

    // More of the same value keep stacking on top
    expect(canMoveToTableau(group.state, { type: 'waste' }, 0)).toBe(true)
  })

  it('a covered target rises with its operations to an empty slot, and they count for the pile', () => {
    const state = withColumns([[makeOp('hidden', 9, false), target6(), makeOp('a', 6), makeOp('b', 6)]])
    const source: CardSource = { type: 'tableau', columnIndex: 0, cardIndex: 1 }

    expect(canPlaceOnFoundation(state, source, 0)).toBe(true)
    const result = placeOnFoundation(state, source, 0)
    expect(result.moved).toBe(true)
    expect(result.targetPlaced).toBe(true)
    expect(result.cardsMoved).toBe(3)
    expect(result.state.foundations[0]?.stackedCards.map((c) => c.id)).toEqual(['a', 'b'])
    expect(result.state.tableau[0].map((c) => c.id)).toEqual(['hidden'])
    expect(result.state.tableau[0][0].faceUp).toBe(true)
    expect(result.state.score).toBe(25 + 2 * 50)
  })

  it('completes and clears the pile at once when all its cards were stacked on it', () => {
    const state = withColumns([
      [target6(2), makeOp('a', 6), makeOp('b', 6)],
      [makeOp('x', 5)],
    ])
    const result = placeOnFoundation(state, { type: 'tableau', columnIndex: 0, cardIndex: 0 }, 0)
    expect(result.moved).toBe(true)
    expect(result.foundationCleared).toBe(true)
    expect(result.state.foundations[0]).toBeNull()
    expect(result.state.completedFoundations).toHaveLength(1)
    expect(result.state.score).toBe(25 + 2 * 50 + 150)
  })

  it('moves a target with its operations to an empty column, never onto other cards', () => {
    const state = withColumns([
      [makeOp('hidden', 9, false), target6(), makeOp('a', 6)],
      [makeOp('y', 6)],
    ])
    const source: CardSource = { type: 'tableau', columnIndex: 0, cardIndex: 1 }

    expect(canMoveToTableau(state, source, 1)).toBe(false)
    const moved = moveToTableau(state, source, 2)
    expect(moved.moved).toBe(true)
    expect(moved.state.tableau[2].map((c) => c.id)).toEqual(['t6', 'a'])
    expect(moved.state.tableau[0][0].faceUp).toBe(true)
  })

  it('does not lift a target covered by a card of another value', () => {
    const state = withColumns([[target6(), makeOp('a', 6), makeOp('z', 8)]])
    const source: CardSource = { type: 'tableau', columnIndex: 0, cardIndex: 0 }
    expect(canPlaceOnFoundation(state, source, 0)).toBe(false)
    expect(canMoveToTableau(state, source, 1)).toBe(false)
  })

  it('hasAvailableMoves counts lifting a covered target as the only move left', () => {
    // Every other normal column holds an unrelated card, so nothing else can move
    const others = base.tableau.slice(1, -1).map((_, i) => [makeOp(`x${i}`, 40 + i)])
    const state = withColumns([[target6(), makeOp('a', 6)], ...others])
    expect(hasAvailableMoves(state)).toBe(true)
    // With a card of another value on it, it is stuck
    const blocked = withColumns([[target6(), makeOp('a', 6), makeOp('z', 8)], ...others])
    expect(hasAvailableMoves(blocked)).toBe(false)
  })
})
