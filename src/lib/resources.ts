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

