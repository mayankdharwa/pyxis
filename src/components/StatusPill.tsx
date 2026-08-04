import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { HealthStatus, OperationPhase, SyncStatus } from '@/api/types'

export type Tone = 'ok' | 'warn' | 'bad' | 'busy' | 'idle' | 'muted'

// The Nova theme is intentionally grayscale, so status hues are specified here
// rather than pulled from theme tokens.
const TONE_CLASS: Record<Tone, string> = {
  ok: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  warn: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  bad: 'border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400',
  busy: 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-400',
  idle: 'border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-400',
  muted: 'border-border bg-muted text-muted-foreground',
}

/** Text-only tone, for a bare StatusDot outside a pill (it paints with bg-current). */
export const TONE_TEXT: Record<Tone, string> = {
  ok: 'text-emerald-600 dark:text-emerald-400',
  warn: 'text-amber-600 dark:text-amber-400',
  bad: 'text-red-600 dark:text-red-400',
  busy: 'text-sky-600 dark:text-sky-400',
  idle: 'text-violet-600 dark:text-violet-400',
  muted: 'text-muted-foreground',
}

const HEALTH_TONE: Record<HealthStatus, Tone> = {
  Healthy: 'ok',
  Progressing: 'busy',
  Degraded: 'bad',
  Suspended: 'idle',
  Missing: 'warn',
  Unknown: 'muted',
}

const SYNC_TONE: Record<SyncStatus, Tone> = {
  Synced: 'ok',
  OutOfSync: 'warn',
  Unknown: 'muted',
}

const PHASE_TONE: Record<OperationPhase, Tone> = {
  Succeeded: 'ok',
  Running: 'busy',
  Failed: 'bad',
  Error: 'bad',
  Terminating: 'idle',
}

export function toneForHealth(status?: string): Tone {
  return HEALTH_TONE[status as HealthStatus] ?? 'muted'
}

export function StatusDot({ tone, className }: { tone: Tone; className?: string }) {
  return (
    <span
      className={cn(
        'size-1.5 shrink-0 rounded-full bg-current',
        tone === 'busy' && 'animate-pulse',
        className,
      )}
      aria-hidden
    />
  )
}

export function Pill({
  tone,
  children,
  title,
  className,
}: {
  tone: Tone
  children: React.ReactNode
  title?: string
  className?: string
}) {
  return (
    <Badge variant="outline" title={title} className={cn(TONE_CLASS[tone], className)}>
      <StatusDot tone={tone} />
      {children}
    </Badge>
  )
}

export function HealthPill({ status, message }: { status?: string; message?: string }) {
  if (!status) return <span className="text-muted-foreground">—</span>
  return (
    <Pill tone={toneForHealth(status)} title={message}>
      {status}
    </Pill>
  )
}

export function SyncPill({ status }: { status?: string }) {
  if (!status) return <span className="text-muted-foreground">—</span>
  return <Pill tone={SYNC_TONE[status as SyncStatus] ?? 'muted'}>{status}</Pill>
}

export function PhasePill({ phase, message }: { phase?: string; message?: string }) {
  if (!phase) return null
  return (
    <Pill tone={PHASE_TONE[phase as OperationPhase] ?? 'muted'} title={message}>
      {phase}
    </Pill>
  )
}
