# Argo Lite

A simplified, read-only ArgoCD UI for developers. One screen: pick an application,
see what commit is deployed versus what is latest, and drill into its live Kubernetes
resources.

## Setup

```sh
npm install
cp .env.example .env.local   # then fill in ARGOCD_SERVER and ARGOCD_TOKEN
npm run dev                  # http://localhost:5273
```

Generate a token with:

```sh
argocd account generate-token --account <account>
```

The token is read by `vite.config.ts` and attached to requests by the dev proxy, so it
never reaches the browser bundle. `.env.local` is gitignored.

> The proxy is only configured when `ARGOCD_SERVER` is set. Vite watches `.env.local`
> and restarts itself when it changes, so no manual restart is needed.

## How it talks to ArgoCD

The browser calls `/api/v1/*` on the dev server, which proxies to `ARGOCD_SERVER` with
the bearer token attached. `secure: false` is set because ArgoCD is commonly fronted by
a self-signed certificate.

Endpoints used, all read-only:

| Purpose | Endpoint |
| --- | --- |
| Application list | `GET /applications` |
| Selected application | `GET /applications/{name}` |
| Live resources | `GET /applications/{name}/resource-tree` |
| Resource manifest (YAML modal, pod container names) | `GET /applications/{name}/resource` |
| Pod logs | `GET /applications/{name}/pods/{pod}/logs` |
| Cluster names | `GET /clusters` |
| Signed-in user | `GET /session/userinfo` |

`/clusters` and `/session/userinfo` are allowed to fail — a token without that RBAC
still gets a working app list, and the cluster dropdown falls back to the raw
`spec.destination` values.

## Drift is `sync.status`, never a SHA comparison

This is the one thing to understand before touching `attention.ts` or
`AttentionBanner.tsx`, because getting it wrong is silent and looks plausible.

The two revisions on an Application mean different things:

- `status.sync.revision` — the revision ArgoCD last **compared against**: the resolved
  SHA of `targetRevision`, i.e. **repository HEAD**.
- highest-`id` entry in `status.history` — the revision actually **rolled out**.

A chart repo that holds many applications on one branch has a *shared* HEAD. Deploying
any single app moves it, and every other app in that repo immediately has
`sync.revision != history[].revision` while nothing about those apps changed. Treating
that inequality as drift lights up the whole fleet — this is the common case, not an
edge case, and it is why the comparison is not used.

ArgoCD already answers this correctly. It renders the manifests for **this app's own
path** and diffs them against live state; `status.sync.status` is that verdict. An
unrelated app's commit leaves it `Synced`. So drift is exactly
`status.sync.status === 'OutOfSync'`, and the SHAs are never compared to decide it.

The SHAs are still used, but only to pick wording once the app *is* OutOfSync:

| Condition | Reads as |
| --- | --- |
| `OutOfSync`, revisions differ | `this chart has undeployed changes on master` |
| `OutOfSync`, revisions equal | `live resources differ from the deployed chart` |

Three consequences of the shared repo, all deliberate:

- **No commit author in the banner.** HEAD's author usually changed a *different* app,
  so attributing them to this app's drift is misleading. The
  `revisions/{rev}/metadata` call was removed for this reason.
- **The banner links to path-scoped history** (`/commits/<branch>/<path>`), not a
  repo-wide compare, so it lists only commits touching this chart. See
  `pathHistoryUrl` in `src/lib/format.ts`.
- **The service's own commit is shown but not linked.** See below.

## Why the service commit is not a link

The header shows two different revisions, and only one of them is linkable:

| Slot | Value | Linked to |
| --- | --- | --- |
| `DEPLOYED` | the image tag, e.g. `3524eda7` | nothing |
| `CHART` | `status.history[].revision` | `spec.source.repoURL` at that commit |

ArgoCD knows the chart repo and a list of image references. It never learns which
repository built an image, and the image name does not identify one — a multi-module repo
publishes several differently-named images, so `<name>-worker` may come from a repo called
something else. Any URL derived from the image name is a guess that cannot detect its own
failure, and a link that 404s is worse than plain text.

To make it linkable, the mapping has to come from data rather than a convention. In
preference order:

1. **An annotation on the Application** carrying the repo, e.g.
   `argo-lite.dev/source-repo: https://github.com/org/repo`. Set it in your base chart
   and every service gets it for free. Read it, fall back to plain text when absent.
2. **The OCI `org.opencontainers.image.source` label** on the image — correct by
   construction, but needs registry credentials the UI does not have.
3. **An explicit image → repo map** in this repo. Accurate, but hand-maintained.

None is implemented; the tag renders as text, with the full image reference in `title`.

## Layout

```
┌────────────────┬───────────────────────────────────────────┐
│ Argo Lite   ▾  │ ally-worker-prod  ● Healthy · Synced 26d  │  sticky
│ Search     / ✕ │ default/charts · auto-sync · ns …         │
│ All Attn Healthy├──────────────────────────────────────────┤
│ ▾ ALLY       3 │ ▎drift / failed / degraded / syncing      │  T1, only when wrong
│  · ally-…-uat  │──────────────────────────────────────────│
│ ▾ ARC        8 │ Deployed 51f6a74 26d ago  Last op Succeed │
│  ▎arc-runner-… ├───────────────────────────────────────────┤
│    Degraded ·… │ Pods 3 │ Deployments 1 │ …    filter  cols│
│  · arc-…       │ Name  Health Status Node Ready CPU Mem … │
└────────────────┴───────────────────────────────────────────┘
                   row click → YAML modal · pods also get Logs
```

### Emphasis budget

The screen is built around one rule from the design spec: most of it stays quiet so the
two or three wrong things are loud. Four tiers, and every element sits in exactly one —
**T1** anomaly (the banner and attention rows), **T2** identity (app name, active tab,
selection), **T3** state (health, counts, cell values), **T4** provenance (labels,
timestamps, node ids, units).

Consequences worth knowing before editing:

- **Healthy states get no colour fill** — a 5–6px dot plus grey text. Green is reserved
  for the dot. If you add a green pill you have spent the emphasis budget on "nothing is
  wrong".
- **At most one saturated region per viewport.** The banner is it, and it renders only
  when something is actually wrong — there is deliberately no "all good" banner.
- **Weight caps at 500.** Hierarchy comes from size, colour and space, not bold.

### Sidebar

Every app stays in its own group — grouped by the first segment of the app name,
collapsible, with collapse state persisted in `localStorage`. Apps needing attention are
**not** lifted into a pinned section; they keep their place and are marked in situ with
an amber (or red, or accent) left edge, wash, and a reason line. The `Attention` chip is
what isolates them, and it filters *before* grouping. See `src/lib/attention.ts`.

Keyboard: `/` focuses search, `j`/`k` and arrows move selection, `Esc` leaves the search
field. `navigable` is rebuilt from the rendered groups, so `j`/`k` walk exactly what is
on screen and skip collapsed groups.

### Resource table

Tabs are **derived from the resource tree**, not hardcoded — whatever kinds an app has
become tabs, ordered developer-first. A tab's count turns amber with a dot when that
kind contains a non-healthy child, so you can tell which tab to open before clicking.

Rows are CSS grid, not `<table>`, so the header shares column tracks with the body.
Pods get the fixed column set from the spec; every other kind falls back to whatever
`info` pairs ArgoCD attaches. Columns sort (asc → desc → off), filter, and hide.
See `src/lib/columns.ts`.

Machine values are never rendered raw — `cpu 2000` becomes `2 vCPU`, `memory
3221225472000` becomes `3 GiB`, both keeping the raw value in `title`. ArgoCD reports
these as Kubernetes `MilliValue()`, i.e. thousandths, which is why `src/lib/units.ts`
divides by 1000.

### Row interactions

Clicking **any** row — every kind, not just pods — opens a modal with that resource's
live manifest as YAML, fetched from `/applications/{app}/resource` and serialised with
`yaml` at `lineWidth: 0` so nothing is folded. The modal scrolls horizontally rather
than wrapping, because wrapped YAML loses the indentation that carries its meaning.

`metadata.managedFields` is stripped — server-side-apply bookkeeping, routinely longer
than the spec it describes. The header says `managedFields hidden` so the omission is
never silent. Everything else is shown exactly as ArgoCD returns it.

Pods additionally carry a **Logs** button in the name cell, which stops propagation and
opens the log drawer instead (last 500 lines, polled, with a container picker for
multi-container pods). It is always visible rather than hover-only: the row click is
already spent on YAML, so logs need an affordance you can see.

## Theming

Light and dark both ship. One semantic set of `--ui-*` variables is declared in
`src/index.css` and re-pointed under `:root[data-theme='light']`; no component branches
on mode or names a hex. Those variables are exposed to Tailwind via `@theme inline`, so
components write `bg-ui-panel` / `text-ui-t3` / `border-ui-hairline`.

Mode resolves as `localStorage ?? prefers-color-scheme`, and is applied by an inline
script in `index.html` before first paint to avoid a flash. That script and
`src/lib/theme.ts` set the same two attributes and must stay in step:

- `data-theme="dark|light"` drives the `--ui-*` layer.
- the `dark` class drives the shadcn tokens the Sheet and Select still read.

## Stack

React 19 · TypeScript · Vite 8 · Tailwind CSS v4 · shadcn/ui (Radix) · TanStack Query ·
`yaml` · Inter

shadcn components are copied into `src/components/ui/` and are ours to edit; only the
five actually used are kept. Add more with `npx shadcn@latest add <name>`.

Sorting, filtering and column visibility are ~20 lines of plain React in
`ResourcePanel`. TanStack Table was tried and removed: cells render into a custom CSS
grid, so none of its rendering or row-model machinery was being used.

## Layout of the source

```
src/api/        types.ts (ArgoCD wire shapes), client.ts (fetch), queries.ts (TanStack Query)
src/lib/        attention.ts (severity + reason lines), columns.ts (per-kind columns),
                units.ts (cpu/memory/age), groups.ts (sidebar grouping), theme.ts,
                resources.ts (tree → tabs), clusters.ts, format.ts, utils.ts (cn)
src/components/ Sidebar, AppHeader, AttentionBanner, ResourcePanel, LogsSheet
```

## Scripts

```sh
npm run dev      # dev server on :5273
npm run build    # tsc -b && vite build
npm run lint     # oxlint
```

## Not done yet

- Read-only by design: no sync, rollback, restart, or delete anywhere.
- No routing, so the selected app is not linkable and resets on reload.
- Logs are a polled tail, not a live `follow` stream.
- The YAML modal is read-only; no editing or applying.

### Where the UI stops short of the spec, and why

Four values the spec asks for do not exist in the ArgoCD API. Each is rendered as the
nearest true fact rather than invented:

| Spec | Rendered instead |
| --- | --- |
| `1 commit behind master` | `Out of sync — this chart has undeployed changes on master`. ArgoCD reports the two SHAs, never the distance; counting needs git. |
| `OutOfSync · drifted 3d ago` | `OutOfSync · deployed 3d ago`. There is no "drift started" timestamp. |
| `2 of 6 pods CrashLoopBackOff` | `2 of 6 pods unhealthy`, counted from `status.resources`. Container reasons would cost one request per app. |
| commit author / build id in the banner | Nothing — see the shared-repo note above. |

Two interpretations, both cheap to change:

- The spec says group the sidebar "by project", but all apps here are in project
  `default` — one group of 78. Its own examples (`arc`, `atrp`) are name prefixes, so
  grouping uses the first name segment (`src/lib/groups.ts`).
- `j`/`k` move selection directly, which loads the app, rather than moving a separate
  cursor that `Enter` then confirms. In a two-pane layout the cursor and the selection
  would otherwise disagree.

`Suspended` apps count as quiet, not as needing attention — a suspended CronJob is not
an anomaly.
