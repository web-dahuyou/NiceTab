// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ConfigProvider, message } from 'antd';
import { useContext, type ReactNode } from 'react';
import { IntlProvider } from 'react-intl';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';

import { GlobalContext } from '~/entrypoints/common/hooks/global';
import commonMessages from '~/entrypoints/common/locale/modules/common/enUS';
import homeMessages from '~/entrypoints/common/locale/modules/home/enUS';
import { settingsUtils, tabListUtils } from '~/entrypoints/common/storage';
import { eventEmitter as homeEventEmitter } from '~/entrypoints/options/home/hooks/homeCustomEvent';
import type { GroupItem, TagItem, TabItem } from '~/entrypoints/types';

import { GlobalSearchPanel } from '../BaseGlobalSearch';

vi.mock('~/entrypoints/common/storage', () => ({
  settingsUtils: { getSettings: vi.fn() },
  tabListUtils: {
    getTagList: vi.fn(),
    addTag: vi.fn(),
    createTabGroup: vi.fn(),
    tagList: [],
    tabsMoveThrough: vi.fn(),
  },
}));

const error = vi.fn();
const warning = vi.fn();
const createTime = '2024-01-01';
const first = { tabId: 'first', title: 'Matching first', url: 'https://first.test' };
const second = { tabId: 'second', title: 'Matching second', url: 'https://second.test' };
const other = { tabId: 'other', title: 'Unrelated tab', url: 'https://other.test' };
let snapshot: TagItem[];

function group(groupId: string, groupName: string, tabList: TabItem[] = []): GroupItem {
  return { groupId, groupName, createTime, tabList };
}

function tag(tagId: string, tagName: string, groupList: GroupItem[] = []): TagItem {
  return { tagId, tagName, createTime, groupList };
}

function TestProviders({ children }: { children: ReactNode }) {
  const global = useContext(GlobalContext);
  return (
    <ConfigProvider
      prefixCls="nicetab"
      virtual={false}
      theme={{ token: { motion: false } }}
    >
      <IntlProvider locale="en-US" messages={{ ...commonMessages, ...homeMessages }}>
        <GlobalContext.Provider
          value={{ ...global, $message: { ...message, error, warning } }}
        >
          {children}
        </GlobalContext.Provider>
      </IntlProvider>
    </ConfigProvider>
  );
}

async function triggerSearchMessage(msgType: string) {
  await act(async () => {
    await fakeBrowser.runtime.onMessage.trigger({ msgType }, {});
  });
}

function queryDialog(title: string) {
  return screen
    .queryAllByRole('dialog')
    .find(dialog =>
      within(dialog).queryByText(title, { selector: '.nicetab-modal-title' }),
    );
}

async function findDialog(title: string) {
  return waitFor(() => {
    const dialog = queryDialog(title);
    if (!dialog) throw new Error(`Expected the ${title} dialog to be open`);
    return dialog;
  });
}

async function openSearchWithSelection() {
  render(<GlobalSearchPanel />, { wrapper: TestProviders });
  await triggerSearchMessage('action:open-global-search-modal');
  const search = within(await findDialog('Global Search'));
  fireEvent.click(search.getByRole('switch'));
  fireEvent.click(await search.findByText(first.title));
  fireEvent.click(await search.findByText(second.title));
  expect(search.getByText('2 Tabs Selected')).toBeTruthy();
  return search;
}

async function moveDialog() {
  return within(await findDialog('Move To'));
}

async function pressEscape(title: string) {
  const dialog = await findDialog(title);
  await waitFor(() => expect(dialog.contains(document.activeElement), title).toBe(true));
  fireEvent.keyDown(document.activeElement!, {
    key: 'Escape',
    code: 'Escape',
    keyCode: 27,
  });
}

async function submitName(dialogName: string, name: string) {
  const form = within(await findDialog(dialogName));
  fireEvent.change(form.getByRole('textbox'), { target: { value: name } });
  fireEvent.click(form.getByRole('button', { name: 'OK' }));
}

beforeEach(() => {
  fakeBrowser.reset();
  vi.resetAllMocks();
  snapshot = [
    tag('source-tag', 'Source', [
      group('source-a', 'Source A', [first, other]),
      group('source-b', 'Source B', [second]),
    ]),
    tag('empty-tag', 'Empty category'),
    tag('target-tag', 'Target category', [
      group('target-group', 'Available group'),
      { ...group('locked-group', 'Locked group'), isLocked: true },
    ]),
  ];
  vi.mocked(settingsUtils.getSettings).mockResolvedValue({ language: 'en-US' });
  vi.mocked(tabListUtils.getTagList).mockImplementation(async () =>
    structuredClone(snapshot),
  );
  vi.mocked(tabListUtils.addTag).mockImplementation(async data => {
    const created = tag('new-tag', data?.tagName || '');
    snapshot.push(created);
    tabListUtils.tagList = structuredClone(snapshot);
    return created;
  });
  vi.mocked(tabListUtils.createTabGroup).mockImplementation(async (tagId, data) => {
    const target = snapshot.find(item => item.tagId === tagId)!;
    const tabGroup = group('new-group', data?.groupName || '');
    target.groupList.push(tabGroup);
    tabListUtils.tagList = structuredClone(snapshot);
    return { tagId, tabGroup };
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('搜索结果分别显示分类和标签组自身的锁定图标', async () => {
  snapshot[0].groupList[1].isLocked = true;
  snapshot[2].isLocked = true;
  snapshot[2].groupList[0].tabList = [{ tabId: 'third', title: 'Third tab' }];
  snapshot[2].groupList[1].tabList = [{ tabId: 'fourth', title: 'Fourth tab' }];
  render(<GlobalSearchPanel />, { wrapper: TestProviders });
  await triggerSearchMessage('action:open-global-search-modal');
  const search = within(await findDialog('Global Search'));

  for (const [title, tagIcon, groupIcon] of [
    [first.title, 'tag', 'product'],
    [second.title, 'tag', 'lock'],
    ['Third tab', 'lock', 'product'],
    ['Fourth tab', 'lock', 'lock'],
  ]) {
    const row = (await search.findByText(title)).closest('.search-list-item');
    expect(row?.querySelector('.tag-name svg')?.getAttribute('data-icon')).toBe(tagIcon);
    expect(row?.querySelector('.group-name svg')?.getAttribute('data-icon')).toBe(
      groupIcon,
    );
  }
});

it('创建目标后的刷新保留搜索与勾选，Esc 逐层关闭弹窗', async () => {
  const emit = vi.spyOn(homeEventEmitter, 'emit');
  const search = await openSearchWithSelection();
  const query = search.getByRole<HTMLInputElement>('combobox');
  fireEvent.change(query, { target: { value: 'matching' } });
  await waitFor(() => expect(search.queryByText(other.title)).toBeNull());

  fireEvent.click(search.getByTitle('Move To'));
  const move = await moveDialog();
  const createTag = move.getByRole('button', { name: /Create Tag/ });
  createTag.focus();
  fireEvent.click(createTag);
  await pressEscape('Create Tag');
  await waitFor(() => expect(queryDialog('Create Tag')).toBeUndefined());
  expect(queryDialog('Move To')).toBeTruthy();

  fireEvent.click(createTag);
  await submitName('Create Tag', 'New category');
  expect(await move.findByText('New category')).toBeTruthy();
  const createGroup = move.getByRole('button', { name: /Create Tab Group/ });
  createGroup.focus();
  fireEvent.click(createGroup);
  await submitName('Create Tab Group', 'New group');
  expect(await move.findByText('New group')).toBeTruthy();
  expect(emit.mock.calls).toEqual([
    ['home:treeDataHook', { action: 'init', params: [] }],
    ['home:treeDataHook', { action: 'init', params: [] }],
  ]);

  await triggerSearchMessage('action:refresh-global-search-modal');
  await pressEscape('Move To');
  await waitFor(() => expect(queryDialog('Move To')).toBeUndefined());
  expect(queryDialog('Global Search')).toBeTruthy();
  expect(query.value).toBe('matching');
  expect(search.queryByText(other.title)).toBeNull();
  expect(search.getByText('2 Tabs Selected')).toBeTruthy();
});

it('允许锁定目标，失败时保留弹窗，部分成功时保留未处理条目的勾选', async () => {
  snapshot[2].isLocked = true;
  vi.mocked(tabListUtils.tabsMoveThrough)
    .mockResolvedValueOnce({ processedTabIds: [] })
    .mockResolvedValueOnce({ processedTabIds: [first.tabId] })
    .mockResolvedValueOnce({ processedTabIds: [second.tabId] });
  const search = await openSearchWithSelection();
  fireEvent.click(search.getByTitle('Move To'));
  const move = await moveDialog();
  const category = await move.findByText('Target category');
  expect(category.parentElement?.querySelector('svg')?.getAttribute('data-icon')).toBe(
    'lock',
  );
  fireEvent.click(category);
  const confirm = move.getByRole<HTMLButtonElement>('button', { name: 'OK' });
  expect(confirm.disabled).toBe(true);
  const lockedGroup = move.getByText('Locked group');
  expect(lockedGroup.parentElement?.querySelector('svg')?.getAttribute('data-icon')).toBe(
    'lock',
  );
  expect(
    move
      .getByText('Available group')
      .parentElement?.querySelector('svg')
      ?.getAttribute('data-icon'),
  ).toBe('product');
  fireEvent.click(lockedGroup);
  expect(confirm.disabled).toBe(false);

  fireEvent.click(confirm);
  await waitFor(() =>
    expect(error).toHaveBeenCalledWith(commonMessages['common.operationFailed']),
  );
  expect(queryDialog('Move To')).toBeTruthy();
  expect(search.getByText('2 Tabs Selected')).toBeTruthy();

  fireEvent.click(confirm);
  await waitFor(() => expect(queryDialog('Move To')).toBeUndefined());
  expect(warning).toHaveBeenCalledWith(homeMessages['home.treeNodeBatch.failed']);
  const request = {
    tabs: [
      { tabId: first.tabId, groupId: 'source-a' },
      { tabId: second.tabId, groupId: 'source-b' },
    ],
    targetTagId: 'target-tag',
    targetGroupId: 'locked-group',
    isCopy: false,
    autoMerge: false,
  };
  expect(vi.mocked(tabListUtils.tabsMoveThrough).mock.calls).toEqual([
    [request],
    [request],
  ]);
  expect(search.getByText('1 Tab Selected')).toBeTruthy();
  const selectedRow = search
    .getByText(second.title)
    .closest<HTMLElement>('.search-list-item');
  expect(selectedRow?.querySelector('input')?.checked).toBe(true);
  expect(selectedRow?.textContent).toContain('Source B');

  fireEvent.click(search.getByTitle('Move To'));
  const retry = await moveDialog();
  fireEvent.click(await retry.findByText('Target category'));
  fireEvent.click(retry.getByText('Locked group'));
  fireEvent.click(retry.getByRole('button', { name: 'OK' }));
  await waitFor(() =>
    expect(tabListUtils.tabsMoveThrough).toHaveBeenLastCalledWith({
      ...request,
      tabs: [{ tabId: second.tabId, groupId: 'source-b' }],
    }),
  );
});

it('全局搜索将多选标签页移动到刚创建的分类和标签组', async () => {
  vi.mocked(tabListUtils.tabsMoveThrough).mockResolvedValue({
    processedTabIds: [first.tabId, second.tabId],
  });
  const search = await openSearchWithSelection();
  fireEvent.click(search.getByTitle('Move To'));
  const move = await moveDialog();
  fireEvent.click(move.getByRole('button', { name: /Create Tag/ }));
  await submitName('Create Tag', 'New category');
  await move.findByText('New category');
  fireEvent.click(move.getByRole('button', { name: /Create Tab Group/ }));
  await submitName('Create Tab Group', 'New group');
  await move.findByText('New group');
  fireEvent.click(move.getByRole('button', { name: 'OK' }));
  await waitFor(() => expect(queryDialog('Move To')).toBeUndefined());
  expect(tabListUtils.tabsMoveThrough).toHaveBeenCalledWith({
    tabs: [
      { tabId: first.tabId, groupId: 'source-a' },
      { tabId: second.tabId, groupId: 'source-b' },
    ],
    targetTagId: 'new-tag',
    targetGroupId: 'new-group',
    isCopy: false,
    autoMerge: false,
  });
  expect(search.getByText('No Tabs Selected')).toBeTruthy();
});
