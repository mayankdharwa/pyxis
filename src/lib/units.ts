/** Value plus its unit, kept separate so the unit can render at T4. */
export interface Measure {
  value: string
  unit: string
  /** Raw machine value, for the `title` attribute. */
  raw: string
}

/**
 * ArgoCD reports pod cpu/memory as Kubernetes `Quantity.MilliValue()` — i.e.
 * thousandths. `cpu 2000` is 2 vCPU and `memory 3221225472000` is 3 GiB, which
 * is why both divide by 1000 before formatting. If a future ArgoCD switches to
 * whole units these read 1000× low, and the raw value is in `title` to make
 * that immediately obvious.
 */
export function formatCpu(rawValue: string): Measure | undefined {
  const milli = Number(rawValue)
  if (!Number.isFinite(milli)) return undefined

  if (milli === 0) return { value: '0', unit: '', raw: rawValue }
  if (milli < 1000) return { value: String(Math.round(milli)), unit: 'm', raw: rawValue }

  const cores = milli / 1000
  return {
    value: trimZeros(cores.toFixed(cores < 10 ? 1 : 0)),
    unit: 'vCPU',
    raw: rawValue,
  }
}

const MEMORY_UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB']

export function formatMemory(rawValue: string): Measure | undefined {
  const milli = Number(rawValue)
  if (!Number.isFinite(milli)) return undefined

  let bytes = milli / 1000
  if (bytes === 0) return { value: '0', unit: '', raw: rawValue }

  let unit = 0
  while (bytes >= 1024 && unit < MEMORY_UNITS.length - 1) {
    bytes /= 1024
    unit += 1
  }

  return {
    value: trimZeros(bytes.toFixed(1)),
    unit: MEMORY_UNITS[unit],
    raw: rawValue,
  }
}

function trimZeros(value: string): string {
  return value.replace(/\.0$/, '')
}

/** Whole seconds since `iso`; undefined when absent or unparseable. */
export function ageSeconds(iso?: string): number | undefined {
  if (!iso) return undefined
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return undefined
  return Math.round((Date.now() - then) / 1000)
}

/** Compact relative age: `now`, `4m`, `3h`, `18d`. Spec §3.5. */
export function compactAge(iso?: string): string {
  const seconds = ageSeconds(iso)
  if (seconds === undefined) return '—'
  if (seconds < 45) return 'now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`

  const hours = Math.floor(seconds / 3600)
  if (hours < 24) return `${hours}h`

  const days = Math.floor(hours / 24)
  if (days < 365) return `${days}d`

  return `${Math.floor(days / 365)}y`
}

/** Restarts: 0 is provenance, 1–4 is state, >=5 is an anomaly. Spec §3.5. */
export function restartTier(count: number): 'quiet' | 'state' | 'warn' {
  if (count >= 5) return 'warn'
  return count >= 1 ? 'state' : 'quiet'
}

/**
 * Longest shared prefix across pod names, trimmed back to a `-` boundary so the
 * dimmed part is the ReplicaSet stem rather than an arbitrary cut mid-hash.
 */
export function sharedPrefix(names: string[]): string {
  if (names.length < 2) return ''

  let end = 0
  const first = names[0]
  outer: for (; end < first.length; end += 1) {
    for (const name of names) {
      if (name[end] !== first[end]) break outer
    }
  }

  const boundary = first.lastIndexOf('-', end)
  return boundary > 0 ? first.slice(0, boundary + 1) : ''
}
