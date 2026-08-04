import { useMemo, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { TopBar } from '@/components/TopBar'
import { AppList } from '@/components/AppList'
import { AppSummary, AppSummarySkeleton } from '@/components/AppSummary'
import { ResourcePanel } from '@/components/ResourcePanel'
import { LogsSheet } from '@/components/LogsSheet'
import {
  useApplication,
  useApplications,
  useClusters,
  useResourceTree,
  useUserInfo,
} from '@/api/queries'
import { ALL_CLUSTERS, clusterKeyOf, clusterOptions, serverNameMap } from '@/lib/clusters'
import type { ResourceNode } from '@/api/types'

export default function App() {
  const [cluster, setCluster] = useState(ALL_CLUSTERS)
  const [selected, setSelected] = useState<string>()
  const [logPod, setLogPod] = useState<ResourceNode | null>(null)

  const queryClient = useQueryClient()
  const apps = useApplications()
  const clusters = useClusters()
  const user = useUserInfo()

  const serverToName = useMemo(() => serverNameMap(clusters.data), [clusters.data])
  // Stable identity while loading, so the memos below actually memoize.
  const allApps = useMemo(() => apps.data ?? [], [apps.data])

  const options = useMemo(() => clusterOptions(allApps, serverToName), [allApps, serverToName])

  const visible = useMemo(
    () =>
      cluster === ALL_CLUSTERS
        ? allApps
        : allApps.filter((a) => clusterKeyOf(a, serverToName) === cluster),
    [allApps, cluster, serverToName],
  )

  // The list endpoint already returns full Application objects, so the summary can
  // render from it immediately while the detail query refreshes on its own cadence.
  const detail = useApplication(selected)
  const tree = useResourceTree(selected)
  const app = detail.data ?? visible.find((a) => a.metadata.name === selected)

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['application', selected] })
    void queryClient.invalidateQueries({ queryKey: ['resource-tree', selected] })
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <TopBar
        clusters={options}
        cluster={cluster}
        onClusterChange={setCluster}
        totalApps={allApps.length}
        username={user.data?.username}
      />

      <div className="flex min-h-0 flex-1">
        <AppList
          apps={visible}
          selected={selected}
          onSelect={setSelected}
          loading={apps.isLoading}
        />

        <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3">
          {apps.error ? (
            <ErrorState message={apps.error.message} />
          ) : !selected ? (
            <EmptyState />
          ) : !app ? (
            <AppSummarySkeleton />
          ) : (
            <>
              <AppSummary app={app} onRefresh={refresh} refreshing={tree.isFetching} />
              <ResourcePanel tree={tree.data} loading={tree.isLoading} onSelectPod={setLogPod} />
            </>
          )}
        </main>
      </div>

      {selected && <LogsSheet app={selected} pod={logPod} onClose={() => setLogPod(null)} />}
    </div>
  )
}

function EmptyState() {
  return (
    <div className="grid flex-1 place-items-center text-sm text-muted-foreground">
      Select an application to see its details.
    </div>
  )
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex flex-1 items-start justify-center pt-16">
      <div className="flex max-w-lg items-start gap-2 rounded-md border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-400">
        <AlertCircle className="mt-0.5 size-4 shrink-0" />
        <div className="flex flex-col gap-1">
          <span className="font-medium">Could not reach the ArgoCD API</span>
          <span className="break-words opacity-90">{message}</span>
          <span className="opacity-75">
            Check ARGOCD_SERVER and ARGOCD_TOKEN in .env.local, then restart the dev server.
          </span>
        </div>
      </div>
    </div>
  )
}
