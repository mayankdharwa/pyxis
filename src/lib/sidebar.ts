const STORAGE_KEY = 'pyxis-sidebar'

export function readSidebarOpen(): boolean {
  return localStorage.getItem(STORAGE_KEY) !== 'collapsed'
}

export function writeSidebarOpen(open: boolean): void {
  localStorage.setItem(STORAGE_KEY, open ? 'open' : 'collapsed')
}
