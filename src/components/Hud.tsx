import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { Difficulty } from '../engine'
import { THEMES, type ThemeId } from '../theme'
import { TargetIcon } from './TargetIcon'

interface HudProps {
  difficulty: Difficulty
  theme: ThemeId
  score: number
  moves: number
  completedCount: number
  totalEquations: number
  canUndo: boolean
  canInstall: boolean
  onChangeDifficulty: (difficulty: Difficulty) => void
  onChangeTheme: (theme: ThemeId) => void
  onUndo: () => void
  onNewGame: () => void
  onInstallApp: () => void
}

const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Fácil',
  medium: 'Medio',
  hard: 'Difícil',
}

export function Hud({
  difficulty,
  theme,
  score,
  moves,
  completedCount,
  totalEquations,
  canUndo,
  canInstall,
  onChangeDifficulty,
  onChangeTheme,
  onUndo,
  onNewGame,
  onInstallApp,
}: HudProps) {
  const drawerId = useId()
  const drawerRef = useRef<HTMLDialogElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLElement>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const openDrawer = useCallback(async () => {
    const drawer = drawerRef.current
    const scroller = scrollerRef.current
    if (!drawer || !scroller || drawer.open) return

    drawer.showModal()

    if (!CSS.supports('scroll-initial-target', 'nearest')) {
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' })
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
    }

    scroller.scrollTo({ left: 0, behavior: 'auto' })
  }, [])

  const closeDrawer = useCallback(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' })
  }, [])

  useEffect(() => {
    const drawer = drawerRef.current
    const scroller = scrollerRef.current
    const sheet = sheetRef.current
    if (!drawer || !scroller || !sheet) return

    const visibleThreshold = Math.min(0.05, 1 / Math.max(window.innerWidth, 1))

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1)
        if (!entry) return
        if (entry.intersectionRatio < visibleThreshold) {
          if (drawer.open) {
            drawer.close()
          }
          setDrawerOpen(false)
        } else if (entry.intersectionRatio === 1) {
          setDrawerOpen(true)
        }
      },
      { root: drawer, threshold: [visibleThreshold, 1] },
    )

    observer.observe(sheet)

    // Fallback backdrop fade when scroll-driven animations are not supported
    const handleScroll = () => {
      if (!sheet.offsetWidth) return
      const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth))
      drawer.style.setProperty('--drawer-backdrop', String(ratio))
    }

    const needsScrollFallback = !CSS.supports('animation-timeline: scroll()')
    if (needsScrollFallback) {
      scroller.addEventListener('scroll', handleScroll, { passive: true })
    }

    const handleCancel = (event: Event) => {
      if (event.cancelable) {
        event.preventDefault()
        closeDrawer()
      } else {
        setDrawerOpen(false)
      }
    }

    const handleClose = () => {
      setDrawerOpen(false)
    }

    drawer.addEventListener('cancel', handleCancel)
    drawer.addEventListener('close', handleClose)

    return () => {
      observer.disconnect()
      if (needsScrollFallback) {
        scroller.removeEventListener('scroll', handleScroll)
      }
      drawer.removeEventListener('cancel', handleCancel)
      drawer.removeEventListener('close', handleClose)
    }
  }, [closeDrawer])

  const handleBackdropClick = (event: React.MouseEvent<HTMLDialogElement>) => {
    const sheet = sheetRef.current
    if (sheet && !sheet.contains(event.target as Node)) {
      closeDrawer()
    }
  }

  return (
    <>
      <header
        style={{ backgroundColor: 'var(--hud-bg)', borderColor: 'var(--hud-border)' }}
        className="w-full border-b backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2 sm:px-4 sm:py-3 xl:max-w-7xl">
          {/* Brand */}
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400/15 text-amber-300 ring-1 ring-amber-300/30 sm:h-10 sm:w-10 sm:rounded-xl">
              <TargetIcon theme={theme} className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold tracking-tight text-white sm:text-xl">
                Solitario Matemático
              </h1>
              <p className="hidden text-xs text-slate-300/80 xl:block">
                Sube cartas objetivo y apila operaciones con el mismo resultado
              </p>
            </div>
          </div>

          {/* Mobile compact controls + Hamburger button */}
          <div className="flex items-center gap-1.5 md:hidden">
            <div className="flex items-center gap-1.5 rounded-lg bg-black/30 px-2 py-1 text-[11px] ring-1 ring-white/10 tabular-nums">
              <span className="font-bold text-amber-300">
                {completedCount}/{totalEquations}
              </span>
              <span aria-hidden="true" className="text-white/25">
                ·
              </span>
              <span className="font-semibold text-white">{score} pts</span>
            </div>

            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Deshacer movimiento"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
              >
                <path d="M9 14L4 9l5-5" />
                <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
              </svg>
            </button>

            <button
              type="button"
              onClick={openDrawer}
              aria-label="Abrir menú"
              aria-expanded={drawerOpen}
              aria-controls={drawerId}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-amber-400 text-slate-950 shadow-sm transition-colors hover:bg-amber-300"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                className="h-5 w-5"
              >
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
          </div>

          {/* Desktop inline controls */}
          <div className="hidden flex-wrap items-center gap-2.5 md:flex">
            {/* Theme selector */}
            <div
              role="group"
              aria-label="Tema visual"
              className="inline-flex rounded-xl bg-black/25 p-1 ring-1 ring-white/10"
            >
              {(['slate', 'botanical', 'arcade'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={theme === t}
                  onClick={() => onChangeTheme(t)}
                  className={[
                    'inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                    theme === t
                      ? 'bg-white/15 text-amber-200 ring-1 ring-amber-300/40'
                      : 'text-slate-300/80 hover:text-white',
                  ].join(' ')}
                >
                  <TargetIcon theme={t} className="h-3.5 w-3.5" />
                  <span>{THEMES[t].label}</span>
                </button>
              ))}
            </div>

            {/* Difficulty selector */}
            <div
              role="group"
              aria-label="Nivel de dificultad"
              className="inline-flex rounded-xl bg-black/25 p-1 ring-1 ring-white/10"
            >
              {(['easy', 'medium', 'hard'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  aria-pressed={difficulty === level}
                  onClick={() => onChangeDifficulty(level)}
                  className={[
                    'min-h-8 cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors sm:text-sm',
                    difficulty === level
                      ? 'bg-amber-400 text-slate-950 shadow-sm'
                      : 'text-slate-200/80 hover:text-white',
                  ].join(' ')}
                >
                  {DIFFICULTY_LABELS[level]}
                </button>
              ))}
            </div>

            {/* Counters */}
            <div className="flex items-center gap-2.5 rounded-xl bg-black/25 px-3 py-1.5 text-sm ring-1 ring-white/10 tabular-nums">
              <span>
                <strong className="text-amber-300">{completedCount}</strong>
                <span className="text-slate-300/70">/{totalEquations}</span>
              </span>
              <span aria-hidden="true" className="text-white/20">
                |
              </span>
              <span>
                Pts: <strong className="text-white">{score}</strong>
              </span>
              <span aria-hidden="true" className="text-white/20">
                |
              </span>
              <span>
                Mov: <strong className="text-white">{moves}</strong>
              </span>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                className="min-h-9 cursor-pointer rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Deshacer
              </button>
              <button
                type="button"
                onClick={onNewGame}
                className="min-h-9 cursor-pointer rounded-xl bg-amber-400 px-3 py-1.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
              >
                Nueva partida
              </button>
              {canInstall && (
                <button
                  type="button"
                  onClick={onInstallApp}
                  className="min-h-9 cursor-pointer rounded-xl border border-amber-300/40 bg-amber-400/15 px-3 py-1.5 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-400/25"
                >
                  Instalar app
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile slide-in navigation drawer (<dialog> with native swipe-to-dismiss) */}
      <dialog
        ref={drawerRef}
        id={drawerId}
        aria-label="Menú del juego"
        onClick={handleBackdropClick}
        className="Drawer"
      >
        <div ref={scrollerRef} className="Drawer-scroller">
          <nav ref={sheetRef} aria-label="Opciones del juego" className="Drawer-sheet p-5">
            <div className="flex items-center justify-between border-b border-white/15 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-300/30">
                  <TargetIcon theme={theme} className="h-5 w-5" />
                </div>
                <span className="text-base font-extrabold text-white">Menú</span>
              </div>

              <button
                type="button"
                autoFocus
                onClick={closeDrawer}
                aria-label="Cerrar menú"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  className="h-5 w-5"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>

            <div className="flex flex-col gap-6 pt-5">
              {/* Stats */}
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-black/30 p-3 text-center ring-1 ring-white/10 tabular-nums">
                <div>
                  <p className="text-[11px] text-slate-300/75">Pilas</p>
                  <p className="text-base font-extrabold text-amber-300">
                    {completedCount}/{totalEquations}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-300/75">Puntos</p>
                  <p className="text-base font-extrabold text-white">{score}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-300/75">Mov.</p>
                  <p className="text-base font-extrabold text-white">{moves}</p>
                </div>
              </div>

              {/* Theme selector */}
              <div className="flex flex-col gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-300/80">
                  Tema visual
                </p>
                <div role="group" aria-label="Tema visual" className="grid grid-cols-3 gap-2">
                  {(['slate', 'botanical', 'arcade'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={theme === t}
                      onClick={() => onChangeTheme(t)}
                      className={[
                        'flex min-h-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold transition-colors',
                        theme === t
                          ? 'border-amber-300 bg-white/15 text-amber-200'
                          : 'border-white/10 bg-black/20 text-slate-300 hover:bg-white/10 hover:text-white',
                      ].join(' ')}
                    >
                      <TargetIcon theme={t} className="h-5 w-5" />
                      <span>{THEMES[t].label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Difficulty selector */}
              <div className="flex flex-col gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-300/80">
                  Dificultad
                </p>
                <div role="group" aria-label="Nivel de dificultad" className="grid grid-cols-3 gap-2">
                  {(['easy', 'medium', 'hard'] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      aria-pressed={difficulty === level}
                      onClick={() => {
                        onChangeDifficulty(level)
                        closeDrawer()
                      }}
                      className={[
                        'min-h-11 cursor-pointer rounded-xl px-2 py-2 text-sm font-bold transition-colors',
                        difficulty === level
                          ? 'bg-amber-400 text-slate-950 shadow-sm'
                          : 'border border-white/10 bg-black/20 text-slate-200 hover:bg-white/10',
                      ].join(' ')}
                    >
                      {DIFFICULTY_LABELS[level]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div className="mt-auto flex flex-col gap-2.5 border-t border-white/15 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    onNewGame()
                    closeDrawer()
                  }}
                  className="min-h-11 w-full cursor-pointer rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-300"
                >
                  Nueva partida
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUndo()
                    closeDrawer()
                  }}
                  disabled={!canUndo}
                  className="min-h-11 w-full cursor-pointer rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Deshacer último movimiento
                </button>
                {canInstall && (
                  <button
                    type="button"
                    onClick={() => {
                      closeDrawer()
                      onInstallApp()
                    }}
                    className="min-h-11 w-full cursor-pointer rounded-xl border border-amber-300/40 bg-amber-400/15 px-4 py-2.5 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-400/25"
                  >
                    Instalar app en el dispositivo
                  </button>
                )}
              </div>
            </div>
          </nav>
        </div>
      </dialog>
    </>
  )
}
