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
      <SheetContent side="right" className="flex w-full flex-col gap-3 sm:max-w-3xl">
        <SheetHeader className="gap-1">
          <SheetTitle className="font-mono text-sm">{pod?.name}</SheetTitle>
          <SheetDescription>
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

        <ScrollArea className="mx-4 mb-4 min-h-0 flex-1 rounded-md border bg-muted/30">
          {error ? (
            <p className="flex items-start gap-2 p-4 text-sm text-red-600 dark:text-red-400">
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
            <p className="p-4 text-sm text-muted-foreground">No log output.</p>
          ) : (
            <pre className="p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">
              {lines.join('\n')}
            </pre>
          )}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}
