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

export interface GameState extends GameSnapshot {
  difficulty: Difficulty
  totalTargets: number
  status: GameStatus
  history: GameSnapshot[]
}

export interface DifficultyConfig {
  totalTargets: number
  foundationSlots: number
  minCardsPerTarget: number
  maxCardsPerTarget: number
  tableauColumns: number
  operatorWeights: Record<Operator, number>
  maxAddSub: number
  maxMultFactor: number
  distractorCards: number
  maxRecycles: number | null
}
