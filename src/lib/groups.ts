import type { Application } from '@/api/types'
import { readStringSet, writeStringSet } from './storage'

export interface AppGroup {
  key: string
  apps: Application[]
}

/**
 * Groups by the first `-` segment of the app name (`web-runner-eu` → `web`).
 *
 * Grouping by ArgoCD project would be the obvious choice, but installations that leave
 * every application in `default` collapse to a single group, which defeats the point.
 * First-segment grouping is predictable and needs no clustering heuristics; it does mean
 * a deep shared prefix produces one large group.
 */
export function groupByPrefix(apps: Application[]): AppGroup[] {
  const buckets = new Map<string, Application[]>()

  for (const app of apps) {
    const key = app.metadata.name.split('-')[0] || app.metadata.name
    const existing = buckets.get(key)
    if (existing) existing.push(app)
    else buckets.set(key, [app])
  }

  return [...buckets.entries()]
    .map(([key, groupApps]) => ({
      key,
      apps: groupApps.sort((a, b) => a.metadata.name.localeCompare(b.metadata.name)),
    }))
    .sort((a, b) => a.key.localeCompare(b.key))
}

const STORAGE_KEY = 'argo-lite-collapsed-groups'

export function readCollapsed(): Set<string> {
  return readStringSet(STORAGE_KEY)
}

export function writeCollapsed(collapsed: Set<string>): void {
  writeStringSet(STORAGE_KEY, collapsed)
}
