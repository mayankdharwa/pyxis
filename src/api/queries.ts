import { useQuery } from '@tanstack/react-query'
import { api } from './client'
import type { ResourceRef } from './types'

/** Live cluster state drifts constantly; refetch often enough to feel current. */
const LIVE = 10_000

export function useApplications() {
  return useQuery({
    queryKey: ['applications'],
    queryFn: ({ signal }) => api.listApplications(signal),
    refetchInterval: LIVE,
  })
}

export function useApplication(name: string | undefined) {
  return useQuery({
    queryKey: ['application', name],
    queryFn: ({ signal }) => api.getApplication(name!, signal),
    enabled: Boolean(name),
    refetchInterval: LIVE,
  })
}

export function useResourceTree(name: string | undefined) {
  return useQuery({
    queryKey: ['resource-tree', name],
    queryFn: ({ signal }) => api.getResourceTree(name!, signal),
    enabled: Boolean(name),
    refetchInterval: LIVE,
  })
}

export function useClusters() {
  return useQuery({
    queryKey: ['clusters'],
    queryFn: ({ signal }) => api.listClusters(signal),
    staleTime: 5 * 60_000,
    // A token without cluster RBAC still lists apps; the dropdown just falls back
    // to destination values, so a failure here must not surface as an error.
    retry: false,
  })
}

export function useUserInfo() {
  return useQuery({
    queryKey: ['userinfo'],
    queryFn: ({ signal }) => api.userInfo(signal),
    staleTime: Infinity,
    retry: false,
  })
}

/** Live manifest for the YAML viewer. Config, not live state — so it is not polled. */
export function useResourceManifest(app: string | undefined, ref: ResourceRef | null) {
  return useQuery({
    queryKey: ['resource', app, ref?.group, ref?.version, ref?.kind, ref?.namespace, ref?.name],
    queryFn: ({ signal }) => api.getResource(app!, ref!, signal),
    enabled: Boolean(app && ref?.name),
    retry: false,
  })
}

export function usePod(app: string | undefined, ref: { namespace?: string; name?: string } | null) {
  return useQuery({
    queryKey: ['pod', app, ref?.namespace, ref?.name],
    queryFn: ({ signal }) => api.getPod(app!, ref!, signal),
    enabled: Boolean(app && ref?.name),
  })
}

export function usePodLogs(
  app: string | undefined,
  pod: { namespace?: string; name?: string } | null,
  container: string | undefined,
) {
  return useQuery({
    queryKey: ['logs', app, pod?.namespace, pod?.name, container],
    queryFn: ({ signal }) => api.getPodLogs(app!, pod!, { container, tailLines: 500 }, signal),
    enabled: Boolean(app && pod?.name),
    refetchInterval: LIVE,
    retry: false,
  })
}
