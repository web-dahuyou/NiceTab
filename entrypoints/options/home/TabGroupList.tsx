import { memo, useMemo, useContext } from 'react';
import { Typography } from 'antd';
import {
  Virtuoso,
  VirtuosoHandle,
  type FlatIndexLocationWithAlign,
} from 'react-virtuoso';

import { useIntlUtls } from '~/entrypoints/common/hooks/global';
import { settingsUtils } from '~/entrypoints/common/storage';

import type { TreeDataNodeTag, TreeDataNodeTabGroup, MoveToCallbackProps } from './types';
import { StyledGroupList } from './Home.styled';
import TabGroup from './TabGroup';
import { HomeContext } from './hooks/treeData';
import { getSelectedCounts } from './utils';

const ListItem = memo(
  ({
    tabGroup,
    onAddTab,
  }: {
    tabGroup: TreeDataNodeTabGroup;
    onAddTab: (node: TreeDataNodeTabGroup) => void;
  }) => {
    const { treeDataHook } = useContext(HomeContext);
    const {
      // selectedTagKey,
      selectedTabGroupKey,
      handleSelect,
      refreshTreeData,
      handleTabGroupRemove,
      handleTabGroupCreate,
      handleTabGroupChange,
      handleTabGroupStarredChange,
      handleTabGroupDedup,
      handleTabGroupCopy,
      handleTabGroupRestore,
    } = treeDataHook;

    // const settings = settingsUtils.settings || {};

    // 移动单个标签组
    const handleTabGroupMoveTo = async ({
      moveData,
      targetData,
      selected,
    }: MoveToCallbackProps) => {
      refreshTreeData(treeData => {
        if (selected) {
          const { groupId, tabs } = moveData || {};
          const { targetTagId, targetGroupId } = targetData || {};
          if (!groupId) return;
          // 如果是移动标签页的话，则不需要重新选择标签组
          if (tabs && tabs?.length > 0) return;
          if (!targetTagId) return;

          let group = null;
          for (let tag of treeData) {
            if (!!targetTagId && tag.key !== targetTagId) continue;
            if (!targetGroupId) {
              handleSelect(treeData, [targetTagId], { node: tag as TreeDataNodeTag });
              break;
            }
            for (let g of tag.children || []) {
              if (g.key === targetGroupId) {
                group = g;
                break;
              }
            }
          }
          group &&
            handleSelect(treeData, [groupId], { node: group as TreeDataNodeTabGroup });
        }
      });
    };

    return (
      <TabGroup
        key={tabGroup.key}
        tagId={tabGroup.parentKey}
        tagLocked={tabGroup.parentData?.isLocked}
        selected={tabGroup.key === selectedTabGroupKey}
        // refreshKey={
        //   !virtual && tabGroup.key === selectedTabGroupKey ? refreshKey : undefined
        // }
        {...tabGroup?.originData}
        // actionBtnStyle={settings.groupActionBtnStyle || 'icon'}
        actionBtnStyle="icon"
        onChange={data => handleTabGroupChange(tabGroup, data)}
        onRemove={() => handleTabGroupRemove(tabGroup)}
        onCreate={handleTabGroupCreate}
        onRestore={mode => handleTabGroupRestore(tabGroup, mode)}
        onStarredChange={isStarred => handleTabGroupStarredChange(tabGroup, isStarred)}
        onDedup={() => handleTabGroupDedup(tabGroup)}
        onCopy={handleTabGroupCopy}
        onAddTab={() => onAddTab(tabGroup)}
        onMoveTo={handleTabGroupMoveTo}
      ></TabGroup>
    );
  },
);

export default function TabGroupList({
  virtual,
  onAddTab,
}: {
  virtual?: boolean;
  onAddTab: (node: TreeDataNodeTabGroup) => void;
}) {
  const { $fmt } = useIntlUtls();
  const { treeDataHook } = useContext(HomeContext);
  const { selectedTagKey, selectedTabGroupKey, selectedTag, refreshKey } = treeDataHook;
  const selectedTabGroupRef = useRef<HTMLDivElement>(null);
  const virtuosoRef = useRef<VirtuosoHandle>(null);

  const counts = useMemo(() => {
    return getSelectedCounts(selectedTag?.originData);
  }, [selectedTag?.originData]);

  const initialConfig = useMemo(() => {
    const index =
      selectedTag?.children?.findIndex(group => group.key === selectedTabGroupKey) || 0;
    return {
      index: index > -1 ? index : 0,
      align: 'start',
      behavior: 'auto',
      offset: -180,
    } as FlatIndexLocationWithAlign;
  }, [selectedTag, selectedTabGroupKey]);
  const prevSelectedTagKey = useRef(selectedTagKey);
  const scrollHandler = useCallback(() => {
    if (virtual && virtuosoRef.current) {
      const index =
        selectedTag?.children?.findIndex(group => group.key === selectedTabGroupKey) || 0;
      virtuosoRef.current?.scrollToIndex({
        index: index > -1 ? index : 0,
        align: 'start',
        behavior: 'auto',
        offset: -180,
      });
    } else if (!virtual && selectedTabGroupRef.current) {
      // const offsetTop = selectedTabGroupRef.current?.offsetTop || 0;
      // window.scrollTo({ top: offsetTop - 100, behavior: 'instant' });

      const pagePaddingTop = 100;
      const body = document.documentElement || document.body;
      const scrollTop = body.scrollTop;
      const groupTop = selectedTabGroupRef.current?.offsetTop || 0;
      if (groupTop < scrollTop + pagePaddingTop) {
        body.scrollTo(0, groupTop - pagePaddingTop - 60);
      } else if (groupTop + pagePaddingTop + 240 > window.innerHeight + scrollTop) {
        body.scrollTo(0, groupTop + pagePaddingTop - window.innerHeight + 400);
      }
    }
  }, [virtual, selectedTag, selectedTabGroupKey]);

  useEffect(() => {
    if (selectedTagKey === prevSelectedTagKey.current) {
      scrollHandler();
      return;
    }
    prevSelectedTagKey.current = selectedTagKey;
    // 切换分类时由新挂载的虚拟列表完成初始定位，避免打断它对组高度的测量。
    if (virtual) return;
    const timer = setTimeout(scrollHandler, 100);
    return () => clearTimeout(timer);
  }, [selectedTagKey, selectedTabGroupKey]);

  return (
    <StyledGroupList className="main-content-wrapper">
      {/* {virtual && (
        <div className="tip">
          <Typography.Text type="warning">{$fmt('home.tip.tooManyTabs')}</Typography.Text>
        </div>
      )} */}
      <div className="count-info">
        <span className="count-item">{$fmt('home.tag.countInfo')}：</span>
        <span className="count-item">
          {$fmt('home.tabGroup')} ({counts?.groupCount})
        </span>
        <span className="count-item">
          {$fmt('home.tab')} ({counts?.tabCount})
        </span>
      </div>

      {virtual ? (
        <Virtuoso
          key={selectedTagKey}
          ref={virtuosoRef}
          useWindowScroll
          initialTopMostItemIndex={initialConfig}
          overscan={12}
          increaseViewportBy={{ top: 1200, bottom: 1200 }}
          data={selectedTag?.children || []}
          itemContent={(_, tabGroup) => (
            <ListItem tabGroup={tabGroup} onAddTab={onAddTab} />
          )}
        />
      ) : (
        (selectedTag?.children as TreeDataNodeTabGroup[])?.map(
          (tabGroup: TreeDataNodeTabGroup) =>
            tabGroup?.originData && (
              <div
                ref={tabGroup.key === selectedTabGroupKey ? selectedTabGroupRef : null}
                key={tabGroup.key}
              >
                <ListItem tabGroup={tabGroup} onAddTab={onAddTab} />
              </div>
            ),
        )
      )}
    </StyledGroupList>
  );
}
