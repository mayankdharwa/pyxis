import type { Application } from '@/api/types'

export interface AppGroup {
  key: string
  apps: Application[]
}

/**
 * Groups by the first `-` segment of the app name (`arc-runner-kops` → `arc`).
 *
 * The spec says "group by project", but every app here sits in project
 * `default`, which would collapse to a single group of 78 and defeat the point;
 * its own examples (`arc`, `atrp`) are name prefixes. First-segment is the
 * predictable version of that — no clustering heuristics to debug.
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
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

export function writeCollapsed(collapsed: Set<string>): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...collapsed]))
}
