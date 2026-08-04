import type { Application } from '@/api/types'
import { compactAge } from './units'

/** Loudest first — drives sidebar order and which banner variant wins. */
export type Severity = 'failed' | 'degraded' | 'outOfSync' | 'syncing'

export type Tone = 'bad' | 'warn' | 'accent'

export interface Attention {
  severity: Severity
  tone: Tone
  /** Short label, e.g. `Degraded`. */
  label: string
  /** The explanation shown under the app name, e.g. `2 of 6 pods unhealthy`. */
  detail?: string
  /** Timestamp the age column is derived from. */
  since?: string
}

const RANK: Record<Severity, number> = {
  failed: 0,
  degraded: 1,
  outOfSync: 2,
  syncing: 3,
}

const TONE: Record<Severity, Tone> = {
  failed: 'bad',
  degraded: 'warn',
  outOfSync: 'warn',
  syncing: 'accent',
}

function lastDeployedAt(app: Application): string | undefined {
  const history = app.status?.history
  if (!history?.length) return undefined
  return history.reduce((best, h) => ((h.id ?? 0) >= (best.id ?? 0) ? h : best), history[0])
    .deployedAt
}

/**
 * Counts unhealthy pods from `status.resources`, which the list endpoint already
 * returns — so the sidebar stays one request rather than one per app. Container
 * reasons like CrashLoopBackOff are not available at this level.
 */
function podTrouble(app: Application): string | undefined {
  const pods = app.status?.resources?.filter((r) => r.kind === 'Pod')
  if (!pods?.length) return undefined

  const unhealthy = pods.filter((p) => p.health?.status && p.health.status !== 'Healthy').length
  if (unhealthy === 0) return undefined
  return `${unhealthy} of ${pods.length} pods unhealthy`
}

/** Returns null for apps that are healthy and synced. */
export function classify(app: Application): Attention | null {
  const health = app.status?.health?.status
  const sync = app.status?.sync?.status
  const op = app.status?.operationState

  if (op?.phase === 'Running' || op?.phase === 'Terminating') {
    return {
      severity: 'syncing',
      tone: TONE.syncing,
      label: op.phase === 'Terminating' ? 'Terminating' : 'Syncing',
      detail: op.operation?.initiatedBy?.automated ? 'automated' : op.operation?.initiatedBy?.username,
      since: op.startedAt,
    }
  }

  if (op?.phase === 'Failed' || op?.phase === 'Error') {
    return {
      severity: 'failed',
      tone: TONE.failed,
      label: 'Sync failed',
      detail: firstClause(op.message),
      since: op.finishedAt ?? op.startedAt,
    }
  }

  if (health && health !== 'Healthy' && health !== 'Suspended') {
    return {
      severity: 'degraded',
      tone: TONE.degraded,
      label: health,
      detail: podTrouble(app) ?? firstClause(app.status?.health?.message),
      since: lastDeployedAt(app),
    }
  }

  if (sync === 'OutOfSync') {
    const deployedAt = lastDeployedAt(app)
    return {
      severity: 'outOfSync',
      tone: TONE.outOfSync,
      label: 'OutOfSync',
      // The API has no "drift started" timestamp, so this reports the fact we
      // do have: how long the running revision has been deployed.
      detail: deployedAt ? `deployed ${compactAge(deployedAt)} ago` : undefined,
      since: deployedAt,
    }
  }

  return null
}

export function needsAttention(app: Application): boolean {
  return classify(app) !== null
}

/** Severity, then most recent first. Spec §3.1.1. */
export function compareAttention(a: Application, b: Application): number {
  const ca = classify(a)
  const cb = classify(b)
  if (!ca || !cb) return 0

  const bySeverity = RANK[ca.severity] - RANK[cb.severity]
  if (bySeverity !== 0) return bySeverity

  const ta = ca.since ? new Date(ca.since).getTime() : 0
  const tb = cb.since ? new Date(cb.since).getTime() : 0
  return tb - ta
}

/** Trims a multi-sentence ArgoCD message down to something that fits one line. */
function firstClause(message?: string): string | undefined {
  if (!message) return undefined
  const clause = message.split(/[\n.]/)[0].trim()
  if (!clause) return undefined
  return clause.length > 72 ? `${clause.slice(0, 71)}…` : clause
}
