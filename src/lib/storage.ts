/** A Set<string> persisted in localStorage as a JSON array. */
export function readStringSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

export function writeStringSet(key: string, values: Set<string>): void {
  localStorage.setItem(key, JSON.stringify([...values]))
}
