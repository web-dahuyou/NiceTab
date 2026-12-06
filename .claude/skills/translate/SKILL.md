---
name: translate
description: NiceTab 界面文案与现有多语言文档的翻译维护；新增或修改文本时核对术语、语言资源和占位符。
---

# NiceTab 翻译维护

按 UI、Manifest 或文档选择对应的语言资源。项目的翻译范围与打包约定见 [贡献指南](../../../CONTRIBUTING-zh.md#国际化与文档)。文档沿用文件已有的语言版本，中文 Agent 指令按原有语言维护。

## 更新流程

1. 先搜通用模块和对应业务模块的中文文案，再按键查实际调用处。例如在仓库根目录运行 `rg -n -F '更多' entrypoints/common/locale/modules -g zhCN.ts`，再运行 `rg -n -F 'common.more' entrypoints -g '*.tsx'`。同义且同用途的操作复用已有键，例如 `common.more`。包含数量、锁定条件或操作对象的提示留在业务模块，例如 `home.treeNodeBatch.removeConfirm`。
2. UI 文案在 `entrypoints/common/locale/modules/` 的相应模块中修改。以 `zhCN.ts` 的键和语义为基准，同步 `zhTW.ts`、`enUS.ts`、`ruRU.ts`。已有模块的语言映射在本模块 `index.ts`，新模块还需接入 `modules/index.ts` 的汇总。各模块展开为同一个消息表，新增键时检查完整键名是否已有定义。
3. Manifest 文案在 `public/_locales/zh_CN`、`zh_TW`、`en`、`ru` 的 `messages.json` 中维护，保留消息键及浏览器占位符格式。
4. 文档只同步已有的语言版本、语言切换链接和示例；保留原有 `<p>` 中的 `<a href="./文件.md">` 切换形式。`CONTRIBUTING` 目前为中／英／俄，`ARCHITECTURE` 为英／俄；Changelog 按项目约定只维护中／英 Markdown。
5. 保留变量名、ICU 分支含义、链接和技术标识。对比各语言的键、插值参数及实际使用场景，必要时检查界面中的长度与换行。

公开文档的链接及静态 HTML 生成约束见 [项目文档维护规范](../../../CLAUDE.md#文档维护)。翻译时不要将源码路径或 Agent 技能文件改成会被递归打包的 Markdown 链接。

仓库路径均相对根目录；译文参考对应模块现有文本，而非个人目录或外部插件。

## 按调用位置格式化

- React 组件用 [useIntlUtls](../../../entrypoints/common/hooks/global.ts)。无参数时写 `$fmt('common.more')`。有参数时将 `values` 放在第一个参数对象内，例如目录树的 `$fmt({ id: 'common.selectedGroupCount', values: { count: groupIds.length } })`。第二个参数用于 `capitalize` 等格式选项。
- React 以外，[getLocaleMessages()](../../../entrypoints/common/utils/locale.ts) 按当前设置异步读取原始消息表，适合直接取无参数的文本。带插值或复数时，用 [getCreatedIntl](../../../entrypoints/common/locale/index.ts) 取得对应语言的格式化器。例如[同步错误提示](../../../entrypoints/common/storage/syncUtils.ts)先生成动作名，再传给带参数的消息：

  ```ts
  const intl = getCreatedIntl(settings.language || defaultLanguage);
  const action = intl.formatMessage({ id: 'common.sync' });
  const message = intl.formatMessage({ id: 'common.actionFailed' }, { action });
  ```

## 核心术语

| 中文               | 英文                           | 使用说明                                               |
| ------------------ | ------------------------------ | ------------------------------------------------------ |
| 标签页             | Tab                            | 区分浏览器打开的标签页与保存条目                       |
| 标签组             | Tab Group                      | 区分 NiceTab 保存组与浏览器原生组                      |
| 分类               | Tag / Category                 | 紧凑 UI 沿用 Tag；说明文档用 Category                  |
| 中转站             | Staging Area                   | 特殊的默认目标分类                                     |
| 目录树             | Directory Tree                 | 分类与标签组导航，批量操作以选中的组为单位 |
| 管理页面           | Admin Page                     | 说明文档可用 Management Dashboard                      |
| 首页／列表页       | Home Page / List Page          | 根据已有页面命名选用                                   |
| 偏好设置           | Preferences / Settings         | 文档可用 Preferences，UI 沿用 Settings                 |
| 导入导出           | Import & Export                | 导入、导出动作分别用 Import、Export                    |
| 回收站             | Recycle Bin                    | 删除条目的恢复位置                                     |
| 快照               | Snapshot                       | 浏览器窗口／标签页恢复记录                             |
| 手动快照／定时快照／最新自动快照 | Manual Snapshots / Scheduled Snapshots / Latest Automatic Snapshot | 沿用快照页三个区域的标题 |
| 替换当前窗口       | Replace Current Window         | 快照恢复中的覆盖模式 |
| 弹出面板           | Popup Panel                    | 扩展图标面板                                           |
| 右键菜单           | Context Menu                   | 浏览器或页面菜单                                       |
| 发送／打开标签页   | Send Tabs / Open Tabs          | 不把发送与打开混为一谈                                 |
| 锁定／解锁         | Lock / Unlock                  | 状态用 Locked                                          |
| 置顶／取消置顶     | Star / Unstar                  | 保存组的星标，状态用 Starred                           |
| 固定标签页         | Pinned Tabs                    | 浏览器固定标签，不与 Starred 混用                      |
| 展开／折叠         | Expand / Collapse              | 树与列表操作                                           |
| 去重               | Deduplicate                    | 移除重复项                                             |
| 恢复               | Recover / Restore              | 回收站沿用 Recover；快照／会话恢复按已有文案用 Restore |
| 移除／删除         | Remove / Delete                | 保持对应操作语义                                       |
| 休眠               | Hibernate                      | 状态用 Hibernated                                      |
| 拉取／推送         | Pull / Push                    | 明确数据流向                                           |
| 合并／强制覆盖     | Merge / Force Overwrite        | 不把合并描述为删除同步                                 |
| 自动／手动同步     | Auto Sync / Manual Sync        | 保留同步模式区别                                       |
| 访问令牌／同步历史 | Access Token / Sync History    | 配置与结果                                             |
| 主题／亮色／暗色   | Theme / Light Mode / Dark Mode | 跟随主题选项                                           |
| 快捷键／语言       | Hotkeys / Shortcuts / Language | 跟随模块已有命名                                       |
| 已选中／无数据     | Selected / No Data             | 状态提示                                               |

繁中与俄文优先保持对应模块已有译法；新增领域术语需要复用时再补充术语表。

## 文案规则

- 英文按钮使用动词原形（Send、Open、Recover）；状态用过去分词（Locked、Selected）。标题与按钮沿用模块大小写风格，说明句使用自然语序。
- ICU 变量使用 `{variable}`，例如 `{count, plural, =0 {No Items} one {# Item} other {# Items}}`。不同语言可按语法调整复数分支，但保留参数名和行为含义。
- 目录树拖拽的 `common.selectedGroupCount` 在简中直接插入 `{count}`，英文通过同一个 `count` 参数区分单复数。核对调用方传入的 `values`，并检查零、一、多个条目的实际文案。
- 区分 ICU 变量、Manifest 占位符和链接模板中的 `{{url}}` 等业务标记，不统一替换花括号格式。
- 翻译描述而不改技术事实：代码键、命令、路径和存储键保持原样。条件、否定、覆盖方向和失败提示应与原文一致。
- 避免逐字套句，例如“合并推送不会同步删除”可译为 “Merge push does not propagate deletions.”。

## 参考入口

- [用户指南](../../../GUIDE.md)：功能语境与英文表达。
- [通用英文文案](../../../entrypoints/common/locale/modules/common/enUS.ts)、[首页英文文案](../../../entrypoints/common/locale/modules/home/enUS.ts)：常用术语。
- [快照英文文案](../../../entrypoints/common/locale/modules/snapshots/enUS.ts) 收录采集模式、恢复选项及部分成功提示。
- [locale 模块](../../../entrypoints/common/locale/modules)：查找各语言的现有译法。
