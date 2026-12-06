import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { storage } from 'wxt/storage';
import { fakeBrowser } from 'wxt/testing';
import { initTabListWrite } from '~/entrypoints/background/tabListWrite';
import type { GroupItem, TagItem } from '~/entrypoints/types';
import { incognitoUtils, recycleUtils, tabListUtils } from '../index';
import { INCOGNITO_TAB_LIST_WRITE_PREFIX } from '../incognitoUtils';
import { TAB_LIST_WRITE_LOCK } from '../locks';
import TabListUtils from '../tabListUtils';

function group(id: string): GroupItem {
  return {
    groupId: id,
    groupName: id,
    createTime: '',
    tabList: [{ tabId: id, url: `https://${id}.test` }],
  };
}

beforeEach(() => {
  fakeBrowser.reset();
  vi.spyOn(browser.runtime.onConnect, 'addListener').mockImplementation(() => {});
  vi.stubGlobal('location', { href: browser.runtime.getURL('/options.html') });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fakeBrowser.reset();
});

it('执行端直接收到未知操作时拒绝请求，保留待修复的旧列表', async () => {
  const legacy = [{ tagId: 'old', tagName: 'Old', createTime: '' }];
  await browser.storage.local.set({ tabList: legacy });
  // @ts-expect-error 模拟绕过 TypeScript 类型检查的调用。
  const result = tabListUtils.applyTabListWrite({ type: 'clear' });
  await expect(result).rejects.toThrow('Invalid tab list write request');
  expect(await storage.getItem('local:tabList')).toEqual(legacy);
});

it.each(['merge', 'remove'] as const)(
  '普通窗口合并与隐私窗口 %s 并发时保留两笔写入，并刷新发起页',
  async operation => {
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(group);
    const staging = { ...tabListUtils.createStagingAreaTag(), groupList: [a, b, c, d] };
    const empty = { tagId: 'empty', tagName: 'Empty', createTime: '', groupList: [] };
    // 中转站不在首位，第一笔合并还需要修复旧列表。
    await browser.storage.local.set({
      tabList: [empty, staging],
      recycleBin: [],
      settings: { deleteUnlockedEmptyGroup: true },
    });
    let pending: Promise<unknown> = Promise.resolve();
    const lock = vi.fn((name: string, run: () => Promise<unknown>) => {
      expect(name).toBe(TAB_LIST_WRITE_LOCK);
      const result = pending.then(run);
      pending = result.catch(() => {});
      return result;
    });
    vi.stubGlobal('navigator', { locks: { request: lock } });
    const apply = vi.spyOn(tabListUtils, 'applyTabListWrite');
    initTabListWrite(request => tabListUtils.applyTabListWrite(request));
    const normalPage = new TabListUtils();
    const privatePage = new TabListUtils();
    const localPrivateWrite = vi.spyOn(privatePage, 'applyTabListWrite');

    let release!: () => void;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    const persist = storage.setItem.bind(storage);
    const write = vi
      .spyOn(storage, 'setItem')
      .mockImplementationOnce(async (key, value) => {
        await gate;
        return persist(key, value);
      });
    const first = normalPage.mergeTabGroups({
      groupIds: ['a', 'b'],
      targetTagId: '0',
      targetGroupId: 'b',
    });
    await vi.waitFor(() =>
      expect(write).toHaveBeenCalledWith('local:tabList', expect.any(Array)),
    );
    vi.spyOn(browser.extension, 'inIncognitoContext', 'get').mockReturnValue(true);
    const second =
      operation === 'merge'
        ? privatePage.mergeTabGroups({
            groupIds: ['c', 'd'],
            targetTagId: '0',
            targetGroupId: 'd',
          })
        : privatePage.requestWrite({ type: 'remove', groupIds: ['c'] });
    try {
      await vi.waitFor(() => expect(lock).toHaveBeenCalledTimes(2));
      expect(apply).not.toHaveBeenCalled();
    } finally {
      release();
    }
    await expect(Promise.all([first, second])).resolves.toEqual([['a'], ['c']]);
    expect(localPrivateWrite).not.toHaveBeenCalled();
    expect(apply).toHaveBeenCalledTimes(1);
    const expected = [
      {
        ...staging,
        groupList: [
          { ...b, tabList: [...b.tabList, ...a.tabList] },
          {
            ...d,
            tabList: operation === 'merge' ? [...d.tabList, ...c.tabList] : d.tabList,
          },
        ],
      },
      empty,
    ];
    expect(await storage.getItem<TagItem[]>('local:tabList')).toEqual(expected);
    expect(privatePage.tagList).toEqual(expected);
    const bin = await storage.getItem<TagItem[]>(recycleUtils.storageKey);
    expect(bin?.flatMap(tag => tag.groupList)).toEqual(
      operation === 'remove' ? [{ ...c, isLocked: false, isStarred: false }] : [],
    );
    const keys = Object.keys(await browser.storage.local.get(null));
    expect(
      keys.some(
        key =>
          key.startsWith(INCOGNITO_TAB_LIST_WRITE_PREFIX) ||
          key.startsWith(incognitoUtils.resultStorageKeyPrefix.slice('local:'.length)),
      ),
    ).toBe(false);
  },
);

it('隐私窗口读取旧数据时由普通后台修复一次，回执后读取最新列表', async () => {
  const staging = { ...tabListUtils.createStagingAreaTag(), groupList: [group('a')] };
  const legacy = { tagId: 'empty', tagName: 'Empty', createTime: '' };
  await browser.storage.local.set({ tabList: [legacy, staging] });
  vi.spyOn(browser.extension, 'inIncognitoContext', 'get').mockReturnValue(true);
  vi.stubGlobal('navigator', {});
  const apply = vi.spyOn(tabListUtils, 'applyTabListWrite');
  initTabListWrite(request => tabListUtils.applyTabListWrite(request));
  const page = new TabListUtils();
  const expected = [staging, { ...legacy, groupList: [] }];
  await expect(page.getTagList()).resolves.toEqual(expected);
  expect(apply.mock.calls).toEqual([[{ type: 'repair' }]]);
  expect(await storage.getItem('local:tabList')).toEqual(expected);
  expect(page.tagList).toEqual(expected);
});
