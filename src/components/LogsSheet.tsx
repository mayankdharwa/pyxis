import { useEffect, useState } from 'react'
import { AlertCircle } from 'lucide-react'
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
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { usePod, usePodLogs } from '@/api/queries'
import type { ResourceNode } from '@/api/types'

export function LogsSheet({
  app,
  pod,
  onClose,
}: {
  app: string
  pod: ResourceNode | null
  onClose: () => void
}) {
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
  }, [pod?.name])

  const selected = container ?? containers[0]
  const { data: lines, error, isFetching } = usePodLogs(app, pod, selected)

  return (
    <Sheet open={pod !== null} onOpenChange={(open) => !open && onClose()}>
      {/* The width classes need the data-[side=right] prefix to override the base
          sheet's own w-3/4 / sm:max-w-sm — tailwind-merge treats a different
          modifier chain as a separate utility and keeps both. */}
      <SheetContent
        side="right"
        className="flex flex-col gap-3 border-l-ui-hairline bg-ui-panel data-[side=right]:w-[min(1100px,95vw)] data-[side=right]:sm:max-w-none"
      >
        <SheetHeader className="gap-1">
          <SheetTitle className="font-mono text-[13px] text-ui-name">{pod?.name}</SheetTitle>
          <SheetDescription className="text-[11.5px] text-ui-t4">
            {pod?.namespace}
            {isFetching && ' · refreshing'}
          </SheetDescription>
        </SheetHeader>

        {containers.length > 1 && (
          <div className="px-4">
            <Select value={selected} onValueChange={setContainer}>
              <SelectTrigger className="w-full">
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
          </div>
        )}

        <ScrollArea className="scroll-themed mx-4 mb-4 min-h-0 flex-1 rounded-md border border-ui-hairline bg-ui-bg">
          {error ? (
            <p className="flex items-start gap-2 p-4 text-[12.5px] text-ui-warn-text">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {error.message}
            </p>
          ) : lines === undefined ? (
            <div className="flex flex-col gap-2 p-4">
              {Array.from({ length: 10 }, (_, i) => (
                <Skeleton key={i} className="h-3 w-full" />
              ))}
            </div>
          ) : lines.length === 0 ? (
            <p className="p-4 text-[12.5px] text-ui-t4">No log output.</p>
          ) : (
            // overflow-wrap:anywhere so long unbroken JSON payloads wrap instead of
            // overflowing horizontally; whitespace-pre-wrap alone only breaks on spaces.
            <pre className="p-4 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-ui-t3 [overflow-wrap:anywhere]">
              {lines.join('\n')}
            </pre>
          )}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}
