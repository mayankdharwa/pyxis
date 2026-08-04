import { useCallback, useEffect, useState } from 'react'

export type Theme = 'dark' | 'light'

const STORAGE_KEY = 'argo-lite-theme'

export function systemTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function storedTheme(): Theme | null {
  const value = localStorage.getItem(STORAGE_KEY)
  return value === 'dark' || value === 'light' ? value : null
}

/** user preference ?? prefers-color-scheme (spec §4). */
export function resolveTheme(): Theme {
  return storedTheme() ?? systemTheme()
}

/**
 * `data-theme` drives the --ui-* layer; the `dark` class drives the shadcn
 * tokens the Sheet and Select still read. Both must move together or the log
 * drawer ends up light inside a dark page.
 */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement
  root.dataset.theme = theme
  root.classList.toggle('dark', theme === 'dark')
}

export function useTheme(): [Theme, (next: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(resolveTheme)

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  // Follow the OS while the user has not chosen explicitly.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      if (!storedTheme()) setTheme(systemTheme())
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const choose = useCallback((next: Theme) => {
    localStorage.setItem(STORAGE_KEY, next)
    setTheme(next)
  }, [])

  return [theme, choose]
}
