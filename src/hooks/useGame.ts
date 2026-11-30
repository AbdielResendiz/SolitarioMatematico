import { useCallback, useEffect, useState } from 'react'
import {
  canMoveToTableau,
  canRecycleStock,
  createGame,
  drawFromStock,
  findEmptyFoundationSlot,
  getSourceCard,
  moveToTableau,
  placeOnFoundation,
  recycleStock,
  undo,
  type Card,
  type CardSource,
  type Difficulty,
  type GameState,
} from '../engine'

export interface GameFeedback {
  type: 'error' | 'success' | 'info'
  message: string
  slotIndex?: number
}

export function formatCardLabel(card: Card): string {
  if (card.kind === 'target') {
    return `Objetivo ${card.targetValue} (0/${card.requiredCards})`
  }
  const base = `${card.expression.a} ${card.expression.op} ${card.expression.b}`
  return card.resultRevealed ? `${base} = ${card.value}` : base
}

export function isSameSource(a: CardSource | null, b: CardSource | null): boolean {
  if (!a || !b) return false
  if (a.type !== b.type) return false
  if (a.type === 'tableau' && b.type === 'tableau') {
    return a.columnIndex === b.columnIndex && a.cardIndex === b.cardIndex
  }
  return true
}

export function useGame(initialDifficulty: Difficulty = 'easy') {
  const [state, setState] = useState<GameState>(() => createGame(initialDifficulty))
  const [selectedSource, setSelectedSource] = useState<CardSource | null>(null)
  const [feedback, setFeedback] = useState<GameFeedback | null>(null)

  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(null), 2000)
    return () => window.clearTimeout(timer)
  }, [feedback])

  const tryPlaceOnFoundation = useCallback(
    (slotIndex: number, sourceOverride?: CardSource): boolean => {
      const source = sourceOverride ?? selectedSource
      if (!source) {
        setFeedback({
          type: 'info',
          message: 'Selecciona primero una carta objetivo o una operación para subirla aquí.',
        })
        return false
      }

      const card = getSourceCard(state, source)
      const slotBefore = state.foundations[slotIndex]
      const result = placeOnFoundation(state, source, slotIndex)

      if (result.moved) {
        setState(result.state)
        setSelectedSource(null)

        if (result.state.status === 'won') {
          setFeedback({
            type: 'success',
            message: '¡Nivel completado! Resolviste todas las pilas objetivo.',
          })
        } else if (result.targetPlaced && card?.kind === 'target') {
          setFeedback({
            type: 'success',
            message: `Pila objetivo ${card.targetValue} activada (0/${card.requiredCards}).`,
          })
        } else if (result.foundationCleared && slotBefore) {
          setFeedback({
            type: 'success',
            message: `¡Pila ${slotBefore.targetCard.targetValue} completada y descartada!`,
          })
        } else if (slotBefore) {
          const nextCount = slotBefore.stackedCards.length + 1
          setFeedback({
            type: 'success',
            message: `¡Correcto! ${nextCount}/${slotBefore.targetCard.requiredCards} en pila ${slotBefore.targetCard.targetValue}.`,
          })
        }
        return true
      }

      if (card?.kind === 'target') {
        setFeedback({
          type: 'error',
          message: 'Las cartas objetivo deben colocarse en un espacio vacío de arriba.',
          slotIndex,
        })
      } else if (slotBefore === null) {
        setFeedback({
          type: 'error',
          message: 'Primero sube una carta objetivo a este espacio vacío.',
          slotIndex,
        })
      } else {
        setFeedback({
          type: 'error',
          message: card
            ? `(${formatCardLabel(card)}) no da como resultado ${slotBefore.targetCard.targetValue}.`
            : 'Esa carta no coincide con esta pila.',
          slotIndex,
        })
      }

      return false
    },
    [selectedSource, state],
  )

  const selectWaste = useCallback(() => {
    if (state.status !== 'playing') return
    const wasteSource: CardSource = { type: 'waste' }
    const card = getSourceCard(state, wasteSource)
    if (!card) return

    // Clicking an already-selected Star card auto-lifts it to the first empty ★ slot
    if (isSameSource(selectedSource, wasteSource) && card.kind === 'target') {
      const emptySlot = findEmptyFoundationSlot(state)
      if (emptySlot !== null) {
        tryPlaceOnFoundation(emptySlot, wasteSource)
        return
      }
    }

    setSelectedSource((prev) => (isSameSource(prev, wasteSource) ? null : wasteSource))
  }, [selectedSource, state, tryPlaceOnFoundation])

  const tryMoveToTableau = useCallback(
    (source: CardSource, targetColumnIndex: number): boolean => {
      if (state.status !== 'playing') return false
      if (source.type === 'tableau' && source.columnIndex === targetColumnIndex) {
        return false
      }

      if (!canMoveToTableau(state, source, targetColumnIndex)) {
        const card = getSourceCard(state, source)
        const targetCol = state.tableau[targetColumnIndex]
        if (card?.kind === 'target' && targetCol.length > 0) {
          setFeedback({
            type: 'error',
            message: 'Las cartas objetivo solo pueden ir a un espacio vacío arriba o a una columna vacía.',
          })
        } else if (card && targetCol.length > 0) {
          setFeedback({
            type: 'error',
            message: 'Solo puedes apilar cartas de operación que tengan el mismo resultado.',
          })
        }
        return false
      }

      const movingCard = getSourceCard(state, source)
      const wasEmpty = state.tableau[targetColumnIndex].length === 0
      const result = moveToTableau(state, source, targetColumnIndex)
      if (result.moved) {
        setState(result.state)
        setSelectedSource(null)
        setFeedback({
          type: 'success',
          message: wasEmpty
            ? 'Carta movida a columna vacía.'
            : movingCard?.kind === 'operation'
              ? `¡Apiladas! Resultado revelado: ${movingCard.value}.`
              : 'Carta movida.',
        })
        return true
      }

      return false
    },
    [state],
  )

  const handleTableauClick = useCallback(
    (columnIndex: number, cardIndex?: number) => {
      if (state.status !== 'playing') return

      // If a card is already selected and user clicks a DIFFERENT column, try stacking/moving there first
      if (
        selectedSource &&
        !(selectedSource.type === 'tableau' && selectedSource.columnIndex === columnIndex)
      ) {
        if (canMoveToTableau(state, selectedSource, columnIndex)) {
          tryMoveToTableau(selectedSource, columnIndex)
          return
        }
      }

      const col = state.tableau[columnIndex]
      if (!col || col.length === 0) {
        setSelectedSource(null)
        return
      }

      const targetIdx = cardIndex ?? col.length - 1
      const source: CardSource = { type: 'tableau', columnIndex, cardIndex: targetIdx }
      const clickedCard = getSourceCard(state, source)
      if (!clickedCard) return

      // Second click on a selected Star card auto-lifts it into the first empty ★ slot
      if (isSameSource(selectedSource, source) && clickedCard.kind === 'target') {
        const emptySlot = findEmptyFoundationSlot(state)
        if (emptySlot !== null) {
          tryPlaceOnFoundation(emptySlot, source)
          return
        }
      }

      setSelectedSource((prev) => (isSameSource(prev, source) ? null : source))
    },
    [selectedSource, state, tryMoveToTableau, tryPlaceOnFoundation],
  )

  const drawOrRecycle = useCallback(() => {
    if (state.status !== 'playing') return

    if (state.stock.length > 0) {
      const result = drawFromStock(state)
      if (result.moved) {
        setState(result.state)
        setSelectedSource({ type: 'waste' })
      }
      return
    }

    if (canRecycleStock(state)) {
      const result = recycleStock(state)
      if (result.moved) {
        setState(result.state)
        setSelectedSource(null)
        setFeedback({
          type: 'info',
          message: 'Mazo reciclado.',
        })
      }
    }
  }, [state])

  const undoMove = useCallback(() => {
    const result = undo(state)
    if (result.moved) {
      setState(result.state)
      setSelectedSource(null)
      setFeedback({
        type: 'info',
        message: 'Movimiento deshecho.',
      })
    }
  }, [state])

  const newGame = useCallback(
    (difficulty?: Difficulty) => {
      const nextDiff = difficulty ?? state.difficulty
      setState(createGame(nextDiff))
      setSelectedSource(null)
      setFeedback(null)
    },
    [state.difficulty],
  )

  const selectedCard = selectedSource ? getSourceCard(state, selectedSource) : null

  return {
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
  }
}
