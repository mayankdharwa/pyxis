import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ChevronsUpDown, Copy, RotateCw, ScrollText } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  cellMeasure,
  columnsFor,
  gridTemplate,
  rawInfo,
  sortValue,
  type ColumnSpec,
} from '@/lib/columns'
import { groupByKind, type KindGroup } from '@/lib/resources'
import { compactAge, restartTier, sharedPrefix } from '@/lib/units'
import { absoluteTime, pluralize } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { ResourceNode, ResourceTree } from '@/api/types'

const HEALTH_DOT: Record<string, string> = {
  Healthy: 'bg-ui-ok',
  Progressing: 'bg-ui-accent',
  Degraded: 'bg-ui-bad',
  Missing: 'bg-ui-warn',
  Suspended: 'bg-ui-t4',
  Unknown: 'bg-ui-t4-dim',
}

function isUnhealthy(node: ResourceNode): boolean {
  const status = node.health?.status
  return Boolean(status && status !== 'Healthy' && status !== 'Suspended')
}

export function ResourcePanel({
  tree,
  loading,
  error,
  stale,
  onRetry,
  onSelectPod,
  onOpenYaml,
}: {
  tree: ResourceTree | undefined
  loading: boolean
  error?: Error
  stale: boolean
  onRetry: () => void
  onSelectPod: (node: ResourceNode) => void
  onOpenYaml: (node: ResourceNode) => void
}) {
  const groups = useMemo(() => groupByKind(tree?.nodes ?? []), [tree])
  const [activeKind, setActiveKind] = useState<string>()

  useEffect(() => {
    if (groups.length === 0) return
    if (!activeKind || !groups.some((g) => g.kind === activeKind)) setActiveKind(groups[0].kind)
  }, [groups, activeKind])

  const active = groups.find((g) => g.kind === activeKind) ?? groups[0]

  return (
    <div className="mt-4.5 overflow-hidden rounded-lg border border-ui-hairline bg-ui-panel">
      <div className="scroll-themed overflow-x-auto">
        <div className="min-w-[1140px]">
          <TabStrip groups={groups} active={active?.kind} onSelect={setActiveKind} />
          {error ? (
            <ErrorState message={error.message} onRetry={onRetry} />
          ) : loading && !tree ? (
            <LoadingRows />
          ) : !active ? (
            <EmptyState label="No live resources reported for this application." />
          ) : (
            <KindTable
              // Remount per kind so filter/sort/visibility reset without an effect.
              key={active.kind}
              group={active}
              stale={stale}
              onSelectPod={onSelectPod}
              onOpenYaml={onOpenYaml}
            />
          )}
        </div>
      </div>
    </div>
  )
}

function TabStrip({
  groups,
  active,
  onSelect,
}: {
  groups: KindGroup[]
  active?: string
  onSelect: (kind: string) => void
}) {
  if (groups.length === 0) {
    return <div className="h-[42px] border-b border-ui-hairline" />
  }

  return (
    <div className="flex items-center gap-0.5 border-b border-ui-hairline px-3.5 pt-2.5">
      {groups.map((group) => {
        const troubled = group.nodes.filter(isUnhealthy).length
        const isActive = group.kind === active
        return (
          <button
            key={group.kind}
            type="button"
            onClick={() => onSelect(group.kind)}
            aria-current={isActive}
            className={cn(
              'flex items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] transition-colors',
              isActive
                ? 'border-b-ui-accent font-medium text-ui-text'
                : 'border-b-transparent text-ui-t3-dim hover:text-ui-text',
            )}
          >
            {group.label}
            {/* An amber count is how the operator picks which tab to open (§3.4). */}
            {troubled > 0 ? (
              <span
                className="flex items-center gap-1 text-[11px] text-ui-warn"
                title={`${troubled} not healthy`}
              >
                <span className="size-1 rounded-full bg-ui-warn" />
                {group.nodes.length}
              </span>
            ) : (
              <span className={cn('text-[11px]', isActive ? 'text-ui-t3-dim' : 'text-ui-t4-dim')}>
                {group.nodes.length}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

interface Sort {
  id: string
  desc: boolean
}

function KindTable({
  group,
  stale,
  onSelectPod,
  onOpenYaml,
}: {
  group: KindGroup
  stale: boolean
  onSelectPod: (node: ResourceNode) => void
  onOpenYaml: (node: ResourceNode) => void
}) {
  const specs = useMemo(() => columnsFor(group.kind, group.nodes), [group.kind, group.nodes])
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<Sort | null>(null)
  const [hidden, setHidden] = useState<Set<string>>(new Set())

  const visibleSpecs = specs.filter((spec) => !hidden.has(spec.id))
  const template = gridTemplate(visibleSpecs)

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const matched = q
      ? group.nodes.filter(
          (node) =>
            node.name?.toLowerCase().includes(q) ||
            node.info?.some((pair) => pair.value?.toLowerCase().includes(q)),
        )
      : group.nodes

    if (!sort) return matched
    const spec = specs.find((s) => s.id === sort.id)
    if (!spec) return matched

    return [...matched].sort((a, b) => {
      const av = sortValue(a, spec)
      const bv = sortValue(b, spec)
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv))
      return sort.desc ? -cmp : cmp
    })
  }, [group.nodes, filter, sort, specs])

  // asc → desc → unsorted
  const toggleSort = (id: string) =>
    setSort((prev) => (prev?.id !== id ? { id, desc: false } : prev.desc ? null : { id, desc: true }))

  const toggleColumn = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const prefix = useMemo(() => sharedPrefix(rows.map((r) => r.name ?? '')), [rows])
  const healthy = group.nodes.filter((n) => !isUnhealthy(n)).length

  return (
    <>
      <div className="flex items-center justify-end gap-2 px-3.5 py-2">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={`Filter ${group.label.toLowerCase()}`}
          className="h-7 w-[150px] rounded-md border border-ui-input-border bg-ui-input-bg px-2 text-[12px] text-ui-text placeholder:text-ui-t4-dim focus-visible:border-ui-accent"
        />
        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-1.5 rounded-md border border-ui-btn-border px-2.5 py-1 text-[11.5px] text-ui-t3-dim hover:bg-ui-hover">
            <ChevronsUpDown className="size-3" />
            Columns
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {specs
              .filter((spec) => spec.kind !== 'name')
              .map((spec) => (
                <DropdownMenuItem
                  key={spec.id}
                  onSelect={(event) => {
                    // Keep the menu open so several columns can be toggled at once.
                    event.preventDefault()
                    toggleColumn(spec.id)
                  }}
                  className="gap-2 text-[12.5px]"
                >
                  <Check className={cn('size-3', hidden.has(spec.id) && 'opacity-0')} />
                  {spec.header}
                </DropdownMenuItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div
        className="sticky top-0 z-1 grid border-y border-ui-hairline bg-ui-panel-head px-3.5 py-2.5 text-[10px] tracking-[0.09em] text-ui-t4 uppercase"
        style={{ gridTemplateColumns: template }}
      >
        {visibleSpecs.map((spec) => (
          <button
            key={spec.id}
            type="button"
            onClick={() => toggleSort(spec.id)}
            aria-sort={
              sort?.id === spec.id ? (sort.desc ? 'descending' : 'ascending') : undefined
            }
            className={cn(
              'flex items-center gap-1 uppercase hover:text-ui-t3',
              spec.numeric ? 'justify-end' : 'justify-start',
            )}
          >
            {spec.header}
            {sort?.id === spec.id &&
              (sort.desc ? <ArrowDown className="size-2.5" /> : <ArrowUp className="size-2.5" />)}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState
          label={
            filter
              ? `No ${group.label.toLowerCase()} match “${filter}”`
              : `No ${group.label.toLowerCase()} for this application`
          }
        />
      ) : (
        rows.map((node) => (
          <ResourceRow
            key={node.uid ?? `${node.namespace}/${node.name}`}
            node={node}
            specs={visibleSpecs}
            template={template}
            prefix={prefix}
            onOpenYaml={onOpenYaml}
            onOpenLogs={group.kind === 'Pod' ? onSelectPod : undefined}
          />
        ))
      )}

      <div className="flex items-center gap-2.5 px-3.5 py-2.5 text-[11.5px] text-ui-t4-dim">
        <span>
          {pluralize(group.nodes.length, group.kind.toLowerCase())} · {healthy} healthy
        </span>
        <span className="text-ui-sep">·</span>
        <span className={stale ? 'text-ui-warn-text' : undefined}>
          {stale ? 'stale — last refresh failed, retrying' : 'live, updating every 10s'}
        </span>
      </div>
    </>
  )
}

function ResourceRow({
  node,
  specs,
  template,
  prefix,
  onOpenYaml,
  onOpenLogs,
}: {
  node: ResourceNode
  specs: ColumnSpec[]
  template: string
  prefix: string
  onOpenYaml: (node: ResourceNode) => void
  /** Only pods have logs; absent for every other kind. */
  onOpenLogs?: (node: ResourceNode) => void
}) {
  const [copied, setCopied] = useState(false)

  const copy = (event: React.MouseEvent) => {
    event.stopPropagation()
    void navigator.clipboard.writeText(node.name ?? '').then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    })
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpenYaml(node)}
      onKeyDown={(event) => {
        // Only when the row itself has focus. Enter on a nested button (Logs, copy)
        // still bubbles its keydown here, which would open the modal on top.
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpenYaml(node)
        }
      }}
      className="group grid cursor-pointer items-center border-b border-ui-row-rule px-3.5 py-2.5 tabular-nums hover:bg-ui-hover-soft"
      style={{ gridTemplateColumns: template }}
    >
      {specs.map((spec) => {
        if (spec.kind === 'name') {
          const name = node.name ?? ''
          const dimmed = prefix && name.startsWith(prefix)
          return (
            <div key={spec.id} className="min-w-0 pr-3.5">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-mono text-[12.5px]" title={name}>
                  {dimmed && <span className="text-ui-mono-prefix">{prefix}</span>}
                  <span className="text-ui-name">{dimmed ? name.slice(prefix.length) : name}</span>
                </span>
                <button
                  type="button"
                  onClick={copy}
                  aria-label={`Copy ${name}`}
                  className="shrink-0 text-ui-t4 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                >
                  {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                </button>
                {onOpenLogs && (
                  // Always visible, unlike the copy button: the row itself opens YAML,
                  // so logs need a discoverable affordance of their own.
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      onOpenLogs(node)
                    }}
                    className="flex shrink-0 items-center gap-1 rounded border border-ui-btn-border px-1.5 py-px text-[10px] text-ui-t4 hover:bg-ui-hover hover:text-ui-t3"
                  >
                    <ScrollText className="size-2.5" />
                    Logs
                  </button>
                )}
              </div>
              {node.images?.length ? (
                <div
                  className="mt-0.5 truncate text-[11px] text-ui-t4-dim"
                  title={node.images.join(', ')}
                >
                  {node.images.map((image) => image.split('/').pop()).join(', ')}
                </div>
              ) : null}
            </div>
          )
        }

        if (spec.kind === 'health') {
          const status = node.health?.status
          return (
            <div
              key={spec.id}
              className="flex items-center gap-1.5 text-[12.5px] text-ui-t3-dim"
              title={node.health?.message}
            >
              {status ? (
                <>
                  <span
                    className={cn('size-[5px] rounded-full', HEALTH_DOT[status] ?? 'bg-ui-t4-dim')}
                  />
                  {status}
                </>
              ) : (
                <span className="text-ui-t4-dim">—</span>
              )}
            </div>
          )
        }

        if (spec.kind === 'age') {
          return (
            <div
              key={spec.id}
              className="text-right text-[12px] text-ui-t4"
              title={absoluteTime(node.createdAt)}
            >
              {compactAge(node.createdAt)}
            </div>
          )
        }

        if (spec.kind === 'restarts') {
          const raw = rawInfo(node, spec.info)
          const count = Number(raw ?? 0)
          const tier = restartTier(Number.isFinite(count) ? count : 0)
          return (
            <div
              key={spec.id}
              className={cn(
                'text-right text-[12.5px]',
                tier === 'warn'
                  ? 'text-ui-warn'
                  : tier === 'state'
                    ? 'text-ui-t3-dim'
                    : 'text-ui-t4-dim',
              )}
            >
              {raw ?? '0'}
            </div>
          )
        }

        const measure = cellMeasure(node, spec)
        return (
          <div
            key={spec.id}
            title={measure?.raw}
            className={cn(
              'truncate text-[12.5px] text-ui-t3-dim',
              spec.numeric && 'text-right',
              spec.mono && 'font-mono text-[11.5px] text-ui-t4',
              !spec.numeric && !spec.mono && 'pr-3.5',
            )}
          >
            {measure ? (
              <>
                {measure.value}
                {measure.unit && (
                  <span className="ml-1 text-[11px] text-ui-t4-dim">{measure.unit}</span>
                )}
              </>
            ) : (
              <span className="text-ui-t4-dim">—</span>
            )}
          </div>
        )
      })}
    </div>
  )
}

function LoadingRows() {
  return (
    <div className="flex flex-col">
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-ui-row-rule px-3.5 py-3.5">
          <div className="h-3 w-[280px] animate-pulse rounded bg-ui-hover" />
          <div className="h-3 w-20 animate-pulse rounded bg-ui-hover" />
          <div className="h-3 flex-1 animate-pulse rounded bg-ui-hover" />
        </div>
      ))}
    </div>
  )
}

function EmptyState({ label }: { label: string }) {
  return <div className="px-3.5 py-12 text-center text-[12.5px] text-ui-t4">{label}</div>
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-3.5 py-12 text-center">
      <p className="max-w-lg text-[12.5px] text-ui-warn-text">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="flex items-center gap-1.5 rounded-md border border-ui-btn-border px-2.5 py-1 text-[12px] text-ui-t3 hover:bg-ui-hover"
      >
        <RotateCw className="size-3" />
        Retry
      </button>
    </div>
  )
}
