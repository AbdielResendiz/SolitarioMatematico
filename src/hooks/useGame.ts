import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BONUS_COLUMN_COST,
  BONUS_SLOT_COST,
  canMoveToTableau,
  canPlaceOnFoundation,
  canRecycleStock,
  canUnlockBonusColumn,
  canUnlockBonusSlot,
  createGame,
  drawFromStock,
  getSourceCard,
  hasAvailableMoves,
  isBonusColumn,
  isBonusSlot,
  moveToTableau,
  placeOnFoundation,
  recycleStock,
  undo,
  unlockBonusColumn,
  unlockBonusSlot,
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

/**
 * Index of the first empty foundation space where `source` (a target card) can go, or `null`.
 * Uses the engine rule, so it never picks the bonus space while it is still locked.
 */
function findPlayableEmptySlot(state: GameState, source: CardSource): number | null {
  for (let i = 0; i < state.foundations.length; i++) {
    if (state.foundations[i] === null && canPlaceOnFoundation(state, source, i)) return i
  }
  return null
}

/** Column of the selected card when it is a target card in the tableau, otherwise `null`. */
function getSelectedTargetColumn(state: GameState, selected: CardSource | null): number | null {
  if (selected?.type !== 'tableau') return null
  return getSourceCard(state, selected)?.kind === 'target' ? selected.columnIndex : null
}

/** Which paid extra is waiting for the player's confirmation. */
export type BonusUnlockKind = 'column' | 'slot'

/**
 * Game state plus every UI handler (select, move, draw, undo, new game) with Spanish feedback messages.
 * Besides the engine state it exposes `isStuck` (playing but no move left) and the two paid extras
 * (6th column, 6th space): `requestBonusColumnUnlock` / `requestBonusSlotUnlock` set
 * `pendingBonusUnlock` (a confirmation dialog), then `confirmBonusUnlock` / `cancelBonusUnlock` finish it.
 */
export function useGame(initialDifficulty: Difficulty = 'easy') {
  const [state, setState] = useState<GameState>(() => createGame(initialDifficulty))
  const [selectedSource, setSelectedSource] = useState<CardSource | null>(null)
  const [feedback, setFeedback] = useState<GameFeedback | null>(null)
  const [pendingBonusUnlock, setPendingBonusUnlock] = useState<BonusUnlockKind | null>(null)

  /** The game is still running but nothing can be played any more (the engine status stays 'playing'). */
  const isStuck = useMemo(
    () => state.status === 'playing' && !hasAvailableMoves(state),
    [state],
  )

  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(null), 2000)
    return () => window.clearTimeout(timer)
  }, [feedback])

  /**
   * Starts the flow to unlock the paid 6th column: opens the confirmation dialog.
   * Does nothing (with an info message) if it cannot be unlocked now.
   * Everything that asks for the column (clicking it, the "no moves" dialog) must go through here.
   */
  const requestBonusColumnUnlock = useCallback(() => {
    if (!canUnlockBonusColumn(state)) {
      setFeedback({
        type: 'info',
        message: state.bonusColumnUnlocked
          ? 'La columna extra ya está desbloqueada.'
          : 'No se puede desbloquear la columna extra ahora.',
      })
      return
    }
    // TODO(ads): to offer "watch an ad" instead of paying points, replace this confirmation:
    // show the ad here and call `confirmBonusUnlock` only once it has been completed.
    setPendingBonusUnlock('column')
  }, [state])

  /** Same as `requestBonusColumnUnlock`, for the paid 6th foundation space. */
  const requestBonusSlotUnlock = useCallback(() => {
    if (!canUnlockBonusSlot(state)) {
      setFeedback({
        type: 'info',
        message: state.bonusSlotUnlocked
          ? 'El espacio extra ya está desbloqueado.'
          : 'No se puede desbloquear el espacio extra ahora.',
      })
      return
    }
    // TODO(ads): to offer "watch an ad" instead of paying points, replace this confirmation:
    // show the ad here and call `confirmBonusUnlock` only once it has been completed.
    setPendingBonusUnlock('slot')
  }, [state])

  /** Closes the unlock confirmation without spending anything. */
  const cancelBonusUnlock = useCallback(() => {
    setPendingBonusUnlock(null)
  }, [])

  /** Applies the pending unlock (costs points) and reports the result. Called once the player has confirmed. */
  const confirmBonusUnlock = useCallback(() => {
    const kind = pendingBonusUnlock
    setPendingBonusUnlock(null)
    if (!kind) return
    // TODO(ads): the unlock is applied right here once the player accepts; with ads, the engine call
    // below would run only after the rewarded ad finishes (and its cost in points would not apply).
    const result = kind === 'column' ? unlockBonusColumn(state) : unlockBonusSlot(state)
    if (result.moved) {
      setState(result.state)
      setFeedback({
        type: 'success',
        message:
          kind === 'column'
            ? `Columna extra desbloqueada (−${BONUS_COLUMN_COST} pts). Acepta cualquier carta.`
            : `Espacio extra desbloqueado (−${BONUS_SLOT_COST} pts). Ya tienes un 6º lugar para una pila objetivo.`,
      })
    } else {
      setFeedback({
        type: 'error',
        message: kind === 'column' ? 'No se pudo desbloquear la columna extra.' : 'No se pudo desbloquear el espacio extra.',
      })
    }
  }, [pendingBonusUnlock, state])

  const tryPlaceOnFoundation = useCallback(
    (slotIndex: number, sourceOverride?: CardSource): boolean => {
      // The locked bonus space only reacts by asking to be unlocked
      if (isBonusSlot(state, slotIndex) && !state.bonusSlotUnlocked) {
        requestBonusSlotUnlock()
        return false
      }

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
          // A tableau target may rise with operations already stacked on it
          const carried = (result.cardsMoved ?? 1) - 1
          setFeedback({
            type: 'success',
            message: result.foundationCleared
              ? `¡Pila ${card.targetValue} completada y descartada! (+${carried} cartas)`
              : `Pila objetivo ${card.targetValue} activada (${carried}/${card.requiredCards}).`,
          })
        } else if (result.foundationCleared && slotBefore) {
          const lifted = result.cardsMoved ?? 1
          setFeedback({
            type: 'success',
            message:
              lifted > 1
                ? `¡Pila ${slotBefore.targetCard.targetValue} completada y descartada! (+${lifted} cartas)`
                : `¡Pila ${slotBefore.targetCard.targetValue} completada y descartada!`,
          })
        } else if (slotBefore) {
          // A same-value group may lift several cards at once
          const lifted = result.cardsMoved ?? 1
          const nextCount = slotBefore.stackedCards.length + lifted
          const gained = lifted > 1 ? `+${lifted} → ` : ''
          setFeedback({
            type: 'success',
            message: `¡Correcto! ${gained}${nextCount}/${slotBefore.targetCard.requiredCards} en pila ${slotBefore.targetCard.targetValue}.`,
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
      } else if (card?.kind === 'operation' && card.value === slotBefore.targetCard.targetValue) {
        // Value matches, so the move was rejected because other cards sit on top of it
        setFeedback({
          type: 'error',
          message: `(${formatCardLabel(card)}) tiene encima cartas con otro resultado; solo sube un grupo con el mismo resultado al final de la columna.`,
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
    [requestBonusSlotUnlock, selectedSource, state],
  )

  const tryMoveToTableau = useCallback(
    (source: CardSource, targetColumnIndex: number): boolean => {
      if (state.status !== 'playing') return false
      if (source.type === 'tableau' && source.columnIndex === targetColumnIndex) {
        return false
      }

      if (!canMoveToTableau(state, source, targetColumnIndex)) {
        const card = getSourceCard(state, source)
        const targetCol = state.tableau[targetColumnIndex]
        if (isBonusColumn(state, targetColumnIndex) && !state.bonusColumnUnlocked) {
          setFeedback({
            type: 'error',
            message: 'La columna extra está bloqueada. Púlsala para desbloquearla.',
          })
        } else if (card?.kind === 'target' && targetCol.length > 0) {
          setFeedback({
            type: 'error',
            message: 'Las cartas objetivo solo pueden ir a un espacio vacío arriba o a una columna vacía.',
          })
        } else if (card && targetCol.length > 0) {
          setFeedback({
            type: 'error',
            message:
              'Solo puedes apilar una operación sobre otra con el mismo resultado o sobre su carta objetivo.',
          })
        }
        return false
      }

      const movingCard = getSourceCard(state, source)
      const destination = state.tableau[targetColumnIndex]
      const wasEmpty = destination.length === 0
      const destinationTop = destination[destination.length - 1]
      const result = moveToTableau(state, source, targetColumnIndex)
      if (result.moved) {
        setState(result.state)
        setSelectedSource(null)
        setFeedback({
          type: 'success',
          message: wasEmpty
            ? 'Carta movida a columna vacía.'
            : movingCard?.kind === 'operation' && destinationTop?.kind === 'target'
              ? `¡Correcto! ${movingCard.value} va con el objetivo ${destinationTop.targetValue}.`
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

  const selectWaste = useCallback(() => {
    if (state.status !== 'playing') return
    const wasteSource: CardSource = { type: 'waste' }
    const card = getSourceCard(state, wasteSource)
    if (!card) return

    // Clicking an already-selected Star card auto-lifts it to the first empty ★ slot
    if (isSameSource(selectedSource, wasteSource) && card.kind === 'target') {
      const emptySlot = findPlayableEmptySlot(state, wasteSource)
      if (emptySlot !== null) {
        tryPlaceOnFoundation(emptySlot, wasteSource)
        return
      }
    }

    // Reverse order: a target card is selected in a column and the waste card stacks on it
    const receivingColumn = getSelectedTargetColumn(state, selectedSource)
    if (receivingColumn !== null && canMoveToTableau(state, wasteSource, receivingColumn)) {
      tryMoveToTableau(wasteSource, receivingColumn)
      return
    }

    setSelectedSource((prev) => (isSameSource(prev, wasteSource) ? null : wasteSource))
  }, [selectedSource, state, tryMoveToTableau, tryPlaceOnFoundation])

  const handleTableauClick = useCallback(
    (columnIndex: number, cardIndex?: number) => {
      if (state.status !== 'playing') return

      // The locked bonus column only reacts by asking to be unlocked
      if (isBonusColumn(state, columnIndex) && !state.bonusColumnUnlocked) {
        requestBonusColumnUnlock()
        return
      }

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
        // The move was not possible above; explain why if a card was selected (e.g. operation on an empty column)
        if (selectedSource) tryMoveToTableau(selectedSource, columnIndex)
        setSelectedSource(null)
        return
      }

      const targetIdx = cardIndex ?? col.length - 1
      const source: CardSource = { type: 'tableau', columnIndex, cardIndex: targetIdx }
      const clickedCard = getSourceCard(state, source)
      if (!clickedCard) return

      // Reverse order: a target card is selected in another column and the clicked operation
      // (or same-value group) can stack on it, so bring it there
      const receivingColumn = getSelectedTargetColumn(state, selectedSource)
      if (
        receivingColumn !== null &&
        receivingColumn !== columnIndex &&
        canMoveToTableau(state, source, receivingColumn)
      ) {
        tryMoveToTableau(source, receivingColumn)
        return
      }

      // Second click on a selected Star card auto-lifts it into the first empty ★ slot
      if (isSameSource(selectedSource, source) && clickedCard.kind === 'target') {
        const emptySlot = findPlayableEmptySlot(state, source)
        if (emptySlot !== null) {
          tryPlaceOnFoundation(emptySlot, source)
          return
        }
      }

      setSelectedSource((prev) => (isSameSource(prev, source) ? null : source))
    },
    [selectedSource, state, requestBonusColumnUnlock, tryMoveToTableau, tryPlaceOnFoundation],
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
          message:
            result.state.recyclesLeft === null
              ? 'Mazo reciclado.'
              : `Mazo reciclado. Reciclados restantes: ${result.state.recyclesLeft}.`,
        })
      }
      return
    }

    if (state.waste.length > 0) {
      setFeedback({ type: 'info', message: 'No quedan reciclados del mazo.' })
    }
  }, [state])

  const undoMove = useCallback(() => {
    const result = undo(state)
    if (result.moved) {
      setState(result.state)
      setSelectedSource(null)
      setPendingBonusUnlock(null)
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
      setPendingBonusUnlock(null)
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
  }
}
