import { readStringSet, writeStringSet } from './storage'

const STORAGE_KEY = 'argo-lite-favorites'

/** Application names the user has starred. Browser-local; never sent anywhere. */
export function readFavorites(): Set<string> {
  return readStringSet(STORAGE_KEY)
}

export function writeFavorites(favorites: Set<string>): void {
  writeStringSet(STORAGE_KEY, favorites)
}
