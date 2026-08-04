export function shortSha(revision?: string): string {
  if (!revision) return '—'
  // Helm chart versions and tags are not SHAs; leave them intact.
  return /^[0-9a-f]{40}$/i.test(revision) ? revision.slice(0, 7) : revision
}

export function relativeTime(iso?: string): string {
  if (!iso) return '—'
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return '—'

  const seconds = Math.round((Date.now() - then) / 1000)
  if (seconds < 0) return 'just now'
  if (seconds < 60) return `${seconds}s ago`

  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`

  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`

  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`

  const months = Math.floor(days / 30)
  if (months < 12) return `${months}mo ago`

  return `${Math.floor(days / 365)}y ago`
}

export function absoluteTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString()
}

/** `https://github.com/org/repo.git` → `org/repo` */
export function repoLabel(repoURL?: string): string {
  if (!repoURL) return '—'
  return repoURL
    .replace(/^(https?:\/\/|git@)/, '')
    .replace(/:/g, '/')
    .replace(/\.git$/, '')
    .split('/')
    .slice(1)
    .join('/')
}

export function commitUrl(repoURL?: string, revision?: string): string | undefined {
  if (!repoURL || !revision || !/^[0-9a-f]{7,40}$/i.test(revision)) return undefined
  const base = repoURL.replace(/^git@([^:]+):/, 'https://$1/').replace(/\.git$/, '')
  if (!base.startsWith('http')) return undefined
  if (base.includes('bitbucket')) return `${base}/commits/${revision}`
  return `${base}/commit/${revision}`
}

/** Strips a registry/path prefix so image tags stay readable in tables. */
export function shortImage(image: string): string {
  const [path, tag] = image.split(':')
  const name = path.split('/').pop() ?? path
  return tag ? `${name}:${tag}` : name
}

export function pluralize(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}
