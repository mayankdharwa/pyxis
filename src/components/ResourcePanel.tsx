import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronsUpDown,
  Copy,
  RotateCw,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  cellMeasure,
  columnsFor,
  gridTemplate,
  rawInfo,
  sortValue,
  type ColumnSpec,
} from '@/lib/columns'
import { HEALTH_DOT, isUnhealthy } from '@/lib/health'
import { dialogOpen, isTyping } from '@/lib/keys'
import {
  apiPodUids,
  groupByKind,
  indexByUid,
  kindSlug,
  podWorkload,
  type KindGroup,
  type PodWorkload,
} from '@/lib/resources'
import { compactAge, restartTier, sharedPrefix } from '@/lib/units'
import { absoluteTime, pluralize } from '@/lib/format'
import { useCopy } from '@/lib/clipboard'
import { cn, toggleInSet } from '@/lib/utils'
import type { ResourceNode, ResourceTree } from '@/api/types'

export function ResourcePanel({
  tree,
  loading,
  error,
  stale,
  kind,
  onKindChange,
  onRetry,
  onInspect,
}: {
  tree: ResourceTree | undefined
  loading: boolean
  error?: Error
  stale: boolean
  /** Kind slug from the path; absent means "whichever tab sorts first". */
  kind?: string
  onKindChange: (kind: string) => void
  onRetry: () => void
  onInspect: (node: ResourceNode) => void
}) {
  const groups = useMemo(() => groupByKind(tree?.nodes ?? []), [tree])

  // Falling back rather than redirecting keeps /apps/<name> a valid URL in its own right,
  // and covers a slug for a kind this app does not have.
  const active = groups.find((g) => kindSlug(g.kind) === kind?.toLowerCase()) ?? groups[0]

  return (
    <div className="mt-4.5 overflow-hidden rounded-lg border border-ui-hairline bg-ui-panel">
      {/* Outside the scroller: inside it the strip inherited the table's 1140px floor and
          ran off the panel instead of collapsing into its own overflow menu. */}
      <TabStrip groups={groups} active={active?.kind} onSelect={onKindChange} />
      <div className="scroll-themed overflow-x-auto">
        <div className="min-w-[1140px]">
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
              allNodes={tree?.nodes ?? []}
              stale={stale}
              onInspect={onInspect}
            />
          )}
        </div>
      </div>
    </div>
  )
}

/** `gap-0.5`, in px — the fit maths has to add the gaps back by hand. */
const TAB_GAP = 2

/**
 * The Columns button's treatment, since this is a control rather than a tab. Shared with
 * the measured twin, so any width it carries is one the fit accounts for.
 */
const OVERFLOW_TRIGGER_CLASS =
  'ml-auto flex min-w-[124px] shrink-0 items-center justify-between rounded-md border border-ui-btn-border px-3 py-1 text-[11.5px] text-ui-t3-dim hover:bg-ui-hover'

/**
 * Tabs that fit, then an overflow menu for the rest. Widths are measured rather than
 * counted: kind labels range from `Pods` to `MutatingWebhookConfigurations`, so any fixed
 * number of tabs is either short of the space available or still past the panel edge.
 *
 * The trigger is pinned right and never moves from there. Everything that could otherwise
 * shift it is paid for before it renders: tabs are measured in their wider selected state,
 * and the slot holds room for whichever kind the menu promotes.
 */
function TabStrip({
  groups,
  active,
  onSelect,
}: {
  groups: KindGroup[]
  active?: string
  onSelect: (kind: string) => void
}) {
  const stripRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ lead: groups.length, reserve: 0 })

  useLayoutEffect(() => {
    const strip = stripRef.current
    const row = measureRef.current
    if (!strip || !row) return

    const measure = () => {
      const widths = [...row.children].map((child) => child.getBoundingClientRect().width)
      const trigger = widths.pop() ?? 0
      const available = strip.clientWidth
      const span = (list: number[]) => list.reduce((sum, w) => sum + w + TAB_GAP, -TAB_GAP)

      if (span(widths) <= available) {
        setFit({ lead: widths.length, reserve: 0 })
        return
      }

      const fitting = (room: number) => {
        let count = 0
        while (count < widths.length && span(widths.slice(0, count + 1)) <= room) count++
        return count
      }

      // The slot has to hold whichever kind the menu selects, so it is sized to the widest
      // of them. Reserving that space pushes more kinds into the menu, which can widen the
      // slot again — the reserve only ever grows, so the passes settle.
      const room = available - trigger - TAB_GAP
      let lead = fitting(room)
      let reserve = 0
      for (let pass = 0; pass < widths.length; pass++) {
        const widest = Math.max(0, ...widths.slice(lead))
        if (widest === reserve) break
        reserve = widest
        lead = fitting(room - reserve - TAB_GAP)
      }
      setFit({ lead, reserve })
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(strip)
    // The twin's width is content-driven, so observing it re-fits when the labels change
    // width under us — which is what a late webfont swap does, resizing nothing else.
    observer.observe(row)
    return () => observer.disconnect()
  }, [groups])

  if (groups.length === 0) {
    return <div className="h-[42px] border-b border-ui-hairline" />
  }

  const overflow = groups.slice(fit.lead)
  const promoted = overflow.find((g) => g.kind === active)

  return (
    <div className="relative border-b border-ui-hairline px-3.5 pt-2.5">
      {/* No overflow-hidden: the fit already keeps the row inside the strip, and clipping
          here cropped the global focus ring to two stray vertical bars — the tabs fill the
          row's full height, so a ring drawn 2px outside them has nowhere to go. */}
      <div ref={stripRef} className="flex items-center gap-0.5">
        {groups.slice(0, fit.lead).map((group) => (
          <Tab
            key={group.kind}
            group={group}
            active={group.kind === active}
            onSelect={onSelect}
          />
        ))}

        {overflow.length > 0 && (
          <>
            {/* Space claimed before the tabs are fitted, so what the selected kind needs is
                never space the right-pinned trigger has to give back. It has to sit out here
                somewhere: left in the menu it would leave nothing underlined above the
                table it fills. */}
            <div className="shrink-0" style={{ width: fit.reserve }}>
              {promoted && <Tab group={promoted} active onSelect={onSelect} />}
            </div>

            <DropdownMenu>
              {/* Label kept constant: a count here would change the trigger's width, which
                  is an input to the fit that decides the count. */}
              <DropdownMenuTrigger
                className={OVERFLOW_TRIGGER_CLASS}
                aria-label="More resource kinds"
              >
                More
                <ChevronDown className="size-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                // Radix hands focus back to the trigger on close, which Chrome then treats
                // as keyboard focus and rings — after a click on a menu item, which reads
                // as the tab strip having sprouted a border.
                onCloseAutoFocus={(event) => event.preventDefault()}
                // w-auto undoes the shared content's trigger-width sizing, which clipped
                // every label longer than the word "More".
                className="w-auto min-w-max"
              >
                {overflow.map((group) => (
                  <DropdownMenuItem
                    key={group.kind}
                    onSelect={() => onSelect(group.kind)}
                    className={cn(
                      'gap-6 py-1.5 text-[12.5px] whitespace-nowrap',
                      group.kind === active ? 'text-ui-text' : 'text-ui-t3-dim',
                    )}
                  >
                    {group.label}
                    <span className="ml-auto text-[11px] text-ui-t4">{group.nodes.length}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>

      {/* Every tab at natural width, off-screen. The strip itself renders only what fits,
          so the widths the fit needs cannot be read back from it. */}
      <div
        ref={measureRef}
        inert
        aria-hidden
        className="pointer-events-none invisible absolute top-0 left-0 flex w-max items-center gap-0.5"
      >
        {groups.map((group) => (
          // Measured bold, the state a selected tab renders in and the wider of the two.
          // Measuring what is selected instead would refit the strip on every tab change.
          <Tab key={group.kind} group={group} active onSelect={onSelect} />
        ))}
        <span className={OVERFLOW_TRIGGER_CLASS}>
          More
          <ChevronDown className="size-3" />
        </span>
      </div>
    </div>
  )
}

function Tab({
  group,
  active,
  onSelect,
}: {
  group: KindGroup
  active: boolean
  onSelect: (kind: string) => void
}) {
  const troubled = group.nodes.filter((n) => isUnhealthy(n.health)).length

  return (
    <button
      type="button"
      onClick={() => onSelect(group.kind)}
      aria-current={active}
      className={cn(
        'flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] transition-colors',
        active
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
        <span className={cn('text-[11px]', active ? 'text-ui-t3-dim' : 'text-ui-t4-dim')}>
          {group.nodes.length}
        </span>
      )}
    </button>
  )
}

interface Sort {
  id: string
  desc: boolean
}

/** Sentinel for the unfiltered case; Radix Select cannot hold an empty string value. */
const ALL_STATUSES = '__all__'
const ALL_WORKLOADS = '__all__'
/** Fixed order, not alphabetical — these are known categories, not arbitrary node data. */
const WORKLOAD_KINDS: PodWorkload[] = ['Api', 'Job', 'CronJob', 'Worker', 'Other']

function KindTable({
  group,
  allNodes,
  stale,
  onInspect,
}: {
  group: KindGroup
  /** Full resource tree, not just this kind's nodes — a pod's Job owner lives outside it. */
  allNodes: ResourceNode[]
  stale: boolean
  onInspect: (node: ResourceNode) => void
}) {
  const specs = useMemo(() => columnsFor(group.kind, group.nodes), [group.kind, group.nodes])
  const [filter, setFilter] = useState('')
  const [status, setStatus] = useState(ALL_STATUSES)
  const [workload, setWorkload] = useState(ALL_WORKLOADS)
  const [sort, setSort] = useState<Sort | null>(null)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const filterRef = useRef<HTMLInputElement>(null)

  // `t` focuses this tab's filter, the way `/` focuses the sidebar search. The table
  // remounts per kind, so only the tab on screen has a listener bound.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Only when the filter itself holds focus, and never preventDefault: Escape belongs
      // to the sheet and to Radix's menus, both of which close on it.
      if (event.key === 'Escape') {
        if (document.activeElement === filterRef.current) filterRef.current?.blur()
        return
      }

      // Not a chord: Cmd/Ctrl+T is the browser's new tab, and preventDefault below would
      // swallow it.
      if (event.key !== 't' || event.metaKey || event.ctrlKey || event.altKey) return
      if (isTyping(event)) return

      // The resource sheet covers the table; pulling focus behind it would strand the
      // caret somewhere the operator cannot see.
      if (dialogOpen()) return

      event.preventDefault()
      filterRef.current?.focus()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const visibleSpecs = specs.filter((spec) => !hidden.has(spec.id))
  const template = gridTemplate(visibleSpecs)

  // Only kinds that report a status reason get the filter — pods, in practice.
  const statusSpec = specs.find((spec) => spec.role === 'status')
  const isPods = group.kind === 'Pod'

  const statusOptions = useMemo(() => {
    if (!statusSpec) return []
    const counts = new Map<string, number>()
    for (const node of group.nodes) {
      const value = rawInfo(node, statusSpec.info)
      if (value) counts.set(value, (counts.get(value) ?? 0) + 1)
    }
    // A selected status can vanish as pods churn. Keep it listed at zero rather than
    // leaving Radix with a value that matches no item, which blanks the trigger.
    if (status !== ALL_STATUSES && !counts.has(status)) counts.set(status, 0)
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [group.nodes, statusSpec, status])

  const nodesByUid = useMemo(() => indexByUid(allNodes), [allNodes])
  const apiPods = useMemo(() => apiPodUids(allNodes), [allNodes])

  const workloadOptions = useMemo(() => {
    if (!isPods) return []
    const counts = new Map<PodWorkload, number>()
    for (const node of group.nodes) {
      const kind = podWorkload(node, nodesByUid, apiPods)
      counts.set(kind, (counts.get(kind) ?? 0) + 1)
    }
    if (workload !== ALL_WORKLOADS && !counts.has(workload as PodWorkload)) {
      counts.set(workload as PodWorkload, 0)
    }
    return WORKLOAD_KINDS.filter((kind) => counts.has(kind)).map(
      (kind) => [kind, counts.get(kind) ?? 0] as const,
    )
  }, [isPods, group.nodes, nodesByUid, apiPods, workload])

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const matched = group.nodes.filter((node) => {
      if (status !== ALL_STATUSES && statusSpec && rawInfo(node, statusSpec.info) !== status) {
        return false
      }
      if (isPods && workload !== ALL_WORKLOADS && podWorkload(node, nodesByUid, apiPods) !== workload) {
        return false
      }
      if (!q) return true
      return Boolean(
        node.name?.toLowerCase().includes(q) ||
          node.info?.some((pair) => pair.value?.toLowerCase().includes(q)),
      )
    })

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
  }, [group.nodes, filter, status, isPods, workload, nodesByUid, apiPods, statusSpec, sort, specs])

  // asc → desc → unsorted
  const toggleSort = (id: string) =>
    setSort((prev) => (prev?.id !== id ? { id, desc: false } : prev.desc ? null : { id, desc: true }))

  const toggleColumn = (id: string) => setHidden((prev) => toggleInSet(prev, id))

  const prefix = useMemo(() => sharedPrefix(rows.map((r) => r.name ?? '')), [rows])
  const healthy = group.nodes.filter((n) => !isUnhealthy(n.health)).length

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <input
            ref={filterRef}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={`Filter ${group.label.toLowerCase()}    t`}
            className="h-7 w-[225px] rounded-md border border-ui-input-border bg-ui-input-bg px-2 text-[12px] text-ui-text placeholder:text-ui-t4-dim focus-visible:border-ui-accent"
          />
          {isPods && workloadOptions.length > 0 && (
            <ToggleGroup
              type="single"
              spacing={0}
              variant="outline"
              size="sm"
              value={workload}
              // Radix deselects a re-clicked item, handing back ""; fall through to "all"
              // rather than leaving the filter with nothing pressed.
              onValueChange={(value) => setWorkload(value || ALL_WORKLOADS)}
              aria-label="Filter by workload"
              className="rounded-md"
            >
              <ToggleGroupItem
                value={ALL_WORKLOADS}
                className="border-ui-btn-border text-[11.5px] text-ui-t4 hover:bg-transparent hover:text-ui-t3 data-[state=on]:bg-ui-accent-chip data-[state=on]:text-ui-accent"
              >
                All
                <span className="ml-1 text-ui-t4-dim">{group.nodes.length}</span>
              </ToggleGroupItem>
              {workloadOptions.map(([value, count]) => (
                <ToggleGroupItem
                  key={value}
                  value={value}
                  className="border-ui-btn-border text-[11.5px] text-ui-t4 hover:bg-transparent hover:text-ui-t3 data-[state=on]:bg-ui-accent-chip data-[state=on]:text-ui-accent"
                >
                  {value}
                  <span className="ml-1 text-ui-t4-dim">{count}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
        </div>
        <div className="flex items-center gap-2">
          {statusSpec && statusOptions.length > 0 && (
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger
                // size, not an h-* class: the base height is data-[size=default]:h-8, which
                // a plain h-7 cannot override — different modifier chain, so tailwind-merge
                // keeps both and the attribute selector wins.
                size="sm"
                aria-label="Filter by status"
                className={cn(
                  'w-[170px] gap-1 rounded-md border-ui-input-border bg-ui-input-bg text-[12px]',
                  status === ALL_STATUSES ? 'text-ui-t3-dim' : 'text-ui-text',
                )}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_STATUSES}>
                  All statuses
                  <span className="ml-1 text-ui-t4">{group.nodes.length}</span>
                </SelectItem>
                {statusOptions.map(([value, count]) => (
                  <SelectItem key={value} value={value}>
                    {value}
                    <span className="ml-1 text-ui-t4">{count}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-1.5 rounded-md border border-ui-btn-border px-2.5 py-1 text-[11.5px] text-ui-t3-dim hover:bg-ui-hover">
              <ChevronsUpDown className="size-3" />
              Columns
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {specs
                .filter((spec) => spec.role !== 'name')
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
          label={(() => {
            // Name the filter(s) that emptied the table, so a zero-count selection does
            // not read as "this application has no pods".
            const reasons: string[] = []
            if (workload !== ALL_WORKLOADS) reasons.push(`are ${workload}`)
            if (status !== ALL_STATUSES) reasons.push(`are ${status}`)
            if (filter) reasons.push(`match “${filter}”`)
            return reasons.length
              ? `No ${group.label.toLowerCase()} ${reasons.join(' and ')}`
              : `No ${group.label.toLowerCase()} for this application`
          })()}
        />
      ) : (
        rows.map((node) => (
          <ResourceRow
            key={node.uid ?? `${node.namespace}/${node.name}`}
            node={node}
            specs={visibleSpecs}
            template={template}
            prefix={prefix}
            onInspect={onInspect}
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
  onInspect,
}: {
  node: ResourceNode
  specs: ColumnSpec[]
  template: string
  prefix: string
  onInspect: (node: ResourceNode) => void
}) {
  const { copied, copy } = useCopy()

  const onCopy = (event: React.MouseEvent) => {
    event.stopPropagation()
    copy(node.name ?? '')
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onInspect(node)}
      onKeyDown={(event) => {
        // Only when the row itself has focus. Enter on a nested button (Logs, copy)
        // still bubbles its keydown here, which would open the modal on top.
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onInspect(node)
        }
      }}
      className="group grid cursor-pointer items-center border-b border-ui-row-rule px-3.5 py-2.5 tabular-nums hover:bg-ui-hover-soft"
      style={{ gridTemplateColumns: template }}
    >
      {specs.map((spec) => {
        if (spec.role === 'name') {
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
                  onClick={onCopy}
                  aria-label={`Copy ${name}`}
                  className="shrink-0 text-ui-t4 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                >
                  {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                </button>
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

        if (spec.role === 'health') {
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

        if (spec.role === 'age') {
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

        if (spec.role === 'restarts') {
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
