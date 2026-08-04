import { ExternalLink, GitCommitHorizontal, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { HealthPill, PhasePill, SyncPill } from '@/components/StatusPill'
import { useRevisionMetadata } from '@/api/queries'
import { absoluteTime, commitUrl, relativeTime, repoLabel, shortSha } from '@/lib/format'
import type { Application, RevisionHistory } from '@/api/types'

/** Most recent successful deploy. `history` is append-ordered, but `id` is authoritative. */
function lastDeploy(app: Application): RevisionHistory | undefined {
  const history = app.status?.history
  if (!history?.length) return undefined
  return history.reduce((best, h) => ((h.id ?? 0) >= (best.id ?? 0) ? h : best), history[0])
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </span>
      <div className="text-sm">{children}</div>
    </div>
  )
}

function Commit({
  app,
  revision,
  repoURL,
}: {
  app: string
  revision?: string
  repoURL?: string
}) {
  const { data } = useRevisionMetadata(app, revision)
  const href = commitUrl(repoURL, revision)

  if (!revision) return <span className="text-muted-foreground">—</span>

  return (
    <div className="flex flex-col gap-0.5">
      <span className="flex items-center gap-1.5">
        <GitCommitHorizontal className="size-4 shrink-0 text-muted-foreground" />
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-sm hover:underline"
          >
            {shortSha(revision)}
          </a>
        ) : (
          <span className="font-mono text-sm">{shortSha(revision)}</span>
        )}
      </span>
      {data?.message && (
        <span className="line-clamp-1 text-xs text-muted-foreground" title={data.message}>
          {data.message.split('\n')[0]}
          {data.author ? ` — ${data.author.replace(/\s*<.*>$/, '')}` : ''}
        </span>
      )}
    </div>
  )
}

export function AppSummary({
  app,
  onRefresh,
  refreshing,
}: {
  app: Application
  onRefresh: () => void
  refreshing: boolean
}) {
  const name = app.metadata.name
  const source = app.spec.source ?? app.spec.sources?.[0]
  const deploy = lastDeploy(app)
  const targetRevision = app.status?.sync?.revision
  const deployedRevision = deploy?.revision ?? app.status?.operationState?.syncResult?.revision
  const drifted = Boolean(
    targetRevision && deployedRevision && targetRevision !== deployedRevision,
  )
  const externalUrls = app.status?.summary?.externalURLs ?? []
  const auto = app.spec.syncPolicy?.automated

  return (
    <Card className="shrink-0">
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-1 text-lg font-semibold tracking-tight">{name}</h1>
          <HealthPill status={app.status?.health?.status} message={app.status?.health?.message} />
          <SyncPill status={app.status?.sync?.status} />
          <PhasePill
            phase={app.status?.operationState?.phase}
            message={app.status?.operationState?.message}
          />
          {auto && (
            <span className="text-xs text-muted-foreground">
              auto-sync{auto.selfHeal ? ' + self-heal' : ''}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={refreshing}
            className="ml-auto"
          >
            <RefreshCw className={refreshing ? 'animate-spin' : undefined} />
            Refresh
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={drifted ? 'Latest commit (not deployed)' : 'Latest commit'}>
            <Commit app={name} revision={targetRevision} repoURL={source?.repoURL} />
          </Field>

          <Field label="Deployed commit">
            <Commit app={name} revision={deployedRevision} repoURL={source?.repoURL} />
          </Field>

          <Field label="Last deployment">
            {deploy?.deployedAt ? (
              <div className="flex flex-col gap-0.5">
                <span title={absoluteTime(deploy.deployedAt)}>
                  {relativeTime(deploy.deployedAt)}
                </span>
                <span className="text-xs text-muted-foreground">
                  {deploy.initiatedBy?.username ??
                    (deploy.initiatedBy?.automated ? 'automated' : '—')}
                </span>
              </div>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </Field>

          <Field label="Destination">
            <div className="flex flex-col gap-0.5">
              <span className="truncate">
                {app.spec.destination?.name ?? app.spec.destination?.server ?? '—'}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {app.spec.destination?.namespace ?? '—'}
              </span>
            </div>
          </Field>

          <Field label="Source">
            <div className="flex flex-col gap-0.5">
              <span className="truncate" title={source?.repoURL}>
                {repoLabel(source?.repoURL)}
              </span>
              <span className="truncate font-mono text-xs text-muted-foreground">
                {source?.path ?? source?.chart ?? '.'}
                {source?.targetRevision ? `@${source.targetRevision}` : ''}
              </span>
            </div>
          </Field>

          <Field label="Project">{app.spec.project ?? '—'}</Field>

          {externalUrls.length > 0 && (
            <Field label="Links">
              <div className="flex flex-col gap-0.5">
                {externalUrls.slice(0, 3).map((url) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 truncate text-sm hover:underline"
                  >
                    <ExternalLink className="size-3 shrink-0" />
                    {url.replace(/^https?:\/\//, '')}
                  </a>
                ))}
              </div>
            </Field>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

export function AppSummarySkeleton() {
  return (
    <Card className="shrink-0">
      <CardContent className="flex flex-col gap-4">
        <Skeleton className="h-6 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
