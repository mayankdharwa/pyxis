import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { Sidebar } from '@/components/Sidebar'
import { AppHeader } from '@/components/AppHeader'
import { AttentionBanner } from '@/components/AttentionBanner'
import { ResourcePanel } from '@/components/ResourcePanel'
import { ResourceSheet } from '@/components/ResourceSheet'
import { useApplication, useApplications, useClusters, useResourceTree } from '@/api/queries'
import { ALL_CLUSTERS, clusterKeyOf, clusterOptions, serverNameMap } from '@/lib/clusters'
import { kindSlug, nodeRef, resolveNodeRef } from '@/lib/resources'
import { useTheme } from '@/lib/theme'
import type { ResourceNode } from '@/api/types'

export default function App() {
  const [cluster, setCluster] = useState(ALL_CLUSTERS)
  const [theme, setTheme] = useTheme()

  const navigate = useNavigate()
  const location = useLocation()
  const params = useParams()
  const [search] = useSearchParams()

  const selected = params.app
  const kind = params.kind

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

  const res = search.get('res')

  // The URL owns which resource is open; the node itself is looked up in the tree rather
  // than held in state, so a pasted link and a click reach the sheet the same way. On a
  // cold deep link the tree lands a moment later and the sheet opens then.
  const inspecting = useMemo(
    () => (res && kind ? resolveNodeRef(tree.data?.nodes ?? [], kind, res) : undefined),
    [res, kind, tree.data],
  )

  const appPath = (name: string) => `/apps/${encodeURIComponent(name)}`

  // j/k walks the sidebar, so it replaces rather than pushes: holding j would otherwise
  // bury the Back button under one entry per row passed over.
  const selectApp = (name: string, opts?: { replace?: boolean }) =>
    navigate(appPath(name), { replace: opts?.replace })

  const selectKind = (nextKind: string) => {
    if (!selected) return
    navigate(`${appPath(selected)}/${kindSlug(nextKind)}`)
  }

  const searchTo = (next: URLSearchParams, pathname = location.pathname) => {
    const qs = next.toString()
    return { pathname, search: qs ? `?${qs}` : '' }
  }

  const openInspector = (node: ResourceNode) => {
    if (!selected) return
    const next = new URLSearchParams(search)
    next.set('res', nodeRef(node))
    next.delete('tab')
    // The kind has to be named in the path, not inherited from it: `res` is resolved
    // against that segment, and /apps/<app> has none — the table falls back to the first
    // tab on its own, so a row can be clicked while the URL still says nothing about kind.
    navigate(searchTo(next, `${appPath(selected)}/${kindSlug(node.kind ?? '')}`), {
      state: { inspector: true },
    })
  }

  const closeInspector = () => {
    // Undo the entry that opened the sheet, so Back closes it instead of re-opening it.
    // A deep link has no such entry to undo — drop the params in place instead.
    if ((location.state as { inspector?: boolean } | null)?.inspector) {
      navigate(-1)
      return
    }
    const next = new URLSearchParams(search)
    next.delete('res')
    next.delete('tab')
    navigate(searchTo(next), { replace: true })
  }

  const selectTab = (tab: string) => {
    const next = new URLSearchParams(search)
    next.set('tab', tab)
    // Replace, carrying the open-marker forward: switching tabs is a toggle inside the
    // sheet rather than a destination, and dropping the marker would strand closeInspector.
    navigate(searchTo(next), { replace: true, state: location.state })
  }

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
        onSelect={selectApp}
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
        ) : selected && !app && detail.isError ? (
          // Only reachable by URL — a click can only select an app that exists. Saying so
          // beats the generic empty state, which would read as "nothing selected".
          <NotFoundState name={selected} message={detail.error.message} />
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
              kind={kind}
              onKindChange={selectKind}
              onRetry={refresh}
              onInspect={openInspector}
            />
          </>
        )}
      </main>

      {selected && (
        <ResourceSheet
          app={selected}
          node={inspecting ?? null}
          tab={search.get('tab') ?? undefined}
          onTabChange={selectTab}
          onClose={closeInspector}
        />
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

function NotFoundState({ name, message }: { name: string; message: string }) {
  return (
    <div className="flex justify-center pt-20">
      <div className="max-w-lg rounded-md border border-ui-hairline bg-ui-panel px-4 py-3.5">
        <div className="text-[14.5px] font-medium text-ui-text">
          No application named <span className="font-mono text-ui-name">{name}</span>
        </div>
        <p className="mt-1.5 text-[12px] text-ui-t4">
          It may have been renamed or deleted, or the link may be for a different ArgoCD
          instance. Pick one from the sidebar.
        </p>
        <p className="mt-1.5 text-[11.5px] break-words text-ui-t4-dim">{message}</p>
      </div>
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
          Check the server URL and token: re-run ./pyxis add, or edit .env.local if you
          started with npm run dev. An expired session token returns 401.
        </p>
      </div>
    </div>
  )
}
