import type { TreeDataNode } from 'antd';

import type { OpenMode } from '~/entrypoints/common/openUtils';
import type { TagItem, GroupItem, TabItem, TabMoveSource } from '~/entrypoints/types';
import type { DragData } from '~/entrypoints/common/components/DndComponent';

export type TreeDataNodeTabGroup = TreeDataNode & {
  type: 'tabGroup';
  parentKey: string;
  parentData?: Partial<TagItem>;
  title: string;
  icon?: React.ReactNode;
  originData: GroupItem;
  children?: Array<TreeDataNode & { originData?: TabItem }>;
};
export type TreeDataNodeTag = TreeDataNode & {
  type: 'tag';
  parentKey?: string;
  title: string;
  icon?: React.ReactNode;
  originData: TagItem;
  children?: Array<TreeDataNodeTabGroup>;
};
export type TreeDataNodeUnion = TreeDataNodeTag | TreeDataNodeTabGroup;

export type RenderTreeNodeActionProps = {
  actionType: 'tag' | 'tabGroup';
  mode?: OpenMode;
  node: TreeDataNodeUnion;
  actionName: TagActionName | GroupActionName;
  data?: Partial<TagItem | GroupItem>;
};
export type RenderTreeNodeProps = {
  node: TreeDataNodeUnion;
  selected?: boolean;
  container?:
    | (HTMLElement & { scrollTo?: (props: { key: React.Key; offset?: number }) => void })
    | null;
  refreshKey?: string;
  virtual?: boolean;
  onAction?: (props: RenderTreeNodeActionProps) => void;
  onTabItemDrop?: DndTabItemOnDropCallback;
  onMoveTo?: ({ moveData, targetData }: MoveToCallbackProps) => void;
};

// 需要移动的数据
export interface MoveDataProps {
  groupIds?: string[];
  tagId?: string;
  groupId?: string;
  sourceTagId?: string;
  tabs?: TabItem[];
  // 全局搜索多选的标签页，可来自不同标签组，需携带来源 groupId
  selectedTabs?: TabMoveSource[];
}

// 移动后的目标数据
export interface MoveTargetProps {
  targetTagId?: string;
  targetGroupId?: string;
}
// 移动后的目标数据
export interface MoveToCallbackProps {
  moveData?: MoveDataProps;
  targetData: MoveTargetProps;
  selected?: boolean;
}

// tagList 级联 option
export type CascaderOption = {
  type: string;
  value: string;
  label: React.ReactNode;
  children?: CascaderOption[];
  parentKey?: string;
} & Record<string, any>;

export type DragActionType =
  | 'tab2tab'
  | 'tab2group'
  | 'opened2tab'
  | 'opened2group'
  | 'opened2tag';

// 拖拽tab数据
export type DndTabItemProps = TabItem &
  DragData & {
    groupId: string | number;
    index: number;
    dndKey: symbol;
    isEmpty?: boolean; // 空标签组，默认设置一个空标签，便于拖拽
  };
export type DndTabItemOnDropCallback = ({
  sourceData,
  targetData,
  sourceIndex,
  targetIndex,
  actionType,
}: {
  sourceData: Pick<DndTabItemProps, 'groupId' | 'index'> & DragData;
  targetData: Pick<DndTabItemProps, 'groupId' | 'index'> & DragData;
  sourceIndex: number;
  targetIndex: number;
  actionType?: DragActionType;
}) => void;

// 分类操作
export type TagActionName =
  | 'create'
  | 'remove'
  | 'rename'
  | 'restore'
  | 'lock'
  | 'moveTo'
  | 'sortByNameAsc'
  | 'sortByNameDesc'
  | 'sortByCreateTimeAsc'
  | 'sortByCreateTimeDesc';

// 标签组操作
// remove-删除 rename-重命名 restore-恢复 lock-锁定 star-星标 recover-从回收站复原到列表页 clone-克隆 copyLinks-复制链接 dedup-去重 addTab-在当前标签组内添加标签页
// moveTo-移动/发送到 tabsSortAsc-标签组内排序升序 tabsSortDesc-标签组内排序降序 addGroupBefore-在当前标签组前添加一个标签组 addGroupAfter-在当前标签组后添加一个标签组
export type GroupActionName =
  | 'remove'
  | 'rename'
  | 'restore'
  | 'lock'
  | 'star'
  | 'clone'
  | 'copyLinks'
  | 'dedup'
  | 'moveTo'
  | 'tabsSortAsc'
  | 'tabsSortDesc'
  | 'tabsSortByDomain'
  | 'addGroupBefore'
  | 'addGroupAfter'
  | 'addTab';

// 标签页操作
export type TabActionName = 'open' | 'remove' | 'clone' | 'copyLinks' | 'moveTo';
