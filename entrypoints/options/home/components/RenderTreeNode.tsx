import React, { useMemo, useRef, useCallback, useState, memo } from 'react';
import { Dropdown, type DropdownProps } from 'antd';
import { CloseOutlined, MenuOutlined, MoreOutlined } from '@ant-design/icons';
import { omit } from 'lodash-es';

import type { OpenMode } from '~/entrypoints/common/openUtils';
import {
  toMenuItems,
  type ActionOptionItem,
} from '~/entrypoints/common/components/ActionBtnList';
import { eventEmitter, useIntlUtls } from '~/entrypoints/common/hooks/global';
import { ENUM_COLORS, UNNAMED_TAG, UNNAMED_GROUP } from '~/entrypoints/common/constants';
import { StyledActionIconBtn } from '~/entrypoints/common/style/Common.styled';
import EditInput from '~/entrypoints/options/components/EditInput';
import DropComponent from '~/entrypoints/common/components/DropComponent';

import { dndKeys, defaultGroupActions, defaultTagActions } from '../constants';
import type { RenderTreeNodeProps, TagActionName, GroupActionName } from '../types';
import useGroupActions from '../hooks/groupActions';
import useTagActions from '../hooks/tagActions';
import { StyledTreeNodeItem } from '../Home.styled';
import { type TreeDataHookProps } from '../hooks/treeData';
import { eventEmitter as homeEventEmitter } from '../hooks/homeCustomEvent';

// 渲染 treeNode 节点
function RenderTreeNode({ node, onAction }: RenderTreeNodeProps) {
  const { $fmt } = useIntlUtls();
  const nodeRef = useRef<HTMLDivElement>(null);
  const [openMenu, setOpenMenu] = useState<'contextMenu' | 'button' | null>(null);
  const unnamedNodeName = node.type === 'tag' ? UNNAMED_TAG : UNNAMED_GROUP;

  // 是否锁定
  const isLocked = useMemo(() => {
    if (node.type === 'tag') {
      return node.originData?.isLocked;
    }

    return node?.originData?.isLocked || node?.parentData?.isLocked;
  }, [node]);

  // 是否是中转站
  const isStaticTag = useMemo(() => {
    return node.type === 'tag' && !!node?.originData?.static;
  }, [node]);

  const tagId = useMemo(
    () => (node.type === 'tabGroup' ? (node.parentKey as string) : (node.key as string)),
    [node],
  );
  // 标签组操作相关
  const groupId = useMemo(
    () => (node.type === 'tabGroup' ? (node.key as string) : ''),
    [node],
  );

  const onGroupAction = useCallback(
    (actionName: GroupActionName, groupId: string, mode?: OpenMode) => {
      onAction?.({ actionType: 'tabGroup', node, actionName, mode, data: { groupId } });
    },
    [node, onAction],
  );

  const { groupActions } = useGroupActions({
    groupId,
    tagId,
    tagLocked: node.type === 'tabGroup' && !!node.parentData?.isLocked,
    isLocked: node.type === 'tabGroup' && !!node.originData?.isLocked,
    isStarred: node.type === 'tabGroup' && !!node.originData?.isStarred,
    tabList: node.type === 'tabGroup' ? node.originData?.tabList : undefined,
    allowGroupActions: defaultGroupActions,
    onAction: onGroupAction,
  });

  const groupMenuItems = useMemo(() => {
    const items = [
      ...groupActions.outerList,
      ...groupActions.innerList.filter(item => item.btnType === 'dropdown'),
    ].map(item => omit(item, ['hoverColor'])) as ActionOptionItem[];
    const innerList = groupActions.innerList
      .filter(item => item.btnType !== 'dropdown')
      .map(item => omit(item, ['hoverColor'])) as ActionOptionItem[];

    if (innerList.length) {
      items.push({
        key: 'more',
        label: $fmt('common.more'),
        icon: <MoreOutlined />,
        children: innerList,
      });
    }
    return toMenuItems(items);
  }, [groupActions, $fmt]);

  // 分类操作相关
  const onTagAction = useCallback(
    (actionName: TagActionName, tagId: string, mode?: OpenMode) => {
      if (actionName === 'create') {
        onAction?.({ actionType: 'tabGroup', node, actionName, mode, data: { tagId } });
      } else {
        onAction?.({ actionType: 'tag', node, actionName, mode, data: { tagId } });
      }
    },
    [node, onAction],
  );

  const { tagMenuItems } = useTagActions({
    tagId: tagId as string,
    isStatic: node.type === 'tag' && !!node.originData?.static,
    isLocked: node.type === 'tag' && !!node.originData?.isLocked,
    groupList: node.type === 'tag' ? node.originData?.groupList : [],
    allowTagActions: defaultTagActions,
    onAction: onTagAction,
  });

  const dropdownProps: DropdownProps = {
    menu: {
      items: node.type === 'tag' ? tagMenuItems : groupMenuItems,
      triggerSubMenuAction: 'click',
    },
    // 菜单通过 Portal 渲染，阻止菜单点击冒泡到树节点触发选中。
    dropdownRender: menu => <div onClick={e => e.stopPropagation()}>{menu}</div>,
    destroyPopupOnHide: true,
  };

  const onRemoveClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onAction?.({ actionType: node.type, node, actionName: 'remove' });
    },
    [onAction],
  );

  const handleRenameChange = useCallback(
    (value?: string) => {
      const fieldKey = node.type === 'tag' ? 'tagName' : 'groupName';
      onAction?.({
        actionType: node.type,
        node,
        actionName: 'rename',
        data: { [fieldKey]: value || unnamedNodeName },
      });
    },
    [onAction],
  );

  // 这个 onTabItemDrop 只是为了方便右侧面板的标签页拖拽到左侧树的标签组，左侧树中的 分类和标签组的拖拽由 antd 的 Tree 组件自带实现
  const onTabItemDrop: TreeDataHookProps['handleTabItemDrop'] = useCallback(
    params => {
      const from = params?.sourceData?.from || 'tab-list';
      let targetGroupLength = 0;
      let targetTabListLength = 0;
      if (node.type === 'tabGroup') {
        targetTabListLength = node?.originData?.tabList?.length || 0;
      } else if (node.type === 'tag') {
        targetGroupLength = node?.originData?.groupList?.length || 0;
      }

      const _params = { ...params };

      if (from === 'tab-list') {
        _params.actionType = 'tab2group';
      }
      // 从已打开的浏览器标签页拖拽到树节点
      else if (from === 'opened-tabs') {
        _params.actionType = 'opened2group';
      }
      // 从已打开的浏览器标签组拖拽到树节点
      else if (from === 'opened-tab-group') {
        _params.actionType = 'opened2tag';
      }

      homeEventEmitter.emit('home:treeDataHook', {
        action: 'handleTabItemDrop',
        params: [_params],
      });
    },
    [node],
  );

  // 编辑状态禁止node节点拖拽
  const handleEditingStatusChange = useCallback((status: boolean) => {
    // console.log('handleEditingStatusChange', status);
    const draggableTreeNode = nodeRef.current?.closest(
      '.nicetab-tree-treenode-draggable',
    );
    draggableTreeNode?.setAttribute('draggable', status ? 'false' : 'true');
    eventEmitter.emit('home:set-editing-status', status);
  }, []);

  const handleInputClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
  }, []);

  const dragData = useMemo(() => {
    const tagId = (node.type === 'tag' ? node.key : node.parentKey) as string;
    const groupId = (node.type === 'tag' ? '' : node.key) as string;
    return {
      index: 0,
      tagId,
      groupId,
      nodeType: node.type,
      nodeName:
        node.type === 'tag' ? node.originData?.tagName : node.originData?.groupName,
      nodeData: node.originData,
      allowKeys:
        node.type === 'tag'
          ? [dndKeys.tabGroupItem]
          : [dndKeys.tabItem, dndKeys.tabGroupItem],
    };
  }, [node]);

  return (
    // 这个 DropComponent 只是为了方便右侧面板的标签页拖拽到左侧树的标签组，左侧树中的 分类和标签组的拖拽由 antd 的 Tree 组件自带实现
    <DropComponent
      data={dragData}
      // canDrop={node.type === 'tabGroup'}
      onDrop={onTabItemDrop}
    >
      <Dropdown
        {...dropdownProps}
        trigger={['contextMenu']}
        open={openMenu === 'contextMenu'}
        onOpenChange={open => setOpenMenu(open ? 'contextMenu' : null)}
      >
        <StyledTreeNodeItem ref={nodeRef} className="tree-node-item">
          <span style={{ marginRight: '4px' }}>{node.icon}</span>
          {isStaticTag ? (
            <span className="tree-node-title static">
              {$fmt('home.stagingArea') || node.title}
            </span>
          ) : (
            <span className="tree-node-title">
              <EditInput
                value={node.title || unnamedNodeName}
                disabled={isLocked}
                visible={!isLocked}
                fontSize={14}
                iconSize={14}
                onValueChange={handleRenameChange}
                onEditingStatusChange={handleEditingStatusChange}
                onClick={handleInputClick}
                onContextMenu={e => e.stopPropagation()}
              ></EditInput>
            </span>
          )}

          <span className="tree-node-icon-group">
            <Dropdown
              {...dropdownProps}
              arrow
              trigger={['click']}
              open={openMenu === 'button'}
              onOpenChange={open => setOpenMenu(open ? 'button' : null)}
            >
              <StyledActionIconBtn
                className="btn-more"
                $size="14"
                title={$fmt('common.more')}
                onClick={e => e.stopPropagation()}
              >
                <MenuOutlined />
              </StyledActionIconBtn>
            </Dropdown>

            {!isLocked && !isStaticTag && (
              <StyledActionIconBtn
                className="btn-remove"
                $size="14"
                title={$fmt('common.remove')}
                $hoverColor={ENUM_COLORS.red}
                onClick={onRemoveClick}
              >
                <CloseOutlined />
              </StyledActionIconBtn>
            )}
          </span>
        </StyledTreeNodeItem>
      </Dropdown>
    </DropComponent>
  );
}

export default memo(RenderTreeNode);
