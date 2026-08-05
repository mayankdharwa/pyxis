import type { HealthState } from '@/api/types'

/** Dot colour per health status — the single map, so header and table cannot disagree. */
export const HEALTH_DOT: Record<string, string> = {
  Healthy: 'bg-ui-ok',
  Progressing: 'bg-ui-accent',
  Degraded: 'bg-ui-bad',
  Missing: 'bg-ui-warn',
  Suspended: 'bg-ui-t4',
  Unknown: 'bg-ui-t4-dim',
}

/** Sort rank: worst first. */
export const HEALTH_RANK: Record<string, number> = {
  Degraded: 0,
  Missing: 1,
  Unknown: 2,
  Progressing: 3,
  Suspended: 4,
  Healthy: 5,
}

/** Suspended is a chosen state, not trouble — it never counts as unhealthy. */
export function isUnhealthy(health?: HealthState): boolean {
  const status = health?.status
  return Boolean(status && status !== 'Healthy' && status !== 'Suspended')
}
