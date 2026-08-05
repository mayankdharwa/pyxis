import type { ResourceNode } from '@/api/types'
import { formatCpu, formatMemory, type Measure } from './units'

export interface ColumnSpec {
  id: string
  header: string
  /** CSS grid track for this column. */
  track: string
  /** Candidate `info` pair names, tried in order and matched case-insensitively. */
  info?: string[]
  numeric?: boolean
  mono?: boolean
  /**
   * Marks columns needing special rendering, sorting or filtering. `status` renders
   * like any other info column; the marker exists so the status filter can find it
   * without matching on a header string.
   */
  kind?: 'cpu' | 'memory' | 'restarts' | 'age' | 'health' | 'name' | 'status'
}

/**
 * Pods get the fixed column set from spec §3.5. Other kinds fall back to whatever
 * `info` pairs ArgoCD attaches, so an unfamiliar kind still renders something.
 */
const POD_COLUMNS: ColumnSpec[] = [
  { id: 'name', header: 'Name', track: 'minmax(280px,2.2fr)', kind: 'name' },
  { id: 'health', header: 'Health', track: '120px', kind: 'health' },
  {
    id: 'status',
    header: 'Status',
    track: '120px',
    info: ['Status Reason', 'Status'],
    kind: 'status',
  },
  { id: 'node', header: 'Node', track: 'minmax(170px,1fr)', info: ['Node'], mono: true },
  { id: 'ready', header: 'Ready', track: '76px', info: ['Containers', 'Ready'], numeric: true },
  { id: 'cpu', header: 'CPU', track: '78px', info: ['Cpu', 'CPU'], numeric: true, kind: 'cpu' },
  {
    id: 'memory',
    header: 'Memory',
    track: '92px',
    info: ['Memory'],
    numeric: true,
    kind: 'memory',
  },
  {
    id: 'restarts',
    header: 'Restarts',
    track: '96px',
    info: ['Restart Count', 'Restarts'],
    numeric: true,
    kind: 'restarts',
  },
  { id: 'age', header: 'Age', track: '78px', numeric: true, kind: 'age' },
]

export function columnsFor(kind: string, nodes: ResourceNode[]): ColumnSpec[] {
  if (kind === 'Pod') return POD_COLUMNS

  const seen: string[] = []
  for (const node of nodes) {
    for (const pair of node.info ?? []) {
      if (pair.name && !seen.includes(pair.name)) seen.push(pair.name)
    }
  }

  return [
    { id: 'name', header: 'Name', track: 'minmax(280px,2.2fr)', kind: 'name' },
    { id: 'health', header: 'Health', track: '120px', kind: 'health' },
    ...seen.map((name) => ({
      id: name,
      header: name,
      track: 'minmax(110px,1fr)',
      info: [name],
    })),
    { id: 'age', header: 'Age', track: '78px', numeric: true, kind: 'age' },
  ]
}

export function gridTemplate(columns: ColumnSpec[]): string {
  return columns.map((c) => c.track).join(' ')
}

/** Raw `info` value, or undefined when the pair is absent. */
export function rawInfo(node: ResourceNode, names?: string[]): string | undefined {
  if (!names) return undefined
  for (const name of names) {
    const hit = node.info?.find((p) => p.name?.toLowerCase() === name.toLowerCase())
    if (hit?.value !== undefined && hit.value !== '') return hit.value
  }
  return undefined
}

/** Formatted display value, split into value + unit so the unit can render at T4. */
export function cellMeasure(node: ResourceNode, column: ColumnSpec): Measure | undefined {
  const raw = rawInfo(node, column.info)
  if (raw === undefined) return undefined
  if (column.kind === 'cpu') return formatCpu(raw)
  if (column.kind === 'memory') return formatMemory(raw)
  return { value: raw, unit: '', raw }
}

const HEALTH_RANK: Record<string, number> = {
  Degraded: 0,
  Missing: 1,
  Unknown: 2,
  Progressing: 3,
  Suspended: 4,
  Healthy: 5,
}

/** Sort value for a column — numbers stay numeric so 10 does not precede 9. */
export function sortValue(node: ResourceNode, column: ColumnSpec): number | string {
  switch (column.kind) {
    case 'name':
      return node.name ?? ''
    case 'health':
      return HEALTH_RANK[node.health?.status ?? 'Unknown'] ?? 9
    case 'age':
      return node.createdAt ? new Date(node.createdAt).getTime() : 0
    case 'cpu':
    case 'memory':
    case 'restarts': {
      const raw = rawInfo(node, column.info)
      return raw === undefined ? -1 : Number(raw)
    }
    default: {
      const raw = rawInfo(node, column.info)
      if (raw === undefined) return column.numeric ? -1 : ''
      // "1/1" and similar sort by their leading number.
      const leading = Number.parseFloat(raw)
      return column.numeric && Number.isFinite(leading) ? leading : raw
    }
  }
}
