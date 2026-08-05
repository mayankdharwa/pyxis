import { ExternalLink } from 'lucide-react'
import { classify, type Severity } from '@/lib/attention'
import { lastDeploy } from '@/lib/deploy'
import { commitUrl, compareUrl, pathHistoryUrl, shortSha } from '@/lib/format'
import { compactAge } from '@/lib/units'
import { cn } from '@/lib/utils'
import type { Application } from '@/api/types'

const PANEL: Record<Severity, string> = {
  outOfSync:
    'border-ui-warn-border bg-[linear-gradient(to_right,var(--ui-warn-wash),var(--ui-warn-wash-2))]',
  degraded:
    'border-ui-warn-border bg-[linear-gradient(to_right,var(--ui-warn-wash),var(--ui-warn-wash-2))]',
  failed:
    'border-ui-bad-border bg-[linear-gradient(to_right,var(--ui-bad-wash),transparent)]',
  syncing:
    'border-ui-accent-edge bg-[linear-gradient(to_right,var(--ui-accent-wash),transparent)]',
}

const DOT: Record<Severity, string> = {
  outOfSync: 'bg-ui-warn',
  degraded: 'bg-ui-warn',
  failed: 'bg-ui-bad',
  syncing: 'bg-ui-accent animate-pulse',
}

const TITLE: Record<Severity, string> = {
  outOfSync: 'text-ui-warn-title',
  degraded: 'text-ui-warn-title',
  failed: 'text-ui-bad-title',
  syncing: 'text-ui-accent-text',
}

const BODY: Record<Severity, string> = {
  outOfSync: 'text-ui-warn-body',
  degraded: 'text-ui-warn-body',
  failed: 'text-ui-bad-text',
  syncing: 'text-ui-t3-dim',
}

const MONO: Record<Severity, string> = {
  outOfSync: 'text-ui-warn-mono',
  degraded: 'text-ui-warn-mono',
  failed: 'text-ui-bad-text',
  syncing: 'text-ui-accent-text',
}

const ACTION: Record<Severity, string> = {
  outOfSync: 'border-ui-warn-border text-ui-warn-text',
  degraded: 'border-ui-warn-border text-ui-warn-text',
  failed: 'border-ui-bad-border text-ui-bad-text',
  syncing: 'border-ui-accent-edge text-ui-accent-text',
}

function lastDeployedRevision(app: Application): string | undefined {
  return lastDeploy(app)?.revision ?? app.status?.operationState?.syncResult?.revision
}

/**
 * The one T1 region. Renders a single variant, or nothing at all when the app is
 * healthy and synced — there is deliberately no "all good" state (spec §3.3).
 *
 * The variant comes from `classify`, the same function the sidebar uses, so the reason
 * shown beside an app in the list and the banner above it cannot disagree.
 *
 * Note what that means for drift: it is `sync.status`, never a SHA comparison.
 * `sync.revision` is the resolved SHA of targetRevision — repository HEAD — so in a
 * shared chart repo every application's revision moves whenever any one of them is
 * deployed, and comparing SHAs would report drift on all of them. ArgoCD diffs the
 * manifests rendered from this app's own path, and `sync.status` is that verdict.
 */
export function AttentionBanner({ app }: { app: Application }) {
  const state = classify(app)
  if (!state) return null

  const severity = state.severity
  const source = app.spec.source ?? app.spec.sources?.[0]
  const latest = app.status?.sync?.revision
  const deployed = lastDeployedRevision(app)
  const op = app.status?.operationState

  // Separates "newer manifests exist" from "someone changed the live cluster" — both
  // are OutOfSync, but they read very differently to whoever is on call.
  const revisionsDiffer = Boolean(latest && deployed && latest !== deployed)

  const target = source?.targetRevision
  // Path-scoped history beats a repo-wide compare here for the same reason: it lists
  // only the commits that touch this application's chart.
  const diffHref =
    pathHistoryUrl(source?.repoURL, target, source?.path) ??
    compareUrl(source?.repoURL, deployed, latest) ??
    commitUrl(source?.repoURL, latest)

  let headline: string
  let detail: React.ReactNode

  if (severity === 'outOfSync') {
    // No commit count and no author: ArgoCD reports the two SHAs but never the distance
    // between them, and in a shared repo HEAD's author usually changed a different app.
    headline = revisionsDiffer
      ? `Out of sync — this chart has undeployed changes${target ? ` on ${target}` : ''}`
      : 'Out of sync — live resources differ from the deployed chart'
    detail = revisionsDiffer ? (
      <>
        <span className={cn('font-mono', MONO.outOfSync)} title={deployed}>
          {shortSha(deployed)}
        </span>
        <span>→</span>
        <span
          className={cn('font-mono', MONO.outOfSync)}
          title={`${latest} — repository HEAD for ${target ?? 'this branch'}, shared by every app in the repo`}
        >
          {shortSha(latest)}
        </span>
      </>
    ) : (
      <>
        <span className={cn('font-mono', MONO.outOfSync)} title={deployed}>
          {shortSha(deployed)}
        </span>
        <span>is deployed; the cluster no longer matches it</span>
      </>
    )
  } else if (severity === 'failed') {
    headline = 'Last sync failed'
    detail = <span className="line-clamp-2">{op?.message ?? 'No message reported.'}</span>
  } else if (severity === 'degraded') {
    headline = `${state.label} — ${state.detail ?? 'see resources below'}`
    detail = (
      <span className="line-clamp-2">
        {app.status?.health?.message ?? 'ArgoCD reported no detail for this state.'}
      </span>
    )
  } else {
    headline = 'Sync in progress'
    detail = (
      <>
        <span className={cn('font-mono', MONO.syncing)}>
          {shortSha(op?.operation?.sync?.revision ?? latest)}
        </span>
        <span className="text-ui-sep">·</span>
        <span>
          {op?.operation?.initiatedBy?.automated
            ? 'automated'
            : (op?.operation?.initiatedBy?.username ?? 'in flight')}
          {op?.startedAt ? `, started ${compactAge(op.startedAt)} ago` : ''}
        </span>
      </>
    )
  }

  return (
    <div
      className={cn(
        'grid grid-cols-[1fr_auto] items-center gap-5 rounded-md border px-4 py-3.5',
        PANEL[severity],
      )}
    >
      <div className="flex items-start gap-2.5">
        <span className={cn('mt-1.5 size-[7px] shrink-0 rounded-full', DOT[severity])} />
        <div className="min-w-0">
          <div className={cn('text-[14.5px] font-medium', TITLE[severity])}>{headline}</div>
          <div
            className={cn('mt-1 flex flex-wrap items-center gap-2 text-[12px]', BODY[severity])}
          >
            {detail}
          </div>
        </div>
      </div>

      {severity === 'outOfSync' && diffHref && (
        <a
          href={diffHref}
          target="_blank"
          rel="noreferrer"
          className={cn(
            'flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12px] whitespace-nowrap hover:bg-ui-hover',
            ACTION[severity],
          )}
        >
          <ExternalLink className="size-3" />
          {/* Names what the link actually opens: this chart's commits, not a repo diff. */}
          {source?.path ? 'Chart history' : 'View diff'}
        </a>
      )}
    </div>
  )
}
