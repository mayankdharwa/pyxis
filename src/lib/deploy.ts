import type { Application, RevisionHistory } from '@/api/types'

/** Highest-id history entry. Array order is not trusted — `id` is the authority. */
export function lastDeploy(app: Application): RevisionHistory | undefined {
  const history = app.status?.history
  if (!history?.length) return undefined
  return history.reduce((best, h) => ((h.id ?? 0) >= (best.id ?? 0) ? h : best), history[0])
}
