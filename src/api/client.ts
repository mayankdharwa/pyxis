import type {
  Application,
  ApplicationList,
  ClusterList,
  PodManifest,
  ResourceRef,
  ResourceTree,
} from './types'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    signal,
    headers: { accept: 'application/json' },
  })

  if (!res.ok) {
    const body = await res.text()
    // ArgoCD errors come back as {error, code, message}; fall back to raw text.
    let detail = body
    try {
      const parsed = JSON.parse(body) as { error?: string; message?: string }
      detail = parsed.message || parsed.error || body
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, detail.slice(0, 400) || res.statusText)
  }

  // With no proxy configured, /api/v1/* hits Vite's SPA fallback and returns HTML.
  // Say so plainly rather than surfacing a JSON parse error.
  const contentType = res.headers.get('content-type') ?? ''
  if (!contentType.includes('json')) {
    throw new ApiError(
      res.status,
      'Expected JSON but got HTML — the dev proxy is not pointing at an ArgoCD server. Start it with ./pyxis connect <name>, or set ARGOCD_SERVER in .env.local and restart.',
    )
  }

  return res.json() as Promise<T>
}

export const api = {
  listApplications: (signal?: AbortSignal) =>
    get<ApplicationList>('/applications', signal).then((r) => r.items ?? []),

  getApplication: (name: string, signal?: AbortSignal) =>
    get<Application>(`/applications/${encodeURIComponent(name)}`, signal),

  getResourceTree: (name: string, signal?: AbortSignal) =>
    get<ResourceTree>(`/applications/${encodeURIComponent(name)}/resource-tree`, signal),

  listClusters: (signal?: AbortSignal) =>
    get<ClusterList>('/clusters', signal).then((r) => r.items ?? []),

  /**
   * Live manifest for one resource. ArgoCD returns it as a JSON string, so the
   * parse is ours; `group` is empty for core kinds and must still be sent.
   */
  async getResource(app: string, ref: ResourceRef, signal?: AbortSignal): Promise<unknown> {
    const q = new URLSearchParams({
      namespace: ref.namespace ?? '',
      resourceName: ref.name ?? '',
      version: ref.version ?? 'v1',
      kind: ref.kind ?? '',
      group: ref.group ?? '',
    })
    const { manifest } = await get<{ manifest: string }>(
      `/applications/${encodeURIComponent(app)}/resource?${q}`,
      signal,
    )
    return JSON.parse(manifest)
  },

  getPod: (app: string, ref: { namespace?: string; name?: string }, signal?: AbortSignal) =>
    api.getResource(
      app,
      { ...ref, kind: 'Pod', version: 'v1', group: '' },
      signal,
    ) as Promise<PodManifest>,

  /**
   * Pod logs arrive as newline-delimited JSON ({"result":{"content":…}}) over a response
   * body that `follow=true` keeps open, so lines are yielded as the server flushes them
   * rather than read all at once.
   */
  async *streamPodLogs(
    app: string,
    pod: { namespace?: string; name?: string },
    opts: { container?: string; tailLines?: number; follow?: boolean; previous?: boolean } = {},
    signal?: AbortSignal,
  ): AsyncGenerator<string> {
    const q = new URLSearchParams({
      podName: pod.name ?? '',
      namespace: pod.namespace ?? '',
      tailLines: String(opts.tailLines ?? 500),
      follow: String(opts.follow ?? true),
    })
    if (opts.container) q.set('container', opts.container)
    // The previous container instance is already dead, so there's nothing to follow —
    // callers pass follow: false alongside this.
    if (opts.previous) q.set('previous', 'true')

    const res = await fetch(
      `/api/v1/applications/${encodeURIComponent(app)}/pods/${encodeURIComponent(pod.name ?? '')}/logs?${q}`,
      { signal },
    )
    if (!res.ok) throw new ApiError(res.status, (await res.text()).slice(0, 400) || res.statusText)
    if (!res.body) throw new ApiError(res.status, 'Streaming is not supported in this browser')

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) return
        buffer += decoder.decode(value, { stream: true })
        const parts = buffer.split('\n')
        buffer = parts.pop() ?? ''

        for (const part of parts) {
          if (!part.trim()) continue
          let parsed: { result?: { content?: string }; error?: { message?: string } }
          try {
            parsed = JSON.parse(part)
          } catch {
            // A malformed frame shouldn't kill an otherwise-live connection; skip it.
            continue
          }
          if (parsed.error) throw new ApiError(res.status, parsed.error.message ?? 'log stream error')
          if (parsed.result?.content !== undefined) yield parsed.result.content
        }
      }
    } finally {
      reader.cancel().catch(() => {})
    }
  },
}
