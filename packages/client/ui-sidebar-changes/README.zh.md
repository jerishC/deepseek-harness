---
description: "dsh web 客户端右侧边栏的「变更」页类型：本次对话创建或修改过的全部文件，由 ui-deliverables 的 Turn 数据折叠而成，带行内文本预览与桌面端打开手势。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-sidebar-changes

[English](README.md) | 中文

## 概要

回答「这次对话动过哪些文件」的窗口。它是右侧边栏的一个页类型——由会话头部一个带计数的按钮打开——按时间顺序列出本次对话创建或修改过的每一个文件，跨全部 Turn 按路径去重、一行一个。点一行就在窗格里预览它；窗格渲染不了的名称则交给桌面应用打开。它不新增任何 Host 面：列表由 `ui-deliverables` 已经发布的每 Turn `deliverables` 数据折叠而来，因此把 `ui-deliverables` 组合掉会清空这个窗口，而不会让两个界面互相矛盾。

## 目录

- [注册了什么](#what-it-registers)
- [列表](#the-list)
- [预览](#the-preview)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发者注记](#dev-note)

-----

<a id="what-it-registers"></a>
## 注册了什么

- **页类型** —— `ctx.sidebarRightTabs.register(...)`，kind 为 `changes`，id 为 `@deepseek-ai/dsh-client-ui-sidebar-changes`，band 为 `builtin`，无 patterns，并带一个导引条目（order 20，标题与说明来自 `sidebarChanges` 词典，图标为共享的「列表加笔」字形）用于打开该类型。
- **窗体** —— 该 id 下带 key 的 `sidebar.right.pane.tab` 座席：先一行计数，再是列表与预览并排。
- **胶囊标题** —— 该 id 下带 key 的 `sidebar.right.pane.tab.title` 座席：同一个 16px 的「列表加笔」字形与类型标签。
- **入口** —— `conversation.session.header.utilities` 里的一个按钮。这是头部唯一允许多个条目的座席（它旁边的 corner 座席归右侧边栏自己的展开控件，且只有一个占位）。按钮显示行数并打开该类型；变更文件为 0 时它什么都不渲染，所以什么都没动过的会话永远不会长出一个死控件。

`src/client/` 下共十个源文件：`collection.ts`（对话动了什么，以及路径拼接）、`store.ts`（它保留什么）、`face.ts`（如何读取文件、如何转发桌面手势）、`native-open.ts`（哪些名称归桌面应用）、`definition.tsx`（页类型）、`ChangesBody.tsx`（画什么）、`ChangesTitle.tsx`（胶囊标题）、`ChangesEntry.tsx`（头部按钮）、`locales.ts`（说什么）、`index.ts`（接线）。

<a id="the-list"></a>
## 列表

证据就是 `ui-deliverables` 的每 Turn 数据：沿 `conversation.views.get('chat')?.timeline` 的 `turnOrder` 顺序，读取每个 Turn 的 `data.get('deliverables')`。该数据带有 `produced`——该 Turn 的 `write`、`edit` 与会产生变更的 `str_replace_editor` 调用碰过的路径，以及它用 `present` 声明的产物——以及可选的 `presented` 投递列表。`changedFilesOf` 把两者折叠成按路径唯一的一行：最先产生它的 Turn 决定位置，后续 Turn 延长它的跨度（`firstTurn` / `lastTurn`），最新的 `presented` 保留下来标记该行的「已投递」。

行按首次出现的顺序排列，所以列表读起来就是干活的顺序。相对的工具路径由 `absolutePathOf` 拼接到会话工作目录（`useSessions().byId[sessionId].cwd`）上；`/`、`C:\` 与 `\\` 开头的路径原样保留。每一行以完整墨色显示文件名，目录部分变灰，工具提示是相对工作区的路径。

没有工作目录的会话显示一行提示而不是列表；什么都没改过的对话显示空状态提示。头部按钮统计的是同一次折叠，所以两者不可能不一致。

<a id="the-preview"></a>
## 预览

点击一行即选中它，并通过 `@deepseek-ai/dsh-api-workspace-files` 命名空间上的 `remote.workspaceFiles.readAll(sessionId, absolutePath, signal)` 读取。字节以严格 UTF-8 解码（`TextDecoder('utf-8', { fatal: true })`），按行带编号绘制，最多 4000 行并在被截断时明确说明；端点本身就以 `too-large` 拒绝的文件则显示该提示。非 UTF-8 字节显示二进制提示，空文件显示空提示，读取失败则按错误码各显示一行——`workspace-file/not-found`、`outside-workspace`、`not-regular-file`、`too-large`——其余情况照抄传输层自己的原话。

窗格渲染不了的名称（`native-open.ts` 中的 `opensNatively`：Office、OpenDocument、iWork 容器以及压缩包）完全跳过预览，直接交给桌面：先用 `remote.workspaceFiles.stat` 解析出 Host 绝对路径，再用 `remote.session.openWorkspacePath({ path })` 交给系统文件关联。预览头也把这两个手势做成按钮——用默认应用打开、在文件管理器中显示（`action: 'reveal'`）；当 Host 报告没有桌面打开能力（`remote.session.canOpenWorkspacePath()` 为 false，每页只问一次）时，两个按钮都不渲染。

状态存放在页类型自己的 store 里，按 tab id 分桶：选中的绝对路径，以及按路径记录的预览状态（loading / ready / binary / too-large / directory / failed）。该 tab 的 `signal` 结束一个桶：中止时遗忘该桶，之后才落定的读取不会写入任何东西。

<a id="model-experience"></a>
## 模型体验

无。本包只在浏览器里绘制变更窗口，不注册任何面向模型的东西。

#### KV Cache 影响

无；文件读取走 Remote，不组装任何模型请求。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>
- **列表恰好就是 `ui-deliverables` 的证据。** 由 shell 命令创建的文件，只有在该 Turn 用 `present` 声明过才会出现；不会扫描工作区去找变更。这是有意的——两个界面共用一套词汇——但也意味着这个窗口不是文件系统 diff。
- **只做纯文本。** 预览没有语法高亮，也不渲染 Markdown 或图片；`ui-sidebar-documentpreview` 里的 `dsh-resource://file` 查看器还没有接到这些行上，所以 `.md` 或 `.png` 行显示的是源码或二进制提示。把这些行改接 `openResource` 是顺理成章的下一步。
- **不校验新鲜度。** 一行记住的是 Turn 写过的路径，而不是文件的当前状态：Turn 之后被删掉的文件仍然列出，读取时在窗格里报 `not-found`。
- **桌面应用按名称选择。** `opensNatively` 只看最后一个扩展名，所以一个内容是文本的 `.docx` 仍然交给桌面。

<a id="dev-note"></a>
### 开发者注记

<details>
<summary>给维护者的工作上下文——点击展开</summary>

`native-open.ts` 是从 `ui-sidebar-files` 有意复制的，而不是共享的：插件 bundle 之间只能通过平台模块共享运行时代码，而这份名单很小也很稳定。如果 artifact 面确定下来，应当在 `ui-primitives` 里放一份供两边共用。

`collection.ts` 通过 `@deepseek-ai/dsh-client-ui-deliverables/client` 的类型专用导出 `DeliverablesTurnData` 读取 Turn 数据；该导出存在，就是为了让本包共用同一套词汇，而不在运行时依赖产出方包。

</details>

**运行时不变式：** 不发布任何 companion。窗口唯一的运行时状态是每个 tab 一个 Slot store，由拥有它的窗体写入，并在该 tab 的中止信号上遗忘；桌面能力答案每页一个快照 store，只问一次。