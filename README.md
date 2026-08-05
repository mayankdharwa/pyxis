<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/pyxis-lockup-dark.svg">
  <img src="assets/pyxis-lockup.svg" alt="Pyxis — Guiding you through your clusters" width="336">
</picture>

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

## Docker

```sh
docker build -t pyxis .
docker run -p 8080:8080 --env-file .env.local pyxis   # http://localhost:8080
```

Two stages: node builds the bundle, Caddy serves it. `vite dev` is not in the image, so
the `Caddyfile` takes over the dev proxy's two jobs — falling back to `index.html` for
real routes like `/apps/foo/pod`, and forwarding `/api/v1` to `ARGOCD_SERVER` with the
bearer token attached. The token is read from the environment at request time and stays
server-side, same as in dev.

Caddy rather than nginx because its defaults already match what this app needs. nginx
buffers proxied responses by default, which stalls the `follow=true` pod log stream, and
leaves `proxy_ssl_server_name` off, which breaks TLS to an ArgoCD behind SNI routing.
Both are one line to fix and neither fails loudly.

With `ARGOCD_SERVER` unset the app still serves and `/api/v1` returns 503 — the
`.env.local` note in the API error text is about dev, where an unproxied call reaches
Vite's SPA fallback and comes back as HTML instead.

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
| Resource manifest (inspector, pod container names) | `GET /applications/{name}/resource` |
| Pod logs | `GET /applications/{name}/pods/{pod}/logs` |
| Cluster names | `GET /clusters` |
| Signed-in user | `GET /session/userinfo` |

`/clusters` and `/session/userinfo` are allowed to fail — a token without that RBAC
still gets a working app list, and the cluster dropdown falls back to the raw
`spec.destination` values.

## What the sync state means

Sync state is ArgoCD's own verdict (`status.sync.status`): it renders the manifests for
this application's own path and diffs them against what is actually live. `Synced` means
they match; `OutOfSync` means either the live resources have drifted, or the chart has
commits that were never rolled out. The banner says which.

The header shows two revisions, and they mean different things:

| Slot | Meaning |
| --- | --- |
| `DEPLOYED` | the image tag actually running |
| `CHART` | the chart commit last rolled out, linked to the repo at that commit |

You will not see `1 commit behind master`: ArgoCD reports the two revisions but never the
distance between them, and counting commits needs git.

Sync state is deliberately read from ArgoCD rather than inferred by comparing those two
revisions — a chart repo holding many applications on one branch has a *shared* HEAD, so
deploying any one app would otherwise show drift on all the others. If you are changing
this, read the note on `AttentionBanner` in `src/components/AttentionBanner.tsx` first.

### Why the deployed hash is not a link

The `CHART` revision links to the chart repo; the `DEPLOYED` image tag does not. ArgoCD
knows the chart repo and a list of image references, but never which repository *built* an
image — and the image name does not identify one, since a multi-module repo publishes
several differently-named images. A URL guessed from the image name cannot detect its own
failure, and a link that 404s is worse than plain text, so the tag renders as text with
the full image reference in `title`.

## URLs

Every view has a URL, so any screen can be linked or bookmarked:

```
/                                                    nothing selected
/apps/<app>                                          app selected, first tab
/apps/<app>/<kind>                                   a specific resource tab
/apps/<app>/<kind>?res=<namespace>/<name>            inspector open on that resource
/apps/<app>/<kind>?res=<namespace>/<name>&tab=logs   …on its Logs tab
```

`<kind>` is the lowercased Kubernetes kind — `pod`, `networkpolicy`,
`horizontalpodautoscaler`. Filters, search and the cluster dropdown are deliberately not
in the URL: they are per-person view state, not a destination.

**Deploying:** these are real paths, so a static host must fall back to `index.html` for
unmatched routes, or `/apps/foo/pod` will 404 on reload. `vite dev` and `vite preview`
already do this.

## Layout

```
┌────────────────┬───────────────────────────────────────────┐
│ Pyxis       ▾  │ ally-worker-prod  ● Healthy · Synced 26d  │  sticky
│ Search     / ✕ │ default/charts · auto-sync · ns …         │
│ All Attn Healthy├──────────────────────────────────────────┤
│ ▾ ALLY       3 │ ▎drift / failed / degraded / syncing      │  only when wrong
│  · ally-…-uat  │──────────────────────────────────────────│
│ ▾ ARC        8 │ Deployed 51f6a74 26d ago  Last op Succeed │
│  ▎arc-runner-… ├───────────────────────────────────────────┤
│    Degraded ·… │ Pods 3 │ Deployments 1 │ …    filter  cols│
│  · arc-…       │ Name  Health Status Node Ready CPU Mem … │
└────────────────┴───────────────────────────────────────────┘
                   row click → inspector (Config, plus Logs for pods)
```

The screen stays deliberately quiet so the two or three things that are wrong are the loud
ones. Healthy states get a small dot and grey text rather than a colour fill, and the
coloured banner appears only when something is actually wrong — there is no "all good"
banner.

### Sidebar

Apps are grouped by the first segment of their name, and groups collapse. Starred apps are
pinned to a Favorites group at the top. Collapse state, favorites and theme all persist in
`localStorage`.

Apps needing attention are **not** lifted out of their group — they keep their place and
are marked where they sit, with a coloured left edge and a reason line. The `Attention`
chip is what isolates them. A suspended app counts as quiet, not as needing attention.

Keyboard: `/` focuses search, `j`/`k` and arrows move selection, `Esc` leaves the search
field.

### Resource table

Tabs are **derived from the resource tree**, not hardcoded — whatever kinds an app has
become tabs, ordered developer-first. A tab's count turns amber with a dot when that kind
contains a non-healthy child, so you can tell which tab to open before clicking.

Columns sort (asc → desc → off), filter by text, and hide; pods additionally filter by
status. Pods get a fixed column set; every other kind falls back to whatever `info` pairs
ArgoCD attaches.

Machine values are never rendered raw — `cpu 2000` becomes `2 vCPU`, `memory
3221225472000` becomes `3 GiB`, both keeping the raw value in `title`.

### Inspector

Clicking any row — every kind, not just pods — opens a side panel for that resource. Every
kind gets a **Config** tab holding the live manifest as YAML; pods also get **Logs** (last
500 lines, polled, with a container picker for multi-container pods). Config scrolls
horizontally rather than wrapping, because wrapped YAML loses the indentation that carries
its meaning.

`metadata.managedFields` is stripped — server-side-apply bookkeeping, routinely longer
than the spec it describes. The header says `managedFields hidden` so the omission is
never silent. Everything else is shown exactly as ArgoCD returns it.

## Theming

Light and dark both ship, resolved as `localStorage ?? prefers-color-scheme` and applied
by an inline script in `index.html` before first paint to avoid a flash.

One semantic set of `--ui-*` variables is declared in `src/index.css` and re-pointed under
`:root[data-theme='light']`; no component branches on mode or names a hex. Those variables
reach Tailwind via `@theme inline`, so components write `bg-ui-panel` / `text-ui-t3` /
`border-ui-hairline`. Two attributes must stay in step, and both the inline script and
`src/lib/theme.ts` set them:

- `data-theme="dark|light"` drives the `--ui-*` layer.
- the `dark` class drives the shadcn tokens the Sheet and Select still read.

## Stack

React 19 · TypeScript · Vite 8 · Tailwind CSS v4 · shadcn/ui (Radix) · TanStack Query ·
React Router · `yaml` · Inter

shadcn components are copied into `src/components/ui/` and are ours to edit; only the ones
actually used are kept. Add more with `npx shadcn@latest add <name>`.

## Layout of the source

```
src/api/        types.ts (ArgoCD wire shapes), client.ts (fetch), queries.ts (TanStack Query)
src/lib/        attention.ts (severity + reason lines), columns.ts (per-kind columns),
                units.ts (cpu/memory/age), groups.ts (sidebar grouping), favorites.ts,
                resources.ts (tree → tabs + URL slugs), clusters.ts, theme.ts,
                format.ts, utils.ts (cn)
src/components/ Sidebar, AppHeader, AttentionBanner, ResourcePanel, ResourceSheet
```

## Scripts

```sh
npm run dev      # dev server on :5273
npm run build    # tsc -b && vite build
npm run lint     # oxlint
```

## Not done yet

- Read-only by design: no sync, rollback, restart, or delete anywhere.
- Logs are a polled tail, not a live `follow` stream.
- The manifest view is read-only; no editing or applying.
- Pod trouble is counted from `status.resources` (`2 of 6 pods unhealthy`) rather than
  named per container, which would cost one request per app.
