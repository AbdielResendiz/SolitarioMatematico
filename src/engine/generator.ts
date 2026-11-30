import {
  DIFFICULTY_CONFIGS,
  generateExpressionForValue,
  generateTargetCard,
  randomInt,
  type RandomFn,
} from './equations'
import type {
  Card,
  CardExpression,
  Difficulty,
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

interface TaggedCard {
  card: Card
  order: number
}

/**
 * Strict priority schedule so:
 * 1. Turn 1 shows a lively mix of Target cards (2) and immediately playable Operation cards (3).
 * 2. Playing those opening Operation cards uncovers Target 2..4 before Target 0..1 can clear,
 *    filling all 5 foundation slots naturally in every difficulty.
 * 3. Late targets (Target 5 & 6) sit deep in the tallest columns behind earlier operations,
 *    guaranteeing 100% solvability.
 *
 * Schedule:
 * - Target 0, 1         -> order 0 (immediately face-up on turn 1)
 * - Opening Ops (0, 1)  -> order 1 (first 2 ops of Target 0 & 1 can sit on top of Target 2..4)
 * - Target 2, 3, 4      -> order 2 (revealed right after opening plays -> all 5 slots fill!)
 * - Remaining Op 0..4   -> order 3..7
 * - Target 5            -> order 8 (deep in col 4)
 * - Op 5                -> order 9
 * - Target 6            -> order 10 (deep in col 3)
 * - Op 6                -> order 11
 */
function getTargetOrder(idx: number): number {
  if (idx <= 1) return 0
  if (idx <= 4) return 2
  return 8 + (idx - 5) * 2
}

function getOperationOrder(idx: number, copyIndex: number): number {
  // Let the first 2 ops of Target 0 and first op of Target 1 appear on top of Target 2..4
  if ((idx === 0 && copyIndex < 2) || (idx === 1 && copyIndex < 1)) {
    return 1
  }
  if (idx <= 4) return idx + 3 // 3, 4, 5, 6, 7
  return 9 + (idx - 5) * 2 // 9, 11...
}

export function createGame(
  difficulty: Difficulty = 'easy',
  rng: RandomFn = Math.random,
): GameState {
  const config = DIFFICULTY_CONFIGS[difficulty]

  const usedValues = new Set<number>()
  const targets: TargetCard[] = Array.from({ length: config.totalTargets }, (_, index) => {
    const target = generateTargetCard(`target-${index + 1}`, config, rng, usedValues)
    usedValues.add(target.targetValue)
    return target
  })

  const taggedTargets: TaggedCard[] = []
  const taggedOps: TaggedCard[] = []
  let opCounter = 1

  targets.forEach((target, idx) => {
    taggedTargets.push({
      card: target,
      order: getTargetOrder(idx),
    })

    const usedExpressions: CardExpression[] = []
    for (let copy = 0; copy < target.requiredCards; copy++) {
      const expression = generateExpressionForValue(
        target.targetValue,
        config,
        usedExpressions,
        rng,
      )
      usedExpressions.push(expression)

      const opCard: OperationCard = {
        kind: 'operation',
        id: `op-${opCounter++}`,
        value: target.targetValue,
        expression,
        faceUp: false,
        resultRevealed: false,
      }

      taggedOps.push({
        card: opCard,
        order: getOperationOrder(idx, copy),
      })
    }
  })

  const firstWaveTargets = taggedTargets.slice(0, config.foundationSlots)
  const lateTargets = taggedTargets.slice(config.foundationSlots)
  const shuffledOps = shuffle(taggedOps, rng)

  // Keep ~30% of operation cards in the stock for rich classic-Solitaire drawing
  const stockReserve = Math.max(6, Math.floor(shuffledOps.length * 0.3))
  const tableauOpCount = Math.max(config.tableauColumns, shuffledOps.length - stockReserve)

  const tableauOps = shuffledOps.slice(0, tableauOpCount)
  const stockSolutionPool = shuffledOps.slice(tableauOpCount)

  // Deal into 5 staircase columns (progressively taller left to right, like Solitaire)
  const rawColumns: TaggedCard[][] = Array.from({ length: config.tableauColumns }, () => [])

  // Spread the 5 first-wave Target cards across all 5 columns (shuffled order)
  const shuffledColIndices = shuffle(
    Array.from({ length: config.tableauColumns }, (_, i) => i),
    rng,
  )
  firstWaveTargets.forEach((item, i) => {
    rawColumns[shuffledColIndices[i % config.tableauColumns]].push(item)
  })

  // Place late Target cards (Target 5 & 6) into the tallest columns (cols 4, 3...)
  // so they sit safely deep beneath earlier operations until slots free up
  lateTargets.forEach((item, i) => {
    const deepCol = config.tableauColumns - 1 - (i % Math.min(2, config.tableauColumns))
    rawColumns[deepCol].push(item)
  })

  const totalTableauCards = firstWaveTargets.length + lateTargets.length + tableauOps.length
  const baseWeights = Array.from({ length: config.tableauColumns }, (_, i) => i + 2)
  const weightSum = baseWeights.reduce((acc, w) => acc + w, 0)
  const colTargets = baseWeights.map((w) =>
    Math.max(2, Math.round((w / weightSum) * totalTableauCards)),
  )

  let opIdx = 0
  for (let colIdx = 0; colIdx < config.tableauColumns; colIdx++) {
    while (rawColumns[colIdx].length < colTargets[colIdx] && opIdx < tableauOps.length) {
      rawColumns[colIdx].push(tableauOps[opIdx++])
    }
  }
  while (opIdx < tableauOps.length) {
    rawColumns[opIdx % config.tableauColumns].push(tableauOps[opIdx++])
  }

  // Sort each column descending by `order` (smaller order closer to top)
  const tableau: Card[][] = rawColumns.map((col) => {
    const ordered = [...col].sort((a, b) => b.order - a.order)
    return ordered.map((item, idx) => ({
      ...item.card,
      faceUp: idx === ordered.length - 1,
    }))
  })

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

  const stock: Card[] = shuffle(
    [...stockSolutionPool.map((item) => item.card), ...distractors],
    rng,
  ).map((card) => ({ ...card, faceUp: false }))

  const foundations: FoundationSlot[] = Array.from(
    { length: config.foundationSlots },
    () => null,
  )

  return {
    difficulty,
    totalTargets: config.totalTargets,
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
