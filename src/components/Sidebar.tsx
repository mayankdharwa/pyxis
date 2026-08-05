import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Star,
  X,
} from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { classify, needsAttention, type Tone } from '@/lib/attention'
import { readFavorites, writeFavorites } from '@/lib/favorites'
import { groupByPrefix, readCollapsed, writeCollapsed } from '@/lib/groups'
import { compactAge } from '@/lib/units'
import { ALL_CLUSTERS } from '@/lib/clusters'
import { readSidebarOpen, writeSidebarOpen } from '@/lib/sidebar'
import { cn, toggleInSet } from '@/lib/utils'
import type { Application } from '@/api/types'

type StatusFilter = 'all' | 'attention' | 'healthy'

/** Collapse key for the pinned group; prefix keys are never underscore-wrapped. */
const FAVORITES_KEY = '__favorites__'

/** Per-tone row treatment, split so edge and wash are chosen independently. */
const ROW_EDGE: Record<Tone, string> = {
  warn: 'border-l-ui-warn-edge',
  bad: 'border-l-ui-bad-edge',
  accent: 'border-l-ui-accent-edge',
}

const ROW_WASH: Record<Tone, string> = {
  warn: 'bg-[linear-gradient(to_right,var(--ui-warn-wash-row),transparent_70%)]',
  bad: 'bg-[linear-gradient(to_right,var(--ui-bad-wash-row),transparent_70%)]',
  accent: 'bg-[linear-gradient(to_right,var(--ui-accent-wash-soft),transparent_70%)]',
}

const SELECTED_WASH = 'bg-[linear-gradient(to_right,var(--ui-accent-wash),transparent_78%)]'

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
  onSelect: (name: string, opts?: { replace?: boolean }) => void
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
  const [favorites, setFavorites] = useState<Set<string>>(readFavorites)
  const [open, setOpen] = useState(readSidebarOpen)
  const searchRef = useRef<HTMLInputElement>(null)
  const focusOnOpen = useRef(false)

  const showSidebar = (next: boolean) => {
    writeSidebarOpen(next)
    setOpen(next)
  }

  // The search input is unmounted while collapsed, so `/` cannot focus it in the same tick.
  useEffect(() => {
    if (open && focusOnOpen.current) {
      focusOnOpen.current = false
      searchRef.current?.focus()
    }
  }, [open])

  const toggleFavorite = (name: string) => {
    setFavorites((prev) => {
      const next = toggleInSet(prev, name)
      writeFavorites(next)
      return next
    })
  }

  const toggleGroup = (key: string) => {
    setCollapsed((prev) => {
      const next = toggleInSet(prev, key)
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

  // Attention is derived, so those apps stay in their group and the Attention chip
  // isolates them. Favorites are chosen, so they get a pinned group — the whole point
  // of starring one is that it stops moving.
  const listed = useMemo(() => {
    if (filter === 'attention') return searched.filter(needsAttention)
    if (filter === 'healthy') return searched.filter((a) => !needsAttention(a))
    return searched
  }, [searched, filter])

  const favoriteApps = useMemo(
    () =>
      listed
        .filter((a) => favorites.has(a.metadata.name))
        .sort((a, b) => a.metadata.name.localeCompare(b.metadata.name)),
    [listed, favorites],
  )

  const groups = useMemo(
    () => groupByPrefix(listed.filter((a) => !favorites.has(a.metadata.name))),
    [listed, favorites],
  )

  /** Keys of the headers currently on screen, in render order. */
  const groupKeys = useMemo(
    () => [
      ...(favoriteApps.length > 0 ? [FAVORITES_KEY] : []),
      ...groups.map((g) => g.key),
    ],
    [favoriteApps.length, groups],
  )

  const allCollapsed = groupKeys.length > 0 && groupKeys.every((key) => collapsed.has(key))

  const toggleAll = () => {
    // Expanding clears the whole set, not just the visible keys: otherwise clearing a
    // search would resurface groups still collapsed from an earlier filter.
    const next = allCollapsed ? new Set<string>() : new Set([...collapsed, ...groupKeys])
    writeCollapsed(next)
    setCollapsed(next)
  }

  // Flat order of what is actually on screen, so j/k walks exactly what the eye sees.
  const navigable = useMemo(() => {
    const names: string[] = []
    if (!collapsed.has(FAVORITES_KEY)) names.push(...favoriteApps.map((a) => a.metadata.name))
    for (const group of groups) {
      if (collapsed.has(group.key)) continue
      names.push(...group.apps.map((a) => a.metadata.name))
    }
    return names
  }, [favoriteApps, groups, collapsed])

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
        if (open) {
          searchRef.current?.focus()
        } else {
          focusOnOpen.current = true
          showSidebar(true)
        }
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
      // Replace: walking the list is browsing, and one history entry per row stepped over
      // would make Back useless.
      if (next >= 0 && next < navigable.length) onSelect(navigable[next], { replace: true })
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigable, selected, onSelect, open])

  const chips: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: searched.length },
    { key: 'attention', label: 'Attention', count: attentionCount },
    { key: 'healthy', label: 'Healthy', count: searched.length - attentionCount },
  ]

  if (!open) {
    return (
      <aside className="flex w-10 shrink-0 flex-col items-center border-r border-ui-hairline bg-ui-sidebar pt-3.5">
        <ToggleButton open={false} onClick={() => showSidebar(true)} />
      </aside>
    )
  }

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
        <ToggleButton open onClick={() => showSidebar(false)} />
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

          {groupKeys.length > 0 && (
            // Icon only: the sidebar is 296px and a labelled button would wrap the chips.
            <button
              type="button"
              onClick={toggleAll}
              title={allCollapsed ? 'Expand all groups' : 'Collapse all groups'}
              aria-label={allCollapsed ? 'Expand all groups' : 'Collapse all groups'}
              className="ml-auto rounded-md border border-ui-btn-border px-1.5 text-ui-t4 hover:bg-ui-hover hover:text-ui-t3"
            >
              {allCollapsed ? (
                <ChevronsUpDown className="size-3.5" />
              ) : (
                <ChevronsDownUp className="size-3.5" />
              )}
            </button>
          )}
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
          <>
            {favoriteApps.length > 0 && (
              <div>
                <GroupHeader
                  label="Favorites"
                  count={favoriteApps.length}
                  tone="accent"
                  collapsed={collapsed.has(FAVORITES_KEY)}
                  onToggle={() => toggleGroup(FAVORITES_KEY)}
                />
                {!collapsed.has(FAVORITES_KEY) &&
                  favoriteApps.map((app) => (
                    <Row
                      key={app.metadata.name}
                      app={app}
                      selected={selected === app.metadata.name}
                      onSelect={onSelect}
                      favorite
                      onToggleFavorite={toggleFavorite}
                    />
                  ))}
              </div>
            )}

            {groups.map((group) => (
              <div key={group.key}>
                <GroupHeader
                  label={group.key}
                  count={group.apps.length}
                  collapsed={collapsed.has(group.key)}
                  onToggle={() => toggleGroup(group.key)}
                />
                {!collapsed.has(group.key) &&
                  group.apps.map((app) => (
                    <Row
                      key={app.metadata.name}
                      app={app}
                      selected={selected === app.metadata.name}
                      onSelect={onSelect}
                      favorite={false}
                      onToggleFavorite={toggleFavorite}
                    />
                  ))}
              </div>
            ))}
          </>
        )}
      </div>
    </aside>
  )
}

function ToggleButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  const label = open ? 'Collapse sidebar' : 'Expand sidebar'
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-expanded={open}
      className="rounded-md p-1 text-ui-t4 hover:bg-ui-hover hover:text-ui-t3"
    >
      {open ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
    </button>
  )
}

function GroupHeader({
  label,
  count,
  tone,
  collapsed,
  onToggle,
}: {
  label: string
  count: number
  /** Accent marks the pinned Favorites group so it reads as chosen, not derived. */
  tone?: 'accent'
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
      <span
        className={cn(
          'text-[10px] tracking-[0.1em] uppercase',
          tone === 'accent' ? 'text-ui-accent-text' : 'text-ui-t4',
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          'h-px flex-1',
          tone === 'accent'
            ? 'bg-[linear-gradient(to_right,var(--ui-accent-edge),transparent)]'
            : 'bg-[linear-gradient(to_right,var(--ui-hairline),transparent)]',
        )}
      />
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

/**
 * One row for every application. The star is a sibling of the row button, not a child:
 * nesting buttons is invalid HTML, which is why the two former row components are one.
 */
function Row({
  app,
  selected,
  onSelect,
  favorite,
  onToggleFavorite,
}: {
  app: Application
  selected: boolean
  onSelect: (name: string) => void
  favorite: boolean
  onToggleFavorite: (name: string) => void
}) {
  const name = app.metadata.name
  const state = classify(app)
  const namespace = app.spec.destination?.namespace

  // Attention rows trade the namespace for how long the app has been in that state.
  const trailing = state
    ? state.since
      ? compactAge(state.since)
      : ''
    : namespace && namespace !== name
      ? namespace
      : ''

  // Resolved explicitly rather than layered, so no class-merge ordering decides which
  // background wins on a row that is both selected and in trouble.
  const edge = selected
    ? 'border-l-ui-accent'
    : state
      ? ROW_EDGE[state.tone]
      : 'border-l-transparent'
  const wash = selected ? SELECTED_WASH : state ? ROW_WASH[state.tone] : 'hover:bg-ui-hover'

  return (
    <div className={cn('group flex items-center border-l-2', edge, wash)}>
      <button
        type="button"
        onClick={() => onSelect(name)}
        className={cn(
          'grid min-w-0 flex-1 grid-cols-[6px_1fr_auto] items-center gap-2.5 pl-3.5 text-left',
          state ? 'py-2' : 'py-[7px]',
        )}
      >
        <span
          className={cn(
            'rounded-full',
            state
              ? cn('size-1.5', DOT_TONE[state.tone])
              : cn('size-[5px]', selected ? 'bg-ui-ok' : 'bg-ui-ok-dim'),
          )}
        />
        <span className="min-w-0">
          <span
            className={cn(
              'block truncate text-[13px]',
              state || selected ? 'font-medium text-ui-name' : 'text-ui-t3-dim',
            )}
          >
            {name}
          </span>
          {state && (
            <span className={cn('block truncate text-[11px]', REASON_TONE[state.tone])}>
              {state.label}
              {state.detail ? ` · ${state.detail}` : ''}
            </span>
          )}
        </span>
        <span
          className={cn(
            'max-w-[80px] truncate text-[10px]',
            state ? 'text-ui-t4' : 'text-ui-t4-dim',
          )}
          title={namespace}
        >
          {trailing}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onToggleFavorite(name)}
        aria-pressed={favorite}
        aria-label={favorite ? `Remove ${name} from favorites` : `Add ${name} to favorites`}
        className={cn(
          'flex shrink-0 items-center self-stretch px-2.5 transition-opacity',
          // Unstarred stays hidden until hover: an outline star on every row would be
          // noise on a list this long.
          favorite
            ? 'text-ui-accent'
            : 'text-ui-t4 opacity-0 group-hover:opacity-100 hover:text-ui-t3 focus-visible:opacity-100',
        )}
      >
        <Star className={cn('size-3.5', favorite && 'fill-current')} />
      </button>
    </div>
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
