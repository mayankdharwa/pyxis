import { useEffect, useMemo, useRef, useState } from 'react'
import { stringify } from 'yaml'
import { AlertCircle, Check, Copy } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { usePod, usePodLogsStream, usePodPreviousLogs, useResourceManifest } from '@/api/queries'
import { useCopy } from '@/lib/clipboard'
import { cn } from '@/lib/utils'
import type { ResourceNode } from '@/api/types'

type Tab = 'logs' | 'config'

/**
 * Drops `metadata.managedFields` — server-side-apply bookkeeping that is routinely
 * longer than the spec it describes and tells a developer nothing. Shallow copies
 * only, so the cached query data is left untouched.
 */
function withoutManagedFields(manifest: unknown): unknown {
  if (!manifest || typeof manifest !== 'object') return manifest
  const doc = manifest as Record<string, unknown>
  const metadata = doc.metadata
  if (!metadata || typeof metadata !== 'object' || !('managedFields' in metadata)) {
    return manifest
  }
  const trimmed = { ...(metadata as Record<string, unknown>) }
  delete trimmed.managedFields
  return { ...doc, metadata: trimmed }
}

/**
 * One inspector for every kind, so a row click always means the same thing. Logs exist
 * only for pods, so the tab set is per-kind and the first available tab is the default —
 * which keeps logs one click away, where they were when the row opened them directly.
 */
export function ResourceSheet({
  app,
  node,
  tab,
  onTabChange,
  onClose,
}: {
  app: string
  node: ResourceNode | null
  /** `?tab=` from the URL; anything unrecognised falls through to the default. */
  tab?: string
  onTabChange: (tab: string) => void
  onClose: () => void
}) {
  const isPod = node?.kind === 'Pod'
  const tabs: Tab[] = isPod ? ['logs', 'config'] : ['config']

  // Covers three cases at once: no tab in the URL, `?tab=logs` on a kind that has no logs,
  // and a hand-edited value.
  const active: Tab = tabs.find((name) => name === tab) ?? tabs[0]

  return (
    <Sheet open={node !== null} onOpenChange={(open) => !open && onClose()}>
      {/* The width classes need the data-[side=right] prefix to override the base
          sheet's own w-3/4 / sm:max-w-sm — tailwind-merge treats a different
          modifier chain as a separate utility and keeps both. */}
      <SheetContent
        side="right"
        // Radix would focus the content wrapper, which is not scrollable — so Cmd+Down,
        // PageDown and End had nothing to act on. Suppressing it leaves focus on the
        // scroll pane, which each tab focuses as it mounts.
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="flex flex-col gap-0 border-l-ui-hairline bg-ui-panel data-[side=right]:w-[min(1100px,95vw)] data-[side=right]:sm:max-w-none"
      >
        <SheetHeader className="gap-1 pb-2">
          <SheetTitle className="pr-8 font-mono text-[13px] break-all text-ui-name">
            {node?.name}
          </SheetTitle>
          <SheetDescription className="text-[11.5px] text-ui-t4">
            {[node?.kind, [node?.group, node?.version].filter(Boolean).join('/'), node?.namespace]
              .filter(Boolean)
              .join(' · ')}
          </SheetDescription>
        </SheetHeader>

        {tabs.length > 1 && (
          <div className="flex items-center gap-0.5 border-b border-ui-hairline px-4">
            {tabs.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => onTabChange(name)}
                aria-current={active === name}
                className={cn(
                  'border-b-2 px-3 py-2 text-[13px] capitalize transition-colors',
                  active === name
                    ? 'border-b-ui-accent font-medium text-ui-text'
                    : 'border-b-transparent text-ui-t3-dim hover:text-ui-text',
                )}
              >
                {name}
              </button>
            ))}
          </div>
        )}

        {active === 'logs' && node ? (
          <LogsTab app={app} pod={node} />
        ) : (
          <ConfigTab app={app} node={node} />
        )}
      </SheetContent>
    </Sheet>
  )
}

/**
 * A scroll region only responds to Cmd+Down / PageDown / End when it holds focus, and a
 * bare div cannot. tabIndex makes it focusable and the effect hands it focus on mount, so
 * the keys work on open and after a tab switch without clicking first.
 */
function useFocusedPane() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [])
  return ref
}

function LogsTab({ app, pod }: { app: string; pod: ResourceNode }) {
  const paneRef = useFocusedPane()
  const [container, setContainer] = useState<string>()

  // A multi-container pod needs an explicit container name, and the resource tree
  // does not carry them — the pod manifest does.
  const { data: manifest } = usePod(app, pod)
  const containers = [
    ...(manifest?.spec?.initContainers ?? []),
    ...(manifest?.spec?.containers ?? []),
  ].map((c) => c.name)

  useEffect(() => {
    setContainer(undefined)
  }, [pod.name])

  const selected = container ?? containers[0]
  const restartCount =
    manifest?.status?.containerStatuses?.find((c) => c.name === selected)?.restartCount ?? 0
  const canShowPrevious = restartCount > 0

  const [showPrevious, setShowPrevious] = useState(false)
  // A previous instance is per-container; switching either means "show me what's live here".
  useEffect(() => {
    setShowPrevious(false)
  }, [pod.name, selected])

  const { lines, error } = usePodLogsStream(app, pod, selected)
  const { data: previousLines, error: previousError } = usePodPreviousLogs(
    app,
    pod,
    selected,
    showPrevious && canShowPrevious,
  )
  const displayed = showPrevious ? previousLines : lines
  const displayedError = showPrevious ? previousError : error

  // Follow the tail, but only while the reader is already there. New lines stream in
  // continuously, so scrolling down unconditionally would snatch the view back mid-read.
  const pinned = useRef(true)
  // The scroll event our own scrollTop assignment below triggers fires asynchronously;
  // with lines arriving continuously, another one can land before it does, growing
  // scrollHeight past what we scrolled to and making onScroll think the reader scrolled
  // up. Flagging it lets onScroll ignore that one event instead of unpinning forever.
  const autoScrolling = useRef(false)

  const onScroll = () => {
    if (autoScrolling.current) {
      autoScrolling.current = false
      return
    }
    const el = paneRef.current
    if (!el) return
    // A few pixels of slack: a part-scrolled last line still counts as being at the end.
    pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
  }

  useEffect(() => {
    const el = paneRef.current
    if (el && pinned.current) {
      autoScrolling.current = true
      el.scrollTop = el.scrollHeight
    }
  }, [displayed, paneRef])

  // A different stream starts pinned again, so switching container (or toggling Previous)
  // lands on its end rather than inheriting a scroll position from the view just left.
  useEffect(() => {
    pinned.current = true
  }, [pod.name, selected, showPrevious])

  return (
    <>
      <div className="flex items-center gap-2 px-4 pt-3">
        {containers.length > 1 && (
          <Select value={selected} onValueChange={setContainer}>
            <SelectTrigger className="w-[220px] text-[12px]">
              <SelectValue placeholder="Container" />
            </SelectTrigger>
            <SelectContent>
              {containers.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <label
          className={cn(
            'flex items-center gap-1.5 text-[11px] text-ui-t4-dim',
            !canShowPrevious && 'opacity-40',
          )}
        >
          <input
            type="checkbox"
            checked={showPrevious}
            disabled={!canShowPrevious}
            onChange={(e) => setShowPrevious(e.target.checked)}
            className="accent-ui-accent"
          />
          Previous
        </label>
        {!showPrevious && (
          <span className="ml-auto flex items-center gap-1.5 text-[11px] text-ui-t4-dim">
            {!error && lines !== undefined && <span className="size-1.5 rounded-full bg-ui-ok" />}
            {error ? null : lines === undefined ? 'connecting…' : 'live'}
          </span>
        )}
      </div>

      <div
        ref={paneRef}
        tabIndex={0}
        onScroll={onScroll}
        role="region"
        aria-label={`Logs for ${pod.name}`}
        className="scroll-themed mx-4 mt-3 mb-4 min-h-0 flex-1 overflow-auto rounded-md border border-ui-hairline bg-ui-bg"
      >
        {displayedError ? (
          <p className="flex items-start gap-2 p-4 text-[12.5px] text-ui-warn-text">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {displayedError.message}
          </p>
        ) : displayed === undefined ? (
          <SkeletonLines />
        ) : displayed.length === 0 ? (
          <p className="p-4 text-[12.5px] text-ui-t4">
            {showPrevious ? 'No log output.' : 'No log output yet.'}
          </p>
        ) : (
          // overflow-wrap:anywhere so long unbroken JSON payloads wrap instead of
          // overflowing horizontally; whitespace-pre-wrap alone only breaks on spaces.
          <pre className="p-4 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-ui-t3 [overflow-wrap:anywhere]">
            {displayed.join('\n')}
          </pre>
        )}
      </div>
    </>
  )
}

function ConfigTab({ app, node }: { app: string; node: ResourceNode | null }) {
  const paneRef = useFocusedPane()
  const { data, error, isLoading } = useResourceManifest(app, node)
  const { copied, copy } = useCopy()

  const yaml = useMemo(() => {
    if (!data) return ''
    // lineWidth 0 disables folding — wrapped values would be unreadable and are
    // not what you would paste back into a manifest.
    return stringify(withoutManagedFields(data), { lineWidth: 0 })
  }, [data])

  return (
    <>
      <div className="flex items-center gap-2 px-4 pt-3">
        <span className="text-[11px] text-ui-t4-dim">managedFields hidden</span>
        {yaml && (
          <button
            type="button"
            onClick={() => copy(yaml)}
            aria-label="Copy YAML"
            className="ml-auto flex items-center gap-1.5 rounded-md border border-ui-btn-border px-2.5 py-1 text-[11.5px] text-ui-t4 hover:bg-ui-hover hover:text-ui-t3"
          >
            {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>

      {/* A plain overflow-auto div rather than ScrollArea: Radix wraps children in a
          display:table element that sizes to content instead of the parent, which let
          long YAML lines escape the panel. Horizontal scroll is deliberate — wrapping
          YAML would destroy the indentation that carries its meaning. */}
      <div
        ref={paneRef}
        tabIndex={0}
        role="region"
        aria-label={`Manifest for ${node?.name ?? 'resource'}`}
        className="scroll-themed mx-4 mt-3 mb-4 min-h-0 flex-1 overflow-auto rounded-md border border-ui-hairline bg-ui-bg"
      >
        {error ? (
          <p className="flex items-start gap-2 p-4 text-[12.5px] text-ui-warn-text">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {error.message}
          </p>
        ) : isLoading ? (
          <SkeletonLines />
        ) : (
          <pre className="w-max p-4 font-mono text-[11.5px] leading-relaxed whitespace-pre text-ui-t3">
            {yaml}
          </pre>
        )}
      </div>
    </>
  )
}

function SkeletonLines() {
  return (
    <div className="flex flex-col gap-2 p-4">
      {Array.from({ length: 12 }, (_, i) => (
        <div
          key={i}
          className={cn('h-3 animate-pulse rounded bg-ui-hover', i % 3 === 0 && 'w-2/3')}
        />
      ))}
    </div>
  )
}
