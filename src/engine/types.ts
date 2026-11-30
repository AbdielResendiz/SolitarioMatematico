export type Operator = '+' | '-' | '×' | '÷'

export type Difficulty = 'easy' | 'medium' | 'hard'

export type GameStatus = 'playing' | 'won'

export interface CardExpression {
  a: number
  op: Operator
  b: number
}

export interface OperationCard {
  kind: 'operation'
  id: string
  value: number
  expression: CardExpression
  faceUp: boolean
  resultRevealed: boolean
}

export interface TargetCard {
  kind: 'target'
  id: string
  targetValue: number
  requiredCards: number
  faceUp: boolean
}

export type Card = OperationCard | TargetCard

export interface ActiveFoundation {
  targetCard: TargetCard
  stackedCards: OperationCard[]
}

export type FoundationSlot = ActiveFoundation | null

export type CardSource =
  | { type: 'tableau'; columnIndex: number; cardIndex?: number }
  | { type: 'waste' }

export interface GameSnapshot {
  foundations: FoundationSlot[]
  completedFoundations: ActiveFoundation[]
  tableau: Card[][]
  stock: Card[]
  waste: Card[]
  score: number
  moves: number
  recyclesLeft: number | null
}

/** Full game state. Fields outside `GameSnapshot` never change during a game, so `undo` leaves them alone. */
export interface GameState extends GameSnapshot {
  difficulty: Difficulty
  totalTargets: number
  /** Cards turned from the stock to the waste per draw (1 or 3); only the last one drawn is playable. */
  drawCount: number
  /**
   * Whether the extra last tableau column (the "bonus" column) is unlocked. Starts `false`, lasts
   * for the current game only, and is NOT in the snapshot, so `undo` never locks it again.
   */
  bonusColumnUnlocked: boolean
  /**
   * Whether the extra last foundation slot (the "bonus" slot) is unlocked. Starts `false`, lasts
   * for the current game only, and is NOT in the snapshot, so `undo` never locks it again.
   */
  bonusSlotUnlocked: boolean
  status: GameStatus
  history: GameSnapshot[]
}

/** Tunable parameters of one difficulty level; see `DIFFICULTY_CONFIGS`. */
export interface DifficultyConfig {
  /** Target piles to complete to win. Must be >= `foundationSlots`; the surplus are "late" targets. */
  totalTargets: number
  /** Normal piles that can be open at the same time (spaces at the top); the bonus slot is extra. Must be >= 2. */
  foundationSlots: number
  minCardsPerTarget: number
  maxCardsPerTarget: number
  /** Tableau columns (4-8). */
  tableauColumns: number
  /**
   * Optional exact number of cards dealt to each tableau column (left to right, length
   * `tableauColumns`). The stock then takes the remaining first-wave operations, so the config must
   * leave room for it: total cards minus the sum must be between 1 and the first-wave op count.
   * When absent (or impossible for a deal), columns follow a random staircase (taller to the right).
   */
  columnSizes?: readonly number[]
  operatorWeights: Record<Operator, number>
  maxAddSub: number
  maxMultFactor: number
  distractorCards: number
  /** Times the waste can be turned back into the stock; `null` means unlimited. */
  maxRecycles: number | null
  /** Cards flipped from the stock per draw. */
  drawCount: number
  /**
   * Most target cards that may be face-up on turn 1 (1..`foundationSlots`). The other first-wave
   * targets start buried under other cards.
   */
  maxOpeningTargets: number
  /**
   * 0..1, how far the deal departs from the strict "ordered" winning line. It is both the probability,
   * at each step of the line, of picking a random available event instead of the ordered one, and
   * the source of depth swaps: `round(dealDisorder * totalTargets)` random targets trade places with
   * random cards of other columns. 0 gives the ordered deal (always winnable by construction);
   * anything above is only used once the solver proves it winnable (see `createGame`).
   */
  dealDisorder: number
}
