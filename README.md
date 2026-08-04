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

> The proxy is only configured when `ARGOCD_SERVER` is set, and **Vite reads env files
> at startup** — restart the dev server after editing `.env.local`.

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
| Commit message/author | `GET /applications/{name}/revisions/{rev}/metadata` |
| Pod manifest (container names) | `GET /applications/{name}/resource?kind=Pod&…` |
| Pod logs | `GET /applications/{name}/pods/{pod}/logs` |
| Cluster names | `GET /clusters` |
| Signed-in user | `GET /session/userinfo` |

`/clusters` and `/session/userinfo` are allowed to fail — a token without that RBAC
still gets a working app list, and the cluster dropdown falls back to the raw
`spec.destination` values.

## Latest vs deployed commit

These come from two different places, which is the whole point of the summary card:

- **Latest** — `status.sync.revision`, the revision ArgoCD last compared against, i.e.
  the newest commit it has seen for the source's `targetRevision`.
- **Deployed** — the highest-`id` entry in `status.history`, i.e. the last revision
  actually rolled out.

When they differ the app has drift, and the "Latest commit" field is labelled
accordingly. The sidebar marks those apps `drift`.

## Layout

```
┌──────────────────────────────────────────────────┐
│ Logo   Cluster dropdown                    Avatar│
├────────────┬─────────────────────────────────────┤
│ Search     │ Summary: health, sync, commits, …   │
│            ├─────────────────────────────────────┤
│ App 1      │ Pods │ Deployments │ Jobs │ Crons … │
│ App 2      ├─────────────────────────────────────┤
│ …          │ Table of the selected kind          │
└────────────┴─────────────────────────────────────┘
```

Resource tabs are **derived from the resource tree**, not hardcoded — whatever kinds an
app actually has become tabs, ordered developer-first (Pods, Deployments, …). Table
columns likewise come from the `info` pairs ArgoCD attaches per kind, so unfamiliar
kinds still render something useful. See `src/lib/resources.ts`.

Clicking a pod row opens its logs (last 500 lines, polled), with a container picker for
multi-container pods.

## Stack

React 19 · TypeScript · Vite 8 · Tailwind CSS v4 · shadcn/ui (Radix) · TanStack Query

shadcn components are copied into `src/components/ui/` and are ours to edit. Add more
with `npx shadcn@latest add <name>`.

## Layout of the source

```
src/api/       types.ts (ArgoCD wire shapes), client.ts (fetch), queries.ts (TanStack Query)
src/lib/       format.ts, resources.ts (tree → tabs), clusters.ts (dropdown), utils.ts (cn)
src/components/ TopBar, AppList, AppSummary, ResourcePanel, LogsSheet, StatusPill
```

## Scripts

```sh
npm run dev      # dev server on :5273
npm run build    # tsc -b && vite build
npm run lint     # oxlint
```

## Not done yet

- Read-only: no sync, rollback, restart, or delete actions.
- No routing, so the selected app is not linkable and resets on reload.
- Logs are a polled tail, not a live `follow` stream.
- Resource tables are unsorted.
