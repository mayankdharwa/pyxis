import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusDot, TONE_TEXT, toneForHealth } from '@/components/StatusPill'
import { cn } from '@/lib/utils'
import type { Application } from '@/api/types'

export function AppList({
  apps,
  selected,
  onSelect,
  loading,
}: {
  apps: Application[]
  selected?: string
  onSelect: (name: string) => void
  loading: boolean
}) {
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matches = q
      ? apps.filter(
          (a) =>
            a.metadata.name.toLowerCase().includes(q) ||
            a.spec.destination?.namespace?.toLowerCase().includes(q) ||
            a.spec.project?.toLowerCase().includes(q),
        )
      : apps
    return [...matches].sort((a, b) => a.metadata.name.localeCompare(b.metadata.name))
  }, [apps, query])

  return (
    <aside className="flex w-72 shrink-0 flex-col border-r bg-card">
      <div className="p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search applications"
            className="pl-8"
          />
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="flex flex-col gap-0.5 p-2 pt-0">
          {loading && apps.length === 0 ? (
            Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)
          ) : filtered.length === 0 ? (
            <p className="px-2 py-8 text-center text-sm text-muted-foreground">
              {apps.length === 0 ? 'No applications' : 'No matches'}
            </p>
          ) : (
            filtered.map((app) => {
              const name = app.metadata.name
              const health = app.status?.health?.status
              const outOfSync = app.status?.sync?.status === 'OutOfSync'
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => onSelect(name)}
                  className={cn(
                    'flex flex-col items-start gap-0.5 rounded-md px-2 py-1.5 text-left transition-colors',
                    'hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    selected === name && 'bg-muted',
                  )}
                >
                  <span className="flex w-full items-center gap-1.5">
                    <span className={cn('flex', TONE_TEXT[toneForHealth(health)])}>
                      <StatusDot tone={toneForHealth(health)} />
                    </span>
                    <span className="truncate text-sm font-medium">{name}</span>
                    {outOfSync && (
                      <span
                        className="ml-auto shrink-0 text-[10px] font-medium tracking-wide text-amber-600 uppercase dark:text-amber-400"
                        title="Out of sync"
                      >
                        drift
                      </span>
                    )}
                  </span>
                  <span className="truncate pl-3 text-xs text-muted-foreground">
                    {app.spec.destination?.namespace ?? '—'}
                  </span>
                </button>
              )
            })
          )}
        </div>
      </ScrollArea>
    </aside>
  )
}
