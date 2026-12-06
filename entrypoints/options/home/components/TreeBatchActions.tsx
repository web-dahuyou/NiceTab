import { useContext, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { Checkbox, Dropdown, Flex, Typography, Modal, Radio } from 'antd';
import {
  CloseOutlined,
  ExportOutlined,
  MergeOutlined,
  SendOutlined,
} from '@ant-design/icons';

import {
  getMergeGroups,
  getMergePreviewKey,
  type SavedGroupRef,
} from '~/entrypoints/common/storage/tabListWrite';
import { requestTabGroupRemoval } from '~/entrypoints/common/storage/batchRemoval';
import { GlobalContext, useIntlUtls } from '~/entrypoints/common/hooks/global';
import { settingsUtils, tabListUtils } from '~/entrypoints/common/storage';
import { ENUM_COLORS, ENUM_SETTINGS_PROPS } from '~/entrypoints/common/constants';
import ActionIconBtn from '~/entrypoints/common/components/ActionIconBtn';
import { TagIcon, TabGroupIcon } from '~/entrypoints/common/components/TagIcons';
import { StyledCascadeListItem } from '~/entrypoints/common/style/CascadeListItem.styled';
import { groupTarget, type OpenMode } from '~/entrypoints/common/openUtils';
import {
  openModeItems,
  useOpenSavedTabs,
} from '~/entrypoints/common/components/OpenModeMenu';
import { reloadOtherAdminPage } from '~/entrypoints/common/tabs';
import { ContentGlobalContext } from '~/entrypoints/content/context';

import { HomeContext } from '../hooks/treeData';
import MoveToModal from '../MoveToModal';

const StyledGroupActionHeader = styled.div`
  margin-bottom: 4px;
  .group-action {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .group-action-status {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .group-action-btns {
    display: flex;
    align-items: center;
    gap: 8px;
  }
`;

const StyledMergeChoices = styled(Radio.Group)`
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 320px;
  overflow: auto;
  label > span:last-child {
    flex: 1;
    min-width: 0;
  }
  label .tag-name,
  label .group-name {
    max-width: calc(50% - 12px);
    cursor: inherit;
  }
  .merge-skipped {
    margin-inline-start: 8px;
    flex-shrink: 0;
  }
`;

const { CONFIRM_BEFORE_DELETING_GROUPS, DELETE_AFTER_RESTORE } = ENUM_SETTINGS_PROPS;

export default function TreeBatchActions({
  groupRefs,
  total,
  onSelectAll,
  onProcessed,
  onBusyChange,
}: {
  groupRefs: SavedGroupRef[];
  total: number;
  onSelectAll: (checked: boolean) => void;
  onProcessed: (ids: string[]) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const openSaved = useOpenSavedTabs();
  const { $fmt } = useIntlUtls();
  const { $message } = useContext(GlobalContext);
  const { rootWrapper } = useContext(ContentGlobalContext);
  const { treeDataHook } = useContext(HomeContext);
  const [modal, contextHolder] = Modal.useModal();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [moveIds, setMoveIds] = useState<string[]>();
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeChoice, setMergeChoice] = useState<{ key: string; targetIndex: number }>();
  const groupIds = useMemo(() => groupRefs.map(ref => ref.groupId), [groupRefs]);
  const mergeGroups = useMemo(
    () => getMergeGroups(treeDataHook.tagList, groupIds, groupRefs),
    [treeDataHook.tagList, groupIds, groupRefs],
  );
  const mergeSources = mergeGroups.filter(
    ({ tag, group }) => !tag.isLocked && !group.isLocked,
  );
  // 已有的移动、打开和删除接口按组 ID 执行，确认数量须与其实际范围一致。
  const selected = useMemo(
    () => getMergeGroups(treeDataHook.tagList, groupIds),
    [treeDataHook.tagList, groupIds],
  );
  const movable = selected.filter(({ tag }) => !tag.isLocked);
  const removable = movable.filter(({ group }) => !group.isLocked);
  const previewKey = useMemo(
    () => (mergeOpen ? getMergePreviewKey(mergeGroups) : ''),
    [mergeOpen, mergeGroups],
  );
  const targetIndex =
    mergeChoice?.key === previewKey ? mergeChoice.targetIndex : undefined;
  const mergeTarget = targetIndex === undefined ? undefined : mergeGroups[targetIndex];
  const canConfirmMerge =
    !!mergeTarget && mergeSources.some(({ group }) => group !== mergeTarget.group);
  const mergeLabel = $fmt('common.merge');
  const nameCounts = new Map<string, number>();
  const mergeRows = mergeOpen
    ? mergeGroups.map(({ tag, group }) => {
        const tagName = tag.static ? $fmt('home.stagingArea') : tag.tagName;
        const nameKey = JSON.stringify([tagName, group.groupName]);
        nameCounts.set(nameKey, (nameCounts.get(nameKey) ?? 0) + 1);
        return { tag, group, tagName, nameKey };
      })
    : [];
  const lockedCount = selected.length - removable.length;
  const lockTip = $fmt({
    id: 'home.treeNodeBatch.lockedTip',
    values: { count: lockedCount },
  });

  const setWorking = (value: boolean) => {
    busyRef.current = value;
    setBusy(value);
    onBusyChange(value);
  };
  const run = async (action: () => Promise<void>) => {
    if (busyRef.current) return;
    setWorking(true);
    try {
      await action();
    } catch (error) {
      console.error('Batch tab group action failed', error);
      $message.error($fmt('home.treeNodeBatch.failed'));
    } finally {
      treeDataHook.refreshTreeData();
      setWorking(false);
    }
  };

  const remove = () =>
    run(async () => {
      const ids = removable.map(({ group }) => group.groupId);
      const settings = await settingsUtils.getSettings();
      if (settings[CONFIRM_BEFORE_DELETING_GROUPS]) {
        const confirmed = await modal.confirm({
          title: $fmt('home.removeTitle'),
          content: $fmt({
            id: 'home.treeNodeBatch.removeConfirm',
            values: { count: ids.length, locked: lockedCount },
          }),
        });
        if (!confirmed) return;
      }
      // 一次读写完成批量删除（锁定分类、锁定标签组会被跳过）
      const removedIds = await requestTabGroupRemoval(ids);
      if (removedIds.length) {
        onProcessed(removedIds);
        // 数据已变化，通知其他窗口的管理页刷新
        await reloadOtherAdminPage().catch(error =>
          console.warn('Unable to notify other windows after batch removal', error),
        );
      }
    });

  const open = (mode: OpenMode) =>
    run(async () => {
      const tags = await tabListUtils.getTagList();
      const targets = tags
        .flatMap(tag => tag.groupList)
        .filter(
          group =>
            groupIds.includes(group.groupId) &&
            group.tabList.some(tab => tab.url?.trim()),
        )
        .map(group => groupTarget(group));
      const settings = await settingsUtils.getSettings();
      const { processedIds } = await openSaved(targets, mode);
      if (settings[DELETE_AFTER_RESTORE] && processedIds.length) {
        const removedIds = await requestTabGroupRemoval(processedIds);
        if (removedIds.length) await reloadOtherAdminPage();
      }
      onProcessed(processedIds);
    });

  const merge = () => {
    if (!mergeChoice || !mergeTarget || !canConfirmMerge) return;
    return run(async () => {
      const { tag, group } = mergeTarget;
      const processedIds = await tabListUtils.mergeTabGroups({
        groupIds,
        groupRefs,
        targetTagId: tag.tagId,
        targetGroupId: group.groupId,
        preview: {
          ...mergeChoice,
          skippedIndices: mergeGroups.flatMap(({ tag, group }, i) =>
            tag.isLocked || group.isLocked ? [i] : [],
          ),
        },
      });
      if (!processedIds.length) {
        $message.error($fmt('home.treeNodeBatch.failed'));
        return;
      }
      onProcessed([...new Set([...processedIds, group.groupId])]);
      setMergeOpen(false);
      treeDataHook.selectedKeyChange({
        type: 'tabGroup',
        parentKey: tag.tagId,
        key: group.groupId,
      });
      await reloadOtherAdminPage().catch(error =>
        console.warn('Unable to notify other windows after batch merge', error),
      );
    });
  };

  return (
    <StyledGroupActionHeader>
      {contextHolder}
      <div className="group-action">
        <div className="group-action-status">
          <Checkbox
            checked={total > 0 && groupIds.length === total}
            indeterminate={groupIds.length > 0 && groupIds.length < total}
            disabled={!total || busy}
            aria-label={$fmt('home.treeNodeBatch.selectAll')}
            onChange={event => onSelectAll(event.target.checked)}
          />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {$fmt('home.tabGroup')}
          </Typography.Text>
          <span style={{ color: ENUM_COLORS.volcano }}>
            {`${groupIds.length} / ${total}`}
          </span>
        </div>
        {groupIds.length > 0 && (
          <>
            <div className="group-action-btns">
              <ActionIconBtn
                className="action-btn"
                size={16}
                hoverColor={ENUM_COLORS.red}
                disabled={busy || !removable.length}
                label={$fmt('common.remove')}
                onClick={remove}
              >
                <CloseOutlined />
              </ActionIconBtn>
              <Dropdown
                trigger={['click']}
                disabled={
                  busy ||
                  !selected.some(({ group }) =>
                    group.tabList.some(tab => tab.url?.trim()),
                  )
                }
                menu={{
                  items: openModeItems($fmt, open),
                }}
              >
                <span className="action-btn">
                  <ActionIconBtn
                    size={16}
                    disabled={
                      busy ||
                      !selected.some(({ group }) =>
                        group.tabList.some(tab => tab.url?.trim()),
                      )
                    }
                    label={$fmt('common.open')}
                  >
                    <ExportOutlined />
                  </ActionIconBtn>
                </span>
              </Dropdown>
              <ActionIconBtn
                className="action-btn"
                size={16}
                disabled={busy || !movable.length}
                label={$fmt('common.moveTo')}
                onClick={() => {
                  setMoveIds(movable.map(({ group }) => group.groupId));
                  setWorking(true);
                }}
              >
                <SendOutlined />
              </ActionIconBtn>
              {mergeGroups.length > 1 && (
                <ActionIconBtn
                  as="button"
                  className="action-btn"
                  size={16}
                  label={mergeLabel}
                  disabled={busy || !mergeSources.length}
                  onClick={() => {
                    setMergeChoice(undefined);
                    setMergeOpen(true);
                  }}
                >
                  <MergeOutlined />
                </ActionIconBtn>
              )}
            </div>
          </>
        )}
      </div>
      {groupIds.length > 0 && lockedCount > 0 && (
        <div className="group-lock-tip">
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {lockTip}
          </Typography.Text>
        </div>
      )}
      <Modal
        title={mergeLabel}
        width={600}
        centered
        getContainer={() => rootWrapper}
        open={mergeOpen}
        onOk={merge}
        confirmLoading={busy}
        okButtonProps={{ disabled: !canConfirmMerge }}
        cancelButtonProps={{ disabled: busy }}
        closable={!busy}
        maskClosable={!busy}
        keyboard={!busy}
        onCancel={() => {
          if (!busyRef.current) setMergeOpen(false);
        }}
      >
        <Flex vertical gap="middle">
          <Typography.Text>{$fmt('home.treeNodeBatch.mergeTip')}</Typography.Text>
          <StyledMergeChoices
            aria-label={mergeLabel}
            value={targetIndex}
            onChange={event =>
              setMergeChoice({ key: previewKey, targetIndex: event.target.value })
            }
          >
            {mergeRows.map(({ tag, group, tagName, nameKey }, index) => {
              const skipped =
                mergeTarget &&
                mergeTarget.group !== group &&
                (tag.isLocked || group.isLocked);
              const firstTab = group.tabList[0];
              const groupLabel =
                (nameCounts.get(nameKey) ?? 0) > 1
                  ? [
                      `${group.groupName} (#${index + 1})`,
                      firstTab?.title || firstTab?.url,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : group.groupName;
              return (
                <Radio
                  key={index}
                  value={index}
                  disabled={
                    busy || (mergeSources.length === 1 && mergeSources[0].group === group)
                  }
                >
                  <StyledCascadeListItem as="span">
                    <span className="tag-name" title={tagName}>
                      <TagIcon isLocked={tag.isLocked} aria-hidden="true" />
                      <span className="text">{tagName}</span>
                    </span>
                    <span className="divider">{'>'}</span>
                    <span className="group-name" title={groupLabel}>
                      <TabGroupIcon isLocked={group.isLocked} aria-hidden="true" />
                      <span className="text">{groupLabel}</span>
                    </span>
                    {skipped && (
                      <Typography.Text className="merge-skipped" type="secondary">
                        {$fmt('home.treeNodeBatch.mergeSkipped')}
                      </Typography.Text>
                    )}
                  </StyledCascadeListItem>
                </Radio>
              );
            })}
          </StyledMergeChoices>
        </Flex>
      </Modal>
      {moveIds && (
        <MoveToModal
          visible
          moveData={{ groupIds: moveIds }}
          onProcessed={onProcessed}
          onOk={() => {
            setMoveIds(undefined);
            setWorking(false);
            treeDataHook.refreshTreeData();
          }}
          onCancel={() => {
            setMoveIds(undefined);
            setWorking(false);
            treeDataHook.refreshTreeData();
          }}
        />
      )}
    </StyledGroupActionHeader>
  );
}
