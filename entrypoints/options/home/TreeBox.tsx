import { useState, memo, useCallback, useRef, useLayoutEffect } from 'react';
import {
  Tree,
  Space,
  Typography,
  Button,
  Checkbox,
  Input,
  Empty,
  Spin,
  theme,
} from 'antd';
import type { TreeDataNode, TreeProps } from 'antd';
import { DownOutlined } from '@ant-design/icons';
import { eventEmitter, useIntlUtls } from '~/entrypoints/common/hooks/global';
import type {
  MoveToCallbackProps,
  RenderTreeNodeActionProps,
  TreeDataNodeTabGroup,
  TreeDataNodeUnion,
} from './types';
import { HomeContext } from './hooks/treeData';
import useDragScroll from './hooks/useDragScroll';
import RenderTreeNode from './components/RenderTreeNode';
import TreeBatchActions from './components/TreeBatchActions';
import {
  useTreeNodeAction,
  RemoveActionModal,
  MoveToActionModal,
  DedupActionModal,
} from './TreeNodeActionModals';
import { checkAllowDrop } from './utils';

function TreeBox({ onAddTab }: { onAddTab?: (node: TreeDataNodeTabGroup) => void }) {
  const { $fmt } = useIntlUtls();
  const { token } = theme.useToken();
  const { treeDataHook } = useContext(HomeContext);
  const {
    loading,
    treeData,
    selectedTagKey,
    selectedKeys,
    expandedKeys,
    setExpandedKeys,
    refreshKey,
    handleSelect,
    onSelect,
    onTreeNodeAction,
    handleTreeNodeDrop,
    toggleExpand,
    refreshTreeData,
    handleTagCreate,
  } = treeDataHook || {};

  const {
    onAction: handleTreeNodeAction,
    actionParams: treeNodeActionParams,
    removeModalVisible,
    moveToModalVisible,
    dedupModalVisible,
    closeModal,
  } = useTreeNodeAction(onTreeNodeAction);

  const handleNodeAction = useCallback(
    (props: RenderTreeNodeActionProps) => {
      const { actionName, node } = props;
      if (actionName === 'addTab' && node.type === 'tabGroup') {
        onAddTab?.(node);
        return;
      }
      handleTreeNodeAction(props);
    },
    [onAddTab, handleTreeNodeAction],
  );

  const listRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<any>(null);
  const startDragScroll = useDragScroll(listRef, treeRef);
  const isDraggingTabGroupRef = useRef(false);
  // 多选拖拽时记录的标签组 id
  const multiDragGroupIdsRef = useRef<string[]>([]);

  const [checkedGroupKeys, setCheckedGroupKeys] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [filterList, setFilterList] = useState<string[]>([]);
  const [searchText, setSearchText] = useState<string>('');
  const [searchValue, setSearchValue] = useState<string>('');
  const [isEditing, setIsediting] = useState<boolean>(false);
  const [treeBoxHeight, setTreeBoxHeight] = useState<number>(400);

  const setSearchTextValue = useCallback((value: string) => {
    setSearchText(value);
    setSearchValue(value);
    setCheckedGroupKeys([]);
  }, []);

  const onSearch = useCallback(
    (value: string) => {
      const text = value?.trim().toLowerCase();
      setSearchTextValue(text);
      setTimeout(() => {
        if (text) toggleExpand(true);
      }, 30);
    },
    [setSearchTextValue, toggleExpand],
  );

  const onFilterChange = useCallback((values: string[]) => {
    setFilterList(values);
    setCheckedGroupKeys([]);
  }, []);

  const onSearchTextChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const text = e.target?.value?.trim().toLowerCase();
      setSearchText(text);
      if (!text) {
        onSearch?.(text);
      }
    },
    [onSearch],
  );

  // 搜索过滤后的 treeData
  const searchTreeData = useMemo(() => {
    const seen = new Set<string>();
    const duplicate = new Set<string>();
    for (const tag of treeData) {
      for (const group of tag.children || []) {
        const id = String(group.key);
        if (seen.has(id)) duplicate.add(id);
        seen.add(id);
      }
    }

    const value = searchValue.trim().toLowerCase();
    const locked = filterList.includes('isLocked');
    const starred = filterList.includes('isStarred');
    return treeData.flatMap(tag => {
      const showAll =
        !locked && !starred && (tag.title || '').toLowerCase().includes(value);
      const groups: TreeDataNodeTabGroup[] = tag.children || [];
      const children = groups.flatMap((group, groupIndex) => {
        if (
          !showAll &&
          (!(group.title || '').toLowerCase().includes(value) ||
            (locked && !group.originData.isLocked) ||
            (starred && !group.originData.isStarred))
        )
          return [];
        const id = String(group.key);
        // 旧数据可能重复使用组 ID。勾选键和合并引用使用过滤前的位置。
        return [
          {
            ...group,
            treeKey: duplicate.has(id) ? JSON.stringify([tag.key, id, groupIndex]) : id,
            mergeIndex: duplicate.has(id) ? groupIndex : undefined,
          },
        ];
      });
      return showAll || children.length
        ? [{ ...tag, treeKey: tag.key, children, disableCheckbox: !children.length }]
        : [];
    });
  }, [treeData, filterList, searchValue]);

  const visibleGroups = useMemo(
    () => searchTreeData.flatMap(tag => tag.children || []),
    [searchTreeData],
  );
  const selectedTreeKeys = useMemo(
    () =>
      selectedKeys.map(
        key =>
          visibleGroups.find(
            group => group.key === key && group.parentKey === selectedTagKey,
          )?.treeKey ?? key,
      ),
    [selectedKeys, selectedTagKey, visibleGroups],
  );
  useLayoutEffect(() => {
    const timer = setTimeout(
      () => treeRef.current?.scrollTo({ key: selectedTreeKeys[0], offset: 80 }),
      100,
    );
    return () => clearTimeout(timer);
  }, [refreshKey, selectedTreeKeys]);

  const checkedKeys = useMemo(() => {
    const groups = visibleGroups.filter(group =>
      checkedGroupKeys.includes(group.treeKey),
    );
    const tags = searchTreeData.filter(
      tag =>
        tag.children?.length &&
        tag.children.every(group => checkedGroupKeys.includes(group.treeKey)),
    );
    return [...groups, ...tags].map(node => node.treeKey);
  }, [searchTreeData, visibleGroups, checkedGroupKeys]);
  const selectedGroupRefs = visibleGroups
    .filter(group => checkedGroupKeys.includes(group.treeKey))
    .map(group => ({
      tagId: String(group.parentKey),
      groupId: String(group.key),
      ...(group.mergeIndex === undefined ? {} : { groupIndex: group.mergeIndex }),
    }));

  useEffect(() => {
    setCheckedGroupKeys(ids =>
      ids.filter(id => visibleGroups.some(group => group.treeKey === id)),
    );
  }, [visibleGroups]);

  useLayoutEffect(() => {
    const element = listRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setTreeBoxHeight(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // 判断节点是否可拖拽
  const isNodeDraggable = useCallback(
    (node: TreeDataNode) => {
      const _node = node as TreeDataNodeUnion;
      // 中转站分类不可拖拽
      if (
        _node.type === 'tag' &&
        _node.originData?.static &&
        _node.originData?.isLocked
      ) {
        return false;
      }
      if (_node.type === 'tabGroup' && _node.parentData?.isLocked) {
        return false;
      }
      if (isEditing) return false;
      return true;
    },
    [isEditing],
  );

  const draggableConfig = useMemo(() => {
    return { icon: false, nodeDraggable: isNodeDraggable };
  }, [isNodeDraggable]);

  const handleTreeExpand = useCallback<
    NonNullable<TreeProps<TreeDataNodeUnion>['onExpand']>
  >(
    (keys, { nativeEvent }) => {
      if (nativeEvent?.type === 'dragenter' && !isDraggingTabGroupRef.current) return;
      setExpandedKeys(keys);
    },
    [setExpandedKeys],
  );

  const allowTreeDrop: NonNullable<TreeProps<TreeDataNodeUnion>['allowDrop']> =
    useCallback(info => {
      if (multiDragGroupIdsRef.current.length) {
        const { dropNode } = info;
        const targetTag =
          dropNode.type === 'tag' ? dropNode.originData : dropNode.parentData;
        if (targetTag?.isLocked) return false;
      }
      return checkAllowDrop?.(info) ?? false;
    }, []);

  // 拖拽开始时记录批量拖拽的标签组
  const handleTreeDragStart = useCallback<
    NonNullable<TreeProps<TreeDataNodeUnion>['onDragStart']>
  >(
    ({ node, event }) => {
      isDraggingTabGroupRef.current = node.type === 'tabGroup';
      startDragScroll(event.currentTarget);
      const groupIds =
        node.type === 'tabGroup' &&
        checkedGroupKeys.length > 1 &&
        checkedGroupKeys.includes(String(node.key))
          ? visibleGroups
              .filter(
                group =>
                  !group.parentData?.isLocked && checkedGroupKeys.includes(group.treeKey),
              )
              .map(group => String(group.key))
          : [];
      multiDragGroupIdsRef.current = groupIds;

      // 拖拽效果设为 move，隐藏鼠标旁的加号图标
      event.dataTransfer.effectAllowed = 'move';

      if (!groupIds.length) return;

      // 透明边框让浮层与光标保持间距
      const preview = document.createElement('div');
      Object.assign(preview.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        borderLeft: '16px solid transparent',
        borderTop: '8px solid transparent',
        pointerEvents: 'none',
        zIndex: '2147483647',
      });
      const bubble = document.createElement('div');
      Object.assign(bubble.style, {
        padding: '6px 12px',
        borderRadius: '6px',
        background: token.colorPrimary,
        color: '#fff',
        fontSize: '12px',
        lineHeight: '1.5',
        whiteSpace: 'nowrap',
      });
      bubble.textContent = $fmt({
        id: 'common.selectedGroupCount',
        values: { count: groupIds.length },
      });
      preview.appendChild(bubble);
      document.body.appendChild(preview);
      event.dataTransfer.setDragImage(preview, 0, 0);
      setTimeout(() => preview.remove(), 0);
    },
    [$fmt, checkedGroupKeys, startDragScroll, token.colorPrimary, visibleGroups],
  );
  const handleTreeDragOver = useCallback<
    NonNullable<TreeProps<TreeDataNodeUnion>['onDragOver']>
  >(({ event }) => {
    event.dataTransfer.dropEffect = 'move';
  }, []);
  const handleTreeDragEnd = useCallback(() => {
    isDraggingTabGroupRef.current = false;
    multiDragGroupIdsRef.current = [];
  }, []);

  const titleRender = useCallback(
    (node: TreeDataNodeUnion) => (
      <RenderTreeNode node={node} onAction={handleNodeAction} />
    ),
    [handleNodeAction],
  );

  // 移动标签组
  const handleTabGroupMoveTo = async ({ targetData }: MoveToCallbackProps) => {
    refreshTreeData(treeData => {
      const { targetTagId, targetGroupId } = targetData || {};
      for (let tag of treeData) {
        if (tag.key == targetTagId) {
          if (targetGroupId) {
            for (let g of tag.children || []) {
              if (g.key == targetGroupId) {
                handleSelect(treeData, [targetTagId, targetGroupId], {
                  node: g as TreeDataNodeUnion,
                });
                break;
              }
            }
          } else {
            handleSelect(treeData, [targetTagId], { node: tag as TreeDataNodeUnion });
          }

          break;
        }
      }
    });
  };

  // 阻止右键默认行为
  const onRightClick = useCallback(
    ({ event, node }: { event: React.MouseEvent; node: TreeDataNodeUnion }) => {
      event?.preventDefault();
      event?.stopPropagation();
      // console.log('onRightClick--node', node)
      // TODO 添加右键菜单
    },
    [],
  );

  const clearProcessed = useCallback(
    (ids: string[]) => {
      const completed = new Set(
        visibleGroups
          .filter(group => ids.includes(String(group.key)))
          .map(group => group.treeKey),
      );
      setCheckedGroupKeys(keys => keys.filter(key => !completed.has(key)));
    },
    [visibleGroups],
  );

  // treeNode 拖拽
  const onTreeDrop = useCallback<NonNullable<TreeProps<TreeDataNodeUnion>['onDrop']>>(
    async info => {
      const selectedGroupIds = multiDragGroupIdsRef.current;
      handleTreeDragEnd();
      const node =
        info.node.type === 'tabGroup'
          ? { ...info.node, key: info.node.originData.groupId }
          : info.node;
      const dragNode =
        info.dragNode.type === 'tabGroup'
          ? { ...info.dragNode, key: info.dragNode.originData.groupId }
          : info.dragNode;
      const processedIds = await handleTreeNodeDrop(
        { ...info, node, dragNode },
        { selectedGroupIds },
      );
      if (processedIds?.length) {
        clearProcessed(processedIds);
      }
    },
    [handleTreeDragEnd, handleTreeNodeDrop, clearProcessed],
  );

  const setTreeSearchValue = useCallback(
    ({ value, callback }: { value: string; callback?: () => void }) => {
      setSearchTextValue(value);
      setTimeout(() => {
        callback?.();
      }, 100);
    },
    [setSearchTextValue],
  );

  useEffect(() => {
    eventEmitter.on('home:set-tree-searchValue', setTreeSearchValue);
    eventEmitter.on('home:set-editing-status', setIsediting);
    return () => {
      eventEmitter.off('home:set-tree-searchValue', setTreeSearchValue);
      eventEmitter.off('home:set-editing-status', setIsediting);
    };
  }, []);

  return (
    <>
      <Space size={8} direction="vertical" style={{ flexShrink: 0 }}>
        <Space size={12}>
          <Typography.Text>{$fmt('common.filter')}:</Typography.Text>
          <Checkbox.Group
            options={[
              { label: $fmt('common.starred'), value: 'isStarred' },
              { label: $fmt('common.locked'), value: 'isLocked' },
            ]}
            value={filterList}
            onChange={onFilterChange}
          ></Checkbox.Group>
        </Space>

        {/* 列表搜索框 */}
        <Input.Search
          value={searchText}
          style={{ marginBottom: 8 }}
          placeholder={$fmt('home.searchTagAndGroup')}
          allowClear
          onChange={onSearchTextChange}
          onSearch={onSearch}
        />
      </Space>
      <TreeBatchActions
        groupRefs={selectedGroupRefs}
        total={visibleGroups.length}
        onSelectAll={checked =>
          setCheckedGroupKeys(checked ? visibleGroups.map(group => group.treeKey) : [])
        }
        onProcessed={clearProcessed}
        onBusyChange={setBatchBusy}
      />
      <div ref={listRef} className="sidebar-tree-wrapper">
        <Spin spinning={loading} size="large">
          {searchTreeData?.length > 0 ? (
            <Tree<TreeDataNodeUnion>
              ref={treeRef}
              fieldNames={{ key: 'treeKey' }}
              checkable
              checkedKeys={checkedKeys}
              onCheck={keys => {
                if (batchBusy) return;
                const checked = Array.isArray(keys) ? keys : keys.checked;
                setCheckedGroupKeys(
                  visibleGroups
                    .filter(group => checked.includes(group.treeKey))
                    .map(group => group.treeKey),
                );
              }}
              virtual={true}
              height={treeBoxHeight}
              draggable={draggableConfig}
              allowDrop={allowTreeDrop}
              blockNode
              switcherIcon={<DownOutlined />}
              autoExpandParent
              defaultExpandAll
              expandedKeys={expandedKeys}
              selectedKeys={selectedTreeKeys}
              treeData={searchTreeData}
              titleRender={titleRender}
              onExpand={handleTreeExpand}
              onSelect={(keys, { node }) => {
                const key = node.type === 'tabGroup' ? node.originData.groupId : node.key;
                onSelect(keys.length ? [key] : [], { node: { ...node, key } });
              }}
              onDragStart={handleTreeDragStart}
              onDragOver={handleTreeDragOver}
              onDragEnd={handleTreeDragEnd}
              onDrop={onTreeDrop}
              onRightClick={onRightClick}
            />
          ) : (
            <div className="no-data">
              <Empty description={$fmt('home.emptyTip')}>
                <Button type="primary" size="small" onClick={handleTagCreate}>
                  {$fmt('home.addTag')}
                </Button>
              </Empty>
            </div>
          )}
        </Spin>
      </div>

      {/* 左侧列表分类和标签组删除 */}
      {removeModalVisible && (
        <RemoveActionModal
          open={removeModalVisible}
          actionParams={treeNodeActionParams}
          onOk={(...props) => {
            closeModal('remove');
            onTreeNodeAction(...props);
          }}
          onCancel={() => closeModal('remove')}
        ></RemoveActionModal>
      )}

      {/* 移动到弹窗 */}
      {moveToModalVisible && (
        <MoveToActionModal
          open={moveToModalVisible}
          actionParams={treeNodeActionParams}
          onOk={(...props) => {
            closeModal('moveTo');
            handleTabGroupMoveTo(...props);
          }}
          onCancel={() => closeModal('moveTo')}
        ></MoveToActionModal>
      )}

      {/* 标签组去重确认弹窗 */}
      {dedupModalVisible && (
        <DedupActionModal
          open={dedupModalVisible}
          actionParams={treeNodeActionParams}
          onOk={(...props) => {
            closeModal('dedup');
            onTreeNodeAction(...props);
          }}
          onCancel={() => closeModal('dedup')}
        ></DedupActionModal>
      )}
    </>
  );
}

export default memo(TreeBox);
