import { ageSeconds } from './units'

export function shortSha(revision?: string): string {
  if (!revision) return '—'
  // Helm chart versions and tags are not SHAs; leave them intact.
  return /^[0-9a-f]{40}$/i.test(revision) ? revision.slice(0, 7) : revision
}

export function relativeTime(iso?: string): string {
  const seconds = ageSeconds(iso)
  if (seconds === undefined) return '—'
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

/** `git@host:org/repo.git` → `https://host/org/repo`; undefined when no https form exists. */
function httpBase(repoURL: string): string | undefined {
  const base = repoURL.replace(/^git@([^:]+):/, 'https://$1/').replace(/\.git$/, '')
  return base.startsWith('http') ? base : undefined
}

export function commitUrl(repoURL?: string, revision?: string): string | undefined {
  if (!repoURL || !revision || !/^[0-9a-f]{7,40}$/i.test(revision)) return undefined
  const base = httpBase(repoURL)
  if (!base) return undefined
  if (base.includes('bitbucket')) return `${base}/commits/${revision}`
  return `${base}/commit/${revision}`
}

/** `registry.io:5000/team/my-service:3524eda7` → `{ name: 'my-service', tag: '3524eda7' }` */
export function parseImage(image?: string): { name: string; tag?: string } | undefined {
  if (!image) return undefined
  const withoutDigest = image.split('@')[0]
  const slash = withoutDigest.lastIndexOf('/')
  const colon = withoutDigest.lastIndexOf(':')
  // A colon before the last slash is a registry port, not a tag separator.
  const hasTag = colon > slash
  const path = hasTag ? withoutDigest.slice(0, colon) : withoutDigest
  return {
    name: path.split('/').pop() || path,
    tag: hasTag ? withoutDigest.slice(colon + 1) : undefined,
  }
}

/**
 * Commit history for one path on a branch.
 *
 * Preferred over `compareUrl` for a shared chart repo: a repo-wide compare lists
 * every app's commits, while this is scoped to the directory that actually renders
 * this application.
 */
export function pathHistoryUrl(
  repoURL?: string,
  branch?: string,
  path?: string,
): string | undefined {
  if (!repoURL || !branch || !path || path === '.') return undefined
  const base = httpBase(repoURL)
  if (!base || !base.includes('github')) return undefined
  return `${base}/commits/${branch}/${path.replace(/^\/+/, '')}`
}

/**
 * Compare view between two revisions. ArgoCD has no diff URL of its own, so this
 * points at the git host; only GitHub's `compare` path is assumed, and callers
 * fall back to the plain commit link when this returns undefined.
 */
export function compareUrl(
  repoURL?: string,
  from?: string,
  to?: string,
): string | undefined {
  if (!repoURL || !from || !to || from === to) return undefined
  const base = httpBase(repoURL)
  if (!base || !base.includes('github')) return undefined
  return `${base}/compare/${from}...${to}`
}

export function pluralize(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}
