import { useEffect, useMemo, useState } from 'react'
import { ScrollText } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { HealthPill } from '@/components/StatusPill'
import { groupByKind, infoValue } from '@/lib/resources'
import { relativeTime, shortImage } from '@/lib/format'
import type { ResourceNode, ResourceTree } from '@/api/types'

export function ResourcePanel({
  tree,
  loading,
  onSelectPod,
}: {
  tree: ResourceTree | undefined
  loading: boolean
  onSelectPod: (node: ResourceNode) => void
}) {
  const groups = useMemo(() => groupByKind(tree?.nodes ?? []), [tree])
  const [active, setActive] = useState<string>()

  // Keep the chosen tab across polls, but fall back when the app changes and
  // that kind no longer exists in the tree.
  useEffect(() => {
    if (groups.length === 0) return
    if (!active || !groups.some((g) => g.kind === active)) setActive(groups[0].kind)
  }, [groups, active])

  if (loading && !tree) {
    return (
      <Card className="min-h-0 flex-1">
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-9 w-96" />
          <Skeleton className="h-64 w-full" />
        </CardContent>
      </Card>
    )
  }

  if (groups.length === 0) {
    return (
      <Card className="min-h-0 flex-1">
        <CardContent className="grid h-40 place-items-center text-sm text-muted-foreground">
          No live resources reported for this application.
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <CardContent className="flex min-h-0 flex-1 flex-col gap-3">
        <Tabs
          value={active ?? groups[0].kind}
          onValueChange={setActive}
          className="flex min-h-0 flex-1 flex-col"
        >
          <ScrollArea className="w-full shrink-0">
            <TabsList>
              {groups.map((g) => (
                <TabsTrigger key={g.kind} value={g.kind}>
                  {g.label}
                  <span className="ml-1 text-muted-foreground">{g.nodes.length}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </ScrollArea>

          {groups.map((g) => (
            <TabsContent key={g.kind} value={g.kind} className="min-h-0 flex-1">
              <ScrollArea className="h-full rounded-md border">
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card">
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead className="w-32">Health</TableHead>
                      {g.infoColumns.map((col) => (
                        <TableHead key={col}>{col}</TableHead>
                      ))}
                      <TableHead className="w-24">Age</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {g.nodes.map((node) => (
                      <TableRow
                        key={node.uid ?? `${node.namespace}/${node.name}`}
                        onClick={g.kind === 'Pod' ? () => onSelectPod(node) : undefined}
                        className={g.kind === 'Pod' ? 'cursor-pointer' : undefined}
                      >
                        <TableCell className="font-mono text-xs">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate" title={node.name}>
                              {node.name}
                            </span>
                            {g.kind === 'Pod' && (
                              <ScrollText className="size-3.5 shrink-0 text-muted-foreground" />
                            )}
                          </span>
                          {node.images?.length ? (
                            <span
                              className="block truncate text-[11px] text-muted-foreground"
                              title={node.images.join(', ')}
                            >
                              {node.images.map(shortImage).join(', ')}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <HealthPill
                            status={node.health?.status}
                            message={node.health?.message}
                          />
                        </TableCell>
                        {g.infoColumns.map((col) => (
                          <TableCell key={col} className="text-xs whitespace-nowrap">
                            {infoValue(node, col)}
                          </TableCell>
                        ))}
                        <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                          {relativeTime(node.createdAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  )
}
