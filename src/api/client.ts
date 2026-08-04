import type {
  Application,
  ApplicationList,
  ClusterList,
  PodManifest,
  ResourceRef,
  ResourceTree,
  UserInfo,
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
      'Expected JSON but got HTML — the dev proxy is not pointing at an ArgoCD server. Set ARGOCD_SERVER in .env.local and restart.',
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

  userInfo: (signal?: AbortSignal) => get<UserInfo>('/session/userinfo', signal),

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
   * Pod logs arrive as newline-delimited JSON ({"result":{"content":…}}), not plain text,
   * so the stream has to be parsed line by line even for a non-following read.
   */
  async getPodLogs(
    app: string,
    pod: { namespace?: string; name?: string },
    opts: { container?: string; tailLines?: number } = {},
    signal?: AbortSignal,
  ): Promise<string[]> {
    const q = new URLSearchParams({
      podName: pod.name ?? '',
      namespace: pod.namespace ?? '',
      tailLines: String(opts.tailLines ?? 500),
      follow: 'false',
    })
    if (opts.container) q.set('container', opts.container)

    const res = await fetch(
      `/api/v1/applications/${encodeURIComponent(app)}/pods/${encodeURIComponent(pod.name ?? '')}/logs?${q}`,
      { signal },
    )
    if (!res.ok) throw new ApiError(res.status, (await res.text()).slice(0, 400) || res.statusText)

    const raw = await res.text()
    const lines: string[] = []
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue
      try {
        const parsed = JSON.parse(line) as {
          result?: { content?: string }
          error?: { message?: string }
        }
        if (parsed.error) throw new ApiError(res.status, parsed.error.message ?? 'log stream error')
        if (parsed.result?.content !== undefined) lines.push(parsed.result.content)
      } catch (e) {
        if (e instanceof ApiError) throw e
        // A truncated trailing frame is normal; keep what parsed cleanly.
      }
    }
    return lines
  },
}
