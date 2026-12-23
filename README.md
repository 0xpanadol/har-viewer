# HAR Viewer

A fast, private HAR file viewer for developers who spend too much time staring at network tabs.

Drop in a `.har` file — even a massive one — and get a searchable, filterable, keyboard-driven view of every request. No uploads, no servers: everything stays in your browser.

![HAR Viewer](screenshot.png)

## Why this exists

Browser DevTools are great until you need to share a network capture, dig through hundreds of requests offline, or compare traffic from a device you don't have in front of you. HAR files solve that, but most viewers either choke on large files or give you a wall of JSON. This one doesn't.

## Features

**Explore**

- **Request table** — virtualized, sortable, with columns that adapt to the space available. Pinned requests float to the top; duplicates and notes are flagged inline.
- **Columns** — add why a request failed, its initiator (`app.js:42`), protocol, priority, and which cache had it: memory, disk, a service worker or the CDN. Drag an edge to resize, double-click it to fit the content, or press `Shift` with `←` / `→` on a heading. Right-click the headings to sort, fit, hide and add.
- **Grouped by page** — when a capture covers several page loads (_Preserve log_), requests are listed under the page they belong to, with its own DOMContentLoaded, Load and finish times. Pages fold away, can be ticked, exported or deleted as a whole, and `G` turns the grouping off.
- **Kinds of requests** — Fetch/XHR, Doc, CSS, JS, Img and the rest, one click away as in browser dev tools. Works for captures from any browser: what the file doesn't say is worked out from its headers and content.
- **GraphQL by name** — requests that all go to `/graphql` are listed, sorted, searched, filtered and compared by what they ask for: `mutation AddToCart`. Works for batches, queries in the address, forms and file uploads, stored (persisted) queries and queries without a name. Errors in a response with status 200 are flagged in the list and in Issues.
- **Faceted filters** — notes and pins, page, status class, method, content type, GraphQL operation and domain with live counts, plus duration and size ranges with quick presets. Show only what you pick, or hide what's in the way (a tracker's domain, a polling URL) from the sidebar, a request's menu or the command palette.
- **Search** — URL, headers, bodies or everything, with form fields, cookies and WebSocket messages; regex and invert modes. Finds text that was sent as base64 or URL-encoded too. Matching rows show where the match was, and opening one goes to the tab that has it.
- **Time histogram** — requests over time, stacked by status. Drag across it to zoom the table into a time window.
- **Saved views** — name any filter combination and reapply it to any capture. Filters are also encoded in the URL for sharing.

**Inspect**

- **Inspector** — headers, payload (JSON, GraphQL, form, multipart, XML and more, laid out and in color, with what was sent below it), response, cookies, timing and raw JSON, plus WebSocket messages.
- **Tokens and encoded values** — a JWT shows who it is for and whether it had expired when it was sent, right below the header, cookie, form field, query parameter, body or WebSocket message that has it. Open it for its dates, claims and header. URL-encoded and base64 values are decoded in place as well, and so is the name and password of basic authentication.
- **Response viewer** — minified JavaScript, CSS, HTML, XML, GraphQL and JSON laid out to be read, or as it was sent. Blocks, elements and lists fold away, JSON shows the path of what you point at, and even a file of several megabytes opens in about a second. Line numbers, wrapping, copy and download.
- **Media previews** — pictures, PDFs, video, audio and fonts (icon fonts too, with the code of every icon) open right in the inspector. They are recognized by their content, so a PDF sent as `application/octet-stream` shows as well, and an error page sent as a picture shows as text. Anything else has a hex view. What can't be played says why: it is only a part of a file, a piece of a stream, or damaged by the tool that captured it.
- **Find in request** — `⌘/Ctrl F` searches across the inspector with match count and next/previous navigation. Finds text in all of a response, also in what is folded away, and minified snippets in the formatted code.
- **Timing breakdown** — each phase (queued, DNS, connect, TLS, send, TTFB, download) drawn where it happened.
- **Why it failed** — the browser's error (`ERR_NAME_NOT_RESOLVED`, `ERR_BLOCKED_BY_CLIENT`) with what it means in plain words, for captures from Chrome, Edge, Safari, Playwright and mitmproxy.

**Analyze**

- **Waterfall** — every phase for every request, with DOMContentLoaded and Load markers. Each page has a time scale of its own, so a short load stays readable in a long capture.
- **Timeline** — per-domain lanes that show concurrency, below the pages that were open at the time.
- **Zoom** — take a closer look at any part of the waterfall or timeline, down to a millisecond: drag across it (which also tells how long it took), scroll with `⌘/Ctrl`, pinch, or press `+` and `−`. `Z` or a double click zooms to one request. The rows follow to what is on the chart, and arrows show which way the other requests are.
- **Overview** — for the whole capture or one page: totals, load times page by page, status and content-type breakdowns, a group-by pivot table, caching in the browser and on the CDN, compression, protocol and average-timing insights, slowest and largest requests.
- **Issues** — automated checks for failed and interrupted requests, GraphQL errors, expired tokens, mixed content, slow TTFB, slow requests, redirect chains, oversized images, large responses, missing cache headers, likely render-blocking resources and duplicates. Passed checks are listed too.
- **Initiators** — the “who requested what” tree from `_initiator` data, the call stacks in it, or Referer headers. Walk it with the arrow keys.
- **Compare** — load a second HAR, or pick one of your recent captures, to see what broke, got fixed, faster, slower, added, removed or called more often, and which endpoints answer with something else. Open any of them to see exactly what, and step through the rest with `J` / `K`.
- **Request diff** — two requests next to each other: status, query, headers, and the request and response body line by line, with the changed words marked. JSON, scripts, styles, markup, forms and GraphQL queries are laid out first, so minified files can be compared too; unchanged parts fold away and say where in the JSON you are. Pictures are shown side by side. Copy any difference as a patch.

**Act**

- **Copy as** cURL, fetch, axios, Python requests, HTTPie, wget or PowerShell, properly quoted and sending what was captured: cookies, forms, uploads and line breaks included.
- **Export** HAR, sanitized HAR (credentials, cookies, secret-looking payloads and query params redacted), CSV, Postman collection, or cookies (Netscape `cookies.txt` / JSON) — for ticked rows or everything visible.
- **Bulk actions** — tick rows (Shift-click for ranges) for export, diff or delete. Deletes are undoable.
- **Edit and resend** (`R`) — change the method, URL, query, headers or body of a request and send it, as often as it takes, next to what the original got. Forms and GraphQL queries are edited by field, parameters and headers can be switched off or pasted in bulk, any response can be compared with the original line by line, and the edited request copies as cURL, fetch and so on. What you don't touch is sent exactly as captured. Requests go out from your browser, so the server has to allow other sites (CORS), and nothing is sent until you press Send.
- **Recent captures** — what you open stays in your browser with its notes, pins, filters and place, even after you close it. Go back to any of it from the start page, the file menu, the command palette or the list of all captures (`O`, then `Enter` for the one before). Each tab shows one capture, and links in the list open another next to it. Captures can be renamed, and deleting one is undoable.
- **Notes & pins** — mark what matters (`N`, `P`), filter by it, and search what your notes say. They go along in every HAR you export, so whoever opens the file here sees them: notes as HAR's own `comment`, pins as the `_pinned` that HTTP Toolkit writes and reads. CSV files get columns for them and Postman requests a description. One click in the export menu leaves them out.
- **Merge** several HAR files into one timeline without losing notes and pins or mixing up their pages.
- **Command palette** (`⌘/Ctrl K`) for every action, plus full keyboard navigation (`?` lists shortcuts).

**Under the hood**

- Parsing, formatting and coloring run in **Web Workers**, with streaming read progress, so huge files never freeze the UI.
- Captures (including deletions) are kept in **IndexedDB**, on your device only; filters, pins, notes and layout persist across reloads. A new tab continues where you left off, unless another tab still shows that capture. The 20 captures used last are kept, and all that have notes or pins, until you delete them. When the browser runs out of room, the oldest without notes or pins go first.
- Light, dark and system themes; works down to phone widths (sidebar and inspector become sheets).
- **Works offline** after the first visit, all of it: a small service worker keeps the app in the browser. New versions are fetched in the background, only the files that changed, and an **Update** button appears when one is ready. Nothing reloads by itself, and what you have open is still there afterwards.
- **Installs as an app** from the start page or the command palette in Chrome and Edge, or with _Share → Add to Home Screen_ and _File → Add to Dock_ in Safari. In Chrome and Edge on a computer, `.har` files can then be opened with it by a double click.
- Validation flags malformed entries without blocking the load.

## Getting started

```bash
npm install
npm run dev
```

Open the printed URL, then drop a `.har` file on the page — or click **Explore a sample capture**.

## Scripts

| Script            | Purpose                                       |
| ----------------- | --------------------------------------------- |
| `npm run dev`     | Vite dev server                               |
| `npm run build`   | Type-check and build for production (`dist/`) |
| `npm run preview` | Serve the production build                    |
| `npm run check`   | Type-check, lint and unit-test in one go      |
| `npm test`        | Vitest unit tests for the domain layer        |
| `npm run lint`    | ESLint (incl. React Compiler rules)           |
| `npm run format`  | Prettier (with Tailwind class sorting)        |

## How to get a HAR file

- **Chrome / Edge** — DevTools → Network → enable _Preserve log_, reproduce, then _Export HAR_ (or right-click → _Save all as HAR with content_).
- **Firefox** — DevTools → Network → ⚙ → _Save All As HAR_.
- **Safari** — enable developer features, then Web Inspector → Network → _Export_.
- **Proxies** — Charles, Fiddler, Proxyman, HTTP Toolkit and mitmproxy all export HAR.

HAR files can contain cookies and tokens — use **Sanitized HAR** export before sharing one.

## Tech stack

- **React 19** with the **React Compiler**, **TypeScript 6** (strict, `noUncheckedIndexedAccess`)
- **Vite 8** (Rolldown) with route-level code splitting and a Web Worker parser
- **Tailwind CSS v4** with a token-based design system (OKLCH, light/dark)
- **Radix UI** primitives, **cmdk** (command palette), **sonner** (toasts), **lucide** icons
- **Zustand 5** (sliced store, memoized derived selectors), **TanStack Virtual**, **react-resizable-panels**
- **idb-keyval** for IndexedDB persistence; self-hosted **Geist** fonts
- **Vitest**, **ESLint 10** (typescript-eslint, react-hooks), **Prettier**

## Project structure

```
src/
  app/              App root: session restore, theme, drag & drop, global shortcuts
  har/              Pure domain logic — parsing, pages, filtering, search, metrics, issues,
    export/         compare, initiators, failures, caching, GraphQL, tokens, media, and exporters (HAR, CSV,
                    Postman, snippets). Unit-tested.
  store/            Zustand slices (capture, filters, selection, UI) + memoized selectors
  services/         Side effects: worker parsing, saved captures (IndexedDB), exports, replay, URL state,
                    installing and updating the app
  workers/          Web Workers that parse HAR files, and format and color code
  service-worker/   Keeps the app for use without a network. Built last, by `vite/offline.ts`, with a list
                    of all files and their hashes.
  hooks/            Small reusable hooks (media queries, theme, element size, file drop)
  lib/              Framework-agnostic helpers (numbers and dates, text comparison, downloads, platform)
    code/           Formats, colors, folds and lays out JS, CSS, HTML, XML, GraphQL and JSON.
                    Unit-tested.
  components/
    ui/             Design-system primitives (button, menus, dialog, tabs, command, …)
    *.tsx           Shared app components (status/method labels, key-value lists, charts)
  features/         One folder per product area:
    shell/          Header, view tabs, workspace layout, status bar, bulk-action bar
    filters/        Facet sidebar, kinds bar, search field, active-filter chips, saved views
    requests/       Virtualized table, row cells, column widths and menus, time histogram
    pages/          What page headings share across views: fold and group buttons, menus
    captures/       The list of saved captures, renaming
    inspector/      Request detail panel, tabs and response viewer
    live/           Following a live capture, its status
    installation/   Buttons to install and update the app
    zoom/           Zooming time charts: gestures, keys, time axis and buttons
    waterfall/ timeline/ overview/ issues/ initiators/ compare/ diff/
    command/ dialogs/ replay/ shortcuts/ entry-actions/ welcome/
  styles/           Tailwind entry + design tokens
```

### Design system notes

All colors are semantic tokens in `src/styles/globals.css`, defined separately for light and dark. Chart colors (timing phases, status series) were checked for color-vision-deficiency separation and contrast in both modes. Each kind of status has one color everywhere: green for success, blue for redirects, yellow for client errors, red for server errors and failures. Status is never communicated by color alone — codes, labels and icons always accompany it.

## Live streaming & embedding

HAR Viewer can connect to an external WebSocket stream or delegate actions to an embedding host via page globals (or `VITE_HAR_VIEWER_STREAM` at build time). When neither is set, the app runs 100% offline. When either is, it is served by the host alone: no service worker is registered.

```ts
window.HAR_VIEWER_STREAM = { url: 'ws://localhost:8080/ws', label: 'mitmproxy' }

window.HAR_VIEWER_HOST = {
  sourceLabel: 'mitmproxy',
  onReplay: async (entry, signal) => ({ status, statusText, headers, body, durationMs }),
  acceptsEdits: true, // onReplay sends `entry.raw.request` as given; without this, the page sends edited requests
  onDelete: (ids) => {
    /* sync deletions to host */
  },
}
```

A live capture is followed: the newest requests stay in view, in the list, the waterfall and the timeline, also when zoomed to the last few seconds. Scroll away or select a request and everything holds still, with a count of what has come in since; click it, scroll back or press `L` to go on following.

**Stream protocol** (JSON messages over WebSocket):

- **Server → Client**:
  - `{ type: 'hello', label?, creator?: { name, version }, acceptsEdits?: boolean }` — opens a live capture; `acceptsEdits` says that the server can send an edited request
  - `{ type: 'snapshot', entries: Array<{ id, entry }> }` — replaces all entries
  - `{ type: 'entries/add' | 'entries/update', entries: Array<{ id, entry }> }` — upserts entries (set `entry.response._pending = true` for in-flight requests; `entry.comment` becomes the request's note, and `entry._pinned = true` pins it)
  - `{ type: 'entries/remove', ids: number[] }` — removes entries
  - `{ type: 'ws/messages', id: number, messages: WebSocketMessage[] }` — appends WebSocket frames to an entry
  - `{ type: 'replay/result', requestId, status, statusText, headers, body, bodyEncoding?: 'base64', bodyTruncated?, durationMs, waitMs?, redirectedTo? }` / `{ type: 'replay/error', requestId, message }`
- **Client → Server**:
  - `{ type: 'replay', requestId: string, id: number, request?: HarRequest }` — `request` is the edited request to send in place of the captured one, only sent to servers with `acceptsEdits`
  - `{ type: 'delete', id: number }` — sent once per deleted request

## License

MIT
