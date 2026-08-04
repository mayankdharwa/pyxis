import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Sidebar } from '@/components/Sidebar'
import { AppHeader } from '@/components/AppHeader'
import { AttentionBanner } from '@/components/AttentionBanner'
import { ResourcePanel } from '@/components/ResourcePanel'
import { LogsSheet } from '@/components/LogsSheet'
import { ResourceYamlDialog } from '@/components/ResourceYamlDialog'
import { useApplication, useApplications, useClusters, useResourceTree } from '@/api/queries'
import { ALL_CLUSTERS, clusterKeyOf, clusterOptions, serverNameMap } from '@/lib/clusters'
import { useTheme } from '@/lib/theme'
import type { ResourceNode } from '@/api/types'

export default function App() {
  const [cluster, setCluster] = useState(ALL_CLUSTERS)
  const [selected, setSelected] = useState<string>()
  const [logPod, setLogPod] = useState<ResourceNode | null>(null)
  const [yamlNode, setYamlNode] = useState<ResourceNode | null>(null)
  const [theme, setTheme] = useTheme()

  const queryClient = useQueryClient()
  const apps = useApplications()
  const clusters = useClusters()

  const serverToName = useMemo(() => serverNameMap(clusters.data), [clusters.data])
  const allApps = useMemo(() => apps.data ?? [], [apps.data])
  const options = useMemo(() => clusterOptions(allApps, serverToName), [allApps, serverToName])

  const visible = useMemo(
    () =>
      cluster === ALL_CLUSTERS
        ? allApps
        : allApps.filter((a) => clusterKeyOf(a, serverToName) === cluster),
    [allApps, cluster, serverToName],
  )

  const detail = useApplication(selected)
  const tree = useResourceTree(selected)
  const app = detail.data ?? visible.find((a) => a.metadata.name === selected)

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['application', selected] })
    void queryClient.invalidateQueries({ queryKey: ['resource-tree', selected] })
  }

  // Polling failed but we still hold the previous response — the table says so
  // rather than silently showing values that may have moved on.
  const stale = Boolean(tree.error && tree.data)

  return (
    <div className="flex h-screen overflow-hidden bg-ui-bg text-ui-text">
      <Sidebar
        apps={visible}
        selected={selected}
        onSelect={setSelected}
        clusters={options}
        cluster={cluster}
        onClusterChange={setCluster}
        totalApps={allApps.length}
        loading={apps.isLoading}
        error={apps.error ?? undefined}
      />

      <main className="scroll-themed min-h-0 flex-1 overflow-y-auto px-6.5 pb-10">
        {apps.error && allApps.length === 0 ? (
          <ApiErrorState message={apps.error.message} />
        ) : !selected || !app ? (
          <EmptyState hasApps={allApps.length > 0} />
        ) : (
          <>
            <AppHeader
              app={app}
              updatedAt={detail.dataUpdatedAt || apps.dataUpdatedAt}
              onRefresh={refresh}
              refreshing={tree.isFetching || detail.isFetching}
              theme={theme}
              onThemeChange={setTheme}
            />
            <AttentionBanner app={app} />
            <ResourcePanel
              tree={tree.data}
              loading={tree.isLoading}
              error={tree.data ? undefined : (tree.error ?? undefined)}
              stale={stale}
              onRetry={refresh}
              onSelectPod={setLogPod}
              onOpenYaml={setYamlNode}
            />
          </>
        )}
      </main>

      {selected && (
        <>
          <LogsSheet app={selected} pod={logPod} onClose={() => setLogPod(null)} />
          <ResourceYamlDialog
            app={selected}
            node={yamlNode}
            onClose={() => setYamlNode(null)}
          />
        </>
      )}
    </div>
  )
}

function EmptyState({ hasApps }: { hasApps: boolean }) {
  return (
    <div className="grid h-full place-items-center text-[12.5px] text-ui-t4">
      {hasApps ? 'Select an application — press / to search, j/k to move.' : 'Loading applications…'}
    </div>
  )
}

function ApiErrorState({ message }: { message: string }) {
  return (
    <div className="flex justify-center pt-20">
      <div className="max-w-lg rounded-md border border-ui-warn-border bg-[linear-gradient(to_right,var(--ui-warn-wash),var(--ui-warn-wash-2))] px-4 py-3.5">
        <div className="text-[14.5px] font-medium text-ui-warn-title">
          Could not reach the ArgoCD API
        </div>
        <p className="mt-1.5 text-[12px] break-words text-ui-warn-body">{message}</p>
        <p className="mt-1.5 text-[11.5px] text-ui-warn-faint">
          Check ARGOCD_SERVER and ARGOCD_TOKEN in .env.local. An expired session token
          returns 401.
        </p>
      </div>
    </div>
  )
}
