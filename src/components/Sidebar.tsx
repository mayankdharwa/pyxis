import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { classify, needsAttention, type Tone } from '@/lib/attention'
import { groupByPrefix, readCollapsed, writeCollapsed } from '@/lib/groups'
import { compactAge } from '@/lib/units'
import { ALL_CLUSTERS } from '@/lib/clusters'
import { cn } from '@/lib/utils'
import type { Application } from '@/api/types'

type StatusFilter = 'all' | 'attention' | 'healthy'

/** Left edge + wash for an attention row, per tone. Static strings so Tailwind sees them. */
const ROW_TONE: Record<Tone, string> = {
  warn: 'border-l-ui-warn-edge bg-[linear-gradient(to_right,var(--ui-warn-wash-row),transparent_70%)]',
  bad: 'border-l-ui-bad-edge bg-[linear-gradient(to_right,var(--ui-bad-wash-row),transparent_70%)]',
  accent:
    'border-l-ui-accent-edge bg-[linear-gradient(to_right,var(--ui-accent-wash-soft),transparent_70%)]',
}

const DOT_TONE: Record<Tone, string> = {
  warn: 'bg-ui-warn',
  bad: 'bg-ui-bad',
  accent: 'bg-ui-accent',
}

const REASON_TONE: Record<Tone, string> = {
  warn: 'text-ui-warn-text',
  bad: 'text-ui-bad-text',
  accent: 'text-ui-accent-text',
}

export function Sidebar({
  apps,
  selected,
  onSelect,
  clusters,
  cluster,
  onClusterChange,
  totalApps,
  loading,
  error,
}: {
  apps: Application[]
  selected?: string
  onSelect: (name: string) => void
  clusters: { key: string; count: number }[]
  cluster: string
  onClusterChange: (value: string) => void
  totalApps: number
  loading: boolean
  error?: Error
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [collapsed, setCollapsed] = useState<Set<string>>(readCollapsed)
  const searchRef = useRef<HTMLInputElement>(null)

  const toggleGroup = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      writeCollapsed(next)
      return next
    })
  }

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return apps
    return apps.filter(
      (a) =>
        a.metadata.name.toLowerCase().includes(q) ||
        a.spec.destination?.namespace?.toLowerCase().includes(q),
    )
  }, [apps, query])

  const attentionCount = useMemo(() => searched.filter(needsAttention).length, [searched])

  // Apps stay in their group regardless of state; the Attention chip is what
  // isolates them, so there is no pinned section competing with the grouping.
  const listed = useMemo(() => {
    if (filter === 'attention') return searched.filter(needsAttention)
    if (filter === 'healthy') return searched.filter((a) => !needsAttention(a))
    return searched
  }, [searched, filter])

  const groups = useMemo(() => groupByPrefix(listed), [listed])

  // Flat order of what is actually on screen, so j/k walks exactly what the eye sees.
  const navigable = useMemo(() => {
    const names: string[] = []
    for (const group of groups) {
      if (collapsed.has(group.key)) continue
      names.push(...group.apps.map((a) => a.metadata.name))
    }
    return names
  }, [groups, collapsed])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable

      // This listener is on window, so it fires even while the resource sheet has focus.
      // Without this the sidebar would keep reordering the page behind an open sheet.
      if (document.querySelector('[role="dialog"]')) return

      // Not `chord`: on some layouts `/` itself needs Shift.
      if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault()
        searchRef.current?.focus()
        return
      }
      if (typing && event.key === 'Escape') {
        searchRef.current?.blur()
        return
      }
      if (typing) return

      // Cmd/Ctrl/Alt + Arrow are the platform's own scroll shortcuts — Cmd+Down means
      // "scroll to end" on macOS. Claiming them here stole them from every scrollable
      // region in the app and preventDefault killed the native behaviour outright.
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return

      const step = event.key === 'j' || event.key === 'ArrowDown' ? 1 : event.key === 'k' || event.key === 'ArrowUp' ? -1 : 0
      if (step === 0) return

      event.preventDefault()
      if (navigable.length === 0) return
      const index = selected ? navigable.indexOf(selected) : -1
      const next = index === -1 ? (step === 1 ? 0 : navigable.length - 1) : index + step
      if (next >= 0 && next < navigable.length) onSelect(navigable[next])
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigable, selected, onSelect])

  const chips: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: searched.length },
    { key: 'attention', label: 'Attention', count: attentionCount },
    { key: 'healthy', label: 'Healthy', count: searched.length - attentionCount },
  ]

  return (
    <aside className="flex min-h-0 w-[296px] shrink-0 flex-col border-r border-ui-hairline bg-ui-sidebar">
      <div className="flex items-center gap-2 px-3.5 pt-3.5 pb-2.5">
        <div className="grid size-[22px] place-items-center rounded-md border border-ui-accent text-[11px] font-semibold text-ui-accent">
          A
        </div>
        <div className="text-[15px] font-medium tracking-[-0.01em] text-ui-text">Argo Lite</div>
        <Select value={cluster} onValueChange={onClusterChange}>
          <SelectTrigger
            aria-label="Filter by cluster"
            className="ml-auto h-auto gap-1 rounded-md border-ui-btn-border bg-transparent px-2 py-[3px] text-[11px] text-ui-t3-dim"
          >
            <SelectValue placeholder="All clusters" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_CLUSTERS}>All clusters ({totalApps})</SelectItem>
            {clusters.map(({ key, count }) => (
              <SelectItem key={key} value={key}>
                {key} ({count})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="px-3.5 pb-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ui-t4" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search applications    /"
            className="h-8 w-full rounded-md border border-ui-input-border bg-ui-input-bg pr-8 pl-8 text-[12.5px] text-ui-text placeholder:text-ui-t4-dim focus-visible:border-ui-accent"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                searchRef.current?.focus()
              }}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-ui-t4 hover:text-ui-t3"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
        <div className="mt-2 flex gap-1.5">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => setFilter(chip.key)}
              className={cn(
                'rounded-md border px-2.5 py-[3px] text-[11px] transition-colors',
                filter === chip.key
                  ? 'border-ui-accent bg-ui-accent-chip text-ui-accent'
                  : chip.key === 'attention' && chip.count > 0
                    ? 'border-ui-warn-border text-ui-warn-text'
                    : 'border-ui-btn-border text-ui-t4 hover:text-ui-t3',
              )}
            >
              {chip.label} {chip.count}
            </button>
          ))}
        </div>
      </div>

      <div className="scroll-themed min-h-0 flex-1 overflow-y-auto pb-4">
        {error ? (
          <p className="px-3.5 py-6 text-[12px] text-ui-warn-text">
            Could not load applications.
          </p>
        ) : loading && apps.length === 0 ? (
          <SidebarSkeleton />
        ) : listed.length === 0 ? (
          <p className="px-3.5 py-6 text-center text-[12px] text-ui-t4">
            {apps.length === 0
              ? 'No applications'
              : searched.length === 0
                ? 'No matches'
                : filter === 'attention'
                  ? 'Nothing needs attention'
                  : 'No healthy applications'}
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.key}>
              <GroupHeader
                label={group.key}
                count={group.apps.length}
                collapsed={collapsed.has(group.key)}
                onToggle={() => toggleGroup(group.key)}
              />
              {!collapsed.has(group.key) &&
                group.apps.map((app) =>
                  needsAttention(app) ? (
                    <AttentionRow
                      key={app.metadata.name}
                      app={app}
                      selected={selected === app.metadata.name}
                      onSelect={onSelect}
                    />
                  ) : (
                    <QuietRow
                      key={app.metadata.name}
                      app={app}
                      selected={selected === app.metadata.name}
                      onSelect={onSelect}
                    />
                  ),
                )}
            </div>
          ))
        )}
      </div>
    </aside>
  )
}

function GroupHeader({
  label,
  count,
  collapsed,
  onToggle,
}: {
  label: string
  count: number
  collapsed: boolean
  onToggle: () => void
}) {
  const content = (
    <>
      {collapsed ? (
        <ChevronRight className="size-3 text-ui-t4-dim" />
      ) : (
        <ChevronDown className="size-3 text-ui-t4-dim" />
      )}
      <span className="text-[10px] tracking-[0.1em] text-ui-t4 uppercase">{label}</span>
      <span className="h-px flex-1 bg-[linear-gradient(to_right,var(--ui-hairline),transparent)]" />
      <span className="text-[10px] text-ui-t4">{count}</span>
    </>
  )

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      className="flex w-full items-center gap-2 px-3.5 pt-4 pb-1.5 text-left hover:bg-ui-hover-soft"
    >
      {content}
    </button>
  )
}

function AttentionRow({
  app,
  selected,
  onSelect,
}: {
  app: Application
  selected: boolean
  onSelect: (name: string) => void
}) {
  const state = classify(app)
  if (!state) return null

  return (
    <button
      type="button"
      onClick={() => onSelect(app.metadata.name)}
      className={cn(
        'grid w-full grid-cols-[6px_1fr_auto] items-center gap-2.5 border-l-2 px-3.5 py-2 text-left',
        ROW_TONE[state.tone],
        selected && 'border-l-ui-accent',
      )}
    >
      <span className={cn('size-1.5 rounded-full', DOT_TONE[state.tone])} />
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium text-ui-name">
          {app.metadata.name}
        </span>
        <span className={cn('block truncate text-[11px]', REASON_TONE[state.tone])}>
          {state.label}
          {state.detail ? ` · ${state.detail}` : ''}
        </span>
      </span>
      <span className="text-[10px] text-ui-t4">{state.since ? compactAge(state.since) : ''}</span>
    </button>
  )
}

function QuietRow({
  app,
  selected,
  onSelect,
}: {
  app: Application
  selected: boolean
  onSelect: (name: string) => void
}) {
  const namespace = app.spec.destination?.namespace
  // Only when it adds something the name does not already say.
  const suffix = namespace && namespace !== app.metadata.name ? namespace : undefined

  return (
    <button
      type="button"
      onClick={() => onSelect(app.metadata.name)}
      className={cn(
        'grid w-full grid-cols-[5px_1fr_auto] items-center gap-2.5 border-l-2 border-l-transparent px-3.5 py-[7px] text-left',
        selected
          ? 'border-l-ui-accent bg-[linear-gradient(to_right,var(--ui-accent-wash),transparent_78%)]'
          : 'hover:bg-ui-hover',
      )}
    >
      <span className={cn('size-[5px] rounded-full', selected ? 'bg-ui-ok' : 'bg-ui-ok-dim')} />
      <span
        className={cn(
          'truncate text-[13px]',
          selected ? 'font-medium text-ui-name' : 'text-ui-t3-dim',
        )}
      >
        {app.metadata.name}
      </span>
      <span className="max-w-[80px] truncate text-[10px] text-ui-t4-dim" title={namespace}>
        {suffix}
      </span>
    </button>
  )
}

function SidebarSkeleton() {
  return (
    <div className="flex flex-col gap-2 px-3.5 pt-3">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-ui-hover" />
      ))}
    </div>
  )
}
