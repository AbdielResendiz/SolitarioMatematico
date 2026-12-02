import { useEffect, useState } from 'react'
import { Board } from './components/Board'
import { ConfirmDialog } from './components/ConfirmDialog'
import { Hud } from './components/Hud'
import { IosInstallDialog } from './components/IosInstallDialog'
import { NoMovesDialog } from './components/NoMovesDialog'
import { VictoryDialog } from './components/VictoryDialog'
import {
  BONUS_COLUMN_COST,
  BONUS_SLOT_COST,
  canUnlockBonusColumn,
  canUnlockBonusSlot,
  type GameState,
} from './engine'
import { useGame } from './hooks/useGame'
import { usePwaInstall } from './hooks/usePwaInstall'
import { loadSavedTheme, saveTheme, THEMES, type ThemeId } from './theme'

export function App() {
  const [theme, setTheme] = useState<ThemeId>(() => loadSavedTheme())
  const { canInstall, installApp, isIosHelpOpen, closeIosHelp } = usePwaInstall()

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    saveTheme(theme)
    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) {
      metaTheme.setAttribute('content', THEMES[theme].themeColor)
    }
  }, [theme])

  const {
    state,
    selectedSource,
    selectedCard,
    feedback,
    isStuck,
    pendingBonusUnlock,
    selectWaste,
    handleTableauClick,
    tryMoveToTableau,
    tryPlaceOnFoundation,
    drawOrRecycle,
    undoMove,
    newGame,
    requestBonusColumnUnlock,
    requestBonusSlotUnlock,
    confirmBonusUnlock,
    cancelBonusUnlock,
  } = useGame('easy')

  // The "no moves" dialog can be dismissed (Escape); it reappears as soon as the state changes and is still stuck
  const [dismissedStuckState, setDismissedStuckState] = useState<GameState | null>(null)
  const isNoMovesOpen = isStuck && dismissedStuckState !== state

  const handleNextDifficulty = () => {
    if (state.difficulty === 'easy') {
      newGame('medium')
    } else if (state.difficulty === 'medium') {
      newGame('hard')
    }
  }

  return (
    <div className="flex min-h-svh flex-col">
      <Hud
        difficulty={state.difficulty}
        theme={theme}
        score={state.score}
        moves={state.moves}
        completedCount={state.completedFoundations.length}
        totalEquations={state.totalTargets}
        canUndo={state.history.length > 0}
        canInstall={canInstall}
        onChangeDifficulty={(diff) => newGame(diff)}
        onChangeTheme={setTheme}
        onUndo={undoMove}
        onNewGame={() => newGame()}
        onInstallApp={installApp}
      />

      <Board
        state={state}
        theme={theme}
        selectedSource={selectedSource}
        selectedCard={selectedCard}
        feedback={feedback}
        isStuck={isStuck}
        onSelectWaste={selectWaste}
        onTableauClick={handleTableauClick}
        onDropOnTableau={tryMoveToTableau}
        onDropOnFoundation={tryPlaceOnFoundation}
        onSelectFoundation={(slotIdx) => tryPlaceOnFoundation(slotIdx)}
        onDrawOrRecycle={drawOrRecycle}
      />

      <IosInstallDialog isOpen={isIosHelpOpen} onClose={closeIosHelp} />

      <NoMovesDialog
        isOpen={isNoMovesOpen}
        canUndo={state.history.length > 0}
        canUnlockBonusColumn={canUnlockBonusColumn(state)}
        onUndo={undoMove}
        onUnlockBonusColumn={requestBonusColumnUnlock}
        canUnlockBonusSlot={canUnlockBonusSlot(state)}
        onUnlockBonusSlot={requestBonusSlotUnlock}
        onNewGame={() => newGame()}
        onDismiss={() => setDismissedStuckState(state)}
      />

      <ConfirmDialog
        isOpen={pendingBonusUnlock !== null}
        title="¿Estás seguro?"
        confirmLabel="Desbloquear"
        onConfirm={confirmBonusUnlock}
        onCancel={cancelBonusUnlock}
      >
        {pendingBonusUnlock === 'slot' ? (
          <>
            <p>
              Un 6º lugar para una pila objetivo cuesta{' '}
              <strong className="text-amber-200">{BONUS_SLOT_COST} puntos</strong>.
            </p>
            <p className="mt-2">Solo vale para esta partida.</p>
          </>
        ) : (
          <>
            <p>
              Una columna extra cuesta{' '}
              <strong className="text-amber-200">{BONUS_COLUMN_COST} puntos</strong>.
            </p>
            <p className="mt-2">
              Solo vale para esta partida y acepta cualquier carta, aunque esté vacía.
            </p>
          </>
        )}
      </ConfirmDialog>

      <VictoryDialog
        isOpen={state.status === 'won'}
        score={state.score}
        moves={state.moves}
        difficulty={state.difficulty}
        onPlayAgain={() => newGame()}
        onNextDifficulty={state.difficulty !== 'hard' ? handleNextDifficulty : undefined}
      />
    </div>
  )
}

export default App
