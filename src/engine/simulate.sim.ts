/**
 * Difficulty runner (`npm run simulate`). Plays many seeded games per difficulty with the casual
 * player and the bounded solver, and prints one summary table.
 * Env vars: SIM_GAMES (default 300), SIM_SEED (default 1), SIM_NODE_LIMIT (default 20000),
 * SIM_OVERRIDES (JSON such as `{"hard":{"dealDisorder":0.8}}`: config overrides per difficulty, to tune
 * without editing `DIFFICULTY_CONFIGS`). It also reports how many deals fell back to the ordered
 * one, the time `createGame` takes (mean and p95) and the average number of targets face-up on turn 1.
 * Not matched by `npm test` (only `vitest.sim.config.ts` includes `*.sim.ts`).
 */
import { it } from 'vitest'
import { createGameWithInfo } from './generator'
import { mulberry32, playCasual, solve, type SolveResult } from './simulator'
import type { Difficulty, DifficultyConfig, GameState } from './types'

// `process` is not in the app tsconfig types (only vite/client); declare what we use.
declare const process: { env: Record<string, string | undefined> }

/** Reads a positive integer from an env var, falling back to `fallback` if missing or invalid. */
function envInt(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value > 0 ? value : fallback
}

const GAMES = envInt('SIM_GAMES', 300)
const SEED = envInt('SIM_SEED', 1)
const NODE_LIMIT = envInt('SIM_NODE_LIMIT', 20000)
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard']
const OVERRIDES: Partial<Record<Difficulty, Partial<DifficultyConfig>>> = JSON.parse(
  process.env.SIM_OVERRIDES ?? '{}',
)

/** Aggregated statistics for one difficulty. */
interface Row {
  difficulty: Difficulty
  games: number
  casualWins: number
  solverWins: number
  solverLosses: number
  solverUnknown: number
  casualWonMoves: number
  cards: number
  anomalies: number
  seconds: number
  fallbacks: number
  attempts: number
  createMs: number[]
  openTargets: number
}

/** Total cards dealt (tableau + stock + waste) in a game. */
function countCards(state: GameState): number {
  return state.tableau.reduce((sum, col) => sum + col.length, 0) + state.stock.length + state.waste.length
}

/** Plays `GAMES` seeded games of one difficulty. */
function runDifficulty(difficulty: Difficulty, index: number): Row {
  const row: Row = {
    difficulty,
    games: GAMES,
    casualWins: 0,
    solverWins: 0,
    solverLosses: 0,
    solverUnknown: 0,
    casualWonMoves: 0,
    cards: 0,
    anomalies: 0,
    seconds: 0,
    fallbacks: 0,
    attempts: 0,
    createMs: [],
    openTargets: 0,
  }
  const started = performance.now()

  for (let g = 0; g < GAMES; g++) {
    const createStarted = performance.now()
    const info = createGameWithInfo(difficulty, mulberry32(SEED * 1_000_003 + index * 100_003 + g), {
      overrides: OVERRIDES[difficulty],
    })
    row.createMs.push(performance.now() - createStarted)
    const state = info.state
    if (info.usedFallback) row.fallbacks++
    row.attempts += info.attempts
    row.openTargets += state.tableau.filter((col) => col[col.length - 1]?.kind === 'target').length
    row.cards = countCards(state)

    const casual = playCasual(state)
    if (casual.won) {
      row.casualWins++
      row.casualWonMoves += casual.actions
    }

    const solved: SolveResult = solve(state, { nodeLimit: NODE_LIMIT }).result
    if (solved === 'win') row.solverWins++
    else if (solved === 'loss') row.solverLosses++
    else row.solverUnknown++

    // A casual win proves the game is winnable; the solver must not call it a loss
    if (casual.won && solved === 'loss') row.anomalies++
  }

  row.seconds = (performance.now() - started) / 1000
  return row
}

/** Percentage of `part` over `total` with one decimal. */
function pct(part: number, total: number): string {
  return `${((part / total) * 100).toFixed(1)}%`
}

/** Value at fraction `q` (0..1) of the sorted `values`. */
function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0
}

/** Formats the rows as a fixed-width text table. */
function formatTable(rows: Row[]): string {
  const header = ['dificultad', 'partidas', 'casual gana', 'solver gana', 'solver pierde', 'unknown', 'mov. casual (gana)', 'cartas', 'respaldo', 'intentos', 'obj. arriba', 'create ms (media/p95)', 'tiempo']
  const lines = rows.map((r) => [
    r.difficulty,
    String(r.games),
    pct(r.casualWins, r.games),
    pct(r.solverWins, r.games),
    pct(r.solverLosses, r.games),
    pct(r.solverUnknown, r.games),
    r.casualWins > 0 ? (r.casualWonMoves / r.casualWins).toFixed(1) : '-',
    String(r.cards),
    pct(r.fallbacks, r.games),
    (r.attempts / r.games).toFixed(2),
    (r.openTargets / r.games).toFixed(2),
    `${(r.createMs.reduce((a, b) => a + b, 0) / r.games).toFixed(1)} / ${quantile(r.createMs, 0.95).toFixed(1)}`,
    `${r.seconds.toFixed(1)}s`,
  ])
  const widths = header.map((h, i) => Math.max(h.length, ...lines.map((l) => l[i].length)))
  const fmt = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i])).join('  ')
  return [fmt(header), widths.map((w) => '-'.repeat(w)).join('  '), ...lines.map(fmt)].join('\n')
}

it(
  'simulate difficulty',
  () => {
    const rows = DIFFICULTIES.map((difficulty, i) => runDifficulty(difficulty, i))
    const lines = [
      '',
      `Simulacion: ${GAMES} partidas por dificultad, semilla ${SEED}, limite de nodos ${NODE_LIMIT}`,
      ...(process.env.SIM_OVERRIDES ? [`Overrides: ${process.env.SIM_OVERRIDES}`] : []),
      formatTable(rows),
    ]
    for (const r of rows) {
      if (r.anomalies > 0) {
        lines.push(`AVISO ${r.difficulty}: ${r.anomalies} partidas ganadas por el casual que el solver marco como perdidas`)
      }
    }
    lines.push('')
    console.log(lines.join('\n'))
  },
  60 * 60 * 1000,
)
