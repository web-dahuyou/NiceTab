# 跨页面组件与复用

| 需求 | 已有组件 | 实际用法 |
| --- | --- | --- |
| 页面主题、语言和消息 | [Root](../../../../entrypoints/common/components/Root.tsx) | 管理页、弹出面板、新标签页、内容脚本分别传入自己的 `pageContext`。子组件从现有 Provider 读取主题、文案和 `$message`。 |
| 列表行上的单个操作 | [ActionIconBtn](../../../../entrypoints/common/components/ActionIconBtn.tsx) | 目录树批量工具栏和全局搜索使用同一组件。沿用相邻操作的 `btnStyle`、`size`、`hoverColor` 和禁用条件。 |
| 一组操作及“更多”菜单 | [ActionBtnList](../../../../entrypoints/common/components/ActionBtnList.tsx) | [首页标签组](../../../../entrypoints/options/home/TabGroup.tsx)和[弹出面板标签组](../../../../entrypoints/popup/TabGroupItem.tsx)都传入操作项。常用项放 `outerList`，折叠项放 `innerList`。 |
| 下拉操作、选择打开窗口 | [ActionDropdown](../../../../entrypoints/common/components/ActionDropdown.tsx)、[OpenModeMenu](../../../../entrypoints/common/components/OpenModeMenu.tsx) | 全局搜索用 `OpenModeMenu` 选择打开方式。已有菜单需嵌入同样的三个选项时，像[新标签页卡片](../../../../entrypoints/nice-newtab/TabListItem.tsx)一样复用 `openModeItems()`。 |
| 网站图标 | [Favicon](../../../../entrypoints/common/components/Favicon.tsx) | 首页、快照详情、弹出面板、新标签页传入 `pageUrl` 和已有的 `favIconUrl`，共用图标加载和回退逻辑。 |
| 主题选色 | [ColorList](../../../../entrypoints/common/components/ColorList.tsx) | 管理页与弹出面板传入色表、当前选中项和选色回调。 |
| 全局搜索、选择发送目标 | [GlobalSearchPanel](../../../../entrypoints/common/components/BaseGlobalSearch.tsx)、[SendTargetActionHolder](../../../../entrypoints/options/home/SendTargetActionHolder.tsx) | 两者都有管理页、新标签页和内容脚本调用方。改弹窗时同时检查扩展页面和网页内的挂载位置。 |
| 就地编辑名称 | [EditInput](../../../../entrypoints/options/components/EditInput.tsx) | 首页标签组、快照和新标签页共用编辑控件，各自处理保存。 |
| 列表拖拽排序 | [DndComponent](../../../../entrypoints/common/components/DndComponent.tsx) | 首页标签列表和[设置中的右键菜单排序](../../../../entrypoints/options/settings/components/ContextMenuConfig.tsx)共用拖拽组件，分别处理落点和数据更新。 |
| 管理页侧栏 | [SidebarLayout](../../../../entrypoints/options/components/SidebarLayout.tsx) | 首页、设置、同步和快照通过各自的样式文件复用侧栏布局与折叠控制。 |

## 查找已有实现

从仓库根目录运行以下查询。先找当前界面最相近的控件，再看它从哪里导入、还有哪些页面使用。查找页面内的其他控件时，可以把示例名称换成相邻按钮的文案键、组件名或回调名。

```sh
rg -n -F 'common.more' entrypoints -g '*.tsx'
rg -n 'ActionBtnList|toMenuItems' entrypoints -g '*.tsx' -g '!**/__tests__/**'
```

例如，搜索 `ActionBtnList` 会找到首页的 `TabGroup.tsx` 和弹出面板的 `TabGroupItem.tsx`。打开两处 JSX，比较传入的操作项、禁用条件和回调，即可判断修改会影响哪一页。布局还可能通过 `styled(SidebarLayout)` 复用。

新控件只用于一个功能时，就近放在该功能目录。修改已有控件前，按名称查找实际调用处。例如 `EditInput` 位于管理页目录，新标签页也使用它。

当新页面或新的 JSX 组件开始复用原先仅在一个页面使用的实现时，按共享范围提取组件，并更新引用路径。

- **JSX 组件**提取到对应的公共组件目录。多个管理子页共用的组件放在 `entrypoints/options/components/`，跨扩展入口共用的基础组件放在 `entrypoints/common/components/`。
- **styled-components 样式组件**也按相同原则提取。即使两个调用方只复用样式，也应将共用的样式组件移到对应的公共样式文件，例如管理页共享布局使用的 `entrypoints/options/Layout.styled.tsx`，或跨入口共用的 `entrypoints/common/style/Common.styled.tsx`。

从新位置导出组件，将原页面、新调用方及其他已有调用方的 import 统一指向新位置。最后按组件名和旧路径各搜索一次，确认所有调用方都使用同一份实现。

## 按钮、确认框与弹层

- **选按钮。** 带加载态的主操作可参考[导入导出页](../../../../entrypoints/options/importExport/index.tsx)的 Ant Design `Button`。紧凑工具栏参考表中的操作组件。首页标签组的[业务 hook](../../../../entrypoints/options/home/hooks/groupActions.tsx)根据用户的常用操作设置拆分两组按钮，[目录树](../../../../entrypoints/options/home/components/RenderTreeNode.tsx)从同一组定义生成菜单。修改这类操作时，在定义处核对文案和可用条件，再检查两个呈现位置。
- **检查交互。** 图标按钮传入已翻译的操作名。`ActionIconBtn` 的图标和文字样式默认渲染为 `i` 和 `span`。独立操作要检查实际可聚焦的元素、可访问名称、Enter／空格触发和禁用态。下拉触发器 `ActionDropdown` 自带原生按钮，子节点放图标或文字。菜单位于可点击行或链接内时，核对一次点击仅执行所选操作。
- **确认与反馈。** [设置页](../../../../entrypoints/options/settings/index.tsx)通过 `const [modal, modalContext] = Modal.useModal()` 获取弹窗实例和挂载节点。页面在 JSX 中渲染 `{modalContext}`，等待 `modal.confirm()`的结果。完成或失败提示从 `GlobalContext` 取 `$message`，沿用当前主题和消息容器。
- **主题与弹层容器。** 颜色优先取现有 Ant Design token 或相邻样式使用的 CSS 变量。图标和文字按钮共用[操作样式](../../../../entrypoints/common/style/Common.styled.tsx)。[内容脚本入口](../../../../entrypoints/content/index.tsx)将 Ant Design 和 styled-components 样式注入 Shadow DOM。在网页内显示下拉或弹窗时，对照 `ActionDropdown` 的 `getPopupContainer` 或 `GlobalSearchPanel` 的 `getContainer`，让弹层和样式位于同一棵树。
