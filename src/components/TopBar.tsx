import { Boxes, Server } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ALL_CLUSTERS } from '@/lib/clusters'

export function TopBar({
  clusters,
  cluster,
  onClusterChange,
  totalApps,
  username,
}: {
  clusters: { key: string; count: number }[]
  cluster: string
  onClusterChange: (value: string) => void
  totalApps: number
  username?: string
}) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b bg-card px-4">
      <div className="flex items-center gap-2 font-semibold tracking-tight">
        <Boxes className="size-5 text-primary" />
        <span className="hidden sm:inline">Argo Lite</span>
      </div>

      <Select value={cluster} onValueChange={onClusterChange}>
        <SelectTrigger className="w-[260px]" aria-label="Filter by cluster">
          <Server className="size-3.5 text-muted-foreground" />
          <SelectValue placeholder="All clusters" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_CLUSTERS}>
            All clusters
            <span className="ml-1 text-muted-foreground">({totalApps})</span>
          </SelectItem>
          {clusters.map(({ key, count }) => (
            <SelectItem key={key} value={key}>
              {key}
              <span className="ml-1 text-muted-foreground">({count})</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="ml-auto">
        <Tooltip>
          <TooltipTrigger>
            <Avatar className="size-8">
              <AvatarFallback>{(username ?? '?').charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
          </TooltipTrigger>
          <TooltipContent>
            {username ? `Signed in as ${username}` : 'Authenticated via API token'}
          </TooltipContent>
        </Tooltip>
      </div>
    </header>
  )
}
