import { RefreshCw } from 'lucide-react'
import { absoluteTime, commitUrl, parseImage, relativeTime, repoLabel, shortSha } from '@/lib/format'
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

/**
 * A revision, linked when we can resolve a URL for it. Falls back to plain text rather
 * than guessing, so a Helm chart version or an unrecognised image tag never renders as a
 * link that 404s.
 */
function Sha({
  href,
  title,
  children,
}: {
  href?: string
  title?: string
  children: React.ReactNode
}) {
  const base = 'font-mono text-[14px] text-ui-t3'
  if (!href) {
    return (
      <span className={base} title={title}>
        {children}
      </span>
    )
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      title={title}
      className={cn(base, 'underline-offset-2 hover:text-ui-accent-text hover:underline')}
    >
      {children}
    </a>
  )
}

/** Provenance pair on the meta line: T4 label, T3 value. */
function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="text-[10px] tracking-[0.08em] whitespace-nowrap text-ui-t4 uppercase">
        {label}
      </span>
      <span className="text-ui-t3">{children}</span>
    </span>
  )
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

  const chartRef = source?.path || source?.chart
  const sourcePath = chartRef
    ? `${chartRef}${source?.targetRevision ? `@${source.targetRevision}` : ''}`
    : undefined
  // Two unrelated commits. `deploy.revision` is a chart commit — ArgoCD's source is the
  // chart repo — while the service's own commit only ever appears as its image tag.
  const parsedImage = parseImage(image)
  const chartCommitHref = commitUrl(source?.repoURL, deploy?.revision)

  /**
   * The service commit is shown but deliberately not linked. ArgoCD knows only the chart
   * repo and an image reference, and an image name does not identify its repository: a
   * multi-module repo publishes several differently-named images, so `<name>-worker` can
   * come from a repo called something else entirely. Deriving a URL from the image name
   * produces links that look real and 404, which is worse than plain text. Only the chart
   * revision, which comes from `spec.source.repoURL`, is linkable.
   */
  const hasAppCommit = Boolean(parsedImage?.tag)
  const deployedSha = hasAppCommit ? parsedImage?.tag : shortSha(deploy?.revision)
  const deployedHref = hasAppCommit ? undefined : chartCommitHref
  const deployedTitle = hasAppCommit ? image : (deploy?.revision ?? undefined)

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

      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[11.5px]">
        <Meta label="Namespace">
          <span className="font-mono">{destination?.namespace ?? '—'}</span>
        </Meta>

        <Meta label="Source">
          <span>{repoLabel(source?.repoURL)}</span>
          {sourcePath && <span className="ml-1.5 font-mono text-ui-t3-dim">{sourcePath}</span>}
        </Meta>

        <Meta label="Project">{app.spec.project ?? '—'}</Meta>

        {/* Unlabelled and dimmer: true but rarely what you came to read. */}
        <span className="flex items-center gap-2 text-ui-t4">
          <span>{destination?.name ?? destination?.server ?? '—'}</span>
          <span className="text-ui-sep">·</span>
          <span>{auto ? `auto-sync${auto.selfHeal ? ' + self-heal' : ''}` : 'manual sync'}</span>
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-6.5 gap-y-2">
        {/* Two different commits, so two slots: the service build a developer is looking
            for, and the chart revision ArgoCD actually reconciles. Each links to its own
            repo — conflating them is what made the old single slot misleading. */}
        <Fact label="Deployed">
          <Sha href={deployedHref} title={deployedTitle}>
            {deployedSha}
          </Sha>
          <span className="text-[11.5px] text-ui-t4" title={absoluteTime(deploy?.deployedAt)}>
            {parsedImage?.name ? `${parsedImage.name} · ` : ''}
            {deploy?.deployedAt ? `${compactAge(deploy.deployedAt)} ago` : '—'}
          </span>
        </Fact>

        {hasAppCommit && (
          <Fact label="Chart">
            <Sha
              href={chartCommitHref}
              title={
                deploy?.revision
                  ? `${deploy.revision} — chart commit in ${repoLabel(source?.repoURL)}`
                  : undefined
              }
            >
              {shortSha(deploy?.revision)}
            </Sha>
          </Fact>
        )}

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
