import type {
  CardExpression,
  Difficulty,
  DifficultyConfig,
  Operator,
  TargetCard,
} from './types'

export type RandomFn = () => number

/**
 * Per-difficulty settings. Invariants the generator relies on: `foundationSlots >= 2`,
 * `totalTargets >= foundationSlots`, `tableauColumns` in 4..8, `minCardsPerTarget >= 4`, and if
 * `columnSizes` is set it must leave some first-wave operations for the stock (see its doc).
 * Having more targets than slots means piles must be completed to free a space for the rest.
 */
export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  easy: {
    totalTargets: 8,
    foundationSlots: 5,
    minCardsPerTarget: 4,
    maxCardsPerTarget: 5,
    tableauColumns: 5,
    // 33 cards on the table; 8 targets of 4-5 cards (40-48 cards) leave 7-15 for the stock
    columnSizes: [5, 6, 7, 7, 8],
    operatorWeights: {
      '+': 50,
      '-': 50,
      '×': 0,
      '÷': 0,
    },
    maxAddSub: 20,
    maxMultFactor: 5,
    distractorCards: 0,
    maxRecycles: 3,
    drawCount: 1,
    maxOpeningTargets: 2,
    dealDisorder: 0.2,
  },
  medium: {
    totalTargets: 8,
    foundationSlots: 5,
    minCardsPerTarget: 4,
    maxCardsPerTarget: 5,
    tableauColumns: 5,
    columnSizes: [5, 6, 7, 7, 8],
    operatorWeights: {
      '+': 37.5,
      '-': 37.5,
      '×': 25,
      '÷': 0,
    },
    maxAddSub: 28,
    maxMultFactor: 9,
    distractorCards: 0,
    maxRecycles: 2,
    drawCount: 1,
    maxOpeningTargets: 1,
    dealDisorder: 0.55,
  },
  hard: {
    totalTargets: 9,
    foundationSlots: 5,
    minCardsPerTarget: 5,
    maxCardsPerTarget: 6,
    tableauColumns: 5,
    operatorWeights: {
      '+': 30,
      '-': 30,
      '×': 30,
      '÷': 10,
    },
    maxAddSub: 36,
    maxMultFactor: 12,
    distractorCards: 3,
    maxRecycles: 1,
    drawCount: 3,
    maxOpeningTargets: 1,
    dealDisorder: 0.25,
  },
}

const ALL_OPERATORS: readonly Operator[] = ['+', '-', '×', '÷']

export function randomInt(min: number, max: number, rng: RandomFn = Math.random): number {
  return Math.floor(rng() * (max - min + 1)) + min
}

export function pickRandom<T>(items: readonly T[], rng: RandomFn = Math.random): T {
  return items[Math.floor(rng() * items.length)]
}

export function evaluateOperation(a: number, op: Operator, b: number): number {
  switch (op) {
    case '+':
      return a + b
    case '-':
      return a - b
    case '×':
      return a * b
    case '÷':
      return a / b
  }
}

function getFactorPairs(n: number, maxFactor: number): Array<[number, number]> {
  const pairs: Array<[number, number]> = []
  for (let i = 2; i <= Math.min(maxFactor, Math.floor(Math.sqrt(n))); i++) {
    if (n % i === 0) {
      const other = n / i
      if (other >= 2 && other <= maxFactor) {
        pairs.push([i, other])
        if (i !== other) {
          pairs.push([other, i])
        }
      }
    }
  }
  return pairs
}

function getCompositeCandidates(maxVal: number, maxFactor: number): number[] {
  const composites: number[] = []
  for (let n = 4; n <= maxVal; n++) {
    if (getFactorPairs(n, maxFactor).length > 0) {
      composites.push(n)
    }
  }
  return composites
}

export function generateTargetCard(
  id: string,
  config: DifficultyConfig,
  rng: RandomFn = Math.random,
  usedValues?: ReadonlySet<number>,
): TargetCard {
  const requiredCards = randomInt(config.minCardsPerTarget, config.maxCardsPerTarget, rng)
  const maxVal = Math.max(config.maxAddSub, 24)
  const wantsMult = config.operatorWeights['×'] > 0

  // Bias towards composite numbers when multiplication is enabled so × hits its target percentage
  const composites = wantsMult ? getCompositeCandidates(maxVal, config.maxMultFactor) : []
  const availableComposites = composites.filter((n) => !usedValues?.has(n))

  let targetValue = 4
  if (wantsMult && availableComposites.length > 0 && rng() < 0.8) {
    targetValue = pickRandom(availableComposites, rng)
  } else {
    for (let attempt = 0; attempt < 60; attempt++) {
      const candidate = randomInt(3, maxVal, rng)
      if (!usedValues || !usedValues.has(candidate) || attempt === 59) {
        targetValue = candidate
        break
      }
    }
  }

  return {
    kind: 'target',
    id,
    targetValue,
    requiredCards,
    faceUp: false,
  }
}

function isSameExpression(x: CardExpression, y: Pick<CardExpression, 'a' | 'op' | 'b'>): boolean {
  return x.a === y.a && x.op === y.op && x.b === y.b
}

function buildCandidatesForOperator(
  targetValue: number,
  op: Operator,
  config: DifficultyConfig,
  avoidList: readonly Pick<CardExpression, 'a' | 'op' | 'b'>[],
  rng: RandomFn,
): CardExpression[] {
  const candidates: CardExpression[] = []

  const addCandidate = (a: number, b: number) => {
    const expr: CardExpression = { a, op, b }
    if (avoidList.some((avoid) => isSameExpression(expr, avoid))) return
    if (candidates.some((existing) => isSameExpression(expr, existing))) return
    candidates.push(expr)
  }

  switch (op) {
    case '+': {
      if (targetValue >= 2) {
        const minA = Math.max(1, targetValue - config.maxAddSub)
        const maxA = Math.min(targetValue - 1, config.maxAddSub)
        if (minA <= maxA) {
          for (let attempt = 0; attempt < 10; attempt++) {
            const a = randomInt(minA, maxA, rng)
            addCandidate(a, targetValue - a)
          }
        } else {
          const a = randomInt(1, targetValue - 1, rng)
          addCandidate(a, targetValue - a)
        }
      }
      break
    }
    case '-': {
      const maxB = Math.max(12, config.maxAddSub)
      for (let attempt = 0; attempt < 10; attempt++) {
        const b = randomInt(1, maxB, rng)
        addCandidate(targetValue + b, b)
      }
      break
    }
    case '×': {
      const pairs = getFactorPairs(targetValue, config.maxMultFactor)
      for (const [a, b] of pairs) {
        addCandidate(a, b)
      }
      break
    }
    case '÷': {
      if (targetValue >= 1) {
        const maxDivisor = Math.min(
          config.maxMultFactor,
          Math.max(2, Math.floor(144 / targetValue)),
        )
        if (maxDivisor >= 2) {
          for (let b = 2; b <= maxDivisor; b++) {
            addCandidate(targetValue * b, b)
          }
        }
      }
      break
    }
  }

  return candidates
}

/**
 * Picks an operator according to `config.operatorWeights`, only considering operators
 * that have at least one valid unused expression candidate for `targetValue`.
 */
export function generateExpressionForValue(
  targetValue: number,
  config: DifficultyConfig,
  avoidList: readonly Pick<CardExpression, 'a' | 'op' | 'b'>[] = [],
  rng: RandomFn = Math.random,
): CardExpression {
  const options: Array<{ op: Operator; weight: number; candidates: CardExpression[] }> = []

  for (const op of ALL_OPERATORS) {
    const weight = config.operatorWeights[op]
    if (weight <= 0) continue

    const candidates = buildCandidatesForOperator(targetValue, op, config, avoidList, rng)
    if (candidates.length > 0) {
      options.push({ op, weight, candidates })
    }
  }

  if (options.length > 0) {
    const totalWeight = options.reduce((sum, item) => sum + item.weight, 0)
    let roll = rng() * totalWeight

    for (const item of options) {
      roll -= item.weight
      if (roll <= 0) {
        return pickRandom(item.candidates, rng)
      }
    }

    return pickRandom(options[options.length - 1].candidates, rng)
  }

  // Fallback: simple subtraction that always equals targetValue
  const b = randomInt(1, 15, rng)
  return { a: targetValue + b, op: '-', b }
}
