---
description: "dsh web 客户端中列出已归档对话的侧边栏面板：带搜索框，行上的右键菜单可把对话恢复到它所属的工作区。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-sidebar-archived

[English](README.md) | 中文

## Summary

这个面板回答"那个对话去哪了？"。归档会把会话从工作区浏览器里藏起来；在这个面板之前，没有任何地方能看到被藏起来的对话，也没有办法把它们放回来。它是一个侧边栏面板，按最近优先列出所有已归档对话，并提供搜索框，可搜标题和目录。在行上右键即可看到 **恢复对话**，它把对话放回工作区里它从未离开过的位置。

它只补上了一个 Host 能力：Workspace Remote 上的 `unarchiveSession` 命令。列表本身不需要新的 Host 接口——归档集合和会话列表都是客户端已持有的事实。

## Table of Contents

- [注册了什么](#what-it-registers)
- [列表](#the-list)
- [恢复](#restoring)
- [Model Experience](#model-experience)
- [已知限制与待办](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="what-it-registers"></a>
## 注册了什么

- **图标栏条目** — root 作用域 `sidebar.panellist` list 中的一个组件，id 为 `archived`，order 30，标签取 `sidebarArchived` 命名空间的 `panel.label`。
- **面板本体** — 同一个 id 下 keyed `main` 座位，因此点击图标栏条目会在中栏显示这个面板。

`src/client/` 下六个源文件：`rows.ts`（什么该出现在列表里，以及搜索）、`ArchivedPanel.tsx`（怎么画，以及行菜单）、`ArchivedIcon.tsx`（图标栏字形）、`locales.ts`（说的话）、`index.ts`（接线）；另有 `src/index.ts` 作为 Node 半边，是一个空实现的 `apply`，因为这个面板只存在于浏览器。

<a id="the-list"></a>
## 列表

一个对话同时满足两个条件才会有一行：它在归档集合里，**并且**会话列表仍然带着它的摘要。`archivedRowsOf` 从 Workspace 投影取出注册表全局的 `archivedSessionIds`，与 `useSessions().byId` 求交；行按 `updatedAt` 排序，最近优先，与工作区浏览器排列未归档会话的方式一致。每行显示持久化标题（缺失时回落到投影出来的显示标题），下面是相对时间和工作目录的 basename。

这个求交就是"日志已消失的 id 不出现"的原因：归档集合是叠在工作区记账之上的一层显示过滤，没有东西可画的 id 自然就离开列表了。

`filterRows` 对标题和工作目录做不区分大小写的匹配，因为找旧对话的人通常记得它动过哪个项目，而不是确切标题。空查询保留全部。头部统计的是归档集合而不是过滤后的行，所以搜索永远不会改写"归档了多少个对话"。

两种空状态：还没归档过任何对话（附一句说明归档从不删除记录），以及查询没有命中（把查询原样引用回来）。

<a id="restoring"></a>
## 恢复

在行上右键会打开一个只有 **恢复对话** 一项的菜单。它调用 `ctx.workspaces.unarchiveSession(sessionId)`，链路是：`WorkspaceModel.unarchiveSession` → 生成的 `workspace/unarchiveSession` Remote → `WorkspaceCommands.unarchiveSession` → `WorkspaceRegistry.unarchiveSession`。命令返回新的归档集合，model 装载它，行随即消失，因为集合不再包含它——与归档本来就走的回声路径完全相同。

领域层守住三条规则，每条都有测试：

- **恢复从不需要会话仍然存在。** 与 `archiveSession` 不同，注册表不查 `sessionKnown`，所以日志已消失的 id 依然能被清掉。否则归档里可能留下一个任何界面都删不掉的条目。
- **恢复只动归档集合。** id 的 `sessionIds` 槽位一直在原处，所以恢复后的对话回到原来的位置，而不是排到末尾。
- **恢复未归档的 id 是空操作，什么都不写**，也不发变更事件。

恢复失败时保留该行，并在列表上方显示一个 alert，内容是 Host 自己的原话。同一时刻只跑一个恢复，因为归档集合是 Host 拥有的列表，第二个并发写只会与第一个的回声抢跑。

不带菜单点击行会以只读方式打开该对话；恢复是刻意分开的动作，这样翻看旧对话永远不会悄悄改变归档状态。

<a id="model-experience"></a>
## Model Experience

无。本包只在浏览器里画一个侧边栏面板，不注册任何面向模型的接口。

#### KV Cache effect

无；恢复命令只写工作区显示状态，不组装任何模型请求。

## 已知限制与待办

<a id="known-limitations-and-deferred-work"></a>
- **没有分组。** 归档集合是注册表全局且扁平的，所以面板画的是一个列表，而不是浏览器里那样的工作区-会话树。在这里发明一套层级，只会是与"对话属于哪里"相互矛盾的第二个答案。
- **列表新鲜度受会话列表限制。** 在另一个窗口归档的对话，要等会话投影跟上才会出现在这里。这是"派生行而不抓取"的代价，也是这里没有刷新按钮的原因。
- **没有批量恢复。** 恢复只能从每行自己的右键菜单，一次一个。
- **归档集合不在侧边栏自己的搜索里。** 面板有自己的搜索框；工作区浏览器的搜索到不了已归档的行。

<a id="dev-note"></a>
### Dev Note

<details>
<summary>维护者上下文——点击展开</summary>

`main` 座位没有声明 inject face，所以本包不通过它发布命令。`createArchivedPanel(host)` 闭包捕获归档 hook 和两个命令，返回一个现成的组件，再把它注册进 `main`。这样面板在测试中仍然是 props 的纯函数，而插件仍能提供座位类型没有建模的能力。

面板通过 `useSyncExternalStore` 读取 Workspace 客户端自己的 list store，这也是为什么在另一个窗口恢复后，这个面板不需要重新抓取就会更新。

</details>

**Runtime invariant:** 不发布 companion。面板不持有自己的 store：它的两个输入是会话列表投影和 Workspace 客户端的归档列表，本地状态只有查询、进行中的恢复、最近的错误和打开中的菜单。