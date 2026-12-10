---
description: "The sidebar panel that lists archived conversations in the dsh web client, with a search field and a row context menu that restores a conversation to its workspace."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-sidebar-archived

English | [中文](README.zh.md)

## Summary

The panel that answers "where did that conversation go?". Archiving hides a session from the workspace browser; before this panel there was nowhere to see the hidden ones or bring them back. It is a sidebar panel listing every archived conversation, newest first, with a search field over titles and folders. Right-clicking a row offers **Restore conversation**, returning the conversation to its workspace at the position it never left.

It adds one Host capability: the `unarchiveSession` command on the Workspace Remote. The list needs no new surface — the archive set and session list are facts the client already holds.

## Table of Contents

- [What it registers](#what-it-registers)
- [The list](#the-list)
- [Restoring](#restoring)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="what-it-registers"></a>
## What it registers

- **The rail entry** — one component in the root-scoped `sidebar.panellist` list, id `archived`, order 30, its label the `sidebarArchived` namespace's `panel.label`.
- **The body** — the keyed `main` seat under the same id, so selecting the rail entry shows this panel in the centre column.

Six source files under `src/client/`: `rows.ts` (what belongs in the list, and the search), `ArchivedPanel.tsx` (what it draws and the row menu), `ArchivedIcon.tsx` (the rail glyph), `locales.ts` (what it says), `index.ts` (the wiring), plus `index.ts` in `src/` for the Node half, which is a no-op `apply` because the panel is browser-only.

<a id="the-list"></a>
## The list

A row exists when the conversation is in the archive set **and** the session list still carries a summary. `archivedRowsOf` takes the registry-global `archivedSessionIds` from the Workspace projection and intersects it with `useSessions().byId`; rows are ordered by `updatedAt`, newest first, matching how the workspace browser orders live sessions. Each row shows the durable title (falling back to the projected display title) with its relative timestamp and the basename of its working directory beneath.

That intersection is why an id whose log has disappeared shows no row: the archive set is a display filter layered over workspace accounting, so an id with nothing left to draw simply leaves the list.

`filterRows` matches the query case-insensitively against the title and the working directory, because a reader looking for an old conversation usually remembers the project it touched rather than its exact title. A blank query keeps everything. The header counts the archive set rather than the filtered rows, so searching never rewrites how many conversations are archived.

Two empty states: nothing archived yet (with a line saying archiving never deletes a transcript), and a query that matched nothing (quoting the query back).

<a id="restoring"></a>
## Restoring

Right-clicking a row opens a menu whose only item is **Restore conversation**. It calls `ctx.workspaces.unarchiveSession(sessionId)`, which travels: `WorkspaceModel.unarchiveSession` → the generated `workspace/unarchiveSession` Remote → `WorkspaceCommands.unarchiveSession` → `WorkspaceRegistry.unarchiveSession`. The command hands back the new archive set, the model installs it, and the row disappears because the set no longer names it — the same echo path archiving already used.

Three rules the domain keeps, each with a test:

- **Restoring never needs the session to still exist.** Unlike `archiveSession`, the registry does not consult `sessionKnown`, so an id whose log vanished can still be cleared. Without that, the archive could hold an entry no interface could ever remove.
- **Restoring only touches the archive set.** The id's `sessionIds` slot is where it always was, so a restored conversation reappears at its old position rather than at the end.
- **Restoring an unarchived id is a no-op that writes nothing**, including no change event.

A failed restore keeps the row and prints the Host's own words in an alert above the list. Only one restore runs at a time, because the archive set is a Host-owned list and a second concurrent write could only race the first one's echo.

Clicking a row without the menu opens that conversation read-only; restoring is deliberately a separate action, so inspecting an old conversation never silently changes the archive.

<a id="model-experience"></a>
## Model Experience

None, as this package draws a sidebar panel in the browser and registers nothing model-facing.

#### KV Cache effect

None; the restore command writes workspace display state and assembles no model request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>
- **No grouping.** The archive set is registry-global and flat, so the panel draws one list rather than the workspace-and-session tree the browser shows. Inventing a hierarchy here would be a second, disagreeing idea of where a conversation belongs.
- **The list is only as fresh as the session list.** A conversation archived in another window appears here once the session projection catches up, not before. This is the cost of deriving the rows instead of fetching them, and it is why there is no refresh button to press.
- **No bulk restore.** Restoring is one conversation at a time from its own context menu.
- **The archive set is not searchable from the sidebar's own search.** The panel has its own field; the workspace browser's search does not reach archived rows.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

The `main` slot declares no inject face, so this package does not publish its commands through one. `createArchivedPanel(host)` closes over the archive hook and the two commands and returns a ready-made component, which is then registered into `main`. That keeps the panel a pure function of its props for tests while still letting the plugin supply capabilities the slot type does not model.

The panel reads the archive set through `useSyncExternalStore` over the Workspace client's own list store, which is why restoring in another window updates this panel without a refetch.

</details>

**Runtime invariant:** No companion is published. The panel holds no store of its own: its two inputs are the session list projection and the Workspace client's archive list, and its only local state is the query, the in-flight restore, the last error, and the open menu.