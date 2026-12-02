import { useCallback, useEffect, useState } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

/** iPhone/iPad/iPod. iPadOS reports itself as "Macintosh", so a touch-capable Mac is an iPad. */
function detectIos(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false
  // iOS Safari exposes navigator.standalone for apps launched from the home screen
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches
}

/**
 * Install support for both platforms:
 * - Android/desktop Chromium: native prompt via `beforeinstallprompt`.
 * - iOS: no install API exists (Safari never fires `beforeinstallprompt`), so the
 *   button opens instructions for Share → "Agregar a pantalla de inicio".
 */
export function usePwaInstall() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [isInstalled, setIsInstalled] = useState(detectStandalone)
  const [isIos] = useState(detectIos)
  const [isIosHelpOpen, setIsIosHelpOpen] = useState(false)

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setPromptEvent(event as BeforeInstallPromptEvent)
    }

    const handleAppInstalled = () => {
      setIsInstalled(true)
      setPromptEvent(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  const installApp = useCallback(async () => {
    if (!promptEvent) {
      if (isIos) setIsIosHelpOpen(true)
      return
    }
    await promptEvent.prompt()
    const choice = await promptEvent.userChoice
    if (choice.outcome === 'accepted') {
      setIsInstalled(true)
    }
    setPromptEvent(null)
  }, [promptEvent, isIos])

  const closeIosHelp = useCallback(() => setIsIosHelpOpen(false), [])

  return {
    canInstall: !isInstalled && (promptEvent !== null || isIos),
    isInstalled,
    installApp,
    isIosHelpOpen,
    closeIosHelp,
  }
}
