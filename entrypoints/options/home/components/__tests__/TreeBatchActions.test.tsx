// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ConfigProvider, message } from 'antd';
import { useContext, type ContextType, type PropsWithChildren } from 'react';
import { IntlProvider } from 'react-intl';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { GlobalContext } from '~/entrypoints/common/hooks/global';
import { requestTabGroupRemoval } from '~/entrypoints/common/storage/batchRemoval';
import { settingsUtils, tabListUtils } from '~/entrypoints/common/storage';
import { reloadOtherAdminPage } from '~/entrypoints/common/tabs';
import commonMessages from '~/entrypoints/common/locale/modules/common/enUS';
import homeMessages from '~/entrypoints/common/locale/modules/home/enUS';
import type { TagItem } from '~/entrypoints/types';

import { HomeContext } from '../../hooks/treeData';
import TreeBatchActions from '../TreeBatchActions';

const { getTagList, openSaved } = vi.hoisted(() => ({
  getTagList: vi.fn(),
  openSaved: vi.fn(),
}));
vi.mock('~/entrypoints/common/storage', () => ({
  tabListUtils: { getTagList, mergeTabGroups: vi.fn() },
  settingsUtils: { getSettings: vi.fn() },
}));
vi.mock('~/entrypoints/common/storage/batchRemoval', () => ({
  requestTabGroupRemoval: vi.fn(),
}));
vi.mock('~/entrypoints/common/tabs', () => ({ reloadOtherAdminPage: vi.fn() }));
vi.mock('~/entrypoints/common/components/OpenModeMenu', async importOriginal => ({
  ...(await importOriginal<
    typeof import('~/entrypoints/common/components/OpenModeMenu')
  >()),
  useOpenSavedTabs: () => openSaved,
}));
vi.mock('../../hooks/treeData', async () => {
  const { createContext } = await import('react');
  return { HomeContext: createContext(null) };
});
vi.mock('../../MoveToModal', () => ({ default: () => null }));

const group = (groupId: string, isLocked = false) => ({
  groupId,
  groupName: groupId,
  createTime: '2024-01-01',
  isLocked,
  tabList: [{ tabId: groupId, url: `https://${groupId}.test` }],
});
const tags: TagItem[] = [
  {
    tagId: 'source',
    tagName: 'Source',
    createTime: '2024-01-01',
    groupList: [group('a'), group('b'), group('locked-group', true)],
  },
  {
    tagId: 'locked',
    tagName: 'Locked',
    createTime: '2024-01-01',
    isLocked: true,
    groupList: [group('locked-source')],
  },
];

const selectedGroupIds = ['a', 'b', 'locked-group', 'locked-source'];
const mergeLabel = commonMessages['common.merge'];
const messageError = vi.fn();

function TestProviders({ children }: PropsWithChildren) {
  const global = useContext(GlobalContext);
  return (
    <ConfigProvider theme={{ token: { motion: false } }}>
      <IntlProvider locale="en-US" messages={{ ...commonMessages, ...homeMessages }}>
        <GlobalContext.Provider
          value={{ ...global, $message: { ...message, error: messageError } }}
        >
          {children}
        </GlobalContext.Provider>
      </IntlProvider>
    </ConfigProvider>
  );
}

function refsFor(groupIds: string[]) {
  return tags.flatMap(tag =>
    tag.groupList
      .filter(g => groupIds.includes(g.groupId))
      .map(g => ({ tagId: tag.tagId, groupId: g.groupId })),
  );
}
function renderActions(groupIds = selectedGroupIds) {
  const onSelectAll = vi.fn();
  const onProcessed = vi.fn();
  const onBusyChange = vi.fn();
  const refreshTreeData = vi.fn();
  const selectedKeyChange = vi.fn();
  type Home = ContextType<typeof HomeContext>;
  const treeDataHook: Partial<Home['treeDataHook']> = {
    tagList: tags,
    refreshTreeData,
    selectedKeyChange,
  };
  render(
    <HomeContext.Provider value={{ treeDataHook } as Home}>
      <TreeBatchActions
        groupRefs={refsFor(groupIds)}
        total={5}
        onSelectAll={onSelectAll}
        onProcessed={onProcessed}
        onBusyChange={onBusyChange}
      />
    </HomeContext.Provider>,
    { wrapper: TestProviders },
  );
  return { onSelectAll, onProcessed, onBusyChange, refreshTreeData, selectedKeyChange };
}

beforeEach(() => {
  vi.resetAllMocks();
  getTagList.mockResolvedValue(tags);
  vi.mocked(reloadOtherAdminPage).mockResolvedValue(undefined);
});
afterEach(cleanup);

it('删除时排除锁定项，以实际成功删除的组更新勾选和其他管理窗口', async () => {
  vi.mocked(settingsUtils.getSettings).mockResolvedValue({
    confirmBeforeDeletingGroups: false,
  });
  vi.mocked(requestTabGroupRemoval).mockResolvedValue(['a']);
  const { onSelectAll, onProcessed, onBusyChange, refreshTreeData } = renderActions();

  expect(screen.getByText('2 locked')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(onSelectAll).toHaveBeenCalledWith(true);
  fireEvent.click(screen.getByTitle(commonMessages['common.remove']));

  await waitFor(() => expect(refreshTreeData).toHaveBeenCalledTimes(1));
  expect(requestTabGroupRemoval).toHaveBeenCalledWith(['a', 'b']);
  expect(onProcessed.mock.calls).toEqual([[['a']]]);
  expect(reloadOtherAdminPage).toHaveBeenCalledTimes(1);
  expect(onBusyChange.mock.calls).toEqual([[true], [false]]);
});

it('批量打开部分成功时只尝试移除已打开的组', async () => {
  vi.mocked(settingsUtils.getSettings).mockResolvedValue({ deleteAfterRestore: true });
  openSaved.mockResolvedValue({ processedIds: ['b'], failed: true });
  vi.mocked(requestTabGroupRemoval).mockResolvedValue(['b']);
  const { onProcessed, refreshTreeData } = renderActions();

  fireEvent.click(screen.getByTitle(commonMessages['common.open']));
  fireEvent.click(
    await screen.findByRole('menuitem', {
      name: homeMessages['home.treeNodeBatch.open.incognito'],
    }),
  );

  await waitFor(() => expect(refreshTreeData).toHaveBeenCalledTimes(1));
  expect(openSaved).toHaveBeenCalledWith(
    expect.arrayContaining([
      expect.objectContaining({ id: 'a', urls: ['https://a.test'] }),
      expect.objectContaining({ id: 'b', urls: ['https://b.test'] }),
    ]),
    'incognito',
  );
  expect(requestTabGroupRemoval).toHaveBeenCalledWith(['b']);
  expect(onProcessed.mock.calls).toEqual([[['b']]]);
});

async function openMergeDialog() {
  fireEvent.click(screen.getByRole('button', { name: mergeLabel }));
  return within(await screen.findByRole('dialog', { name: mergeLabel }));
}

it('只勾选一个标签组时不显示合并按钮', () => {
  renderActions(['a']);

  expect(screen.queryByRole('button', { name: mergeLabel })).toBeNull();
});

it('选中的标签组均受锁定保护时，合并按钮置灰', () => {
  renderActions(['locked-group', 'locked-source']);

  const button = screen.getByRole<HTMLButtonElement>('button', { name: mergeLabel });
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(screen.queryByRole('dialog', { name: mergeLabel })).toBeNull();
  expect(tabListUtils.mergeTabGroups).not.toHaveBeenCalled();
});

it('按分类和组名列出选项，确认后更新已合并组的勾选并刷新管理页', async () => {
  vi.mocked(tabListUtils.mergeTabGroups).mockResolvedValue(['b']);
  const { onProcessed, refreshTreeData } = renderActions();
  const dialog = await openMergeDialog();
  const confirm = dialog.getByRole<HTMLButtonElement>('button', { name: 'OK' });

  expect(dialog.getByText(homeMessages['home.treeNodeBatch.mergeTip'])).toBeTruthy();
  expect(dialog.getAllByRole('radio')).toHaveLength(4);
  expect(dialog.getByRole('radio', { name: 'Source > b' })).toBeTruthy();
  for (const [name, tagIcon, groupIcon] of [
    ['Source > locked-group', 'tag', 'lock'],
    ['Locked > locked-source', 'lock', 'product'],
  ]) {
    const row = dialog.getByRole('radio', { name }).closest('label');
    expect(row?.querySelector('.tag-name svg')?.getAttribute('data-icon')).toBe(tagIcon);
    expect(row?.querySelector('.group-name svg')?.getAttribute('data-icon')).toBe(
      groupIcon,
    );
  }
  expect(confirm.disabled).toBe(true);

  fireEvent.click(dialog.getByRole('radio', { name: 'Source > a' }));
  expect(confirm.disabled).toBe(false);
  expect(tabListUtils.mergeTabGroups).not.toHaveBeenCalled();
  fireEvent.click(confirm);

  await waitFor(() => expect(refreshTreeData).toHaveBeenCalledTimes(1));
  expect(vi.mocked(tabListUtils.mergeTabGroups).mock.calls).toEqual([
    [
      {
        groupIds: selectedGroupIds,
        groupRefs: refsFor(selectedGroupIds),
        targetTagId: 'source',
        targetGroupId: 'a',
        preview: { key: expect.any(String), targetIndex: 0, skippedIndices: [2, 3] },
      },
    ],
  ]);
  expect(onProcessed.mock.calls).toEqual([[['b', 'a']]]);
  expect(reloadOtherAdminPage).toHaveBeenCalledTimes(1);
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: mergeLabel })).toBeNull(),
  );
});

it('仅有一个可移动组时可选择锁定目标，取消后重新打开会重置选择', async () => {
  renderActions(['a', 'locked-source']);
  const dialog = await openMergeDialog();
  const source = dialog.getByRole<HTMLInputElement>('radio', { name: 'Source > a' });
  const target = dialog.getByRole<HTMLInputElement>('radio', {
    name: 'Locked > locked-source',
  });
  const confirm = dialog.getByRole<HTMLButtonElement>('button', { name: 'OK' });
  expect(source.disabled).toBe(true);
  expect(target.disabled).toBe(false);

  fireEvent.click(target);
  expect(confirm.disabled).toBe(false);
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: mergeLabel })).toBeNull(),
  );

  const reopened = await openMergeDialog();
  expect(reopened.getByRole<HTMLButtonElement>('button', { name: 'OK' }).disabled).toBe(
    true,
  );
  expect(tabListUtils.mergeTabGroups).not.toHaveBeenCalled();
});

it('跨分类合并成功后定位到目标组，包括锁定分类中的目标', async () => {
  vi.mocked(tabListUtils.mergeTabGroups).mockResolvedValue(['a']);
  const { selectedKeyChange, refreshTreeData } = renderActions(['a', 'locked-source']);
  const dialog = await openMergeDialog();
  fireEvent.click(dialog.getByRole('radio', { name: 'Locked > locked-source' }));
  fireEvent.click(dialog.getByRole('button', { name: 'OK' }));

  await waitFor(() => expect(refreshTreeData).toHaveBeenCalledTimes(1));
  expect(selectedKeyChange).toHaveBeenCalledWith({
    type: 'tabGroup',
    parentKey: 'locked',
    key: 'locked-source',
  });
});

it('存储未合并任何源组时显示失败提示并保留弹窗和勾选', async () => {
  vi.mocked(tabListUtils.mergeTabGroups).mockResolvedValue([]);
  const { onProcessed, refreshTreeData } = renderActions();
  const dialog = await openMergeDialog();
  fireEvent.click(dialog.getByRole('radio', { name: 'Source > a' }));
  const confirm = dialog.getByRole<HTMLButtonElement>('button', { name: 'OK' });
  fireEvent.click(confirm);

  await waitFor(() => expect(refreshTreeData).toHaveBeenCalledTimes(1));
  expect(messageError).toHaveBeenCalledWith(homeMessages['home.treeNodeBatch.failed']);
  expect(screen.getByRole('dialog', { name: mergeLabel })).toBeTruthy();
  expect(confirm.disabled).toBe(false);
  expect(onProcessed).not.toHaveBeenCalled();
  expect(reloadOtherAdminPage).not.toHaveBeenCalled();
});
