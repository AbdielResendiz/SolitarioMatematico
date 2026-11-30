import type { Operator } from './engine'

export type ThemeId = 'slate' | 'botanical' | 'arcade'

export interface ThemeMeta {
  id: ThemeId
  label: string
  description: string
  iconName: string
  themeColor: string
}

export const THEMES: Record<ThemeId, ThemeMeta> = {
  slate: {
    id: 'slate',
    label: 'Pizarra',
    description: 'Papelería moderna en azul pizarra con gema dorada',
    iconName: 'gema',
    themeColor: '#0e2436',
  },
  botanical: {
    id: 'botanical',
    label: 'Colección',
    description: 'Mesa verde bosque mate, dorsos borgoña y brújula dorada',
    iconName: 'brújula',
    themeColor: '#1a3328',
  },
  arcade: {
    id: 'arcade',
    label: 'Retro',
    description: 'Estilo neo-arcade oscuro tipo Balatro con prisma cian',
    iconName: 'corona',
    themeColor: '#100e26',
  },
}

const THEME_STORAGE_KEY = 'juego-math-theme'

export function loadSavedTheme(): ThemeId {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (raw === 'slate' || raw === 'botanical' || raw === 'arcade') {
      return raw
    }
  } catch {
    // Ignore storage access errors
  }
  return 'slate'
}

export function saveTheme(theme: ThemeId): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Ignore storage access errors
  }
}

export function getOperatorColorClass(op: Operator, theme: ThemeId): string {
  if (theme === 'arcade') {
    switch (op) {
      case '+':
        return 'text-cyan-500'
      case '-':
        return 'text-rose-500'
      case '×':
        return 'text-fuchsia-600'
      case '÷':
        return 'text-amber-500'
    }
  }

  if (theme === 'botanical') {
    switch (op) {
      case '+':
        return 'text-emerald-700'
      case '-':
        return 'text-rose-800'
      case '×':
        return 'text-teal-800'
      case '÷':
        return 'text-amber-700'
    }
  }

  switch (op) {
    case '+':
      return 'text-emerald-600'
    case '-':
      return 'text-rose-600'
    case '×':
      return 'text-indigo-600'
    case '÷':
      return 'text-amber-600'
  }
}

export function getCardBackClass(theme: ThemeId): string {
  switch (theme) {
    case 'botanical':
      return 'card-back-botanical'
    case 'arcade':
      return 'card-back-arcade'
    default:
      return 'card-back-slate'
  }
}
