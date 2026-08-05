/**
 * Subset of the ArgoCD v1 API shapes this UI reads.
 * Field names match the wire format exactly — do not rename.
 */

export type HealthStatus =
  | 'Healthy'
  | 'Progressing'
  | 'Degraded'
  | 'Suspended'
  | 'Missing'
  | 'Unknown'

export type SyncStatus = 'Synced' | 'OutOfSync' | 'Unknown'

export type OperationPhase = 'Running' | 'Succeeded' | 'Failed' | 'Error' | 'Terminating'

export interface HealthState {
  status?: HealthStatus
  message?: string
}

export interface Destination {
  server?: string
  name?: string
  namespace?: string
}

export interface AppSource {
  repoURL?: string
  path?: string
  targetRevision?: string
  chart?: string
}

export interface RevisionHistory {
  revision?: string
  revisions?: string[]
  deployedAt?: string
  deployStartedAt?: string
  id?: number
  source?: AppSource
  initiatedBy?: { username?: string; automated?: boolean }
}

export interface OperationState {
  phase?: OperationPhase
  message?: string
  startedAt?: string
  finishedAt?: string
  operation?: {
    sync?: { revision?: string; revisions?: string[] }
    initiatedBy?: { username?: string; automated?: boolean }
  }
  syncResult?: { revision?: string; source?: AppSource }
}

export interface Application {
  metadata: {
    name: string
    namespace?: string
    creationTimestamp?: string
    labels?: Record<string, string>
    annotations?: Record<string, string>
  }
  spec: {
    project?: string
    source?: AppSource
    sources?: AppSource[]
    destination?: Destination
    syncPolicy?: { automated?: { prune?: boolean; selfHeal?: boolean } }
  }
  status?: {
    /**
     * Per-resource sync/health rollup, included in the list response — which is
     * what lets the sidebar summarise pod trouble without a request per app.
     */
    resources?: {
      group?: string
      version?: string
      kind?: string
      namespace?: string
      name?: string
      status?: SyncStatus
      health?: HealthState
    }[]
    /** Revision ArgoCD last compared against — i.e. latest known for targetRevision. */
    sync?: { status?: SyncStatus; revision?: string; revisions?: string[] }
    health?: HealthState
    history?: RevisionHistory[]
    operationState?: OperationState
    reconciledAt?: string
    sourceType?: string
    summary?: { images?: string[]; externalURLs?: string[] }
    conditions?: { type?: string; message?: string }[]
  }
}

export interface ApplicationList {
  items: Application[] | null
}

export interface ResourceRef {
  group?: string
  version?: string
  kind?: string
  namespace?: string
  name?: string
  uid?: string
}

/** A node in the app's live resource tree. `info` carries kind-specific display pairs. */
export interface ResourceNode extends ResourceRef {
  parentRefs?: ResourceRef[]
  info?: { name?: string; value?: string }[]
  health?: HealthState
  createdAt?: string
  images?: string[]
  resourceVersion?: string
  networkingInfo?: {
    targetLabels?: Record<string, string>
    /** What an Ingress or Service resolves to — a Service's backing pods, an Ingress's backing Service. */
    targetRefs?: ResourceRef[]
    /** A pod's own labels, present so a Service's `targetLabels` selector can be matched against it. */
    labels?: Record<string, string>
    externalURLs?: string[]
  }
}

export interface ResourceTree {
  nodes?: ResourceNode[]
  orphanedNodes?: ResourceNode[]
}

export interface Cluster {
  server?: string
  name?: string
  connectionState?: { status?: string; message?: string }
}

export interface ClusterList {
  items: Cluster[] | null
}

/** Minimal Pod manifest fields — used to populate the container picker for logs. */
export interface PodManifest {
  spec?: {
    containers?: { name: string }[]
    initContainers?: { name: string }[]
  }
  status?: {
    phase?: string
    containerStatuses?: {
      name: string
      ready?: boolean
      restartCount?: number
      state?: Record<string, unknown>
    }[]
  }
}
