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

