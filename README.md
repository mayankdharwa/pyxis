<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/pyxis-lockup-dark.svg">
  <img src="assets/pyxis-lockup.svg" alt="Pyxis — Guiding you through your clusters" width="500">
</picture>
</p>

**A read-only Argo CD UI for developers.** Pick an application, see whether it is healthy
and what is actually deployed, and read its pod logs — all on one screen.

Pyxis derives its name from *Argo Navis*, the ship the Argonauts sailed and the one Argo
CD takes its name from. Pyxis is the compass charted among its remains — a smaller
instrument, pointed at what the ship already knows.

## Why not just use the Argo CD console?

Argo CD's own UI is powerful, and most of that power is aimed at operating the cluster.
If you only want to know how *your* application is doing, it makes you work for it: the
resource graph spreads across the screen in both directions, and a ConfigMap sits there
with the same visual weight as a crashing pod.

Pyxis narrows the question. You pick an application, and the infrastructure around it —
config maps, secrets, service accounts — moves behind a tab: one click away, out of your
line of sight. In front of you are the pods and the state of the application they belong
to. Logs are one click deep. Filters cut down whatever is still noisy.

The screen stays deliberately calm, so the things that are wrong are the ones that stand
out. Healthy resources get a small grey dot; colour is reserved for trouble, and a
coloured banner appears across the top of an application only when something needs
attention.

The same focus decides what Pyxis can do at all: everything it does is a read. That makes
it safe to hand to whoever needs to look — a wider circle than you would trust with write
access to Argo CD itself.

## Highlights

- **A tab for every resource kind** an application has — Deployments, HPAs,
  NetworkPolicies, whatever it runs.
- **Live pod logs**, streamed and followed, with a container picker for multi-container
  pods.
- **Any row opens an inspector** showing that resource's live manifest as YAML.
- **Every view has a URL**, so any screen can be pasted into a ticket or a chat thread.
- **Keyboard-driven** — search, navigate and filter without reaching for the mouse.
- **Light and dark**, following your system preference.

## Quick start

You will need Node 22 or newer, and an Argo CD instance with a token that can read it.

```sh
./pyxis add staging https://argocd.example.internal   # prompts for the token
./pyxis connect staging                               # http://localhost:5273
```

`add` as many instances as you like. When a token expires, `./pyxis add staging` asks for
a new one and keeps the saved URL; pass a URL as well to change both.
`connect` installs dependencies when needed and takes the first free port from 5273 up.
To choose the port yourself, pass it last: `./pyxis connect staging 8000`.

Generate a token with:

```sh
argocd account generate-token --account <account>
```

> If your Argo CD uses SSO, the ID token from `argocd login` works too — whatever your
> instance accepts as a bearer token.

Requests go to the dev server, which forwards them to Argo CD and attaches the token
there — it stays on the server. Saved instances live in `.env.pyxis.local`, which is
gitignored and readable only by you.

To skip the CLI, copy `.env.example` to `.env.local`, fill it in, and use `npm install`
and `npm run dev`.

### Docker

The container reads `ARGOCD_SERVER` and `ARGOCD_TOKEN` from an env file, so copy
`.env.example` to `.env.local` and fill it in first.

```sh
docker build -t pyxis .
docker run -p 8080:8080 --env-file .env.local pyxis   # http://localhost:8080
```

The image builds the bundle with node and serves it with Caddy, which forwards the Argo
CD API and attaches the token the same way the dev server does.

> **Note:** the container carries a single Argo CD token, so everyone who reaches it acts
> as that one account. Put it behind your own SSO before sharing it beyond localhost.

## Using Pyxis

### Finding an application

The sidebar lists every application you can see, grouped by the first segment of its name
so related ones sit together. Groups collapse, and starring an application pins it to a
**Favorites** group at the top.

Three ways to narrow the list:

| Control | What it does |
| --- | --- |
| Search | matches on application name |
| `All` / `Attention` / `Healthy` chips | filter by whether something is wrong |
| Cluster dropdown | limits the list to one cluster |

Applications that need attention keep their place in their group and are marked where they
sit, with a coloured left edge and a line saying what is wrong. The `Attention` chip
isolates them when you want only those. Suspended applications count as healthy.

Your collapsed groups, favorites and theme are remembered across reloads.

### Looking at resources

Selecting an application gives you a tab per resource kind it actually has, ordered so
the ones you are most likely to want — pods and workloads — come before cluster plumbing.
A tab's count turns amber with a dot when something inside it is unhealthy, so you can
tell where the problem is before opening the tab.

Columns sort (ascending → descending → off), filter by text, and can be hidden; pods can
additionally be filtered by status.

CPU and memory come out of Argo CD as raw thousandths, which are unreadable at a glance,
so Pyxis renders them as `2 vCPU` and `3 GiB`. The exact underlying value is on hover.

### Inspecting one resource

Clicking any row opens a side panel for that resource.

- **Config** — the live manifest as YAML, exactly as Argo CD returns it. Kubernetes'
  `metadata.managedFields` bookkeeping is hidden, and the panel says so.
- **Logs** — for pods. Opens on the last 500 lines and then follows, reconnecting on its
  own if the stream drops. Pods with more than one container get a picker.

### Keyboard

| Key | Action |
| --- | --- |
| `/` | focus the sidebar search |
| `j` / `k` / `↑` / `↓` | move between applications |
| `t` | focus the current tab's filter |
| `Enter` / `Space` | open the inspector for the focused row |
| `Esc` | leave the search or filter field |

### Linkable URLs

```
/                                                    nothing selected
/apps/<app>                                          app selected, first tab
/apps/<app>/<kind>                                   a specific resource tab
/apps/<app>/<kind>?res=<namespace>/<name>            inspector open on that resource
/apps/<app>/<kind>?res=<namespace>/<name>&tab=logs   …on its Logs tab
```

`<kind>` is the lowercased Kubernetes kind — `pod`, `networkpolicy`,
`horizontalpodautoscaler`. The URL carries what you are looking at; search and filters
remain yours to set.

## Reading an application's header

The header answers two different questions, and it is worth knowing which is which:

| Slot | Meaning |
| --- | --- |
| **Deployed** | the image tag actually running right now |
| **Chart** | the revision of the application's source that Argo CD last synced, linked to the repo at that commit |

**Sync state** is Argo CD's own verdict. `Synced` means what is live matches what the
source renders to. `OutOfSync` means they have diverged — either the live resources have
drifted, or the source moved ahead and is still waiting to roll out. The banner says
which of the two it is.

## Stack

React 19 · TypeScript · Vite 8 · Tailwind CSS v4 · shadcn/ui (Radix) · TanStack Query ·
React Router · `yaml` · Inter

## Scripts

```sh
npm run dev      # dev server on :5273, using .env.local
npm run build    # tsc -b && vite build
npm run lint     # oxlint
```

## License

[Apache 2.0](LICENSE) — the same licence Argo CD itself carries.

