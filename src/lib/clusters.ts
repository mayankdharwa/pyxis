import type { Application, Cluster } from '../api/types'

export const ALL_CLUSTERS = '__all__'

/**
 * Apps reference their destination by `name` OR by `server` URL, inconsistently across
 * a fleet. Resolving both to one label via the /clusters map keeps the dropdown from
 * listing the same cluster twice.
 */
export function clusterKeyOf(app: Application, serverToName: Map<string, string>): string {
  const dest = app.spec.destination
  if (dest?.name) return dest.name
  if (dest?.server) return serverToName.get(dest.server) ?? dest.server
  return 'in-cluster'
}

export function serverNameMap(clusters: Cluster[] | undefined): Map<string, string> {
  const map = new Map<string, string>()
  for (const c of clusters ?? []) {
    if (c.server && c.name) map.set(c.server, c.name)
  }
  return map
}

export function clusterOptions(
  apps: Application[],
  serverToName: Map<string, string>,
): { key: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const app of apps) {
    const key = clusterKeyOf(app, serverToName)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => a.key.localeCompare(b.key))
}
