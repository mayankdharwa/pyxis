import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from './client'
import type { ResourceRef } from './types'

/** Live cluster state drifts constantly; refetch often enough to feel current. */
const POLL_INTERVAL_MS = 10_000

export function useApplications() {
  return useQuery({
    queryKey: ['applications'],
    queryFn: ({ signal }) => api.listApplications(signal),
    refetchInterval: POLL_INTERVAL_MS,
  })
}

export function useApplication(name: string | undefined) {
  return useQuery({
    queryKey: ['application', name],
    queryFn: ({ signal }) => api.getApplication(name!, signal),
    enabled: Boolean(name),
    refetchInterval: POLL_INTERVAL_MS,
  })
}

export function useResourceTree(name: string | undefined) {
  return useQuery({
    queryKey: ['resource-tree', name],
    queryFn: ({ signal }) => api.getResourceTree(name!, signal),
    enabled: Boolean(name),
    refetchInterval: POLL_INTERVAL_MS,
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

/** Cap on buffered lines — an idle-looking pod can still log fast enough to exhaust memory. */
const MAX_LOG_LINES = 2000
/** Delay before re-opening a stream the server closed on its own (pod restart, LB idle timeout). */
const RECONNECT_DELAY_MS = 2_000

/**
 * Follows a pod's logs over a long-lived streamed response rather than polling. The initial
 * connection pulls the usual tail; a reconnect (the server closing the stream is normal, not
 * an error) asks for no backlog so lines already shown are not replayed.
 */
export function usePodLogsStream(
  app: string | undefined,
  pod: { namespace?: string; name?: string } | null,
  container: string | undefined,
) {
  const [lines, setLines] = useState<string[] | undefined>(undefined)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    if (!app || !pod?.name) return
    setLines(undefined)
    setError(null)

    const controller = new AbortController()
    let cancelled = false

    async function run() {
      let tailLines = 500
      while (!cancelled) {
        try {
          for await (const line of api.streamPodLogs(app!, pod!, { container, tailLines }, controller.signal)) {
            setLines((prev) => {
              const next = [...(prev ?? []), line]
              return next.length > MAX_LOG_LINES ? next.slice(next.length - MAX_LOG_LINES) : next
            })
          }
        } catch (e) {
          if (cancelled) return
          setError(e instanceof Error ? e : new Error(String(e)))
          return
        }
        if (cancelled) return
        tailLines = 0
        await new Promise((resolve) => setTimeout(resolve, RECONNECT_DELAY_MS))
      }
    }

    run()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [app, pod?.namespace, pod?.name, container])

  return { lines, error }
}

/**
 * The previous container instance is already dead — nothing to follow, so this is a plain
 * one-shot fetch rather than a stream, gated on `enabled` since it's only worth asking for
 * when the reader has actually opted into seeing it (and a previous instance exists).
 */
export function usePodPreviousLogs(
  app: string | undefined,
  pod: { namespace?: string; name?: string } | null,
  container: string | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['previous-logs', app, pod?.namespace, pod?.name, container],
    queryFn: async ({ signal }) => {
      const lines: string[] = []
      for await (const line of api.streamPodLogs(
        app!,
        pod!,
        { container, tailLines: 500, follow: false, previous: true },
        signal,
      )) {
        lines.push(line)
      }
      return lines
    },
    enabled: enabled && Boolean(app && pod?.name),
    retry: false,
  })
}
