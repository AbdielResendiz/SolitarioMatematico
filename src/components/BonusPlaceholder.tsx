interface BonusPlaceholderProps {
  /** Accessible name; should say what is unlocked and what it costs. */
  label: string
  /** Text of the corner badge (today the cost, e.g. "−100"; later the "ad" mark). */
  badge: string
  onClick: () => void
}

/**
 * Locked bonus space/column: a card-sized dashed box with a "+" in the middle and a small
 * badge in the corner. It is a plain button (not a drop target); pressing it asks to unlock.
 * Shared by the 6th foundation space and the 6th tableau column so both look identical.
 */
export function BonusPlaceholder({ label, badge, onClick }: BonusPlaceholderProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      style={{ backgroundColor: 'var(--slot-bg)', borderColor: 'var(--slot-border)' }}
      className="group relative flex h-(--card-h) w-(--card-w) max-w-full cursor-pointer items-center justify-center rounded-lg border-2 border-dashed transition hover:border-amber-300/70 hover:bg-amber-300/10 sm:rounded-xl"
    >
      <span
        aria-hidden="true"
        className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-300/15 text-2xl leading-none font-light text-amber-200 ring-1 ring-amber-300/40 transition-colors group-hover:bg-amber-300/25 sm:size-[calc(var(--card-u)*3)] sm:text-[calc(var(--card-u)*2.25)]"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="absolute -top-2 -right-1 rounded-full bg-amber-300 px-1.5 py-0.5 text-[10px] leading-none font-extrabold text-slate-950 tabular-nums shadow ring-1 ring-amber-100/60 sm:-top-2.5 sm:-right-2 sm:px-2 sm:text-[11px]"
      >
        {badge}
      </span>
    </button>
  )
}

/** Tiny "Extra" tag drawn above an unlocked bonus space/column (parent must be `relative`). */
export function ExtraTag() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-3 right-0 left-0 text-center text-[9px] leading-none font-bold tracking-wider text-amber-200/70 uppercase sm:-top-3.5 sm:text-[10px]"
    >
      Extra
    </span>
  )
}
