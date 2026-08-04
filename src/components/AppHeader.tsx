import { RefreshCw } from 'lucide-react'
import { absoluteTime, relativeTime, repoLabel, shortSha } from '@/lib/format'
import { compactAge } from '@/lib/units'
import type { Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import type { Application } from '@/api/types'

function lastDeploy(app: Application) {
  const history = app.status?.history
  if (!history?.length) return undefined
  return history.reduce((best, h) => ((h.id ?? 0) >= (best.id ?? 0) ? h : best), history[0])
}

function operationDuration(app: Application): string | undefined {
  const op = app.status?.operationState
  if (!op?.startedAt || !op.finishedAt) return undefined
  const ms = new Date(op.finishedAt).getTime() - new Date(op.startedAt).getTime()
  if (!Number.isFinite(ms) || ms < 0) return undefined
  return ms < 60_000 ? `${Math.round(ms / 1000)}s` : `${Math.round(ms / 60_000)}m`
}

function Dot({ className }: { className: string }) {
  return <span className={cn('size-1.5 shrink-0 rounded-full', className)} />
}

/** Labelled slot — only Deployed and Last operation earn one (spec §3.2.4). */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-[7px]">
      <span className="text-[10px] tracking-[0.1em] whitespace-nowrap text-ui-t4 uppercase">
        {label}
      </span>
      {children}
    </div>
  )
}

export function AppHeader({
  app,
  updatedAt,
  onRefresh,
  refreshing,
  theme,
  onThemeChange,
}: {
  app: Application
  updatedAt?: number
  onRefresh: () => void
  refreshing: boolean
  theme: Theme
  onThemeChange: (theme: Theme) => void
}) {
  const source = app.spec.source ?? app.spec.sources?.[0]
  const deploy = lastDeploy(app)
  const auto = app.spec.syncPolicy?.automated
  const health = app.status?.health?.status
  const sync = app.status?.sync?.status
  const op = app.status?.operationState
  const image = app.status?.summary?.images?.[0]
  const destination = app.spec.destination

  const healthDot =
    health === 'Healthy'
      ? 'bg-ui-ok'
      : health === 'Progressing'
        ? 'bg-ui-accent'
        : health === 'Suspended'
          ? 'bg-ui-t4'
          : 'bg-ui-warn'

  const meta = [
    [app.spec.project, repoLabel(source?.repoURL)].filter(Boolean).join(' / '),
    source?.path || source?.chart
      ? `${source.path ?? source.chart}${source.targetRevision ? `@${source.targetRevision}` : ''}`
      : undefined,
    auto ? `auto-sync${auto.selfHeal ? ' + self-heal' : ''}` : 'manual sync',
    destination
      ? `${destination.name ?? destination.server ?? '—'} — ns ${destination.namespace ?? '—'}`
      : undefined,
  ].filter(Boolean) as string[]

  return (
    <div className="sticky top-0 z-5 bg-ui-bg pt-4.5 pb-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-[26px] font-medium tracking-[-0.02em] text-ui-text">
          {app.metadata.name}
        </h1>

        <div className="flex items-center gap-[7px] text-[12px] text-ui-t4">
          <Dot className={healthDot} />
          <span className="text-ui-t3">{health ?? 'Unknown'}</span>
          <span className="text-ui-sep">·</span>
          <span>
            {sync ?? 'Unknown'}
            {deploy?.deployedAt ? ` ${compactAge(deploy.deployedAt)} ago` : ''}
            {auto ? ', automated' : ''}
          </span>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span className="text-[11px] whitespace-nowrap text-ui-t4-dim">
            {updatedAt ? `updated ${relativeTime(new Date(updatedAt).toISOString())}` : ''}
          </span>

          <div className="flex overflow-hidden rounded-md border border-ui-btn-border">
            {(['dark', 'light'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => onThemeChange(option)}
                aria-pressed={theme === option}
                className={cn(
                  'px-2.5 py-1 text-[11px] capitalize transition-colors',
                  option === 'light' && 'border-l border-ui-btn-border',
                  theme === option
                    ? 'bg-ui-accent-chip text-ui-accent'
                    : 'text-ui-t4 hover:text-ui-t3',
                )}
              >
                {option}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="flex items-center gap-1.5 rounded-md border border-ui-btn-border px-2.5 py-1 text-[12px] text-ui-t3 hover:bg-ui-hover disabled:opacity-45"
          >
            <RefreshCw className={cn('size-3', refreshing && 'animate-spin')} />
            Refresh
          </button>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11.5px] text-ui-t4">
        {meta.map((item, i) => (
          <span key={item} className="flex items-center gap-3.5">
            {i > 0 && <span className="text-ui-sep">·</span>}
            <span>{item}</span>
          </span>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-6.5 gap-y-2">
        <Fact label="Deployed">
          <span
            className="font-mono text-[14px] text-ui-t3"
            title={deploy?.revision ?? undefined}
          >
            {shortSha(deploy?.revision)}
          </span>
          <span className="text-[11.5px] text-ui-t4" title={absoluteTime(deploy?.deployedAt)}>
            {deploy?.deployedAt ? `${compactAge(deploy.deployedAt)} ago` : '—'}
            {image ? ` · ${image.split('/').pop()}` : ''}
          </span>
        </Fact>

        {op?.phase && (
          <Fact label="Last operation">
            <span
              className={cn(
                'text-[12.5px]',
                op.phase === 'Failed' || op.phase === 'Error' ? 'text-ui-bad-text' : 'text-ui-t3',
              )}
            >
              {op.phase}
            </span>
            <span className="text-[11.5px] text-ui-t4">
              {[
                op.operation?.initiatedBy?.automated
                  ? 'automated sync'
                  : op.operation?.initiatedBy?.username
                    ? `by ${op.operation.initiatedBy.username}`
                    : undefined,
                operationDuration(app),
              ]
                .filter(Boolean)
                .join(', ')}
            </span>
          </Fact>
        )}
      </div>
    </div>
  )
}
