import { useEffect, useState } from 'react'
import { Board } from './components/Board'
import { Hud } from './components/Hud'
import { VictoryDialog } from './components/VictoryDialog'
import { useGame } from './hooks/useGame'
import { usePwaInstall } from './hooks/usePwaInstall'
import { loadSavedTheme, saveTheme, THEMES, type ThemeId } from './theme'

export function App() {
  const [theme, setTheme] = useState<ThemeId>(() => loadSavedTheme())
  const { canInstall, installApp } = usePwaInstall()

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
    selectWaste,
    handleTableauClick,
    tryMoveToTableau,
    tryPlaceOnFoundation,
    drawOrRecycle,
    undoMove,
    newGame,
  } = useGame('easy')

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
        onSelectWaste={selectWaste}
        onTableauClick={handleTableauClick}
        onDropOnTableau={tryMoveToTableau}
        onDropOnFoundation={tryPlaceOnFoundation}
        onSelectFoundation={(slotIdx) => tryPlaceOnFoundation(slotIdx)}
        onDrawOrRecycle={drawOrRecycle}
      />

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
