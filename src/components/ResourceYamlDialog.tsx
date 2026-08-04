import { useMemo, useState } from 'react'
import { stringify } from 'yaml'
import { Check, Copy } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useResourceManifest } from '@/api/queries'
import { cn } from '@/lib/utils'
import type { ResourceNode } from '@/api/types'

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

export function ResourceYamlDialog({
  app,
  node,
  onClose,
}: {
  app: string
  node: ResourceNode | null
  onClose: () => void
}) {
  const { data, error, isLoading } = useResourceManifest(app, node)
  const [copied, setCopied] = useState(false)

  const yaml = useMemo(() => {
    if (!data) return ''
    // lineWidth 0 disables folding — wrapped values would be unreadable and are
    // not what you would paste back into a manifest.
    return stringify(withoutManagedFields(data), { lineWidth: 0 })
  }, [data])

  const copy = () => {
    void navigator.clipboard.writeText(yaml).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    })
  }

  const apiVersion = [node?.group, node?.version].filter(Boolean).join('/')

  return (
    <Dialog open={node !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[86vh] flex-col gap-3 border-ui-hairline bg-ui-panel sm:max-w-[min(1000px,92vw)]">
        <DialogHeader className="gap-1 pr-8">
          <DialogTitle className="flex items-center gap-2 font-mono text-[13px] text-ui-name">
            <span className="truncate">{node?.name}</span>
            {yaml && (
              <button
                type="button"
                onClick={copy}
                aria-label="Copy YAML"
                className="shrink-0 rounded border border-ui-btn-border p-1 text-ui-t4 hover:bg-ui-hover hover:text-ui-t3"
              >
                {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
              </button>
            )}
          </DialogTitle>
          <DialogDescription className="text-[11.5px] text-ui-t4">
            {[node?.kind, apiVersion, node?.namespace].filter(Boolean).join(' · ')}
            {yaml && <span className="text-ui-t4-dim"> · managedFields hidden</span>}
          </DialogDescription>
        </DialogHeader>

        {/* A plain overflow-auto div rather than ScrollArea: Radix wraps children in a
            display:table element that sizes to content instead of the parent, which let
            long YAML lines escape the panel. This also puts scroll-themed on the element
            that actually scrolls. Horizontal scroll is deliberate — wrapping YAML would
            destroy the indentation that carries its meaning. */}
        <div className="scroll-themed min-h-0 flex-1 overflow-auto rounded-md border border-ui-hairline bg-ui-bg">
          {error ? (
            <p className="p-4 text-[12.5px] text-ui-warn-text">{error.message}</p>
          ) : isLoading ? (
            <div className="flex flex-col gap-2 p-4">
              {Array.from({ length: 12 }, (_, i) => (
                <div
                  key={i}
                  className={cn('h-3 animate-pulse rounded bg-ui-hover', i % 3 === 0 && 'w-2/3')}
                />
              ))}
            </div>
          ) : (
            <pre className="w-max p-4 font-mono text-[11.5px] leading-relaxed whitespace-pre text-ui-t3">
              {yaml}
            </pre>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
