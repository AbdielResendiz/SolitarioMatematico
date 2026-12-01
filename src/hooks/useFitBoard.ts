import { useLayoutEffect, type RefObject } from 'react'

/** Same breakpoint as the `sm` geometry block in `index.css` (where `--card-u` drives card sizes). */
const DESKTOP_QUERY = '(min-width: 40rem)'
/** Smallest unit: 60×90px cards, about the phone size. Below this the page scrolls instead. */
const MIN_UNIT_PX = 10
/** Largest unit: the original full-size 96×144px cards. */
const MAX_UNIT_PX = 16

/**
 * On desktop (`sm` and up), picks the `--card-u` that makes the board end at the bottom of the
 * window, so the whole game is visible without vertical scroll. On phones it does nothing
 * (their layout already fits and does not use `--card-u`).
 *
 * Every board height depends linearly on the unit (cards, overlaps and gaps are `n × --card-u`;
 * HUD, status line and paddings are fixed), so it measures where `contentRef` ends at two units
 * and solves for the one that fits. It runs again when `layoutKey` changes (a move can deepen a
 * column) and on resize. The unit is set on `<html>` so the drag overlay, outside the board, uses it too.
 */
export function useFitBoard(contentRef: RefObject<HTMLElement | null>, layoutKey: unknown) {
  useLayoutEffect(() => {
    const root = document.documentElement
    const desktop = window.matchMedia(DESKTOP_QUERY)

    const fit = () => {
      const content = contentRef.current
      if (!desktop.matches || !content) {
        root.style.removeProperty('--card-u')
        return
      }

      const bottomWithUnit = (unitPx: number) => {
        root.style.setProperty('--card-u', `${unitPx}px`)
        return content.getBoundingClientRect().bottom + window.scrollY
      }

      const bottomSmall = bottomWithUnit(MIN_UNIT_PX)
      const bottomLarge = bottomWithUnit(MAX_UNIT_PX)
      const pxPerUnit = (bottomLarge - bottomSmall) / (MAX_UNIT_PX - MIN_UNIT_PX)
      const fixedPx = bottomSmall - pxPerUnit * MIN_UNIT_PX
      // The board container's bottom padding still comes after the measured element
      const container = content.parentElement
      const paddingBelow = container ? parseFloat(getComputedStyle(container).paddingBottom) || 0 : 0
      const available = window.innerHeight - paddingBelow

      const ideal = pxPerUnit > 0 ? (available - fixedPx) / pxPerUnit : MAX_UNIT_PX
      // Quarter-pixel steps avoid re-layouts for sub-pixel differences
      const unit = Math.min(MAX_UNIT_PX, Math.max(MIN_UNIT_PX, Math.floor(ideal * 4) / 4))
      root.style.setProperty('--card-u', `${unit}px`)
    }

    fit()
    window.addEventListener('resize', fit)
    desktop.addEventListener('change', fit)
    return () => {
      window.removeEventListener('resize', fit)
      desktop.removeEventListener('change', fit)
    }
  }, [contentRef, layoutKey])
}
