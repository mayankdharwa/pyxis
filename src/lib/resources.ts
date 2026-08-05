import type { ResourceNode } from '../api/types'

/** Kinds a developer looks at first; anything else sorts after these, alphabetically. */
const KIND_ORDER = [
  'Pod',
  'Deployment',
  'Rollout',
  'StatefulSet',
  'DaemonSet',
  'Job',
  'CronJob',
  'Service',
  'Ingress',
  'HorizontalPodAutoscaler',
  'ConfigMap',
  'Secret',
  'PersistentVolumeClaim',
  'ReplicaSet',
]

const KIND_LABELS: Record<string, string> = {
  CronJob: 'Crons',
  Ingress: 'Ingress',
  HorizontalPodAutoscaler: 'HPAs',
  PersistentVolumeClaim: 'PVCs',
  ServiceAccount: 'Service Accounts',
  PodDisruptionBudget: 'PDBs',
}

export function kindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? `${kind}s`
}

/**
 * URL segment for a kind — derived from `kind`, never from `kindLabel`. Labels are display
 * strings built by naive pluralisation (`Endpoints` → `Endpointss`) and are safe to correct
 * whenever someone notices; a URL gets pasted into tickets, so correcting one breaks links.
 * Lowercasing round-trips for every kind the resource tree can report, CRDs included.
 */
export function kindSlug(kind: string): string {
  return kind.toLowerCase()
}

/** `?res=` value for a node: `namespace/name`, or bare `name` when cluster-scoped. */
export function nodeRef(node: ResourceNode): string {
  return node.namespace ? `${node.namespace}/${node.name}` : (node.name ?? '')
}

/**
 * Resolves a `?res=` value back to a live tree node, so the URL never has to carry the full
 * five-field resource ref — kind comes from the path segment and the rest of the ref comes
 * from the node itself. Neither a namespace nor a name may contain `/`, so one split is exact.
 */
export function resolveNodeRef(
  nodes: ResourceNode[],
  slug: string,
  ref: string,
): ResourceNode | undefined {
  const cut = ref.indexOf('/')
  const namespace = cut === -1 ? undefined : ref.slice(0, cut)
  const name = cut === -1 ? ref : ref.slice(cut + 1)
  return nodes.find(
    (node) =>
      kindSlug(node.kind ?? '') === slug.toLowerCase() &&
      node.name === name &&
      (node.namespace || undefined) === namespace,
  )
}

export type PodWorkload = 'Api' | 'Worker' | 'Job' | 'CronJob' | 'Other'

/** Looks up resource-tree nodes by uid, so an owner ref can be resolved back to its node. */
export function indexByUid(nodes: ResourceNode[]): Map<string, ResourceNode> {
  const index = new Map<string, ResourceNode>()
  for (const node of nodes) if (node.uid) index.set(node.uid, node)
  return index
}

const refKey = (ref: { namespace?: string; name?: string }) => `${ref.namespace ?? ''}/${ref.name ?? ''}`

/**
 * Pods an Ingress actually routes HTTP traffic to — found the same way kube-proxy would:
 * Ingress → backing Service (`targetRefs`) → pods matching that Service's selector
 * (`targetLabels`, checked against each pod's own `labels`). A Service with no Ingress in
 * front (e.g. one that only exists for Prometheus to scrape /metrics) does not count, so a
 * worker Deployment that merely happens to have *a* Service stays out of this set.
 */
export function apiPodUids(nodes: ResourceNode[]): Set<string> {
  const frontedServices = new Set(
    nodes
      .filter((n) => n.kind === 'Ingress')
      .flatMap((n) => n.networkingInfo?.targetRefs ?? [])
      .filter((ref) => ref.kind === 'Service')
      .map(refKey),
  )

  const selectors = nodes
    .filter((n) => n.kind === 'Service' && frontedServices.has(refKey(n)))
    .map((n) => n.networkingInfo?.targetLabels)
    .filter((labels): labels is Record<string, string> =>
      Boolean(labels && Object.keys(labels).length > 0),
    )

  const uids = new Set<string>()
  for (const node of nodes) {
    if (node.kind !== 'Pod' || !node.uid) continue
    const labels = node.networkingInfo?.labels
    if (!labels) continue
    if (selectors.some((sel) => Object.entries(sel).every(([k, v]) => labels[k] === v))) {
      uids.add(node.uid)
    }
  }
  return uids
}

/**
 * Classifies a pod by what created it and, for the long-running case, by what routes traffic
 * to it — both are owner/networking facts from the resource tree, not naming or labelling
 * guesses. A pod owned by neither a Job nor a ReplicaSet (StatefulSet, DaemonSet, bare pod)
 * is Other rather than assumed to be Job-like or Api-like.
 */
export function podWorkload(
  pod: ResourceNode,
  nodesByUid: Map<string, ResourceNode>,
  apiPods: Set<string>,
): PodWorkload {
  const jobRef = pod.parentRefs?.find((ref) => ref.kind === 'Job')
  if (jobRef) {
    const job = jobRef.uid ? nodesByUid.get(jobRef.uid) : undefined
    const ownedByCronJob = job?.parentRefs?.some((ref) => ref.kind === 'CronJob') ?? false
    return ownedByCronJob ? 'CronJob' : 'Job'
  }
  const isReplicaSetManaged = pod.parentRefs?.some((ref) => ref.kind === 'ReplicaSet') ?? false
  if (!isReplicaSetManaged) return 'Other'
  return pod.uid && apiPods.has(pod.uid) ? 'Api' : 'Worker'
}

export interface KindGroup {
  kind: string
  label: string
  nodes: ResourceNode[]
}

/** Buckets the resource tree by kind so each becomes a tab. Columns come from `columnsFor`. */
export function groupByKind(nodes: ResourceNode[]): KindGroup[] {
  const buckets = new Map<string, ResourceNode[]>()
  for (const node of nodes) {
    const kind = node.kind
    if (!kind) continue
    const existing = buckets.get(kind)
    if (existing) existing.push(node)
    else buckets.set(kind, [node])
  }

  const groups: KindGroup[] = []
  for (const [kind, kindNodes] of buckets) {
    kindNodes.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
    groups.push({ kind, label: kindLabel(kind), nodes: kindNodes })
  }

  return groups.sort((a, b) => {
    const ai = KIND_ORDER.indexOf(a.kind)
    const bi = KIND_ORDER.indexOf(b.kind)
    if (ai !== -1 && bi !== -1) return ai - bi
    if (ai !== -1) return -1
    if (bi !== -1) return 1
    return a.kind.localeCompare(b.kind)
  })
}

