import {
  DIFFICULTY_CONFIGS,
  generateExpressionForValue,
  generateTargetCard,
  randomInt,
  type RandomFn,
} from './equations'
import { solve } from './solver'
import type {
  Card,
  CardExpression,
  Difficulty,
  DifficultyConfig,
  FoundationSlot,
  GameState,
  OperationCard,
  TargetCard,
} from './types'

export function shuffle<T>(items: readonly T[], rng: RandomFn = Math.random): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/** Ops of the winning line consumed (when the policy is ordered) before each buried first-wave target. */
const COVER_OPS = 2

/** Deals tried (each checked with the solver) before falling back to the ordered deal. */
const MAX_DEAL_ATTEMPTS = 4

/** Solver node budget per attempt; a typical winnable deal is proven in well under 200 nodes. */
const VERIFY_NODE_LIMIT = 1500

/** An operation card together with the 0-based index of the target it belongs to. */
interface TaggedOp {
  card: OperationCard
  targetIndex: number
}

/** One step of the winning line: a target is opened, or an operation is played on its pile. */
type ScheduleEvent = { kind: 'target'; index: number } | { kind: 'op'; card: OperationCard }

/**
 * Chooses which operations go to the stock: only ops of first-wave targets, at most ~30% of
 * all ops and at most 60% of the first-wave ones (so the tableau still holds most of their cards).
 *
 * Why first-wave only: those piles are open from the moment the stock is first needed until they
 * are complete (see `buildSchedule`), so a stock op of theirs is playable the first time it is
 * drawn. The whole winning line then needs a single pass through the stock, whatever
 * `maxRecycles` is, and a card can never be stranded in the waste for lack of an open pile.
 * Ops of late targets always stay in the tableau.
 */
function getStockCandidates(
  allOps: readonly TaggedOp[],
  foundationSlots: number,
  rng: RandomFn,
): TaggedOp[] {
  const firstWaveOps = allOps.filter((op) => op.targetIndex < foundationSlots)
  const reserve = Math.min(
    Math.max(6, Math.floor(allOps.length * 0.3)),
    Math.floor(firstWaveOps.length * 0.6),
  )
  return shuffle(firstWaveOps, rng).slice(0, reserve)
}

/**
 * Builds the stock order so that drawing `drawCount` cards at a time never buries a playable
 * card under a distractor.
 *
 * Only the last card drawn (top of the waste) is playable, and distractors never leave the waste.
 * Within each group of `drawCount` consecutive cards the distractors are therefore put first, and
 * solution cards last, so every solution card is playable as soon as it is drawn. Distractors take
 * the first slot of randomly chosen groups, then the second slot, etc., when there are more of
 * them than groups. Solution cards fill the remaining slots in random order.
 *
 * Since a group's cards are fixed by their position (recycling keeps the order), this holds on
 * every pass through the stock, as long as no solution card was left unplayed.
 */
function arrangeStock(
  solutions: readonly Card[],
  distractors: readonly Card[],
  drawCount: number,
  rng: RandomFn,
): Card[] {
  const total = solutions.length + distractors.length
  const groupCount = Math.ceil(total / drawCount)
  const isDistractorSlot: boolean[] = Array.from({ length: total }, () => false)

  let remaining = distractors.length
  for (let offset = 0; offset < drawCount && remaining > 0; offset++) {
    const groups = shuffle(
      Array.from({ length: groupCount }, (_, g) => g),
      rng,
    )
    for (const g of groups) {
      const slot = g * drawCount + offset
      if (remaining > 0 && slot < total) {
        isDistractorSlot[slot] = true
        remaining--
      }
    }
  }

  const shuffledSolutions = shuffle(solutions, rng)
  let solutionIdx = 0
  let distractorIdx = 0
  return isDistractorSlot.map((isDistractor) =>
    isDistractor ? distractors[distractorIdx++] : shuffledSolutions[solutionIdx++],
  )
}

/**
 * Builds the "winning line": the order in which a player who knows the whole deal would play every
 * tableau card, as a sequence of events. Dealing the cards so that each column lists them in that
 * order (earliest on top) makes the tableau winnable by construction, see `dealColumns`.
 *
 * The line is abstract: it tracks how many tableau ops each open pile still needs, and how many of
 * its ops sit in the stock. It only emits events that are legal at that moment:
 * - Targets are opened in index order (T_0, T_1, ...), only while fewer than `foundationSlots` piles
 *   are open, so a target never needs a slot that is not free. A late target (index >=
 *   `foundationSlots`) can only appear after some pile completed.
 * - An op is only played on an already open pile.
 * - When nothing else is available the whole stock is "drawn" once: every stock op of a first-wave
 *   pile is played at that point. All first-wave piles are open then (targets open in index order,
 *   and nothing is available only once the slots are full), and no card can be stuck below a
 *   distractor (see `arrangeStock`), so a real player can draw it all in one pass. Piles whose last
 *   cards were in the stock complete there and free their slot.
 *
 * Policy at each step: with probability `disorder` a random available event is taken (open a target
 * or play an op of a random open pile); otherwise the ordered policy: open the first
 * `maxOpeningTargets` targets, then `COVER_OPS` ops before each further first-wave target (so it is
 * buried), open late targets as soon as a slot frees, and otherwise play the lowest open pile's op.
 */
function buildSchedule(
  config: DifficultyConfig,
  disorder: number,
  tableauOps: OperationCard[][],
  stockLeft: number[],
  rng: RandomFn,
): ScheduleEvent[] {
  const slots = config.foundationSlots
  const total = config.totalTargets
  const opening = Math.min(config.maxOpeningTargets, slots)
  const remaining = tableauOps.map((ops) => [...ops])
  const stockRemaining = [...stockLeft]
  const open: number[] = []
  const events: ScheduleEvent[] = []
  let next = 0
  let opsSincePlace = 0

  const closeFinished = () => {
    for (let i = open.length - 1; i >= 0; i--) {
      const pile = open[i]
      if (remaining[pile].length === 0 && stockRemaining[pile] === 0) open.splice(i, 1)
    }
  }

  // Each loop emits one event or does the stock pass, so this bound is never reached normally
  const maxSteps = 4 * (total + remaining.reduce((sum, ops) => sum + ops.length, 0)) + 16
  for (let step = 0; step < maxSteps; step++) {
    const canOpen = next < total && open.length < slots
    const opPiles = open.filter((pile) => remaining[pile].length > 0)

    if (!canOpen && opPiles.length === 0) {
      // Nothing else to do: draw the whole stock once
      let drew = false
      for (const pile of open) {
        if (stockRemaining[pile] > 0) {
          stockRemaining[pile] = 0
          drew = true
        }
      }
      if (!drew) break
      closeFinished()
      continue
    }

    let pick: number | 'open'
    if (disorder > 0 && rng() < disorder) {
      const options: Array<number | 'open'> = [...opPiles]
      if (canOpen) options.push('open')
      pick = options[Math.floor(rng() * options.length)]
    } else if (
      canOpen &&
      (next < opening || next >= slots || opsSincePlace >= COVER_OPS || opPiles.length === 0)
    ) {
      pick = 'open'
    } else {
      pick = Math.min(...opPiles)
    }

    if (pick === 'open') {
      open.push(next)
      events.push({ kind: 'target', index: next })
      next++
      opsSincePlace = 0
    } else {
      events.push({ kind: 'op', card: remaining[pick].pop()! })
      opsSincePlace++
      closeFinished()
    }
  }

  return events
}

/**
 * Deals the schedule's cards into `config.tableauColumns` columns, earliest event on top.
 *
 * Cards are dealt latest-first, so each column ends up listed in event order and the next card the
 * line needs is always the top of its column: no card ever sits above one that must be played
 * earlier, which is what makes the tableau winnable. Column sizes follow a staircase (taller to the
 * right) quota, and the deepest cards go one per column so none is left empty.
 *
 * Opening limit: a target with index >= `maxOpeningTargets` must not end up face-up. After dealing
 * one, the following cards go onto that same column until an op (or an opening target) covers it.
 * At most one column is uncovered at a time, and the last card dealt is T_0, so every such target
 * is buried and at most `maxOpeningTargets` targets show on turn 1.
 */
function dealColumns(
  config: DifficultyConfig,
  events: readonly ScheduleEvent[],
  targets: readonly TargetCard[],
  rng: RandomFn,
): Card[][] {
  const columnCount = config.tableauColumns
  const opening = Math.min(config.maxOpeningTargets, config.foundationSlots)

  // Staircase quotas: weight i + 2, remainders go to the rightmost (tallest) columns
  const weights = Array.from({ length: columnCount }, (_, i) => i + 2)
  const weightSum = weights.reduce((acc, w) => acc + w, 0)
  const quota = weights.map((w) => Math.floor((w / weightSum) * events.length))
  for (let i = 0, left = events.length - quota.reduce((a, b) => a + b, 0); left > 0; i++, left--) {
    quota[columnCount - 1 - (i % columnCount)]++
  }

  const columns: Card[][] = Array.from({ length: columnCount }, () => [])
  let uncovered = -1
  for (let t = events.length - 1; t >= 0; t--) {
    const event = events[t]
    const card: Card = event.kind === 'target' ? targets[event.index] : event.card
    const covers = event.kind === 'op' || event.index < opening

    let column = uncovered
    if (column < 0) {
      const empties = columns.flatMap((col, i) => (col.length === 0 ? [i] : []))
      if (empties.length > 0) {
        // First cards dealt (the deepest ones): one per column, so no column ends up empty
        column = empties[Math.floor(rng() * empties.length)]
      } else {
        const weightsLeft = quota.map((q) => Math.max(q, 0))
        const sum = weightsLeft.reduce((a, b) => a + b, 0)
        if (sum === 0) {
          column = Math.floor(rng() * columnCount)
        } else {
          let roll = rng() * sum
          column = weightsLeft.findIndex((w) => (roll -= w) < 0)
          if (column < 0) column = columnCount - 1
        }
      }
    }

    columns[column].push(card)
    quota[column]--
    if (uncovered >= 0) {
      if (covers) uncovered = -1
    } else if (!covers) {
      uncovered = column
    }
  }

  return columns.map((col) => col.map((card, idx) => ({ ...card, faceUp: idx === col.length - 1 })))
}

/**
 * Perturbs the depths of `swaps` target cards: each time a random target trades places with a
 * random card of another column (face-up flags stay with the positions). This is what makes a
 * deal depart from the winning line, so the result is NOT winnable by construction and must be
 * verified with the solver (see `createGameWithInfo`). A swap that would leave more than
 * `maxOpening` targets face-up is undone.
 */
function swapDepths(columns: Card[][], swaps: number, maxOpening: number, rng: RandomFn): void {
  const faceUpTargets = () =>
    columns.filter((col) => col.length > 0 && col[col.length - 1].kind === 'target').length
  for (let n = 0; n < swaps; n++) {
    const targetPositions: Array<[number, number]> = []
    columns.forEach((col, c) =>
      col.forEach((card, i) => {
        if (card.kind === 'target') targetPositions.push([c, i])
      }),
    )
    const [c1, i1] = targetPositions[Math.floor(rng() * targetPositions.length)]
    const c2 = Math.floor(rng() * columns.length)
    if (c2 === c1 || columns[c2].length === 0) continue
    const i2 = Math.floor(rng() * columns[c2].length)
    const first = columns[c1][i1]
    const second = columns[c2][i2]
    columns[c1][i1] = second
    columns[c2][i2] = first
    if (faceUpTargets() > maxOpening) {
      columns[c1][i1] = first
      columns[c2][i2] = second
      continue
    }
    for (const c of [c1, c2]) {
      columns[c] = columns[c].map((card, i, col) => ({ ...card, faceUp: i === col.length - 1 }))
    }
  }
}

/**
 * Deals one game with the given config and `disorder`, WITHOUT verifying it with the solver.
 *
 * Before the depth swaps, the deal is winnable by construction (see `buildSchedule`,
 * `dealColumns`, `getStockCandidates`): the winning line plays every tableau card in order, needs a
 * single pass through the stock, and never touches the bonus slot or column, whatever the schedule
 * randomness is. With `disorder` 0 no swap happens, so the result is the ordered deal and that
 * guarantee holds. With `disorder` > 0, `swapDepths` (round(disorder * totalTargets) swaps) breaks
 * it on purpose to create traps, so such a deal must be proven winnable with `solve`.
 */
function dealGame(
  difficulty: Difficulty,
  config: DifficultyConfig,
  disorder: number,
  rng: RandomFn,
): GameState {
  const usedValues = new Set<number>()
  const targets: TargetCard[] = Array.from({ length: config.totalTargets }, (_, index) => {
    const target = generateTargetCard(`target-${index + 1}`, config, rng, usedValues)
    usedValues.add(target.targetValue)
    return target
  })

  const allOps: TaggedOp[] = []
  let opCounter = 1
  targets.forEach((target, idx) => {
    const usedExpressions: CardExpression[] = []
    for (let copy = 0; copy < target.requiredCards; copy++) {
      const expression = generateExpressionForValue(
        target.targetValue,
        config,
        usedExpressions,
        rng,
      )
      usedExpressions.push(expression)
      allOps.push({
        targetIndex: idx,
        card: {
          kind: 'operation',
          id: `op-${opCounter++}`,
          value: target.targetValue,
          expression,
          faceUp: false,
          resultRevealed: false,
        },
      })
    }
  })

  const stockOps = getStockCandidates(allOps, config.foundationSlots, rng)
  const stockOpIds = new Set(stockOps.map((op) => op.card.id))
  const stockLeft = targets.map((_, idx) => stockOps.filter((op) => op.targetIndex === idx).length)
  const tableauOps = targets.map((_, idx) =>
    shuffle(
      allOps.filter((op) => op.targetIndex === idx && !stockOpIds.has(op.card.id)).map((op) => op.card),
      rng,
    ),
  )

  const events = buildSchedule(config, disorder, tableauOps, stockLeft, rng)
  const normalColumns = dealColumns(config, events, targets, rng)
  swapDepths(normalColumns, Math.round(disorder * config.totalTargets), config.maxOpeningTargets, rng)
  // The bonus column is always the last one, empty and locked; no card is dealt into it, so the
  // winning line never needs it
  const tableau: Card[][] = [...normalColumns, []]

  // Optional distractor operation cards kept strictly in stock,
  // with values guaranteed NOT to collide with any targetValue
  const distractors: OperationCard[] = Array.from({ length: config.distractorCards }, (_, idx) => {
    let value = randomInt(3, Math.max(config.maxAddSub, 28) + 12, rng)
    for (let attempt = 0; attempt < 60 && usedValues.has(value); attempt++) {
      value = randomInt(3, Math.max(config.maxAddSub, 28) + 18, rng)
    }
    return {
      kind: 'operation',
      id: `op-distractor-${idx + 1}`,
      value,
      expression: generateExpressionForValue(value, config, [], rng),
      faceUp: false,
      resultRevealed: false,
    }
  })

  const stock: Card[] = arrangeStock(
    stockOps.map((item) => item.card),
    distractors,
    config.drawCount,
    rng,
  ).map((card) => ({ ...card, faceUp: false }))

  // `foundationSlots` normal slots plus the locked bonus slot at the end (never needed to win)
  const foundations: FoundationSlot[] = Array.from(
    { length: config.foundationSlots + 1 },
    () => null,
  )

  return {
    difficulty,
    totalTargets: config.totalTargets,
    drawCount: config.drawCount,
    bonusColumnUnlocked: false,
    bonusSlotUnlocked: false,
    status: 'playing',
    foundations,
    completedFoundations: [],
    tableau,
    stock,
    waste: [],
    score: 0,
    moves: 0,
    recyclesLeft: config.maxRecycles,
    history: [],
  }
}

/** Optional knobs of `createGame`, mostly for tests and the difficulty simulator. */
export interface CreateGameOptions {
  /** Replaces fields of `DIFFICULTY_CONFIGS[difficulty]` for this call only. */
  overrides?: Partial<DifficultyConfig>
  /** Skip the solver check and return the first deal (default true = verify). */
  verify?: boolean
}

/** A new game plus how it was obtained, see `createGameWithInfo`. */
export interface CreateGameInfo {
  state: GameState
  /** Deals dealt (1 = the first one passed the check). */
  attempts: number
  /** True when no attempt was proven winnable and the ordered deal (`dealDisorder` 0) was used. */
  usedFallback: boolean
}

/**
 * Like `createGame`, but also reports how many deals were needed and whether the ordered fallback
 * was used (the simulator tracks both).
 */
export function createGameWithInfo(
  difficulty: Difficulty = 'easy',
  rng: RandomFn = Math.random,
  options: CreateGameOptions = {},
): CreateGameInfo {
  const config: DifficultyConfig = { ...DIFFICULTY_CONFIGS[difficulty], ...options.overrides }
  const verify = options.verify ?? true

  // Disorder 0 is the ordered deal: winnable by construction, nothing to verify
  if (config.dealDisorder <= 0) {
    return { state: dealGame(difficulty, config, 0, rng), attempts: 1, usedFallback: false }
  }

  for (let attempt = 1; attempt <= MAX_DEAL_ATTEMPTS; attempt++) {
    const state = dealGame(difficulty, config, config.dealDisorder, rng)
    if (!verify) return { state, attempts: attempt, usedFallback: false }
    if (solve(state, { nodeLimit: VERIFY_NODE_LIMIT, directOnly: true }).result === 'win') {
      return { state, attempts: attempt, usedFallback: false }
    }
  }

  return {
    state: dealGame(difficulty, config, 0, rng),
    attempts: MAX_DEAL_ATTEMPTS,
    usedFallback: true,
  }
}

/**
 * Creates a new game for `difficulty` following `DIFFICULTY_CONFIGS` (any `foundationSlots` >= 2,
 * `tableauColumns` 4..8, `totalTargets` >= `foundationSlots` and `maxOpeningTargets` in
 * 1..`foundationSlots` works).
 *
 * Why it can always be won (without paying for the bonus slot or column): `buildSchedule` plans a
 * winning line and `dealColumns` deals the tableau so that line works. With `dealDisorder` > 0 the
 * line is randomised and some targets are swapped to other depths (`swapDepths`), which makes
 * traps (e.g. a late target showing early) but can make the deal unwinnable. So each such deal is
 * checked with `solve` (perfect information, `directOnly`, never unlocking the bonus): one not
 * proven a `win` within `VERIFY_NODE_LIMIT` nodes is discarded and a new one dealt with the same
 * `rng` (deterministic for a seeded one), up to `MAX_DEAL_ATTEMPTS` times. If all fail, the ordered
 * deal (`dealDisorder` 0) is used, winnable by construction.
 *
 * Layout: only the first `maxOpeningTargets` targets can show face-up on turn 1; the others of
 * the first wave start buried. A subset of first-wave operations (plus distractors) forms the
 * stock (see `getStockCandidates`, `arrangeStock`). Only the top card of each column is face-up
 * and the stock is face-down. `tableau` has `tableauColumns + 1` columns: the last one is the
 * empty, locked bonus column (see `unlockBonusColumn`). Likewise `foundations` has
 * `foundationSlots + 1` entries: the last is the empty, locked bonus slot (see `unlockBonusSlot`).
 *
 * @param rng Random source; pass a seeded one for reproducible deals.
 */
export function createGame(
  difficulty: Difficulty = 'easy',
  rng: RandomFn = Math.random,
  options: CreateGameOptions = {},
): GameState {
  return createGameWithInfo(difficulty, rng, options).state
}
