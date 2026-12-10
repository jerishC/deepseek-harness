---
description: "The right Sidebar's changes tab type for the dsh web client: every file the current conversation created or modified, folded from ui-deliverables' Turn data, with an inline text preview and the desktop open gestures."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-sidebar-changes

English | [中文](README.zh.md)

## Summary

The window that answers "what did this conversation touch?". It is a page type in the right Sidebar — reached by a header button that counts its rows — listing every file the conversation created or modified, oldest first, one row per path across all Turns. Clicking a row previews it in the pane; a name the pane cannot render goes to the desktop instead. It adds no Host surface: the list is folded from the per-Turn `deliverables` data `ui-deliverables` already publishes, so composing `ui-deliverables` out empties this window rather than letting the two disagree.

## Table of Contents

- [What it registers](#what-it-registers)
- [The list](#the-list)
- [The preview](#the-preview)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="what-it-registers"></a>
## What it registers

- **The type** — `ctx.sidebarRightTabs.register(...)` with kind `changes`, id `@deepseek-ai/dsh-client-ui-sidebar-changes`, band `builtin`, no patterns, and one guide entry (order 20, its title and description from the `sidebarChanges` namespace, its glyph the shared list-with-pen icon) that opens the type.
- **The body** — the keyed `sidebar.right.pane.tab` seat under that id: a count row, then the list beside the preview.
- **The chip title** — the keyed `sidebar.right.pane.tab.title` seat under that id: the same list-with-pen glyph at 16px before the type's label.
- **The way in** — one button in `conversation.session.header.utilities`, the header seat that admits several entries (the corner beside it belongs to the right Sidebar's own expand control and is a single occupancy). The button carries the row count and opens the type; at zero changed files it renders nothing, so a session that touched nothing never grows a dead control.

Ten source files under `src/client/`: `collection.ts` (what the conversation changed, and path arithmetic), `store.ts` (what it keeps), `face.ts` (how it reads a file and forwards the desktop gestures), `native-open.ts` (which names the desktop owns), `definition.tsx` (the type), `ChangesBody.tsx` (what it draws), `ChangesTitle.tsx` (the chip title), `ChangesEntry.tsx` (the header button), `locales.ts` (what it says), and `index.ts` (the wiring).

<a id="the-list"></a>
## The list

The evidence is `ui-deliverables`' per-Turn data: every Turn's `data.get('deliverables')`, read across `conversation.views.get('chat')?.timeline` in `turnOrder` sequence. That data carries `produced` — the paths the Turn's `write`, `edit`, and mutating `str_replace_editor` calls touched, plus anything it declared with `present` — and an optional `presented` list for declared deliveries. `changedFilesOf` folds both into one row per path: the first Turn that produced it wins its position, later Turns extend its span (`firstTurn` / `lastTurn`), and the latest declared `presented` is kept for the row's delivered marker.

Rows are ordered by first appearance, so the list reads as the order of work. A relative tool path is joined onto the session's working directory (`useSessions().byId[sessionId].cwd`) by `absolutePathOf`, which leaves `/`, `C:\`, and `\\` paths alone. A row shows the basename in full ink with its directories muted and the workspace-relative path as its tooltip.

A session without a working directory shows one line instead of a list; a conversation that changed nothing shows the empty line. The header button counts the same fold, so the two can never disagree.

<a id="the-preview"></a>
## The preview

Clicking a row selects it and reads it through `remote.workspaceFiles.readAll(sessionId, absolutePath, signal)` on the `@deepseek-ai/dsh-api-workspace-files` namespace. The bytes are decoded as strict UTF-8 (`TextDecoder('utf-8', { fatal: true })`) and drawn as numbered lines, capped at 4000 lines with a line saying so when it was cut; a file the endpoint already refuses as `too-large` says that instead. Bytes that are not UTF-8 draw the binary line, an empty file draws the empty line, and a failed read draws one line per code — `workspace-file/not-found`, `outside-workspace`, `not-regular-file`, `too-large` — and the transport's own words otherwise.

A name the pane cannot render (`opensNatively` in `native-open.ts`: Office, OpenDocument, and iWork containers, plus archives) skips the preview entirely and goes to the desktop: `remote.workspaceFiles.stat` resolves the Host absolute path, then `remote.session.openWorkspacePath({ path })` hands it to the system's file association. The preview header offers the same two gestures as buttons — open in the default application and show in the file manager (`action: 'reveal'`) — and neither renders when the Host reports no desktop opener (`remote.session.canOpenWorkspacePath()` false, asked once per page).

State lives in the type's own store, bucketed by tab id: the selected absolute path and the preview state per path (loading / ready / binary / too-large / directory / failed). The owner's `signal` ends a bucket: on abort the tab is forgotten and a read that settles afterwards writes nothing.

<a id="model-experience"></a>
## Model Experience

None, as this package draws a changes window in the browser and registers nothing model-facing.

#### KV Cache effect

None; file reads travel over the Remote and assemble no model request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>
- **The list is exactly `ui-deliverables`' evidence.** A file a shell command created is listed only if the Turn declared it with `present`; nothing scans the workspace for changes. This is deliberate — one vocabulary for both surfaces — but it means the window is not a filesystem diff.
- **Plain text only.** The preview does no syntax highlighting and no Markdown or image rendering; the `dsh-resource://file` viewers in `ui-sidebar-documentpreview` are not wired to these rows yet, so a `.md` or `.png` row shows its source or the binary line. Lifting the rows onto `openResource` is the natural next step.
- **No freshness check.** A row remembers the path the Turn wrote, not the file's state: a file deleted after the Turn still lists, and its read reports `not-found` in the pane.
- **The desktop is chosen by name.** `opensNatively` reads the last extension only, so a `.docx` that happens to hold text still goes to the desktop.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

`native-open.ts` is deliberately duplicated from `ui-sidebar-files` rather than shared: a plugin bundle shares runtime code only through the platform modules, and the owner list is small and stable. If the artifact surface settles, one copy in `ui-primitives` should serve both.

`collection.ts` reads Turn data through the type-only `DeliverablesTurnData` export from `@deepseek-ai/dsh-client-ui-deliverables/client`; that export exists so this package can share the vocabulary without depending on the producing package at runtime.

</details>

**Runtime invariant:** No companion is published. The window's only runtime state is one Slot store per tab, written by the body that owns it and forgotten on the tab's abort signal; the desktop answer has one snapshot store per page, asked once.