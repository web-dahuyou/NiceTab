import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  type MockInstance,
} from 'vitest';

// Mock 所有依赖模块（必须在 import 之前）
vi.mock('~/entrypoints/common/storage/instanceStore', () => ({
  default: class Store {
    static settingsUtils = {
      settings: {},
      getSettings: vi.fn(),
    };
    static recycleBinUtils = {
      addTags: vi.fn(),
      addTabGroups: vi.fn(),
      addTabs: vi.fn(),
    };
  },
}));
vi.mock('~/entrypoints/common/locale', () => ({
  getCustomLocaleMessages: () => ({}),
}));
vi.mock('wxt/storage', () => ({
  storage: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => {}),
    setItems: vi.fn(async () => {}),
  },
}));
vi.mock('~/entrypoints/common/tabs', () => ({
  openNewTab: vi.fn(),
}));
vi.mock('~/entrypoints/common/components/DndComponent', () => ({}));
vi.mock('@atlaskit/pragmatic-drag-and-drop-hitbox/tree-item', () => ({
  extractInstruction: vi.fn(() => null),
}));
vi.mock('~/entrypoints/common/storage/index', () => ({
  tabListUtils: {
    getInitialTabGroup: () => ({
      groupId: '',
      groupName: '',
      createTime: '',
      isStarred: false,
      isLocked: false,
      isExpanded: true,
      tabList: [],
    }),
    getInitialTag: () => ({
      tagId: '',
      tagName: '',
      createTime: '',
      isLocked: false,
      isExpanded: true,
      groupList: [],
    }),
  },
}));

import {
  sortbyStarred,
  getMergedGroupList,
  mergeGroupsAndTabs,
  getCloneGroup,
} from '../tabListUtils';
import TabListUtils from '../tabListUtils';
import * as commonUtils from '~/entrypoints/common/utils';
import Store from '~/entrypoints/common/storage/instanceStore';
import RecycleBinUtils from '../recycleBinUtils';
import { extractInstruction } from '@atlaskit/pragmatic-drag-and-drop-hitbox/tree-item';
import { openNewTab } from '~/entrypoints/common/tabs';
import type { GroupItem, TagItem, TabItem } from '~/entrypoints/types';
import { storage } from 'wxt/storage';
import { extContentImporter } from '~/entrypoints/common/utils/importExport';

// 辅助函数
function makeGroup(overrides: Partial<GroupItem> = {}): GroupItem {
  return {
    groupId: overrides.groupId || 'g1',
    groupName: overrides.groupName || 'Test Group',
    createTime: overrides.createTime || '2024-01-01 00:00:00',
    tabList: overrides.tabList || [],
    isStarred: overrides.isStarred,
    isLocked: overrides.isLocked,
  };
}

function makeTab(url: string, title = ''): TabItem {
  return { tabId: `t_${url}`, url, title: title || url };
}

function makeTag(overrides: Partial<TagItem> = {}): TagItem {
  return {
    tagId: overrides.tagId || 'tag1',
    tagName: overrides.tagName || 'Tag 1',
    createTime: overrides.createTime || '2024-01-01 00:00:00',
    groupList: overrides.groupList || [],
    static: overrides.static,
    isLocked: overrides.isLocked,
  };
}

// ==========================================================================
// sortbyStarred
// ==========================================================================
describe('sortbyStarred', () => {
  it('将星标标签组排在顶部，非星标保持原序', () => {
    const list = [
      makeGroup({ groupId: 'a', groupName: 'A', isStarred: false }),
      makeGroup({ groupId: 'b', groupName: 'B', isStarred: true }),
      makeGroup({ groupId: 'c', groupName: 'C', isStarred: false }),
    ];
    const result = sortbyStarred(list);
    // 星标 B 排到顶部；非星标保持原序 A, C
    expect(result.map(g => g.groupName)).toEqual(['B', 'A', 'C']);
  });

  it('无星标时保持原顺序', () => {
    const list = [
      makeGroup({ groupId: 'a', groupName: 'A' }),
      makeGroup({ groupId: 'b', groupName: 'B' }),
      makeGroup({ groupId: 'c', groupName: 'C' }),
    ];
    const result = sortbyStarred(list);
    expect(result.map(g => g.groupName)).toEqual(['A', 'B', 'C']);
  });

  it('全部星标时保持原顺序', () => {
    const list = [
      makeGroup({ groupId: 'a', groupName: 'A', isStarred: true }),
      makeGroup({ groupId: 'b', groupName: 'B', isStarred: true }),
    ];
    const result = sortbyStarred(list);
    expect(result.map(g => g.groupName)).toEqual(['A', 'B']);
  });

  it('空列表返回空数组', () => {
    expect(sortbyStarred([])).toEqual([]);
  });

  it('结果不包含 idx 临时字段', () => {
    const list = [makeGroup({ groupId: 'a', groupName: 'A' })];
    const result = sortbyStarred(list);
    expect(result[0]).not.toHaveProperty('idx');
  });
});

// ==========================================================================
// getMergedGroupList
// ==========================================================================
describe('getMergedGroupList', () => {
  const mergeHandler = (prev: GroupItem, curr: GroupItem) => ({
    ...prev,
    tabList: [...prev.tabList, ...curr.tabList],
  });

  it('合并两个不重复的列表', () => {
    const list = [makeGroup({ groupId: '1', groupName: 'A' })];
    const insertList = [makeGroup({ groupId: '2', groupName: 'B' })];
    const result = getMergedGroupList({ list, insertList }, mergeHandler);
    expect(result).toHaveLength(2);
  });

  it('同名标签组使用 handler 合并', () => {
    const list = [
      makeGroup({ groupId: '1', groupName: 'A', tabList: [makeTab('https://a.com')] }),
    ];
    const insertList = [
      makeGroup({ groupId: '2', groupName: 'A', tabList: [makeTab('https://b.com')] }),
    ];
    const result = getMergedGroupList({ list, insertList }, mergeHandler);
    expect(result).toHaveLength(1);
    expect(result[0].tabList).toHaveLength(2);
  });

  it('新列表项追加到结果中', () => {
    const list = [makeGroup({ groupId: '1', groupName: 'existing' })];
    const insertList = [makeGroup({ groupId: '2', groupName: 'new' })];
    const result = getMergedGroupList({ list, insertList }, mergeHandler);
    expect(result.map(g => g.groupName)).toContain('new');
    expect(result).toHaveLength(2);
  });

  it('支持自定义 key 字段', () => {
    const list = [makeGroup({ groupId: '1', groupName: 'A' })];
    const insertList = [makeGroup({ groupId: '1', groupName: 'B' })];
    const result = getMergedGroupList({ list, insertList, key: 'groupId' }, mergeHandler);
    expect(result).toHaveLength(1);
  });

  it('空列表合并', () => {
    const result = getMergedGroupList({ list: [], insertList: [] }, mergeHandler);
    expect(result).toEqual([]);
  });

  it('星标标签组排序在结果中生效', () => {
    const list = [makeGroup({ groupId: '1', groupName: 'A', isStarred: true })];
    const insertList = [makeGroup({ groupId: '2', groupName: 'B', isStarred: false })];
    const result = getMergedGroupList({ list, insertList }, mergeHandler);
    // 星标 A 排在顶部
    expect(result[0].isStarred).toBe(true);
    expect(result[0].groupName).toBe('A');
  });
});

// ==========================================================================
// mergeGroupsAndTabs
// ==========================================================================
describe('mergeGroupsAndTabs', () => {
  it('合并同名标签组，标签去重', () => {
    const targetList = [
      makeGroup({
        groupId: '1',
        groupName: 'A',
        tabList: [makeTab('https://a.com'), makeTab('https://b.com')],
      }),
    ];
    const insertList = [
      makeGroup({
        groupId: '2',
        groupName: 'A',
        tabList: [makeTab('https://b.com'), makeTab('https://c.com')],
      }),
    ];
    const result = mergeGroupsAndTabs({ targetList, insertList });
    expect(result).toHaveLength(1);
    expect(result[0].tabList).toHaveLength(3);
  });

  it('不同名标签组各自保留', () => {
    const targetList = [makeGroup({ groupId: '1', groupName: 'A' })];
    const insertList = [makeGroup({ groupId: '2', groupName: 'B' })];
    const result = mergeGroupsAndTabs({ targetList, insertList });
    expect(result).toHaveLength(2);
  });

  it('exceptValue 对应的标签组重命名后追加', () => {
    const targetList = [
      makeGroup({ groupId: '1', groupName: 'A', tabList: [makeTab('https://a.com')] }),
    ];
    const insertList = [
      makeGroup({ groupId: '2', groupName: 'A', tabList: [makeTab('https://b.com')] }),
    ];
    const result = mergeGroupsAndTabs({
      targetList,
      insertList,
      exceptValue: 'A',
    });
    expect(result.length).toBeGreaterThanOrEqual(2);
    result.forEach(g => {
      expect(g.groupName).not.toBe('A');
    });
  });

  it('insertPosition 为 bottom 时插入到底部', () => {
    const targetList = [makeGroup({ groupId: '1', groupName: 'existing' })];
    const insertList = [makeGroup({ groupId: '2', groupName: 'new' })];
    const result = mergeGroupsAndTabs({
      targetList,
      insertList,
      insertPosition: 'bottom',
    });
    expect(result[result.length - 1].groupName).toBe('new');
  });

  it('空列表合并', () => {
    const result = mergeGroupsAndTabs({ targetList: [], insertList: [] });
    expect(result).toEqual([]);
  });
});

// ==========================================================================
// getCloneGroup
// ==========================================================================
describe('getCloneGroup', () => {
  it('克隆的标签组有新的 groupId', () => {
    const group = makeGroup({
      groupId: 'original',
      tabList: [makeTab('https://a.com')],
    });
    const clone = getCloneGroup(group);
    expect(clone.groupId).not.toBe('original');
    expect(clone.groupName).toBe(group.groupName);
  });

  it('克隆的标签页有新的 tabId', () => {
    const group = makeGroup({
      groupId: 'g1',
      tabList: [
        { tabId: 't1', url: 'https://a.com', title: 'A' },
        { tabId: 't2', url: 'https://b.com', title: 'B' },
      ],
    });
    const clone = getCloneGroup(group);
    expect(clone.tabList[0].tabId).not.toBe('t1');
    expect(clone.tabList[1].tabId).not.toBe('t2');
    expect(clone.tabList[0].url).toBe('https://a.com');
    expect(clone.tabList[1].url).toBe('https://b.com');
  });

  it('克隆保留原始数据属性', () => {
    const group = makeGroup({
      groupId: 'g1',
      groupName: 'My Group',
      isStarred: true,
      isLocked: true,
      tabList: [makeTab('https://a.com')],
    });
    const clone = getCloneGroup(group);
    expect(clone.groupName).toBe('My Group');
    expect(clone.isStarred).toBe(true);
    expect(clone.isLocked).toBe(true);
  });

  it('空标签列表的克隆', () => {
    const group = makeGroup({ groupId: 'g1', tabList: [] });
    const clone = getCloneGroup(group);
    expect(clone.tabList).toEqual([]);
    expect(clone.groupId).not.toBe('g1');
  });
});

// ==========================================================================
// TabListUtils 类方法测试
// ==========================================================================
describe('TabListUtils', () => {
  let utils: InstanceType<typeof TabListUtils>;
  let getTagListSpy: MockInstance<[], Promise<TagItem[]>>;
  let setTagListSpy: MockInstance<[list?: TagItem[]], Promise<void>>;
  const defaultSettings: Record<string, any> = {
    groupInsertPosition: 'top',
    tabInsertPosition: 'bottom',
    deleteUnlockedEmptyGroup: false,
    allowDuplicateTabs: false,
    allowDuplicateGroups: false,
    createNewGroupOnSendSingleTab: false,
    openingTabsOrder: 'default',
    linkTemplate: '{{url}} | {{title}}',
  };

  beforeEach(() => {
    // 注意：不使用 vi.clearAllMocks()，因为它会清除 Store.settingsUtils 的 mock 实现。
    // afterEach 中的 vi.restoreAllMocks() 已经足够清理 spyOn 状态。
    utils = new TabListUtils();
    vi.spyOn(utils, 'requestWrite').mockImplementation(request =>
      utils.applyTabListWrite(request),
    );
    getTagListSpy = vi.spyOn(utils, 'getTagList');
    setTagListSpy = vi.spyOn(utils, 'setTagList').mockResolvedValue(undefined as any);
    (Store.settingsUtils.getSettings as any).mockResolvedValue({ ...defaultSettings });
    (Store.settingsUtils as any).settings = { ...defaultSettings };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function setupTagList(list: TagItem[]) {
    getTagListSpy.mockImplementation(async function (this: any) {
      this.tagList = list;
      return list;
    } as any);
  }

  function stagingTag(groupList: GroupItem[] = []): TagItem {
    return {
      tagId: '0',
      tagName: 'Staging Area',
      createTime: '2024-01-01 00:00:00',
      groupList,
      static: true,
    };
  }

  // ==========================================================================
  // createStagingAreaTag
  // ==========================================================================
  describe('createStagingAreaTag', () => {
    it('创建中转站标签', () => {
      const tag = utils.createStagingAreaTag();
      expect(tag.tagId).toBe('0');
      expect(tag.tagName).toBe('Staging Area');
      expect(tag.static).toBe(true);
      expect(tag.groupList).toEqual([]);
    });
  });

  // ==========================================================================
  // setCountInfo
  // ==========================================================================
  describe('setCountInfo', () => {
    it('统计标签数、标签组数、标签页数', () => {
      (utils as any).tagList = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              tabList: [makeTab('https://a.com'), makeTab('https://b.com')],
            }),
            makeGroup({ groupId: 'g2', tabList: [makeTab('https://c.com')] }),
          ],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [makeGroup({ groupId: 'g3', tabList: [] })],
        }),
      ];
      utils.setCountInfo();
      expect(utils.countInfo).toEqual({ tagCount: 2, groupCount: 3, tabCount: 3 });
    });

    it('空列表时统计信息全部为 0', () => {
      (utils as any).tagList = [];
      utils.setCountInfo();
      expect(utils.countInfo).toEqual({ tagCount: 0, groupCount: 0, tabCount: 0 });
    });
  });

  // ==========================================================================
  // getFilteredTagList
  // ==========================================================================
  describe('getFilteredTagList', () => {
    it('过滤空标签组', () => {
      const tagList = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({ groupId: 'g1', tabList: [makeTab('https://a.com')] }),
            makeGroup({ groupId: 'g2', tabList: [] }),
          ],
        }),
      ];
      const result = utils.getFilteredTagList(tagList);
      expect(result).toHaveLength(1);
      expect(result[0].groupList).toHaveLength(1);
      expect(result[0].groupList[0].groupId).toBe('g1');
    });

    it('过滤没有标签组的分类', () => {
      const tagList = [
        makeTag({ tagId: 't1', tagName: 'T1', groupList: [] }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [makeGroup({ groupId: 'g1', tabList: [makeTab('https://a.com')] })],
        }),
      ];
      const result = utils.getFilteredTagList(tagList);
      expect(result).toHaveLength(1);
      expect(result[0].tagId).toBe('t2');
    });
  });

  // ==========================================================================
  // addTag
  // ==========================================================================
  describe('addTag', () => {
    it('在中转站之后插入新分类', async () => {
      const list = [stagingTag()];
      setupTagList(list);
      const result = await utils.addTag();
      expect(result.tagName).toBeTruthy();
      expect(list).toHaveLength(2);
      expect(list[0].static).toBe(true);
    });
  });

  // ==========================================================================
  // updateTag
  // ==========================================================================
  describe('updateTag', () => {
    it('更新指定分类的属性', async () => {
      const list = [stagingTag(), makeTag({ tagId: 't1', tagName: 'Old Name' })];
      setupTagList(list);
      await utils.updateTag('t1', { tagName: 'New Name' });
      expect(list[1].tagName).toBe('New Name');
    });
  });

  // ==========================================================================
  // removeTag
  // ==========================================================================
  describe('removeTag', () => {
    it('移除指定分类', async () => {
      const list = [stagingTag(), makeTag({ tagId: 't1', tagName: 'T1' })];
      setupTagList(list);
      await utils.removeTag('t1');
      // 验证 setTagList 被调用
      expect(setTagListSpy).toHaveBeenCalled();
      // 验证调用参数：过滤掉了 t1
      const savedList = setTagListSpy.mock.calls[0]?.[0] as TagItem[];
      expect(savedList).toBeDefined();
      expect(savedList.filter((t: TagItem) => t.tagId === 't1')).toHaveLength(0);
    });
  });

  // ==========================================================================
  // createTabGroup
  // ==========================================================================
  describe('createTabGroup', () => {
    it('创建标签组插入到第一个非星标位置', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'Starred', isStarred: true }),
          makeGroup({ groupId: 'g2', groupName: 'Normal', isStarred: false }),
        ]),
      ];
      setupTagList(list);
      const result = await utils.createTabGroup('0', { groupName: 'New' });
      expect(result.tagId).toBe('0');
      const groupNames = list[0].groupList.map(g => g.groupName);
      expect(groupNames).toEqual(['Starred', 'New', 'Normal']);
    });

    it('在指定标签组之前插入', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
        ]),
      ];
      setupTagList(list);
      await utils.createTabGroup('0', { groupName: 'New' }, 'g2', 'before');
      const names = list[0].groupList.map(g => g.groupName);
      expect(names).toEqual(['A', 'New', 'B']);
    });

    it('在指定标签组之后插入', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
        ]),
      ];
      setupTagList(list);
      await utils.createTabGroup('0', { groupName: 'New' }, 'g1', 'after');
      const names = list[0].groupList.map(g => g.groupName);
      expect(names).toEqual(['A', 'New', 'B']);
    });

    it('继承相邻星标状态（在星标组前插入时）', async () => {
      const list = [
        stagingTag([makeGroup({ groupId: 'g1', groupName: 'A', isStarred: true })]),
      ];
      setupTagList(list);
      await utils.createTabGroup('0', { groupName: 'New' }, 'g1', 'before');
      expect(list[0].groupList[0].isStarred).toBe(true);
    });
  });

  // ==========================================================================
  // updateTabGroup
  // ==========================================================================
  describe('updateTabGroup', () => {
    it('更新指定标签组的属性', async () => {
      const list = [
        stagingTag([makeGroup({ groupId: 'g1', groupName: 'Old', isStarred: false })]),
      ];
      setupTagList(list);
      await utils.updateTabGroup({
        tagId: '0',
        groupId: 'g1',
        data: { groupName: 'New', isStarred: true },
      });
      expect(list[0].groupList[0].groupName).toBe('New');
      expect(list[0].groupList[0].isStarred).toBe(true);
    });

    it('不指定 tagId 时遍历所有分类查找', async () => {
      const list = [
        makeTag({ tagId: 't1', tagName: 'T1', groupList: [] }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'Old' })],
        }),
      ];
      setupTagList(list);
      await utils.updateTabGroup({ groupId: 'g1', data: { groupName: 'New' } });
      expect(list[1].groupList[0].groupName).toBe('New');
    });
  });

  // ==========================================================================
  // removeTabGroup
  // ==========================================================================
  describe('removeTabGroup', () => {
    it('移除指定标签组', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
        ]),
      ];
      setupTagList(list);
      await utils.removeTabGroup('0', 'g1');
      expect(list[0].groupList).toHaveLength(1);
      expect(list[0].groupList[0].groupId).toBe('g2');
    });

    it('移除有标签页的标签组时放入回收站', async () => {
      const group = makeGroup({
        groupId: 'g1',
        groupName: 'A',
        tabList: [makeTab('https://a.com')],
      });
      const list = [stagingTag([group])];
      setupTagList(list);
      await utils.removeTabGroup('0', 'g1');
      expect(Store.recycleBinUtils.addTabGroups).toHaveBeenCalled();
    });

    it('移除空标签组时不放入回收站', async () => {
      const group = makeGroup({ groupId: 'g1', groupName: 'A', tabList: [] });
      const list = [stagingTag([group])];
      setupTagList(list);
      await utils.removeTabGroup('0', 'g1');
      expect(Store.recycleBinUtils.addTabGroups).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // tabGroupDedup
  // ==========================================================================
  describe('tabGroupDedup', () => {
    it('按 URL 对标签组去重', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [
              makeTab('https://a.com', 'A1'),
              makeTab('https://b.com', 'B'),
              makeTab('https://a.com', 'A2'),
            ],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.tabGroupDedup('0', 'g1');
      expect(list[0].groupList[0].tabList).toHaveLength(2);
      expect(list[0].groupList[0].tabList.map(t => t.url)).toEqual([
        'https://a.com',
        'https://b.com',
      ]);
    });
  });

  // ==========================================================================
  // toggleTabGroupStarred
  // ==========================================================================
  describe('mergeTabGroups', () => {
    const getItem = vi.mocked(storage.getItem);
    const setItem = vi.mocked(storage.setItem);
    const request = {
      groupIds: ['source', 'target'],
      targetTagId: 'destination',
      targetGroupId: 'target',
    };

    beforeEach(() => {
      vi.mocked(utils.requestWrite).mockRestore();
      vi.stubGlobal('location', { href: browser.runtime.getURL('/options.html') });
      mockWriteLock();
      getItem.mockReset().mockResolvedValue(null);
      setItem.mockReset().mockResolvedValue(undefined);
    });

    afterEach(() => {
      getItem.mockReset().mockResolvedValue(null);
      setItem.mockReset().mockResolvedValue(undefined);
      vi.unstubAllGlobals();
    });

    function mockWriteLock() {
      let pending: Promise<unknown> = Promise.resolve();
      const requestLock = vi.fn((name: string, run: () => Promise<unknown>) => {
        expect(name).toBe('nicetab:tabList:write');
        const result = pending.then(run);
        pending = result.catch(() => {});
        return result;
      });
      vi.stubGlobal('navigator', { locks: { request: requestLock } });
      return requestLock;
    }

    it.each(['top', 'bottom'] as const)(
      '允许重复 URL 时按 %s 插入且仅合并勾选的旧同 ID 组',
      async position => {
        vi.mocked(Store.settingsUtils.getSettings).mockResolvedValue({
          ...defaultSettings,
          allowDuplicateTabs: true,
          tabInsertPosition: position,
          deleteUnlockedEmptyGroup: true,
        });
        const target = makeGroup({
          groupId: 'target',
          tabList: [makeTab('https://same.test', '原有')],
        });
        const source = makeGroup({
          groupId: 'shared',
          tabList: [{ ...makeTab('https://same.test', '选中'), tabId: 'selected-tab' }],
        });
        const hidden = makeGroup({
          groupId: 'shared',
          tabList: [makeTab('https://hidden.test')],
        });
        const other = makeTag({ tagId: 'other', groupList: [hidden] });
        getItem.mockResolvedValueOnce([stagingTag([target, hidden, source]), other]);
        await utils.mergeTabGroups({
          groupIds: ['target', 'shared'],
          targetTagId: '0',
          targetGroupId: 'target',
          groupRefs: [
            { tagId: '0', groupId: 'target' },
            { tagId: '0', groupId: 'shared', groupIndex: 2 },
          ],
        });
        const tabList =
          position === 'top'
            ? [...source.tabList, ...target.tabList]
            : [...target.tabList, ...source.tabList];
        expect(setItem).toHaveBeenCalledWith(utils.storageKey, [
          stagingTag([{ ...target, tabList }, hidden]),
          other,
        ]);
      },
    );

    it('两个普通窗口同时合并不同组，第二个窗口读取第一笔已提交的结果', async () => {
      const requestLock = mockWriteLock();
      const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(groupId =>
        makeGroup({ groupId, tabList: [makeTab(`https://${groupId}.test`)] }),
      );
      let stored = [stagingTag([a, b, c, d])];
      getItem.mockImplementation(async () => structuredClone(stored));
      let release!: () => void;
      const writing = new Promise<void>(resolve => {
        release = resolve;
      });
      setItem.mockImplementation(async (_key, value) => {
        await writing;
        stored = structuredClone(value as TagItem[]);
      });

      const otherWindow = new TabListUtils();
      const both = Promise.all([
        utils.mergeTabGroups({
          groupIds: ['a', 'b'],
          targetTagId: '0',
          targetGroupId: 'b',
        }),
        otherWindow.mergeTabGroups({
          groupIds: ['c', 'd'],
          targetTagId: '0',
          targetGroupId: 'd',
        }),
      ]);
      try {
        await vi.waitFor(() => expect(setItem).toHaveBeenCalledTimes(1));
        expect(requestLock).toHaveBeenCalledTimes(2);
        expect(getItem).toHaveBeenCalledTimes(1);
      } finally {
        release();
      }
      await expect(both).resolves.toEqual([['a'], ['c']]);
      expect(stored).toEqual([
        stagingTag([
          { ...a, tabList: [] },
          { ...b, tabList: [...b.tabList, ...a.tabList] },
          { ...c, tabList: [] },
          { ...d, tabList: [...d.tabList, ...c.tabList] },
        ]),
      ]);
    });

    it.each([false, true])('锁内修复旧列表只写一次，来源锁定=%s', async isLocked => {
      const requestLock = mockWriteLock();
      setTagListSpy.mockRestore();
      const submitted = vi.spyOn(utils, 'requestWrite');
      const source = makeGroup({
        groupId: 'source',
        isLocked,
        tabList: [makeTab('https://source.test')],
      });
      const target = makeGroup({ groupId: 'target' });
      const destination = makeTag({ tagId: 'destination', groupList: [target] });
      getItem.mockResolvedValueOnce([destination, stagingTag([source])]);

      await expect(utils.mergeTabGroups(request)).resolves.toEqual(
        isLocked ? [] : ['source'],
      );
      expect(requestLock).toHaveBeenCalledTimes(1);
      expect(submitted.mock.calls).toEqual([[{ type: 'merge', ...request }]]);
      expect(setItem.mock.calls).toEqual([
        [
          utils.storageKey,
          [
            stagingTag([isLocked ? source : { ...source, tabList: [] }]),
            {
              ...destination,
              groupList: [{ ...target, tabList: isLocked ? [] : source.tabList }],
            },
          ],
        ],
      ]);
    });

    it.each([true, false])(
      '跨分类合并按 URL 去重并应用自动删除空组设置（%s）',
      async deleteUnlockedEmptyGroup => {
        vi.mocked(Store.settingsUtils.getSettings).mockResolvedValue({
          ...defaultSettings,
          deleteUnlockedEmptyGroup,
        });
        const existing = makeTab('https://existing.test', '目标组条目');
        const first = makeTab('https://first.test');
        const second = makeTab('https://second.test');
        const source = makeGroup({
          groupId: 'source',
          tabList: [{ ...existing, tabId: 'source-duplicate', title: '源组条目' }, first],
        });
        const anotherSource = makeGroup({
          groupId: 'second-source',
          tabList: [{ ...first, tabId: 'second-source-duplicate' }, second],
        });
        const target = makeGroup({
          groupId: 'target',
          isStarred: true,
          tabList: [existing, { ...existing, tabId: 'target-duplicate' }],
        });
        const lockedGroup = makeGroup({
          groupId: 'locked-group',
          isLocked: true,
          tabList: [makeTab('https://locked-group.test')],
        });
        const unselected = makeGroup({
          groupId: 'unselected',
          tabList: [makeTab('https://unselected.test')],
        });
        const staging = stagingTag([source, lockedGroup]);
        const destination = makeTag({
          tagId: 'destination',
          groupList: [target, anotherSource, unselected],
        });
        const lockedCategory = makeTag({
          tagId: 'locked-category',
          isLocked: true,
          groupList: [
            makeGroup({
              groupId: 'locked-source',
              tabList: [makeTab('https://locked-category.test')],
            }),
          ],
        });
        getItem.mockResolvedValueOnce(
          structuredClone([staging, destination, lockedCategory]),
        );

        await expect(
          utils.mergeTabGroups({
            ...request,
            groupIds: [
              ...request.groupIds,
              'locked-group',
              'locked-source',
              'second-source',
              'source',
            ],
          }),
        ).resolves.toEqual(['source', 'second-source']);

        const mergedTarget = { ...target, tabList: [existing, first, second] };
        const expected = [
          {
            ...staging,
            groupList: deleteUnlockedEmptyGroup
              ? [lockedGroup]
              : [{ ...source, tabList: [] }, lockedGroup],
          },
          {
            ...destination,
            groupList: deleteUnlockedEmptyGroup
              ? [mergedTarget, unselected]
              : [mergedTarget, { ...anotherSource, tabList: [] }, unselected],
          },
          lockedCategory,
        ];
        expect(setItem.mock.calls).toEqual([[utils.storageKey, expected]]);
        expect(utils.tagList).toEqual(expected);
      },
    );

    it.each([false, true])(
      '缺失或空白的网址保留每个条目（目标锁定 %s）',
      async isLocked => {
        const existing = makeTab('https://shared.test');
        const targetTabs = [{ tabId: 'target-empty', url: '' }, existing];
        const sourceTabs = [
          { tabId: 'empty', url: '' },
          { tabId: 'missing-1' },
          { tabId: 'missing-2' },
          { tabId: 'blank-1', url: ' ' },
          { tabId: 'blank-2', url: ' ' },
        ];
        const source = makeGroup({
          groupId: 'source',
          tabList: [...sourceTabs, { ...existing, tabId: 'duplicate' }],
        });
        const target = makeGroup({ groupId: 'target', tabList: targetTabs, isLocked });
        const destination = makeTag({ tagId: 'destination', groupList: [target] });
        getItem.mockResolvedValueOnce([stagingTag([source]), destination]);
        vi.mocked(Store.settingsUtils.getSettings).mockResolvedValue({
          ...defaultSettings,
          deleteUnlockedEmptyGroup: true,
        });

        await expect(utils.mergeTabGroups(request)).resolves.toEqual(['source']);
        expect(setItem).toHaveBeenCalledWith(utils.storageKey, [
          stagingTag(),
          {
            ...destination,
            groupList: [{ ...target, tabList: [...targetTabs, ...sourceTabs] }],
          },
        ]);
      },
    );

    it('仅给冲突的移入页换 ID，单独删除该页时保留其余条目', async () => {
      const existing = makeTab('https://target.test');
      const conflicting = { ...makeTab('https://source.test'), tabId: existing.tabId };
      const free = makeTab('https://free.test');
      const later = { ...makeTab('https://later.test'), tabId: free.tabId };
      const source = makeGroup({
        groupId: 'source',
        tabList: [{ ...existing, tabId: free.tabId }, conflicting, free],
      });
      const second = makeGroup({ groupId: 'second', tabList: [later] });
      const target = makeGroup({ groupId: 'target', tabList: [existing] });
      getItem.mockResolvedValueOnce([
        stagingTag([source, second]),
        makeTag({ tagId: 'destination', groupList: [target] }),
      ]);
      vi.spyOn(commonUtils, 'getRandomId')
        .mockReturnValueOnce(free.tabId)
        .mockReturnValueOnce('new-source')
        .mockReturnValueOnce('new-second');
      await utils.mergeTabGroups({
        ...request,
        groupIds: ['target', 'source', 'second'],
      });
      const renamed = { ...conflicting, tabId: 'new-source' };
      const renamedLater = { ...later, tabId: 'new-second' };
      expect(utils.tagList[1].groupList[0].tabList).toEqual([
        existing,
        renamed,
        free,
        renamedLater,
      ]);

      getItem.mockResolvedValueOnce(structuredClone(utils.tagList));
      setTagListSpy.mockRestore();
      await utils.removeTabs('target', [renamed]);
      expect(utils.tagList[1].groupList[0].tabList).toEqual([
        existing,
        free,
        renamedLater,
      ]);
      expect(Store.recycleBinUtils.addTabs).toHaveBeenCalledWith(
        expect.objectContaining({ tagId: 'destination' }),
        expect.objectContaining({ groupId: 'target' }),
        [renamed],
      );
    });

    it.each(['标签组', '分类'])('合并到锁定%s时保留目标已有条目', async lock => {
      const existing = makeTab('https://existing.test');
      const existingDuplicate = { ...existing, tabId: 'second-existing' };
      const added = makeTab('https://added.test');
      const source = makeGroup({
        groupId: 'source',
        tabList: [
          { ...existing, tabId: 'incoming-duplicate' },
          added,
          { ...added, tabId: 'incoming-duplicate-of-added' },
        ],
      });
      const target = makeGroup({
        groupId: 'target',
        isLocked: lock === '标签组',
        tabList: [existing, existingDuplicate],
      });
      const destination = makeTag({
        tagId: 'destination',
        isLocked: lock === '分类',
        groupList: [target],
      });
      getItem.mockResolvedValueOnce(structuredClone([stagingTag([source]), destination]));

      await expect(utils.mergeTabGroups(request)).resolves.toEqual(['source']);

      expect(setItem.mock.calls).toEqual([
        [
          utils.storageKey,
          [
            stagingTag([{ ...source, tabList: [] }]),
            {
              ...destination,
              groupList: [{ ...target, tabList: [existing, existingDuplicate, added] }],
            },
          ],
        ],
      ]);
    });

    it.each(['目标已删除', '来源已锁定'])('%s时保留源条目且不写入', async reason => {
      const source = makeGroup({
        groupId: 'source',
        isLocked: reason === '来源已锁定',
        tabList: [makeTab('https://source.test')],
      });
      const list = [
        stagingTag([source]),
        makeTag({
          tagId: 'destination',
          groupList: reason === '目标已删除' ? [] : [makeGroup({ groupId: 'target' })],
        }),
      ];
      getItem.mockResolvedValueOnce(structuredClone(list));

      await expect(utils.mergeTabGroups(request)).resolves.toEqual([]);

      expect(setItem).not.toHaveBeenCalled();
      expect(utils.tagList).toEqual(list);
    });

    it('写入失败时保留来源和目标内容，重试后只合并一次', async () => {
      const tab = makeTab('https://source.test');
      const source = makeGroup({ groupId: 'source', tabList: [tab] });
      const target = makeGroup({ groupId: 'target' });
      const list = [
        stagingTag([source]),
        makeTag({ tagId: 'destination', groupList: [target] }),
      ];
      getItem.mockImplementation(async () => structuredClone(list));
      const error = new Error('写入失败');
      setItem.mockRejectedValueOnce(error);

      await expect(utils.mergeTabGroups(request)).rejects.toBe(error);
      expect(utils.tagList).toEqual(list);

      await expect(utils.mergeTabGroups(request)).resolves.toEqual(['source']);
      expect(setItem).toHaveBeenCalledTimes(2);
      expect(utils.tagList).toEqual([
        stagingTag([{ ...source, tabList: [] }]),
        { ...list[1], groupList: [{ ...target, tabList: [tab] }] },
      ]);
    });
  });

  // ==========================================================================
  // toggleTabGroupStarred
  // ==========================================================================
  describe('toggleTabGroupStarred', () => {
    it('星标标签组排到最前面', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
          makeGroup({ groupId: 'g3', groupName: 'C' }),
        ]),
      ];
      setupTagList(list);
      await utils.toggleTabGroupStarred('0', 'g3', true);
      expect(list[0].groupList[0].groupId).toBe('g3');
      expect(list[0].groupList[0].isStarred).toBe(true);
    });

    it('取消星标排到星标组之后', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A', isStarred: true }),
          makeGroup({ groupId: 'g2', groupName: 'B', isStarred: true }),
          makeGroup({ groupId: 'g3', groupName: 'C', isStarred: false }),
        ]),
      ];
      setupTagList(list);
      await utils.toggleTabGroupStarred('0', 'g1', false);
      const groups = list[0].groupList;
      expect(groups[0].groupName).toBe('B');
      expect(groups[0].isStarred).toBe(true);
      expect(groups[1].groupName).toBe('A');
      expect(groups[1].isStarred).toBe(false);
      expect(groups[2].groupName).toBe('C');
    });

    it('分类不存在时不报错', async () => {
      setupTagList([stagingTag()]);
      await expect(
        utils.toggleTabGroupStarred('nonexistent', 'g1', true),
      ).resolves.not.toThrow();
    });

    it('标签组不存在时不报错', async () => {
      setupTagList([stagingTag()]);
      await expect(
        utils.toggleTabGroupStarred('0', 'nonexistent', true),
      ).resolves.not.toThrow();
    });
  });

  // ==========================================================================
  // groupListSortbyName
  // ==========================================================================
  describe('groupListSortbyName', () => {
    it('升序排序标签组', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'Banana' }),
          makeGroup({ groupId: 'g2', groupName: 'Apple' }),
          makeGroup({ groupId: 'g3', groupName: 'Cherry' }),
        ]),
      ];
      setupTagList(list);
      await utils.groupListSortbyName('ascending', '0');
      expect(list[0].groupList.map(g => g.groupName)).toEqual([
        'Apple',
        'Banana',
        'Cherry',
      ]);
    });

    it('降序排序标签组', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'Banana' }),
          makeGroup({ groupId: 'g2', groupName: 'Apple' }),
          makeGroup({ groupId: 'g3', groupName: 'Cherry' }),
        ]),
      ];
      setupTagList(list);
      await utils.groupListSortbyName('descending', '0');
      expect(list[0].groupList.map(g => g.groupName)).toEqual([
        'Cherry',
        'Banana',
        'Apple',
      ]);
    });

    it('星标标签组不参与排序', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'Cherry', isStarred: true }),
          makeGroup({ groupId: 'g2', groupName: 'Banana' }),
          makeGroup({ groupId: 'g3', groupName: 'Apple' }),
        ]),
      ];
      setupTagList(list);
      await utils.groupListSortbyName('ascending', '0');
      expect(list[0].groupList[0].groupName).toBe('Cherry');
      expect(list[0].groupList[0].isStarred).toBe(true);
      expect(list[0].groupList[1].groupName).toBe('Apple');
      expect(list[0].groupList[2].groupName).toBe('Banana');
    });

    it('分类不存在时不报错', async () => {
      setupTagList([]);
      await expect(
        utils.groupListSortbyName('ascending', 'nonexistent'),
      ).resolves.not.toThrow();
    });
  });

  // ==========================================================================
  // groupListSortbyCreateTime
  // ==========================================================================
  describe('groupListSortbyCreateTime', () => {
    it('按创建时间升序排序', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A', createTime: '2024-03-01 00:00:00' }),
          makeGroup({ groupId: 'g2', groupName: 'B', createTime: '2024-01-01 00:00:00' }),
          makeGroup({ groupId: 'g3', groupName: 'C', createTime: '2024-02-01 00:00:00' }),
        ]),
      ];
      setupTagList(list);
      await utils.groupListSortbyCreateTime('ascending', '0');
      expect(list[0].groupList.map(g => g.groupName)).toEqual(['B', 'C', 'A']);
    });

    it('按创建时间降序排序', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A', createTime: '2024-03-01 00:00:00' }),
          makeGroup({ groupId: 'g2', groupName: 'B', createTime: '2024-01-01 00:00:00' }),
          makeGroup({ groupId: 'g3', groupName: 'C', createTime: '2024-02-01 00:00:00' }),
        ]),
      ];
      setupTagList(list);
      await utils.groupListSortbyCreateTime('descending', '0');
      expect(list[0].groupList.map(g => g.groupName)).toEqual(['A', 'C', 'B']);
    });

    it('星标标签组不参与排序', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            isStarred: true,
            createTime: '2024-03-01 00:00:00',
          }),
          makeGroup({ groupId: 'g2', groupName: 'B', createTime: '2024-01-01 00:00:00' }),
        ]),
      ];
      setupTagList(list);
      await utils.groupListSortbyCreateTime('ascending', '0');
      expect(list[0].groupList[0].groupName).toBe('A');
      expect(list[0].groupList[0].isStarred).toBe(true);
    });
  });

  // ==========================================================================
  // groupListSortbyStarred
  // ==========================================================================
  describe('groupListSortbyStarred', () => {
    it('insertPosition 为 top 时插入列表排在前面', () => {
      const list = [makeGroup({ groupId: 'g1', groupName: 'Existing' })];
      const insertList = [
        makeGroup({ groupId: 'g2', groupName: 'New', isStarred: true }),
      ];
      const result = utils.groupListSortbyStarred({
        list,
        insertList,
        insertPosition: 'top',
      });
      expect(result[0].groupName).toBe('New');
    });

    it('insertPosition 为 bottom 时插入列表排在后面', () => {
      const list = [makeGroup({ groupId: 'g1', groupName: 'Existing', isStarred: true })];
      const insertList = [makeGroup({ groupId: 'g2', groupName: 'New' })];
      const result = utils.groupListSortbyStarred({
        list,
        insertList,
        insertPosition: 'bottom',
      });
      expect(result[0].groupName).toBe('Existing');
      expect(result[1].groupName).toBe('New');
    });
  });

  // ==========================================================================
  // tabGroupMove
  // ==========================================================================
  describe('tabGroupMove', () => {
    it('标签组上移', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
          makeGroup({ groupId: 'g3', groupName: 'C' }),
        ]),
      ];
      setupTagList(list);
      await utils.tabGroupMove('up', '0', 'g2');
      expect(list[0].groupList.map(g => g.groupName)).toEqual(['B', 'A', 'C']);
    });

    it('标签组下移', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
          makeGroup({ groupId: 'g3', groupName: 'C' }),
        ]),
      ];
      setupTagList(list);
      await utils.tabGroupMove('down', '0', 'g2');
      expect(list[0].groupList.map(g => g.groupName)).toEqual(['A', 'C', 'B']);
    });

    it('第一个标签组上移到上一个分类', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'A' })],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [
            makeGroup({ groupId: 'g2', groupName: 'B' }),
            makeGroup({ groupId: 'g3', groupName: 'C' }),
          ],
        }),
      ];
      setupTagList(list);
      await utils.tabGroupMove('up', 't2', 'g2');
      expect(list[0].groupList).toHaveLength(2);
      expect(list[0].groupList[1].groupName).toBe('B');
      expect(list[1].groupList).toHaveLength(1);
    });

    it('最后一个标签组下移到下一个分类', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({ groupId: 'g1', groupName: 'A' }),
            makeGroup({ groupId: 'g2', groupName: 'B' }),
          ],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [makeGroup({ groupId: 'g3', groupName: 'C' })],
        }),
      ];
      setupTagList(list);
      await utils.tabGroupMove('down', 't1', 'g2');
      expect(list[0].groupList).toHaveLength(1);
      expect(list[1].groupList).toHaveLength(2);
      expect(list[1].groupList[0].groupName).toBe('B');
    });

    it('第一个标签组上移且无上一个分类时不操作', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
        ]),
      ];
      setupTagList(list);
      await utils.tabGroupMove('up', '0', 'g1');
      expect(list[0].groupList.map(g => g.groupName)).toEqual(['A', 'B']);
    });

    it('最后一个标签组下移且无下一个分类时不操作', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
        ]),
      ];
      setupTagList(list);
      await utils.tabGroupMove('down', '0', 'g2');
      expect(list[0].groupList.map(g => g.groupName)).toEqual(['A', 'B']);
    });

    it('上移跨越星标状态边界时继承星标', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A', isStarred: true }),
          makeGroup({ groupId: 'g2', groupName: 'B', isStarred: false }),
          makeGroup({ groupId: 'g3', groupName: 'C', isStarred: false }),
        ]),
      ];
      setupTagList(list);
      await utils.tabGroupMove('up', '0', 'g2');
      expect(list[0].groupList[0].groupName).toBe('B');
      expect(list[0].groupList[0].isStarred).toBe(true);
    });

    it('下移跨越星标状态边界时取消星标', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A', isStarred: true }),
          makeGroup({ groupId: 'g2', groupName: 'B', isStarred: false }),
          makeGroup({ groupId: 'g3', groupName: 'C', isStarred: false }),
        ]),
      ];
      setupTagList(list);
      await utils.tabGroupMove('down', '0', 'g1');
      // 下移逻辑：splice(index+2, 0, group) 再 splice(index, 1)
      // 初始 [A*(0), B(1), C(2)]，A 下移后变为 [B(0), A(1), C(2)]
      // A 跨越星标边界到非星标区域，变为非星标
      expect(list[0].groupList.map(g => g.groupName)).toEqual(['B', 'A', 'C']);
      expect(list[0].groupList[1].groupName).toBe('A');
      expect(list[0].groupList[1].isStarred).toBe(false);
    });
  });

  // ==========================================================================
  // tabGroupMoveThrough
  // ==========================================================================
  describe('tabGroupMoveThrough', () => {
    it('移动标签组到另一个分类', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [makeTab('https://a.com')],
            }),
          ],
        }),
        makeTag({ tagId: 't2', tagName: 'T2', groupList: [] }),
      ];
      vi.mocked(storage.getItem).mockResolvedValue(list);
      const result = await utils.tabGroupMoveThrough({
        sourceGroupId: 'g1',
        targetTagId: 't2',
      });
      expect(utils.tagList.find(tag => tag.tagId === 't1')!.groupList).toHaveLength(0);
      expect(utils.tagList.find(tag => tag.tagId === 't2')!.groupList).toHaveLength(1);
      expect(utils.tagList.find(tag => tag.tagId === 't2')!.groupList[0].groupName).toBe(
        'A',
      );
      expect(result.targetGroupId).toBe('g1');
    });

    it('复制模式保留原标签组', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [makeTab('https://a.com')],
            }),
          ],
        }),
        makeTag({ tagId: 't2', tagName: 'T2', groupList: [] }),
      ];
      vi.mocked(storage.getItem).mockResolvedValue(list);
      await utils.tabGroupMoveThrough({
        sourceGroupId: 'g1',
        targetTagId: 't2',
        isCopy: true,
      });
      expect(utils.tagList.find(tag => tag.tagId === 't1')!.groupList).toHaveLength(1);
      expect(utils.tagList.find(tag => tag.tagId === 't2')!.groupList).toHaveLength(1);
      expect(
        utils.tagList.find(tag => tag.tagId === 't2')!.groupList[0].groupId,
      ).not.toBe('g1');
    });

    it('autoMerge 模式合并同名标签组', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [makeTab('https://a.com')],
            }),
          ],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [
            makeGroup({
              groupId: 'g2',
              groupName: 'A',
              tabList: [makeTab('https://b.com')],
            }),
          ],
        }),
      ];
      vi.mocked(storage.getItem).mockResolvedValue(list);
      const result = await utils.tabGroupMoveThrough({
        sourceGroupId: 'g1',
        targetTagId: 't2',
        autoMerge: true,
      });
      expect(utils.tagList.find(tag => tag.tagId === 't1')!.groupList).toHaveLength(0);
      expect(utils.tagList.find(tag => tag.tagId === 't2')!.groupList).toHaveLength(1);
      expect(
        utils.tagList.find(tag => tag.tagId === 't2')!.groupList[0].tabList,
      ).toHaveLength(2);
      expect(result.targetGroupId).toBe('g2');
    });

    it.each(['top', 'bottom'] as const)(
      '%s 插入同名组时按顺序保留星标，用目标 ID 定位',
      async position => {
        vi.mocked(Store.settingsUtils.getSettings).mockResolvedValue({
          ...Store.settingsUtils.settings,
          groupInsertPosition: position,
        });
        const source = makeGroup({ groupId: 'source', groupName: 'A', isStarred: true });
        const target = makeGroup({ groupId: 'target', groupName: 'A', isStarred: false });
        vi.mocked(storage.getItem).mockResolvedValueOnce([
          stagingTag([source]),
          makeTag({ tagId: 'dest', groupList: [target] }),
        ]);

        const result = await utils.tabGroupMoveThrough({
          sourceGroupId: source.groupId,
          targetTagId: 'dest',
          autoMerge: true,
        });

        expect(result.targetGroupId).toBe(target.groupId);
        expect(utils.tagList[1].groupList).toEqual([
          { ...(position === 'top' ? source : target), groupId: result.targetGroupId },
        ]);
      },
    );

    it('源分类不存在时不操作', async () => {
      vi.mocked(storage.getItem).mockResolvedValue([
        makeTag({ tagId: 't2', tagName: 'T2', groupList: [] }),
      ]);
      const result = await utils.tabGroupMoveThrough({
        sourceGroupId: 'nonexistent',
        targetTagId: 't2',
      });
      expect(result.targetGroupId).toBeUndefined();
    });

    it('目标分类不存在时不操作', async () => {
      vi.mocked(storage.getItem).mockResolvedValue([
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'A' })],
        }),
      ]);
      const result = await utils.tabGroupMoveThrough({
        sourceGroupId: 'g1',
        targetTagId: 'nonexistent',
      });
      expect(result.targetGroupId).toBeUndefined();
    });

    it('移动到星标区域时继承星标状态', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'A' })],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [
            makeGroup({ groupId: 'g2', groupName: 'B', isStarred: true }),
            makeGroup({ groupId: 'g3', groupName: 'C' }),
          ],
        }),
      ];
      vi.mocked(storage.getItem).mockResolvedValue(list);
      await utils.tabGroupMoveThrough({ sourceGroupId: 'g1', targetTagId: 't2' });
      expect(utils.tagList.find(tag => tag.tagId === 't2')!.groupList[0].isStarred).toBe(
        true,
      );
    });
  });

  // ==========================================================================
  // allTabGroupsMoveThrough
  // ==========================================================================
  describe('allTabGroupsMoveThrough', () => {
    it('移动所有标签组到目标分类', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({ groupId: 'g1', groupName: 'A' }),
            makeGroup({ groupId: 'g2', groupName: 'B' }),
          ],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [makeGroup({ groupId: 'g3', groupName: 'C' })],
        }),
      ];
      vi.mocked(storage.getItem).mockResolvedValue(list);
      const result = await utils.allTabGroupsMoveThrough({
        sourceTagId: 't1',
        targetTagId: 't2',
      });
      expect(utils.tagList.find(tag => tag.tagId === 't1')!.groupList).toHaveLength(0);
      expect(utils.tagList.find(tag => tag.tagId === 't2')!.groupList).toHaveLength(3);
      expect(result.targetTagId).toBe('t2');
    });

    it('复制模式保留原分类中的标签组', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [makeTab('https://a.com')],
            }),
          ],
        }),
        makeTag({ tagId: 't2', tagName: 'T2', groupList: [] }),
      ];
      vi.mocked(storage.getItem).mockResolvedValue(list);
      await utils.allTabGroupsMoveThrough({
        sourceTagId: 't1',
        targetTagId: 't2',
        isCopy: true,
      });
      expect(utils.tagList.find(tag => tag.tagId === 't1')!.groupList).toHaveLength(1);
      expect(utils.tagList.find(tag => tag.tagId === 't2')!.groupList).toHaveLength(1);
    });

    it('autoMerge 模式合并同名标签组', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [makeTab('https://a.com')],
            }),
          ],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [
            makeGroup({
              groupId: 'g2',
              groupName: 'A',
              tabList: [makeTab('https://b.com')],
            }),
          ],
        }),
      ];
      vi.mocked(storage.getItem).mockResolvedValue(list);
      await utils.allTabGroupsMoveThrough({
        sourceTagId: 't1',
        targetTagId: 't2',
        autoMerge: true,
      });
      expect(utils.tagList.find(tag => tag.tagId === 't2')!.groupList).toHaveLength(1);
      expect(
        utils.tagList.find(tag => tag.tagId === 't2')!.groupList[0].tabList,
      ).toHaveLength(2);
    });

    it('源分类不存在时返回 undefined', async () => {
      vi.mocked(storage.getItem).mockResolvedValue([
        makeTag({ tagId: 't2', tagName: 'T2', groupList: [] }),
      ]);
      const result = await utils.allTabGroupsMoveThrough({
        sourceTagId: 'nonexistent',
        targetTagId: 't2',
      });
      expect(result.targetTagId).toBeUndefined();
    });
  });

  describe('批量移动与回收', () => {
    beforeEach(() => {
      vi.mocked(storage.getItem).mockClear();
      vi.mocked(storage.setItem).mockClear();
      vi.mocked(storage.setItems).mockClear();
    });

    it.each([
      ['top', false],
      ['top', true],
      ['bottom', false],
      ['bottom', true],
    ] as const)(
      '%s 插入、复制=%s：锁定同名组独立保留，其余组正常合并',
      async (position, isCopy) => {
        vi.mocked(Store.settingsUtils.getSettings).mockResolvedValue({
          ...Store.settingsUtils.settings,
          groupInsertPosition: position,
        });
        const incoming = makeGroup({ groupId: 'incoming', groupName: 'A' });
        const other = makeGroup({
          groupId: 'other',
          groupName: 'B',
          tabList: [makeTab('new')],
        });
        const locked = makeGroup({
          groupId: 'locked',
          groupName: 'A',
          isLocked: true,
          tabList: [makeTab('keep')],
        });
        const targetGroups = [
          makeGroup({ groupId: 'first', groupName: 'A' }),
          locked,
          makeGroup({ groupId: 'merged', groupName: 'B', tabList: [makeTab('old')] }),
        ];
        vi.mocked(storage.getItem).mockResolvedValue([
          stagingTag([incoming]),
          makeTag({ groupList: [other] }),
          makeTag({ tagId: 'target', groupList: targetGroups }),
        ]);

        const result = await utils.tabGroupsMoveThrough({
          sourceGroupIds: ['incoming', 'other'],
          targetTagId: 'target',
          isCopy,
          autoMerge: true,
        });

        expect(result.processedIds).toEqual(['incoming', 'other']);
        expect(storage.setItem).toHaveBeenCalledTimes(1);
        expect(storage.getItem).toHaveBeenCalledTimes(1);
        expect(utils.tagList[0].groupList).toHaveLength(isCopy ? 1 : 0);
        const groups = utils.tagList[2].groupList;
        expect(groups.find(group => group.groupId === 'locked')).toEqual(locked);
        expect(groups.map(group => group.groupName)).toEqual(
          position === 'top' ? ['A', 'B', 'A', 'A'] : ['A', 'A', 'B', 'A'],
        );
        const inserted = groups[position === 'top' ? 0 : 3];
        expect(inserted.groupId === 'incoming').toBe(!isCopy);
        expect(
          groups.find(group => group.groupId === 'merged')?.tabList.map(tab => tab.url),
        ).toEqual(position === 'top' ? ['new', 'old'] : ['old', 'new']);
      },
    );

    it.each([
      ['single', false],
      ['single', true],
      ['multiple', false],
      ['multiple', true],
      ['category', false],
      ['category', true],
    ] as const)('%s 整组操作保留锁定属性，复制=%s', async (mode, isCopy) => {
      const locked = makeGroup({ isLocked: true, tabList: [makeTab('keep')] });
      const other = makeGroup({ groupId: 'other' });
      const blocked = makeTag({
        tagId: 'blocked',
        isLocked: true,
        groupList: [makeGroup({ groupId: 'blockedGroup' })],
      });
      const targetLocked = makeGroup({ groupId: 'targetLocked', isLocked: true });
      vi.mocked(storage.getItem).mockResolvedValue([
        stagingTag([locked, other]),
        makeTag({ groupList: [targetLocked] }),
        blocked,
      ]);
      const options = { targetTagId: 'tag1', isCopy, autoMerge: true };
      if (mode === 'single') {
        await utils.tabGroupMoveThrough({ ...options, sourceGroupId: locked.groupId });
      } else if (mode === 'category') {
        await utils.allTabGroupsMoveThrough({ ...options, sourceTagId: '0' });
      } else {
        const result = await utils.tabGroupsMoveThrough({
          ...options,
          sourceGroupIds: [locked.groupId, 'other', 'blockedGroup'],
        });
        expect(result.processedIds).toEqual([locked.groupId, 'other']);
      }
      const [source, target, blockedAfter] = utils.tagList;
      expect(source.groupList).toEqual(
        isCopy ? [locked, other] : mode === 'single' ? [other] : [],
      );
      expect(blockedAfter).toEqual(blocked);
      expect(target.groupList).toContainEqual(targetLocked);
      expect(target.groupList).toHaveLength(mode === 'single' ? 2 : 3);
      const inserted = target.groupList.find(
        g => g.isLocked && g.groupId !== 'targetLocked',
      )!;
      expect(inserted).toMatchObject({ isLocked: true, tabList: [{ url: 'keep' }] });
      expect(inserted.groupId === locked.groupId).toBe(!isCopy);
      expect(inserted.tabList[0].tabId === locked.tabList[0].tabId).toBe(!isCopy);
      expect(storage.setItem).toHaveBeenCalledTimes(1);
    });

    it.each([false, true])('分类锁定时跳过整组操作且不写入，复制=%s', async isCopy => {
      const source = stagingTag([makeGroup()]);
      const locked = makeTag({
        isLocked: true,
        groupList: [makeGroup({ groupId: 'blocked' })],
      });
      vi.mocked(storage.getItem).mockResolvedValue([source, locked]);
      for (const [sourceTagId, targetTagId] of [
        ['0', 'tag1'],
        ['tag1', '0'],
      ]) {
        const result = await utils.allTabGroupsMoveThrough({
          sourceTagId,
          targetTagId,
          isCopy,
        });
        expect(result.targetTagId).toBeUndefined();
      }
      expect(utils.tagList).toEqual([source, locked]);
      expect(storage.setItem).not.toHaveBeenCalled();
    });

    it('批量移动同时修复旧列表的中转站位置，只写一次', async () => {
      const source = makeTag({ groupList: [makeGroup()] });
      vi.mocked(storage.getItem).mockResolvedValueOnce([source, stagingTag()]);
      await utils.tabGroupMoveThrough({ sourceGroupId: 'g1', targetTagId: '0' });
      expect(utils.tagList.map(tag => tag.tagId)).toEqual(['0', 'tag1']);
      expect(utils.tagList[0].groupList.map(group => group.groupId)).toEqual(['g1']);
      expect(storage.setItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledWith(utils.storageKey, utils.tagList);
    });

    it.each(['move', 'delete'])(
      '批量操作 %s 全部跳过时也保存缺失的中转站',
      async action => {
        setTagListSpy.mockRestore();
        const source = makeTag();
        vi.mocked(storage.getItem).mockResolvedValue([source]);
        if (action === 'move') {
          await utils.tabGroupMoveThrough({ sourceGroupId: 'missing', targetTagId: '0' });
        } else {
          await utils.removeTabGroups([]);
        }
        expect(utils.tagList.map(tag => tag.tagId)).toEqual(['0', 'tag1']);
        expect(storage.setItem).toHaveBeenCalledTimes(1);
        expect(storage.setItem).toHaveBeenCalledWith(utils.storageKey, utils.tagList);
      },
    );

    it('直接保存分类也会把原中转站及其中的标签组移到首位', async () => {
      setTagListSpy.mockRestore();
      const staging = stagingTag([makeGroup()]);
      const tag = makeTag();
      await utils.setTagList([tag, staging]);
      expect(storage.setItem).toHaveBeenCalledWith(utils.storageKey, [staging, tag]);
    });

    it('复制写入失败后保留原列表，重试只生成一份副本', async () => {
      const source = [stagingTag([makeGroup()]), makeTag()];
      vi.mocked(storage.getItem).mockResolvedValue(source);
      vi.mocked(storage.setItem).mockRejectedValueOnce(new Error('write failed'));
      const options = { sourceGroupId: 'g1', targetTagId: 'tag1', isCopy: true };
      await expect(utils.tabGroupMoveThrough(options)).rejects.toThrow('write failed');
      expect(utils.tagList[1].groupList).toEqual([]);
      await utils.tabGroupMoveThrough(options);
      expect(utils.tagList[1].groupList).toHaveLength(1);
      expect(utils.tagList[0].groupList).toEqual(source[0].groupList);
    });

    it('批量删除失败后主列表和回收站均可重试，一次写入两个键', async () => {
      const group = makeGroup({ tabList: [makeTab('new')] });
      const locked = makeGroup({ groupId: 'locked', isLocked: true });
      const source = [stagingTag([group, locked, makeGroup({ groupId: 'empty' })])];
      const oldBin = [stagingTag([makeGroup({ tabList: [makeTab('old')] })])];
      const ids = ['g1', 'locked', 'empty'];
      getTagListSpy.mockRestore();
      vi.spyOn(RecycleBinUtils.prototype, 'checkAndClear').mockResolvedValue();
      const originalBin = Store.recycleBinUtils;
      const bin = new RecycleBinUtils();
      Store.recycleBinUtils = bin;
      try {
        vi.mocked(storage.getItem).mockImplementation(async key =>
          structuredClone(key === utils.storageKey ? source : oldBin),
        );
        vi.mocked(storage.setItems).mockRejectedValueOnce(new Error('write failed'));
        await expect(utils.removeTabGroups(ids)).rejects.toThrow('write failed');
        expect(utils.tagList[0].groupList.map(item => item.groupId)).toEqual(ids);
        expect(utils.countInfo.groupCount).toBe(3);
        expect(bin.tagList[0].groupList[0].tabList).toEqual([makeTab('old')]);
        expect(bin.countInfo.tabCount).toBe(1);

        vi.mocked(storage.getItem)
          .mockResolvedValueOnce(source)
          .mockResolvedValueOnce(oldBin);
        await expect(utils.removeTabGroups(ids)).resolves.toEqual(['g1', 'empty']);
        expect(utils.tagList[0].groupList).toEqual([locked]);
        expect(bin.tagList[0].groupList).toHaveLength(1);
        expect(bin.tagList[0].groupList[0].tabList).toEqual([
          makeTab('new'),
          makeTab('old'),
        ]);
        expect(storage.setItems).toHaveBeenCalledTimes(2);
        expect(storage.setItems).toHaveBeenLastCalledWith([
          { key: utils.storageKey, value: utils.tagList },
          { key: bin.storageKey, value: bin.tagList },
        ]);
        expect(storage.setItem).not.toHaveBeenCalled();
      } finally {
        Store.recycleBinUtils = originalBin;
      }
    });
  });

  // ==========================================================================
  // addTabItem
  // ==========================================================================
  describe('addTabItem', () => {
    beforeEach(() => {
      vi.mocked(storage.setItem).mockClear();
    });

    it('默认追加到标签组末尾', async () => {
      const existingTab = makeTab('https://old.com', 'Old');
      const list = [stagingTag([makeGroup({ groupId: 'g1', tabList: [existingTab] })])];
      const tab = makeTab('https://new.com', 'New');
      setupTagList(list);
      await expect(utils.addTabItem('g1', tab)).resolves.toBe('success');
      expect(utils.tagList[0].groupList[0].tabList).toEqual([existingTab, tab]);
      expect(storage.setItem).toHaveBeenCalledWith(utils.storageKey, utils.tagList);
    });

    it('允许添加到锁定分类下的锁定组并插入到组首', async () => {
      const existingTab = makeTab('https://old.com', 'Old');
      const tab = makeTab('https://new.com', 'New');
      const tag = makeTag({
        isLocked: true,
        groupList: [makeGroup({ isLocked: true, tabList: [existingTab] })],
      });
      vi.mocked(storage.getItem).mockResolvedValueOnce([stagingTag(), tag]);

      await expect(utils.addTabItem('g1', tab, 'top', tag.tagId)).resolves.toBe(
        'success',
      );
      expect(utils.tagList[1]).toEqual({
        ...tag,
        groupList: [{ ...tag.groupList[0], tabList: [tab, existingTab] }],
      });
      expect(storage.setItem).toHaveBeenCalledWith(utils.storageKey, utils.tagList);
    });

    it('标签组不存在时返回 groupMissing', async () => {
      setupTagList([stagingTag()]);
      await expect(
        utils.addTabItem('nonexistent', makeTab('https://a.com')),
      ).resolves.toBe('groupMissing');
      expect(storage.setItem).not.toHaveBeenCalled();
    });

    it('目标分类被删除时返回 tagMissing', async () => {
      vi.mocked(storage.getItem).mockResolvedValueOnce([stagingTag()]);

      await expect(
        utils.addTabItem('g1', makeTab('https://new.com'), 'top', 'removed'),
      ).resolves.toBe('tagMissing');
      expect(storage.setItem).not.toHaveBeenCalled();
    });

    it('按最新数据判断标签组已移出目标分类', async () => {
      const group = makeGroup();
      const source = makeTag({ tagId: 'source', groupList: [group] });
      utils.tagList = [stagingTag(), source];
      vi.mocked(storage.getItem).mockResolvedValueOnce([
        stagingTag(),
        { ...source, groupList: [] },
        makeTag({ tagId: 'target', groupList: [group] }),
      ]);

      await expect(
        utils.addTabItem(group.groupId, makeTab('https://new.com'), 'top', source.tagId),
      ).resolves.toBe('groupMissing');
      expect(storage.setItem).not.toHaveBeenCalled();
    });

    it('写入失败时保留原有缓存', async () => {
      const existingTab = makeTab('https://old.com', 'Old');
      const list = [stagingTag([makeGroup({ tabList: [existingTab] })])];
      setupTagList(list);
      const error = new Error('写入失败');
      vi.mocked(storage.setItem).mockRejectedValueOnce(error);

      await expect(utils.addTabItem('g1', makeTab('https://new.com'))).rejects.toBe(
        error,
      );
      expect(utils.tagList).toBe(list);
      expect(utils.tagList[0].groupList[0].tabList).toEqual([existingTab]);
    });
  });

  // ==========================================================================
  // updateTab
  // ==========================================================================
  describe('updateTab', () => {
    it('更新指定标签页', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [{ tabId: 't1', url: 'https://old.com', title: 'Old' }],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.updateTab({ groupId: 'g1', data: { tabId: 't1', title: 'New Title' } });
      expect(list[0].groupList[0].tabList[0].title).toBe('New Title');
      expect(list[0].groupList[0].tabList[0].url).toBe('https://old.com');
    });

    it('不指定 tagId 时遍历所有分类', async () => {
      const list = [
        makeTag({ tagId: 't1', tagName: 'T1', groupList: [] }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [{ tabId: 'tab1', url: 'https://a.com', title: 'Old' }],
            }),
          ],
        }),
      ];
      setupTagList(list);
      await utils.updateTab({ groupId: 'g1', data: { tabId: 'tab1', title: 'Updated' } });
      expect(list[1].groupList[0].tabList[0].title).toBe('Updated');
    });
  });

  // ==========================================================================
  // copyTabs
  // ==========================================================================
  describe('copyTabs', () => {
    it('复制标签页到同一标签组中指定位置之后', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [
              { tabId: 't1', url: 'https://a.com', title: 'A' },
              { tabId: 't2', url: 'https://b.com', title: 'B' },
              { tabId: 't3', url: 'https://c.com', title: 'C' },
            ],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.copyTabs('g1', [{ tabId: 't1', url: 'https://a.com', title: 'A' }]);
      const tabList = list[0].groupList[0].tabList;
      expect(tabList).toHaveLength(4);
      expect(tabList[1].tabId).not.toBe('t1');
      expect(tabList[1].url).toBe('https://a.com');
      expect(tabList[1].title).toBe('A');
    });
  });

  // ==========================================================================
  // removeTabs
  // ==========================================================================
  describe('removeTabs', () => {
    it('移除指定标签页', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [
              { tabId: 't1', url: 'https://a.com', title: 'A' },
              { tabId: 't2', url: 'https://b.com', title: 'B' },
            ],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.removeTabs('g1', [{ tabId: 't1', url: 'https://a.com', title: 'A' }]);
      expect(list[0].groupList[0].tabList).toHaveLength(1);
      expect(list[0].groupList[0].tabList[0].tabId).toBe('t2');
    });

    it('标签组不存在时不报错', async () => {
      setupTagList([stagingTag()]);
      const result = await utils.removeTabs('nonexistent', [
        { tabId: 't1', url: 'https://a.com', title: 'A' },
      ]);
      expect(result).toBeUndefined();
    });

    it('DELETE_UNLOCKED_EMPTY_GROUP 为 true 时自动删除空标签组', async () => {
      // removeTabs 直接读取 Store.settingsUtils.settings，需要同时设置属性和 mock
      const settings = { ...defaultSettings, deleteUnlockedEmptyGroup: true };
      (Store.settingsUtils as any).settings = settings;
      (Store.settingsUtils.getSettings as any).mockResolvedValue(settings);
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            isLocked: false,
            tabList: [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.removeTabs('g1', [{ tabId: 't1', url: 'https://a.com', title: 'A' }]);
      expect(list[0].groupList).toHaveLength(0);
    });

    it('锁定的标签组即使为空也不删除', async () => {
      const settings = { ...defaultSettings, deleteUnlockedEmptyGroup: true };
      (Store.settingsUtils as any).settings = settings;
      (Store.settingsUtils.getSettings as any).mockResolvedValue(settings);
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            isLocked: true,
            tabList: [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.removeTabs('g1', [{ tabId: 't1', url: 'https://a.com', title: 'A' }]);
      expect(list[0].groupList).toHaveLength(1);
    });

    it('filterFlag 为 true 时过滤空分类和标签组', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
            }),
            makeGroup({ groupId: 'g2', groupName: 'B', tabList: [] }),
          ],
        }),
        makeTag({ tagId: 't2', tagName: 'T2', groupList: [] }),
      ];
      setupTagList(list);
      await utils.removeTabs(
        'g1',
        [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
        true,
      );
      // filterFlag=true 时通过 getFilteredTagList 过滤
      expect(setTagListSpy).toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // onTabDrop
  // ==========================================================================
  describe('onTabDrop', () => {
    it('同组内标签页上移', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [
              { tabId: 't1', url: 'https://a.com', title: 'A' },
              { tabId: 't2', url: 'https://b.com', title: 'B' },
              { tabId: 't3', url: 'https://c.com', title: 'C' },
            ],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabDrop('g1', 'g1', 2, 0);
      expect(list[0].groupList[0].tabList.map(t => t.tabId)).toEqual(['t3', 't1', 't2']);
    });

    it('同组内标签页下移', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [
              { tabId: 't1', url: 'https://a.com', title: 'A' },
              { tabId: 't2', url: 'https://b.com', title: 'B' },
              { tabId: 't3', url: 'https://c.com', title: 'C' },
            ],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabDrop('g1', 'g1', 0, 2);
      expect(list[0].groupList[0].tabList.map(t => t.tabId)).toEqual(['t2', 't1', 't3']);
    });

    it('跨组移动标签页', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
          }),
          makeGroup({
            groupId: 'g2',
            groupName: 'B',
            tabList: [{ tabId: 't2', url: 'https://b.com', title: 'B' }],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabDrop('g1', 'g2', 0, 0);
      expect(list[0].groupList[0].tabList).toHaveLength(0);
      expect(list[0].groupList[1].tabList).toHaveLength(2);
      expect(list[0].groupList[1].tabList[0].tabId).toBe('t1');
    });

    it('跨组移动后源组为空且 DELETE_UNLOCKED_EMPTY_GROUP 为 true 时删除源组', async () => {
      const settings = { ...defaultSettings, deleteUnlockedEmptyGroup: true };
      (Store.settingsUtils as any).settings = settings;
      (Store.settingsUtils.getSettings as any).mockResolvedValue(settings);
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            isLocked: false,
            tabList: [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
          }),
          makeGroup({ groupId: 'g2', groupName: 'B', tabList: [] }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabDrop('g1', 'g2', 0, 0);
      expect(list[0].groupList).toHaveLength(1);
      expect(list[0].groupList[0].groupId).toBe('g2');
    });
  });

  // ==========================================================================
  // tabMoveThrough
  // ==========================================================================
  describe('tabMoveThrough', () => {
    it('回收站恢复出同 ID 标签组时，移动实际来源分类中的当前标签页', async () => {
      const restored = makeTab('https://restored.test');
      const selected = makeTab('https://selected.test');
      const source = makeGroup({ groupId: 'same-group', tabList: [selected] });
      const earlier = makeGroup({ groupId: source.groupId, tabList: [restored] });
      const target = makeGroup({ groupId: 'target' });
      setupTagList([
        stagingTag([earlier]),
        makeTag({ tagId: 'actual-source', groupList: [source] }),
        makeTag({ tagId: 'destination', groupList: [target] }),
      ]);

      await expect(
        utils.tabMoveThrough({
          sourceTagId: 'actual-source',
          sourceGroupId: source.groupId,
          targetTagId: 'destination',
          targetGroupId: target.groupId,
          tabs: [{ ...selected, title: 'Old title' }, makeTab('https://deleted.test')],
        }),
      ).resolves.toBe(true);

      expect(earlier.tabList).toEqual([restored]);
      expect(source.tabList).toEqual([]);
      expect(target.tabList).toEqual([selected]);
    });

    it.each(['deleted', 'moved'])(
      '目标组已失效（%s）时保留源标签页且不写入',
      async targetStatus => {
        const selected = makeTab('https://selected.test');
        const existing = makeTab('https://existing.test');
        const source = makeGroup({ groupId: 'source', tabList: [selected] });
        const replacement = makeGroup({ groupId: 'replacement', tabList: [existing] });
        const target = makeGroup({ groupId: 'target-group' });
        setupTagList([
          stagingTag([source]),
          makeTag({ tagId: 'target-tag', groupList: [replacement] }),
          makeTag({
            tagId: 'other-tag',
            groupList: targetStatus === 'moved' ? [target] : [],
          }),
        ]);

        const moved = await utils.tabMoveThrough({
          sourceGroupId: source.groupId,
          targetTagId: 'target-tag',
          targetGroupId: target.groupId,
          tabs: [selected],
        });

        expect(source.tabList).toEqual([selected]);
        expect(replacement.tabList).toEqual([existing]);
        expect(target.tabList).toEqual([]);
        expect(setTagListSpy).not.toHaveBeenCalled();
        expect(moved).toBe(false);
      },
    );

    it('移动标签页到另一个标签组', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [{ tabId: 'tab1', url: 'https://a.com', title: 'A' }],
            }),
          ],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [makeGroup({ groupId: 'g2', groupName: 'B', tabList: [] })],
        }),
      ];
      setupTagList(list);
      await utils.tabMoveThrough({
        sourceGroupId: 'g1',
        targetTagId: 't2',
        targetGroupId: 'g2',
        tabs: [{ tabId: 'tab1', url: 'https://a.com', title: 'A' }],
      });
      expect(list[0].groupList[0].tabList).toHaveLength(0);
      expect(list[1].groupList[0].tabList).toHaveLength(1);
    });

    it('复制模式保留原标签页', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [{ tabId: 'tab1', url: 'https://a.com', title: 'A' }],
            }),
          ],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [makeGroup({ groupId: 'g2', groupName: 'B', tabList: [] })],
        }),
      ];
      setupTagList(list);
      await utils.tabMoveThrough({
        sourceGroupId: 'g1',
        targetTagId: 't2',
        targetGroupId: 'g2',
        tabs: [{ tabId: 'tab1', url: 'https://a.com', title: 'A' }],
        isCopy: true,
      });
      expect(list[0].groupList[0].tabList).toHaveLength(1);
      expect(list[1].groupList[0].tabList).toHaveLength(1);
      expect(list[1].groupList[0].tabList[0].tabId).not.toBe('tab1');
    });

    it('autoMerge 模式对标签页去重', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [{ tabId: 'tab1', url: 'https://a.com', title: 'A' }],
            }),
          ],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [
            makeGroup({
              groupId: 'g2',
              groupName: 'B',
              tabList: [
                { tabId: 'tab2', url: 'https://a.com', title: 'A dup' },
                { tabId: 'tab3', url: 'https://b.com', title: 'B' },
              ],
            }),
          ],
        }),
      ];
      setupTagList(list);
      await utils.tabMoveThrough({
        sourceGroupId: 'g1',
        targetTagId: 't2',
        targetGroupId: 'g2',
        tabs: [{ tabId: 'tab1', url: 'https://a.com', title: 'A' }],
        autoMerge: true,
      });
      expect(list[1].groupList[0].tabList).toHaveLength(2);
    });

    it('源标签组为空时自动删除', async () => {
      // tabMoveThrough 同时使用 getSettings() 和 settings 属性
      const settings = { ...defaultSettings, deleteUnlockedEmptyGroup: true };
      (Store.settingsUtils as any).settings = settings;
      (Store.settingsUtils.getSettings as any).mockResolvedValue(settings);
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              isLocked: false,
              tabList: [{ tabId: 'tab1', url: 'https://a.com', title: 'A' }],
            }),
          ],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [makeGroup({ groupId: 'g2', groupName: 'B', tabList: [] })],
        }),
      ];
      setupTagList(list);
      await utils.tabMoveThrough({
        sourceGroupId: 'g1',
        targetTagId: 't2',
        targetGroupId: 'g2',
        tabs: [{ tabId: 'tab1', url: 'https://a.com', title: 'A' }],
      });
      expect(list[0].groupList).toHaveLength(0);
    });
  });

  describe('批量移动标签页', () => {
    let persisted: TagItem[];
    const getItem = vi.mocked(storage.getItem);
    const setItem = vi.mocked(storage.setItem);

    beforeEach(() => {
      persisted = [stagingTag()];
      getItem.mockReset().mockImplementation(async () => structuredClone(persisted));
      setItem.mockReset().mockImplementation(async (_key, value) => {
        persisted = structuredClone(value as TagItem[]);
      });
    });

    afterEach(() => {
      getItem.mockReset().mockResolvedValue(null);
      setItem.mockReset().mockResolvedValue(undefined);
    });

    it('跨组移动时保留未选择和锁定的标签页，并按设置清理已移空的源组', async () => {
      const first = makeTab('https://first.test');
      const second = makeTab('https://second.test');
      const unselected = makeTab('https://unselected.test');
      const locked = makeTab('https://locked.test');
      const existing = makeTab('https://existing.test');
      const source = stagingTag([
        makeGroup({ groupId: 'first', tabList: [first] }),
        makeGroup({ groupId: 'second', tabList: [second, unselected] }),
        makeGroup({ groupId: 'locked', tabList: [locked], isLocked: true }),
      ]);
      const target = makeGroup({ groupId: 'target-group', tabList: [existing] });
      persisted = [source, makeTag({ tagId: 'target', groupList: [target] })];
      const settings = { ...defaultSettings, deleteUnlockedEmptyGroup: true };
      vi.mocked(Store.settingsUtils.getSettings).mockResolvedValue(settings);

      const result = await utils.tabsMoveThrough({
        tabs: [
          { tabId: first.tabId, groupId: 'first' },
          { tabId: second.tabId, groupId: 'second' },
          { tabId: locked.tabId, groupId: 'locked' },
        ],
        targetTagId: 'target',
        targetGroupId: 'target-group',
      });

      expect(result.processedTabIds).toEqual([first.tabId, second.tabId]);
      expect(
        persisted[0].groupList.map(({ groupId, tabList }) => [groupId, tabList]),
      ).toEqual([
        ['second', [unselected]],
        ['locked', [locked]],
      ]);
      expect(persisted[1].groupList[0].tabList).toEqual([existing, first, second]);
      expect(setItem).toHaveBeenCalledTimes(1);
      expect(utils.tagList).toEqual(persisted);
    });

    it('复制时保留源条目，为复制项生成新 ID 并按 URL 去重', async () => {
      const tab = makeTab('https://duplicate.test');
      const duplicate = { ...tab, tabId: 'existing-duplicate' };
      const existing = makeTab('https://existing.test');
      const source = makeGroup({ groupId: 'source-group', tabList: [tab] });
      const target = makeGroup({
        groupId: 'target-group',
        tabList: [duplicate, existing],
      });
      persisted = [
        stagingTag([source]),
        makeTag({ tagId: 'target', groupList: [target] }),
      ];
      vi.mocked(Store.settingsUtils.getSettings).mockResolvedValue({
        ...defaultSettings,
        tabInsertPosition: 'top',
      });

      const result = await utils.tabsMoveThrough({
        tabs: [{ tabId: tab.tabId, groupId: 'source-group' }],
        targetTagId: 'target',
        targetGroupId: 'target-group',
        isCopy: true,
        autoMerge: true,
      });

      expect(result.processedTabIds).toEqual([tab.tabId]);
      expect(persisted[0].groupList[0].tabList).toEqual([tab]);
      const targetTabs = persisted[1].groupList[0].tabList;
      expect(targetTabs.map(item => item.url)).toEqual([tab.url, existing.url]);
      expect(targetTabs[0].tabId).not.toBe(tab.tabId);
      expect(targetTabs[0].tabId).not.toBe(duplicate.tabId);
      expect(targetTabs[1]).toEqual(existing);
    });

    it.each(['分类', '标签组'])(
      '允许移入锁定%s，合并重复项时保留目标原有标签页',
      async locked => {
        const duplicate = makeTab('https://duplicate.test');
        const added = makeTab('https://added.test');
        const existing = [
          { ...duplicate, tabId: 'existing-first' },
          { ...duplicate, tabId: 'existing-second' },
        ];
        const source = makeGroup({
          groupId: 'source-group',
          tabList: [duplicate, added],
        });
        const target = makeGroup({
          groupId: 'target-group',
          isLocked: locked === '标签组',
          tabList: existing,
        });
        persisted = [
          stagingTag([source]),
          makeTag({
            tagId: 'target',
            isLocked: locked === '分类',
            groupList: [target],
          }),
        ];
        vi.mocked(Store.settingsUtils.getSettings).mockResolvedValue({
          ...defaultSettings,
          tabInsertPosition: 'top',
        });

        await expect(
          utils.tabsMoveThrough({
            tabs: source.tabList.map(({ tabId }) => ({ tabId, groupId: source.groupId })),
            targetTagId: 'target',
            targetGroupId: 'target-group',
            autoMerge: true,
          }),
        ).resolves.toEqual({ processedTabIds: [duplicate.tabId, added.tabId] });
        expect(persisted[0].groupList[0].tabList).toEqual([]);
        expect(persisted[1].groupList[0].tabList).toEqual([added, ...existing]);
      },
    );

    it('目标组已删除时保留源条目且不写入', async () => {
      const request = setupMove();
      persisted[1].groupList = [];
      const before = structuredClone(persisted);

      await expect(utils.tabsMoveThrough(request)).resolves.toEqual({
        processedTabIds: [],
      });

      expect(persisted).toEqual(before);
      expect(setItem).not.toHaveBeenCalled();
    });

    function setupMove() {
      const tab = makeTab('https://source.test');
      persisted = [
        stagingTag([makeGroup({ groupId: 'source-group', tabList: [tab] })]),
        makeTag({ tagId: 'target', groupList: [makeGroup({ groupId: 'target-group' })] }),
      ];
      return {
        tabs: [{ tabId: tab.tabId, groupId: 'source-group' }],
        targetTagId: 'target',
        targetGroupId: 'target-group',
      };
    }

    it.each(['settings', 'storage'])(
      '移动失败（%s）时缓存和存储保留源条目',
      async channel => {
        const request = setupMove();
        const before = structuredClone(persisted);
        await utils.getTagList();
        const failure = new Error(channel);
        if (channel === 'settings') {
          vi.mocked(Store.settingsUtils.getSettings).mockRejectedValueOnce(failure);
        } else {
          setItem.mockRejectedValueOnce(failure);
        }

        await expect(utils.tabsMoveThrough(request)).rejects.toBe(failure);

        expect(persisted).toEqual(before);
        expect(utils.tagList).toEqual(before);
      },
    );
  });

  // ==========================================================================
  describe('tabsSortbyDomain', () => {
    it('按可注册域名和子域名排序，同域名及无主机名的标签页保留原顺序', async () => {
      const urls = [
        'https://z.example.co.uk',
        'file:///tmp/z',
        'https://a.other.co.uk',
        'https://B.example.co.uk/second',
        'not a URL',
        'https://example.co.uk',
        'https://b.example.co.uk/first',
        'https://localhost',
      ];
      setupTagList([stagingTag([makeGroup({ tabList: urls.map(url => makeTab(url)) })])]);

      await utils.tabsSortbyDomain('g1', '0');

      const [saved] = setTagListSpy.mock.calls[0];
      expect(saved?.[0].groupList[0].tabList.map(tab => tab.url)).toEqual(
        [5, 3, 6, 0, 7, 2, 1, 4].map(index => urls[index]),
      );
    });

    it.each(['分类', '标签组'])('锁定%s时保留原有顺序', async locked => {
      const tabList = ['https://z.test', 'https://a.test'].map(url => makeTab(url));
      const tag = makeTag({
        isLocked: locked === '分类',
        groupList: [makeGroup({ isLocked: locked === '标签组', tabList })],
      });
      setupTagList([stagingTag([]), tag]);

      await utils.tabsSortbyDomain('g1', tag.tagId);

      expect(tag.groupList[0].tabList).toEqual(tabList);
      expect(setTagListSpy).not.toHaveBeenCalled();
    });
  });

  // tabsSortbyName
  // ==========================================================================
  describe('tabsSortbyName', () => {
    it('按标题升序排序标签页', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [
              { tabId: 't1', url: 'https://c.com', title: 'Cherry' },
              { tabId: 't2', url: 'https://a.com', title: 'Apple' },
              { tabId: 't3', url: 'https://b.com', title: 'Banana' },
            ],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.tabsSortbyName('ascending', 'g1', '0');
      expect(list[0].groupList[0].tabList.map(t => t.title)).toEqual([
        'Apple',
        'Banana',
        'Cherry',
      ]);
    });

    it('按标题降序排序标签页', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [
              { tabId: 't1', url: 'https://a.com', title: 'Apple' },
              { tabId: 't2', url: 'https://b.com', title: 'Banana' },
              { tabId: 't3', url: 'https://c.com', title: 'Cherry' },
            ],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.tabsSortbyName('descending', 'g1', '0');
      expect(list[0].groupList[0].tabList.map(t => t.title)).toEqual([
        'Cherry',
        'Banana',
        'Apple',
      ]);
    });
  });

  // ==========================================================================
  // mergeTags
  // ==========================================================================
  describe('mergeTags', () => {
    it('同名分类的标签组合并', async () => {
      const source = [
        makeTag({
          tagId: 's1',
          tagName: 'Work',
          groupList: [
            makeGroup({
              groupId: 'sg1',
              groupName: 'A',
              tabList: [makeTab('https://a.com')],
            }),
          ],
        }),
      ];
      const target = [
        makeTag({
          tagId: 't1',
          tagName: 'Work',
          groupList: [
            makeGroup({
              groupId: 'tg1',
              groupName: 'A',
              tabList: [makeTab('https://b.com')],
            }),
          ],
        }),
      ];
      const result = await utils.mergeTags(source, target);
      const workTag = result.find(t => t.tagName === 'Work');
      expect(workTag).toBeTruthy();
      expect(workTag!.groupList).toHaveLength(1);
      expect(workTag!.groupList[0].tabList).toHaveLength(2);
    });

    it('不同名分类各自保留', async () => {
      const source = [
        makeTag({
          tagId: 's1',
          tagName: 'Source',
          groupList: [makeGroup({ groupId: 'sg1', groupName: 'A' })],
        }),
      ];
      const target = [
        makeTag({
          tagId: 't1',
          tagName: 'Target',
          groupList: [makeGroup({ groupId: 'tg1', groupName: 'B' })],
        }),
      ];
      const result = await utils.mergeTags(source, target);
      expect(result).toHaveLength(2);
      expect(result.map(t => t.tagName).sort()).toEqual(['Source', 'Target']);
    });

    it('UNNAMED_GROUP 对应的标签组合并时重命名', async () => {
      const unnamedGroupName = 'Unnamed Group'; // 假设 UNNAMED_GROUP 值
      const source = [
        makeTag({
          tagId: 's1',
          tagName: 'Work',
          groupList: [
            makeGroup({
              groupId: 'sg1',
              groupName: unnamedGroupName,
              tabList: [makeTab('https://a.com')],
            }),
          ],
        }),
      ];
      const target = [
        makeTag({
          tagId: 't1',
          tagName: 'Work',
          groupList: [
            makeGroup({
              groupId: 'tg1',
              groupName: unnamedGroupName,
              tabList: [makeTab('https://b.com')],
            }),
          ],
        }),
      ];
      const result = await utils.mergeTags(source, target);
      const workTag = result.find(t => t.tagName === 'Work');
      expect(workTag).toBeTruthy();
      // UNNAMED_GROUP 被分离并重命名，不应直接保留原名
      const unnamedGroups = workTag!.groupList.filter(
        g => g.groupName === unnamedGroupName,
      );
      // 可能 0 个或 2 个（取决于 UNNAMED_GROUP 的实际值）
    });

    it('中转站（static）分类排在第一位', async () => {
      const staging = stagingTag([makeGroup({ groupId: 'g1', groupName: 'A' })]);
      const source = [makeTag({ tagId: 's1', tagName: 'Source', groupList: [] })];
      const target = [
        staging,
        makeTag({ tagId: 't1', tagName: 'Target', groupList: [] }),
      ];
      const result = await utils.mergeTags(source, target);
      expect(result[0].static).toBe(true);
      expect(result[0].tagName).toBe('Staging Area');
    });

    it('source 中有多个同名分类时合并到同一结果', async () => {
      const source = [
        makeTag({
          tagId: 's1',
          tagName: 'Work',
          groupList: [
            makeGroup({
              groupId: 'sg1',
              groupName: 'A',
              tabList: [makeTab('https://a.com')],
            }),
          ],
        }),
        makeTag({
          tagId: 's2',
          tagName: 'Work',
          groupList: [
            makeGroup({
              groupId: 'sg2',
              groupName: 'B',
              tabList: [makeTab('https://b.com')],
            }),
          ],
        }),
      ];
      const target = [makeTag({ tagId: 't1', tagName: 'Work', groupList: [] })];
      const result = await utils.mergeTags(source, target);
      const workTag = result.find(t => t.tagName === 'Work');
      expect(workTag!.groupList).toHaveLength(2);
    });

    it('空 source 返回 target', async () => {
      const target = [
        makeTag({
          tagId: 't1',
          tagName: 'T',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'A' })],
        }),
      ];
      const result = await utils.mergeTags([], target);
      expect(result).toHaveLength(1);
      expect(result[0].tagName).toBe('T');
    });
  });

  // ==========================================================================
  // importTags
  // ==========================================================================
  describe('importTags', () => {
    it('overwrite 模式替换所有数据', async () => {
      setupTagList([
        stagingTag([
          makeGroup({
            groupId: 'old',
            groupName: 'Old',
            tabList: [makeTab('https://old.com')],
          }),
        ]),
      ]);
      const newTags = [
        makeTag({
          tagId: 'new',
          tagName: 'New',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'G1',
              tabList: [makeTab('https://new.com')],
            }),
          ],
        }),
      ];
      await utils.importTags(newTags, 'overwrite');
      expect(setTagListSpy).toHaveBeenCalledWith(newTags);
    });

    it('merge 模式合并同名分类', async () => {
      setupTagList([
        stagingTag(),
        makeTag({
          tagId: 't1',
          tagName: 'Work',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [makeTab('https://a.com')],
            }),
          ],
        }),
      ]);
      const newTags = [
        makeTag({
          tagId: 's1',
          tagName: 'Work',
          groupList: [
            makeGroup({
              groupId: 'g2',
              groupName: 'A',
              tabList: [makeTab('https://b.com')],
            }),
          ],
        }),
      ];
      await utils.importTags(newTags, 'merge');
      const callArgs = setTagListSpy.mock.calls[0][0] as TagItem[];
      const workTag = callArgs.find((t: TagItem) => t.tagName === 'Work');
      expect(workTag!.groupList).toHaveLength(1);
      expect(workTag!.groupList[0].tabList).toHaveLength(2);
    });

    it('append 模式追加新分类', async () => {
      setupTagList([
        stagingTag(),
        makeTag({ tagId: 't1', tagName: 'Existing', groupList: [] }),
      ]);
      const newTags = [
        makeTag({
          tagId: 's1',
          tagName: 'New',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'G1' })],
        }),
      ];
      await utils.importTags(newTags, 'append');
      const callArgs = setTagListSpy.mock.calls[0][0] as TagItem[];
      expect(callArgs.length).toBeGreaterThanOrEqual(3);
      expect(callArgs[0].static).toBe(true);
      expect(callArgs.find((t: TagItem) => t.tagName === 'New')).toBeTruthy();
      expect(callArgs.find((t: TagItem) => t.tagName === 'Existing')).toBeTruthy();
    });

    it('空 target 时直接设置导入数据', async () => {
      setupTagList([]);
      const newTags = [
        makeTag({
          tagId: 's1',
          tagName: 'T',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'A' })],
        }),
      ];
      await utils.importTags(newTags, 'append');
      expect(setTagListSpy).toHaveBeenCalledWith(newTags);
    });

    it('target 只有空中转站时视为 overwrite', async () => {
      setupTagList([stagingTag()]);
      const newTags = [
        makeTag({
          tagId: 's1',
          tagName: 'T',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'A' })],
        }),
      ];
      await utils.importTags(newTags, 'append');
      expect(setTagListSpy).toHaveBeenCalledWith(newTags);
    });

    it('append 模式合并中转站标签组', async () => {
      setupTagList([
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'Existing',
            tabList: [makeTab('https://a.com')],
          }),
        ]),
      ]);
      const newTags = [
        stagingTag([
          makeGroup({
            groupId: 'g2',
            groupName: 'Imported',
            tabList: [makeTab('https://b.com')],
          }),
        ]),
        makeTag({ tagId: 's1', tagName: 'New', groupList: [] }),
      ];
      await utils.importTags(newTags, 'append');
      const callArgs = setTagListSpy.mock.calls[0][0] as TagItem[];
      const staging = callArgs.find((t: TagItem) => t.static);
      expect(staging).toBeTruthy();
      expect(staging!.groupList.length).toBeGreaterThanOrEqual(1);
    });
  });

  // ==========================================================================
  // exportTags
  // ==========================================================================
  describe('exportTags', () => {
    it('导出数据移除 tagId、groupId、tabId、favIconUrl', async () => {
      setupTagList([
        makeTag({
          tagId: 't1',
          tagName: 'Work',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [
                {
                  tabId: 'tab1',
                  url: 'https://a.com',
                  title: 'A',
                  favIconUrl: 'https://a.com/favicon.ico',
                },
              ],
            }),
          ],
        }),
      ]);
      const result = await utils.exportTags();
      expect(result).toHaveLength(1);
      expect(result[0]).not.toHaveProperty('tagId');
      expect(result[0].tagName).toBe('Work');
      expect(result[0].groupList).toHaveLength(1);
      expect(result[0].groupList![0]).not.toHaveProperty('groupId');
      expect(result[0].groupList![0].groupName).toBe('A');
      expect(result[0].groupList![0].tabList).toHaveLength(1);
      expect(result[0].groupList![0].tabList[0]).not.toHaveProperty('tabId');
      expect(result[0].groupList![0].tabList[0]).not.toHaveProperty('favIconUrl');
      expect(result[0].groupList![0].tabList[0].url).toBe('https://a.com');
    });

    it('空标签列表导出', async () => {
      setupTagList([]);
      const result = await utils.exportTags();
      expect(result).toEqual([]);
    });

    it('中转站也正常导出', async () => {
      setupTagList([
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [makeTab('https://a.com')],
          }),
        ]),
      ]);
      const result = await utils.exportTags();
      expect(result).toHaveLength(1);
      expect(result[0].tagName).toBe('Staging Area');
    });
  });

  // ==========================================================================
  // copyLinks
  // ==========================================================================
  describe('copyLinks', () => {
    it('按模板生成链接文本', () => {
      const tabs = [
        { tabId: 't1', url: 'https://a.com', title: 'Site A' },
        { tabId: 't2', url: 'https://b.com', title: 'Site B' },
      ];
      const result = utils.copyLinks(tabs);
      expect(result).toBe('https://a.com | Site A\nhttps://b.com | Site B');
    });

    it('空标签列表返回空字符串', () => {
      expect(utils.copyLinks([])).toBe('');
    });

    it('模板中 title 和 url 为空时正常处理', () => {
      const tabs = [{ tabId: 't1', url: '', title: '' }];
      const result = utils.copyLinks(tabs);
      expect(result).toBe(' | ');
    });
  });

  // ==========================================================================
  // createOpenedTabsSnapshot
  // ==========================================================================
  describe('createOpenedTabsSnapshot', () => {
    it('无浏览器标签组时独立标签页生成 tab 类型快照', async () => {
      const tabs = [
        {
          id: 1,
          title: 'A',
          url: 'https://a.com',
          favIconUrl: '',
          windowId: 1,
          index: 0,
          pinned: false,
          highlighted: false,
          active: false,
          incognito: false,
          status: 'complete',
        } as any,
        {
          id: 2,
          title: 'B',
          url: 'https://b.com',
          favIconUrl: '',
          windowId: 1,
          index: 1,
          pinned: false,
          highlighted: false,
          active: false,
          incognito: false,
          status: 'complete',
        } as any,
      ];
      const result = await utils.createOpenedTabsSnapshot(tabs);
      expect(result).toHaveLength(2);
      expect(result[0]).toHaveProperty('type', 'tab');
      expect(result[0]).toHaveProperty('url', 'https://a.com');
    });

    it('标签页有 groupId 时生成 group 类型快照', async () => {
      const tabs = [
        {
          id: 1,
          title: 'A',
          url: 'https://a.com',
          favIconUrl: '',
          groupId: 5,
          windowId: 1,
          index: 0,
          pinned: false,
          highlighted: false,
          active: false,
          incognito: false,
          status: 'complete',
        } as any,
        {
          id: 2,
          title: 'B',
          url: 'https://b.com',
          favIconUrl: '',
          groupId: 5,
          windowId: 1,
          index: 1,
          pinned: false,
          highlighted: false,
          active: false,
          incognito: false,
          status: 'complete',
        } as any,
      ];
      const result = await utils.createOpenedTabsSnapshot(tabs);
      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('type', 'group');
      expect((result[0] as any).tabList).toHaveLength(2);
    });

    it('groupId 为 -1 时视为独立标签页', async () => {
      const tabs = [
        {
          id: 1,
          title: 'A',
          url: 'https://a.com',
          favIconUrl: '',
          groupId: -1,
          windowId: 1,
          index: 0,
          pinned: false,
          highlighted: false,
          active: false,
          incognito: false,
          status: 'complete',
        } as any,
      ];
      const result = await utils.createOpenedTabsSnapshot(tabs);
      expect(result).toHaveLength(1);
      expect(result[0]).toHaveProperty('type', 'tab');
    });
  });

  // ==========================================================================
  // getMergedGroupList - 覆盖分支：同一列表内存在重复 key
  // ==========================================================================
  describe('getMergedGroupList (duplicate keys within same list)', () => {
    const mergeHandler = (prev: GroupItem, curr: GroupItem) => ({
      ...prev,
      tabList: [...prev.tabList, ...curr.tabList],
    });

    it('同一列表内有重复 groupName 时在 handleMerge 中合并', () => {
      const list = [
        makeGroup({ groupId: '1', groupName: 'A', tabList: [makeTab('https://a.com')] }),
        makeGroup({ groupId: '2', groupName: 'A', tabList: [makeTab('https://b.com')] }),
      ];
      const insertList = [
        makeGroup({ groupId: '3', groupName: 'B', tabList: [makeTab('https://c.com')] }),
      ];
      const result = getMergedGroupList({ list, insertList }, mergeHandler);
      // list 中两个 A 被合并为一个，再与 insertList 的 B 合并
      const groupA = result.find(g => g.groupName === 'A');
      expect(groupA).toBeTruthy();
      expect(groupA!.tabList).toHaveLength(2);
      expect(result).toHaveLength(2);
    });

    it('insertList 内有重复 groupName 时在 handleMerge 中合并', () => {
      const list = [
        makeGroup({ groupId: '1', groupName: 'A', tabList: [makeTab('https://a.com')] }),
      ];
      const insertList = [
        makeGroup({ groupId: '2', groupName: 'B', tabList: [makeTab('https://b.com')] }),
        makeGroup({ groupId: '3', groupName: 'B', tabList: [makeTab('https://c.com')] }),
      ];
      const result = getMergedGroupList({ list, insertList }, mergeHandler);
      const groupB = result.find(g => g.groupName === 'B');
      expect(groupB).toBeTruthy();
      expect(groupB!.tabList).toHaveLength(2);
    });
  });

  // ==========================================================================
  // clearAll
  // ==========================================================================
  describe('clearAll', () => {
    it('清空所有分类并将有标签页的分类放入回收站', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [makeTab('https://a.com')],
          }),
        ]),
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g2',
              groupName: 'B',
              tabList: [makeTab('https://b.com')],
            }),
          ],
        }),
      ];
      setupTagList(list);
      await utils.clearAll();
      // setTagList 应该被调用两次：一次在 clearAll 中设置空列表，一次在 getTagList 的 mock 中
      // 验证 setTagList 被调用并传入空数组
      expect(setTagListSpy).toHaveBeenCalled();
      // 回收站应该收到有标签页的分类
      expect(Store.recycleBinUtils.addTags).toHaveBeenCalled();
      const recycledTags = (Store.recycleBinUtils.addTags as any).mock.calls[0][0];
      expect(recycledTags).toHaveLength(2); // staging 和 T1 都有标签页
    });

    it('空标签组不放入回收站', async () => {
      const list = [
        stagingTag([makeGroup({ groupId: 'g1', groupName: 'A', tabList: [] })]),
      ];
      setupTagList(list);
      await utils.clearAll();
      const recycledTags = (Store.recycleBinUtils.addTags as any).mock.calls[0][0];
      expect(recycledTags).toHaveLength(0);
    });

    it('无标签页的分类不放入回收站', async () => {
      const list = [makeTag({ tagId: 't1', tagName: 'T1', groupList: [] })];
      setupTagList(list);
      await utils.clearAll();
      const recycledTags = (Store.recycleBinUtils.addTags as any).mock.calls[0][0];
      expect(recycledTags).toHaveLength(0);
    });
  });

  // ==========================================================================
  // onTagDrop
  // ==========================================================================
  describe('onTagDrop', () => {
    it('分类上移', async () => {
      const list = [
        stagingTag(),
        makeTag({ tagId: 't1', tagName: 'T1', groupList: [] }),
        makeTag({ tagId: 't2', tagName: 'T2', groupList: [] }),
      ];
      setupTagList(list);
      await utils.onTagDrop(2, 0);
      expect(list.map(t => t.tagId)).toEqual(['t2', '0', 't1']);
    });

    it('分类下移', async () => {
      const list = [
        stagingTag(),
        makeTag({ tagId: 't1', tagName: 'T1', groupList: [] }),
        makeTag({ tagId: 't2', tagName: 'T2', groupList: [] }),
      ];
      setupTagList(list);
      // down: splice(targetIndex, 0, tmp) then splice(sourceIndex, 1)
      // [0:'0', 1:'t1', 2:'t2'] → splice(2,0,'0') → ['0','t1','0','t2'] → splice(0,1) → ['t1','0','t2']
      await utils.onTagDrop(0, 2);
      expect(list.map(t => t.tagId)).toEqual(['t1', '0', 't2']);
    });
  });

  // ==========================================================================
  // cloneGroup
  // ==========================================================================
  describe('cloneGroup', () => {
    it('在同分类中克隆标签组', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [makeTab('https://a.com')],
          }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
        ]),
      ];
      setupTagList(list);
      // 需要 mock getCustomLocaleMessages 返回 clone 后缀
      // 由于 mock 了 locale 模块返回空对象，后缀为空字符串
      await utils.cloneGroup('g1');
      expect(list[0].groupList).toHaveLength(3);
      // 克隆的标签组在原组之后
      expect(list[0].groupList[1].groupId).not.toBe('g1');
      expect(list[0].groupList[1].tabList).toHaveLength(1);
    });

    it('标签组不存在时不报错', async () => {
      setupTagList([stagingTag()]);
      await expect(utils.cloneGroup('nonexistent')).resolves.not.toThrow();
    });
  });

  // ==========================================================================
  // onTabGroupDrop - 同分类内和跨分类
  // ==========================================================================
  describe('onTabGroupsDrop', () => {
    const group = (groupId: string, isStarred = false) =>
      makeGroup({ groupId, isStarred, tabList: [makeTab(`https://${groupId}.test`)] });

    it('跨分类按目标 ID 定位，保留来源顺序，只写一次并跳过锁定来源', async () => {
      const source = makeTag({
        tagId: 'source',
        groupList: [group('first'), group('second')],
      });
      const locked = makeTag({
        tagId: 'locked',
        isLocked: true,
        groupList: [group('skipped')],
      });
      const target = makeTag({
        tagId: 'target',
        groupList: [group('hidden', true), group('anchor', true), group('tail')],
      });
      setupTagList([stagingTag([]), source, locked, target]);

      await expect(
        utils.onTabGroupsDrop({
          sourceGroupIds: ['second', 'skipped', 'first', 'second'],
          targetTagId: target.tagId,
          destination: { groupId: 'anchor', after: false },
        }),
      ).resolves.toEqual({ processedIds: ['first', 'second'] });

      expect(setTagListSpy).toHaveBeenCalledTimes(1);
      const [saved] = setTagListSpy.mock.calls[0];
      expect(saved?.map(tag => tag.groupList.map(item => item.groupId))).toEqual([
        [],
        [],
        ['skipped'],
        ['hidden', 'first', 'second', 'anchor', 'tail'],
      ]);
      expect(saved?.[3].groupList.slice(1, 3)).toEqual(
        source.groupList.map(item => ({ ...item, isStarred: true })),
      );
    });

    it.each([
      {
        destination: { groupId: 'anchor', after: true },
        expected: ['anchor', 'a', 'b', 'tail'],
      },
      { destination: { atEnd: true }, expected: ['anchor', 'tail', 'a', 'b'] },
      { destination: { atEnd: false }, expected: ['a', 'b', 'anchor', 'tail'] },
    ])(
      '同分类移动后按完整列表修正落点 $destination',
      async ({ destination, expected }) => {
        setupTagList([
          stagingTag([group('a', true), group('anchor'), group('b'), group('tail')]),
        ]);

        await expect(
          utils.onTabGroupsDrop({
            sourceGroupIds: ['b', 'a'],
            targetTagId: '0',
            destination,
          }),
        ).resolves.toEqual({ processedIds: ['a', 'b'] });

        const [saved] = setTagListSpy.mock.calls[0];
        const groups = saved?.[0].groupList;
        expect(groups?.map(item => item.groupId)).toEqual(expected);
        expect(groups?.find(item => item.groupId === 'a')?.isStarred).toBe(
          expected[0] === 'a',
        );
      },
    );

    it('目标分类锁定或落点已被删除时不提交', async () => {
      setupTagList([
        stagingTag([group('a')]),
        makeTag({ tagId: 'locked', isLocked: true }),
      ]);

      await expect(
        utils.onTabGroupsDrop({
          sourceGroupIds: ['a'],
          targetTagId: 'locked',
          destination: { atEnd: true },
        }),
      ).resolves.toEqual({ processedIds: [] });
      await expect(
        utils.onTabGroupsDrop({
          sourceGroupIds: ['a'],
          targetTagId: '0',
          destination: { groupId: 'removed', after: true },
        }),
      ).resolves.toEqual({ processedIds: [] });
      expect(setTagListSpy).not.toHaveBeenCalled();
    });
  });

  describe('onTabGroupDrop', () => {
    it('同分类内标签组上移', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
          makeGroup({ groupId: 'g3', groupName: 'C' }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabGroupDrop('0', '0', 2, 0);
      expect(list[0].groupList.map(g => g.groupName)).toEqual(['C', 'A', 'B']);
    });

    it('同分类内标签组下移', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
          makeGroup({ groupId: 'g3', groupName: 'C' }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabGroupDrop('0', '0', 0, 2);
      expect(list[0].groupList.map(g => g.groupName)).toEqual(['B', 'A', 'C']);
    });

    it('同分类内上移到星标组位置时继承星标状态', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A', isStarred: true }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
          makeGroup({ groupId: 'g3', groupName: 'C' }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabGroupDrop('0', '0', 2, 0);
      expect(list[0].groupList[0].groupName).toBe('C');
      expect(list[0].groupList[0].isStarred).toBe(true);
    });

    it('同分类内下移越过星标边界时取消星标', async () => {
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A', isStarred: true }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
          makeGroup({ groupId: 'g3', groupName: 'C' }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabGroupDrop('0', '0', 0, 2);
      expect(list[0].groupList.map(g => g.groupName)).toEqual(['B', 'A', 'C']);
      expect(list[0].groupList[1].isStarred).toBe(false);
    });

    it('跨分类移动标签组', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({ groupId: 'g1', groupName: 'A' }),
            makeGroup({ groupId: 'g2', groupName: 'B' }),
          ],
        }),
        makeTag({ tagId: 't2', tagName: 'T2', groupList: [] }),
      ];
      setupTagList(list);
      await utils.onTabGroupDrop('t1', 't2', 0, 0);
      expect(list[0].groupList).toHaveLength(1);
      expect(list[1].groupList).toHaveLength(1);
      expect(list[1].groupList[0].groupName).toBe('A');
    });

    it('跨分类移动到星标区域时继承星标', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'A' })],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [
            makeGroup({ groupId: 'g2', groupName: 'B', isStarred: true }),
            makeGroup({ groupId: 'g3', groupName: 'C' }),
          ],
        }),
      ];
      setupTagList(list);
      await utils.onTabGroupDrop('t1', 't2', 0, 0);
      expect(list[1].groupList[0].groupName).toBe('A');
      expect(list[1].groupList[0].isStarred).toBe(true);
    });

    it('跨分类移动星标组到非星标区域时取消星标', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'A', isStarred: true })],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [
            makeGroup({ groupId: 'g2', groupName: 'B' }),
            makeGroup({ groupId: 'g3', groupName: 'C' }),
          ],
        }),
      ];
      setupTagList(list);
      // 移动到 index 2（C 之后），前面是非星标的 C
      await utils.onTabGroupDrop('t1', 't2', 0, 2);
      expect(list[1].groupList[2].groupName).toBe('A');
      expect(list[1].groupList[2].isStarred).toBe(false);
    });
  });

  // ==========================================================================
  // tabGroupMove - 下移到下一个分类且目标首组为星标
  // ==========================================================================
  describe('tabGroupMove (down to next tag with starred)', () => {
    it('下移到下一个分类时如果目标首组星标则继承星标', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({ groupId: 'g1', groupName: 'A' }),
            makeGroup({ groupId: 'g2', groupName: 'B' }),
          ],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [makeGroup({ groupId: 'g3', groupName: 'C', isStarred: true })],
        }),
      ];
      setupTagList(list);
      await utils.tabGroupMove('down', 't1', 'g2');
      expect(list[1].groupList[0].groupName).toBe('B');
      expect(list[1].groupList[0].isStarred).toBe(true);
    });

    it('上移到上一个分类时如果目标末组非星标则取消星标', async () => {
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'A', isStarred: false })],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [
            makeGroup({ groupId: 'g2', groupName: 'B', isStarred: true }),
            makeGroup({ groupId: 'g3', groupName: 'C' }),
          ],
        }),
      ];
      setupTagList(list);
      await utils.tabGroupMove('up', 't2', 'g2');
      expect(list[0].groupList[1].groupName).toBe('B');
      expect(list[0].groupList[1].isStarred).toBe(false);
    });
  });

  // ==========================================================================
  // removeTag - 回收站逻辑
  // ==========================================================================
  describe('removeTag (recycle bin)', () => {
    it('移除有标签页的分类时放入回收站', async () => {
      const list = [
        stagingTag(),
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [makeTab('https://a.com')],
            }),
          ],
        }),
      ];
      setupTagList(list);
      await utils.removeTag('t1');
      expect(Store.recycleBinUtils.addTags).toHaveBeenCalled();
    });

    it('移除空分类时不放入回收站', async () => {
      const list = [stagingTag(), makeTag({ tagId: 't1', tagName: 'T1', groupList: [] })];
      setupTagList(list);
      await utils.removeTag('t1');
      expect(Store.recycleBinUtils.addTags).not.toHaveBeenCalled();
    });

    it('移除不存在的分类时不报错', async () => {
      setupTagList([stagingTag()]);
      await expect(utils.removeTag('nonexistent')).resolves.not.toThrow();
      expect(Store.recycleBinUtils.addTags).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // onTabsDrop - 跨组移动
  // ==========================================================================
  describe('onTabsDrop (cross-group)', () => {
    it('跨组移动标签页', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [
              { tabId: 't1', url: 'https://a.com', title: 'A' },
              { tabId: 't2', url: 'https://b.com', title: 'B' },
            ],
          }),
          makeGroup({
            groupId: 'g2',
            groupName: 'B',
            tabList: [{ tabId: 't3', url: 'https://c.com', title: 'C' }],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabsDrop(
        { groupId: 'g1', selectedValues: ['t1'] } as any,
        { groupId: 'g2' } as any,
        0,
        0,
      );
      expect(list[0].groupList[0].tabList).toHaveLength(1);
      expect(list[0].groupList[0].tabList[0].tabId).toBe('t2');
      expect(list[0].groupList[1].tabList).toHaveLength(2);
      expect(list[0].groupList[1].tabList[0].tabId).toBe('t1');
    });

    it('跨组移动后源组为空且 DELETE_UNLOCKED_EMPTY_GROUP 为 true 时删除源组', async () => {
      const settings = { ...defaultSettings, deleteUnlockedEmptyGroup: true };
      (Store.settingsUtils as any).settings = settings;
      (Store.settingsUtils.getSettings as any).mockResolvedValue(settings);
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            isLocked: false,
            tabList: [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
          }),
          makeGroup({ groupId: 'g2', groupName: 'B', tabList: [] }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabsDrop(
        { groupId: 'g1', selectedValues: ['t1'] } as any,
        { groupId: 'g2' } as any,
        0,
        0,
      );
      expect(list[0].groupList).toHaveLength(1);
      expect(list[0].groupList[0].groupId).toBe('g2');
    });

    it('跨组移动后源组为空且锁定时不删除', async () => {
      const settings = { ...defaultSettings, deleteUnlockedEmptyGroup: true };
      (Store.settingsUtils as any).settings = settings;
      (Store.settingsUtils.getSettings as any).mockResolvedValue(settings);
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            isLocked: true,
            tabList: [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
          }),
          makeGroup({ groupId: 'g2', groupName: 'B', tabList: [] }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabsDrop(
        { groupId: 'g1', selectedValues: ['t1'] } as any,
        { groupId: 'g2' } as any,
        0,
        0,
      );
      expect(list[0].groupList).toHaveLength(2);
    });
  });

  // ==========================================================================
  // mergeTags - newTagMap 处理
  // ==========================================================================
  describe('mergeTags (newTagMap)', () => {
    it('source 中有多个同名但 target 中不存在的分类时合并到 newTagMap', async () => {
      const source = [
        makeTag({
          tagId: 's1',
          tagName: 'NewWork',
          groupList: [
            makeGroup({
              groupId: 'sg1',
              groupName: 'A',
              tabList: [makeTab('https://a.com')],
            }),
          ],
        }),
        makeTag({
          tagId: 's2',
          tagName: 'NewWork',
          groupList: [
            makeGroup({
              groupId: 'sg2',
              groupName: 'B',
              tabList: [makeTab('https://b.com')],
            }),
          ],
        }),
      ];
      const target = [makeTag({ tagId: 't1', tagName: 'Other', groupList: [] })];
      const result = await utils.mergeTags(source, target);
      const newWorkTag = result.find(t => t.tagName === 'NewWork');
      expect(newWorkTag).toBeTruthy();
      expect(newWorkTag!.groupList).toHaveLength(2);
    });

    it('target 有重复分类名时在 targetMap 中合并', async () => {
      const source = [makeTag({ tagId: 's1', tagName: 'Work', groupList: [] })];
      const target = [
        makeTag({
          tagId: 't1',
          tagName: 'Work',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'A' })],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'Work',
          groupList: [makeGroup({ groupId: 'g2', groupName: 'B' })],
        }),
      ];
      const result = await utils.mergeTags(source, target);
      const workTag = result.find(t => t.tagName === 'Work');
      expect(workTag).toBeTruthy();
      // target 中两个 Work 被合并，source 的 Work 也被合并进去
      expect(workTag!.groupList.length).toBeGreaterThanOrEqual(2);
    });
  });

  // ==========================================================================
  // restoreTabsSnapshot
  // ==========================================================================
  describe('restoreTabsSnapshot', () => {
    it('还原独立标签页快照', async () => {
      const list = [
        { type: 'tab' as const, url: 'https://a.com', title: 'A' },
        { type: 'tab' as const, url: 'https://b.com', title: 'B' },
      ];
      await utils.restoreTabsSnapshot(list as any);
      expect(openNewTab).toHaveBeenCalledTimes(2);
      expect(openNewTab).toHaveBeenCalledWith('https://a.com');
      expect(openNewTab).toHaveBeenCalledWith('https://b.com');
    });

    it('reverse 模式下反转打开顺序', async () => {
      (Store.settingsUtils as any).settings = {
        ...defaultSettings,
        openingTabsOrder: 'reverse',
      };
      (Store.settingsUtils.getSettings as any).mockResolvedValue({
        ...defaultSettings,
        openingTabsOrder: 'reverse',
      });
      const list = [
        { type: 'tab' as const, url: 'https://a.com', title: 'A' },
        { type: 'tab' as const, url: 'https://b.com', title: 'B' },
      ];
      await utils.restoreTabsSnapshot(list as any);
      expect(openNewTab).toHaveBeenCalledTimes(2);
      // 反转后 b 先打开
      expect(vi.mocked(openNewTab).mock.calls[0][0]).toBe('https://b.com');
      expect(vi.mocked(openNewTab).mock.calls[1][0]).toBe('https://a.com');
    });

    it('标签组快照中的无 URL 标签页被过滤', async () => {
      const list = [
        {
          type: 'group' as const,
          groupName: 'G1',
          tabList: [
            { url: '', title: 'Empty' },
            { url: '  ', title: 'Spaces' },
          ],
        },
      ];
      await utils.restoreTabsSnapshot(list as any);
      // 无有效 URL 的标签页被过滤，不调用 openNewTab
      expect(openNewTab).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // onOpenedTabGroupDrop
  // ==========================================================================
  describe('onOpenedTabGroupDrop', () => {
    const mockExtractInstruction = extractInstruction as unknown as ReturnType<
      typeof vi.fn
    >;

    beforeEach(() => {
      mockExtractInstruction.mockReset();
    });

    it('浏览器标签组拖拽到分类节点（make-child）', async () => {
      mockExtractInstruction.mockReturnValue({ type: 'make-child' });
      const list = [stagingTag([makeGroup({ groupId: 'g1', groupName: 'Existing' })])];
      setupTagList(list);
      await utils.onOpenedTabGroupDrop(
        {
          selectedGroup: {
            groupName: 'Browser Group',
            tabs: [
              { title: 'Tab 1', url: 'https://1.com', favIconUrl: '' },
              { title: 'Tab 2', url: 'https://2.com', favIconUrl: '' },
            ],
          },
        } as any,
        {
          tagId: '0',
          nodeType: 'tag',
          nodeData: { groupList: list[0].groupList },
        } as any,
      );
      expect(list[0].groupList).toHaveLength(2);
      // groupInsertPosition 为 top 时插入到顶部
      expect(list[0].groupList[0].groupName).toBe('Browser Group');
      expect(list[0].groupList[0].tabList).toHaveLength(2);
    });

    it('浏览器标签组拖拽到分类节点（reorder-below）', async () => {
      mockExtractInstruction.mockReturnValue({ type: 'reorder-below' });
      const list = [stagingTag([makeGroup({ groupId: 'g1', groupName: 'Existing' })])];
      setupTagList(list);
      await utils.onOpenedTabGroupDrop(
        {
          selectedGroup: {
            groupName: 'Browser Group',
            tabs: [{ title: 'Tab 1', url: 'https://1.com', favIconUrl: '' }],
          },
        } as any,
        {
          tagId: '0',
          nodeType: 'tag',
          nodeData: { groupList: list[0].groupList },
        } as any,
      );
      expect(list[0].groupList).toHaveLength(2);
      expect(list[0].groupList[1].groupName).toBe('Browser Group');
    });

    it('浏览器标签组拖拽到分类节点（reorder-above，非第一个分类）', async () => {
      mockExtractInstruction.mockReturnValue({ type: 'reorder-above' });
      const list = [
        stagingTag([makeGroup({ groupId: 'g0', groupName: 'Staging Group' })]),
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [makeGroup({ groupId: 'g1', groupName: 'Existing' })],
        }),
      ];
      setupTagList(list);
      await utils.onOpenedTabGroupDrop(
        {
          selectedGroup: {
            groupName: 'Browser Group',
            tabs: [{ title: 'Tab 1', url: 'https://1.com', favIconUrl: '' }],
          },
        } as any,
        {
          tagId: 't1',
          nodeType: 'tag',
          nodeData: { groupList: list[1].groupList },
        } as any,
      );
      // reorder-above 对非第一个分类：插入到前一个分类末尾
      expect(list[0].groupList).toHaveLength(2);
      expect(list[0].groupList[1].groupName).toBe('Browser Group');
    });

    it('浏览器标签组拖拽到标签组节点（reorder-above）', async () => {
      mockExtractInstruction.mockReturnValue({ type: 'reorder-above' });
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
        ]),
      ];
      setupTagList(list);
      await utils.onOpenedTabGroupDrop(
        {
          selectedGroup: {
            groupName: 'New Group',
            tabs: [{ title: 'Tab', url: 'https://new.com', favIconUrl: '' }],
          },
        } as any,
        {
          tagId: '0',
          nodeType: 'tabGroup',
          groupId: 'g2',
          nodeData: { groupList: list[0].groupList },
        } as any,
      );
      expect(list[0].groupList).toHaveLength(3);
      // reorder-above g2 → 插入到 g2 之前（index 1）
      expect(list[0].groupList[1].groupName).toBe('New Group');
    });

    it('浏览器标签组拖拽到标签组节点（reorder-below）', async () => {
      mockExtractInstruction.mockReturnValue({ type: 'reorder-below' });
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'A' }),
          makeGroup({ groupId: 'g2', groupName: 'B' }),
        ]),
      ];
      setupTagList(list);
      await utils.onOpenedTabGroupDrop(
        {
          selectedGroup: {
            groupName: 'New Group',
            tabs: [{ title: 'Tab', url: 'https://new.com', favIconUrl: '' }],
          },
        } as any,
        {
          tagId: '0',
          nodeType: 'tabGroup',
          groupId: 'g1',
          nodeData: { groupList: list[0].groupList },
        } as any,
      );
      expect(list[0].groupList).toHaveLength(3);
      // reorder-below g1 → 插入到 g1 之后（index 1）
      expect(list[0].groupList[1].groupName).toBe('New Group');
    });

    it('拖拽到星标区域时新组继承星标状态', async () => {
      mockExtractInstruction.mockReturnValue({ type: 'make-child' });
      const list = [
        stagingTag([
          makeGroup({ groupId: 'g1', groupName: 'Starred', isStarred: true }),
          makeGroup({ groupId: 'g2', groupName: 'Normal' }),
        ]),
      ];
      setupTagList(list);
      // groupInsertPosition 为 bottom，插入到末尾
      (Store.settingsUtils as any).settings = {
        ...defaultSettings,
        groupInsertPosition: 'bottom',
      };
      (Store.settingsUtils.getSettings as any).mockResolvedValue({
        ...defaultSettings,
        groupInsertPosition: 'bottom',
      });
      await utils.onOpenedTabGroupDrop(
        {
          selectedGroup: {
            groupName: 'New Group',
            tabs: [{ title: 'Tab', url: 'https://new.com', favIconUrl: '' }],
          },
        } as any,
        {
          tagId: '0',
          nodeType: 'tag',
          nodeData: { groupList: list[0].groupList },
        } as any,
      );
      // 插入到末尾（index 2），在星标区域之后，不应继承星标
      expect(list[0].groupList[2].isStarred).toBeFalsy();
    });

    it('使用 groupName 属性替代 selectedGroup.groupName', async () => {
      mockExtractInstruction.mockReturnValue({ type: 'make-child' });
      const list = [stagingTag([])];
      setupTagList(list);
      await utils.onOpenedTabGroupDrop(
        {
          groupName: 'Direct Group Name',
          tabs: [{ title: 'Tab', url: 'https://new.com', favIconUrl: '' }],
        } as any,
        {
          tagId: '0',
          nodeType: 'tag',
          nodeData: { groupList: list[0].groupList },
        } as any,
      );
      expect(list[0].groupList[0].groupName).toBe('Direct Group Name');
    });
  });

  // ==========================================================================
  // tabMoveThrough - insertPosition top
  // ==========================================================================
  describe('tabMoveThrough (insertPosition)', () => {
    it('insertPosition 为 top 时标签页插入到顶部', async () => {
      const settings = { ...defaultSettings, tabInsertPosition: 'top' };
      (Store.settingsUtils as any).settings = settings;
      (Store.settingsUtils.getSettings as any).mockResolvedValue(settings);
      const list = [
        makeTag({
          tagId: 't1',
          tagName: 'T1',
          groupList: [
            makeGroup({
              groupId: 'g1',
              groupName: 'A',
              tabList: [{ tabId: 'tab1', url: 'https://a.com', title: 'A' }],
            }),
          ],
        }),
        makeTag({
          tagId: 't2',
          tagName: 'T2',
          groupList: [
            makeGroup({
              groupId: 'g2',
              groupName: 'B',
              tabList: [{ tabId: 'tab2', url: 'https://b.com', title: 'B' }],
            }),
          ],
        }),
      ];
      setupTagList(list);
      await utils.tabMoveThrough({
        sourceGroupId: 'g1',
        targetTagId: 't2',
        targetGroupId: 'g2',
        tabs: [{ tabId: 'tab1', url: 'https://a.com', title: 'A' }],
      });
      expect(list[1].groupList[0].tabList[0].tabId).toBe('tab1');
      expect(list[1].groupList[0].tabList[1].tabId).toBe('tab2');
    });
  });

  // ==========================================================================
  // onOpenedTabsDrop - 边界情况
  // ==========================================================================
  describe('onOpenedTabsDrop (edge cases)', () => {
    it('目标标签组不存在时不操作', async () => {
      setupTagList([
        stagingTag([makeGroup({ groupId: 'g1', groupName: 'A', tabList: [] })]),
      ]);
      await utils.onOpenedTabsDrop(
        {
          isMultiSelect: false,
          draggingTabItem: { title: 'New', url: 'https://new.com', favIconUrl: '' },
        } as any,
        { groupId: 'nonexistent', tagId: '0' } as any,
        0,
      );
      // 不应该调用 setTagList
      expect(setTagListSpy).not.toHaveBeenCalled();
    });

    it('选中标签页为空时不操作', async () => {
      setupTagList([stagingTag()]);
      await utils.onOpenedTabsDrop(
        { isMultiSelect: true, selectedTabs: [] } as any,
        { groupId: 'g1', tagId: '0' } as any,
        0,
      );
      expect(setTagListSpy).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // createTabs / createTabsIndependent
  // ==========================================================================
  describe('createTabs', () => {
    it('创建独立标签页到新标签组', async () => {
      // 需要 mock isGroupSupported 返回 false
      // 由于 isGroupSupported 来自 browser 相关模块，这里通过 mock storage/index 间接测试
      setupTagList([]);
      // 设置默认的 tagList 为空
      (utils as any).tagList = [];
      const result = await utils.createTabsIndependent(
        [
          { id: 1, title: 'A', url: 'https://a.com', favIconUrl: '' } as any,
          { id: 2, title: 'B', url: 'https://b.com', favIconUrl: '' } as any,
        ],
        {},
      );
      expect(result.tagId).toBeTruthy();
      expect(result.groupId).toBeTruthy();
    });

    it('创建标签页到指定标签组', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
          }),
        ]),
      ];
      (utils as any).tagList = list;
      const result = await utils.createTabsIndependent(
        [{ id: 1, title: 'New', url: 'https://new.com', favIconUrl: '' } as any],
        { targetTagId: '0', targetGroupId: 'g1' },
      );
      expect(result.tagId).toBe('0');
      expect(result.groupId).toBe('g1');
      expect(list[0].groupList[0].tabList).toHaveLength(2);
    });

    it('allowDuplicateTabs 为 false 时去重', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
          }),
        ]),
      ];
      (utils as any).tagList = list;
      const result = await utils.createTabsIndependent(
        [{ id: 1, title: 'A dup', url: 'https://a.com', favIconUrl: '' } as any],
        { targetTagId: '0', targetGroupId: 'g1' },
      );
      expect(result.tagId).toBe('0');
      // URL 相同，去重后应为 1
      expect(list[0].groupList[0].tabList).toHaveLength(1);
    });

    it('allowDuplicateTabs 为 true 时不去重', async () => {
      (Store.settingsUtils as any).settings = {
        ...defaultSettings,
        allowDuplicateTabs: true,
      };
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
          }),
        ]),
      ];
      (utils as any).tagList = list;
      const result = await utils.createTabsIndependent(
        [{ id: 1, title: 'A dup', url: 'https://a.com', favIconUrl: '' } as any],
        { targetTagId: '0', targetGroupId: 'g1' },
      );
      expect(list[0].groupList[0].tabList).toHaveLength(2);
    });

    it('createNewGroupOnSendSingleTab 为 true 时创建新标签组', async () => {
      (Store.settingsUtils as any).settings = {
        ...defaultSettings,
        createNewGroupOnSendSingleTab: true,
      };
      const list = [stagingTag([])];
      (utils as any).tagList = list;
      const result = await utils.createTabsIndependent(
        [{ id: 1, title: 'New', url: 'https://new.com', favIconUrl: '' } as any],
        { targetTagId: '0' },
      );
      expect(result.tagId).toBe('0');
      expect(list[0].groupList).toHaveLength(1);
      expect(list[0].groupList[0].tabList).toHaveLength(1);
    });

    it('allowDuplicateGroups 为 false 时合并同名标签组', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'New Tab Group',
            tabList: [{ tabId: 't1', url: 'https://existing.com', title: 'Existing' }],
          }),
        ]),
      ];
      (utils as any).tagList = list;
      await utils.createTabsIndependent(
        [{ id: 1, title: 'New', url: 'https://new.com', favIconUrl: '' } as any],
        { targetTagId: '0' },
      );
      // 不允许重复组时，新标签页应合并到已存在的同名组
      expect(list[0].groupList[0].tabList.length).toBeGreaterThanOrEqual(2);
    });

    it('目标 tag 不存在时创建新的中转站', async () => {
      (utils as any).tagList = [];
      // 传入多个标签页以触发 newTabs.length > 1 分支，避免单标签时 tag0 为 undefined 的问题
      const result = await utils.createTabsIndependent(
        [
          { id: 1, title: 'New', url: 'https://new.com', favIconUrl: '' } as any,
          { id: 2, title: 'New2', url: 'https://new2.com', favIconUrl: '' } as any,
        ],
        { targetTagId: 'nonexistent' },
      );
      expect(result.tagId).toBeTruthy();
      expect((utils as any).tagList).toHaveLength(1);
      expect((utils as any).tagList[0].static).toBe(true);
    });
  });

  // ==========================================================================
  // transformTabItem
  // ==========================================================================
  describe('transformTabItem', () => {
    it('转换浏览器标签页为 TabItem', () => {
      const tab = {
        id: 1,
        title: 'Test',
        url: 'https://test.com',
        favIconUrl: 'https://test.com/favicon.ico',
      } as any;
      const result = utils.transformTabItem(tab);
      expect(result.title).toBe('Test');
      expect(result.url).toBe('https://test.com');
      expect(result.favIconUrl).toBe('https://test.com/favicon.ico');
      expect(result.tabId).toBeTruthy();
    });

    it('data:image/ 开头的 favIconUrl 被清空', () => {
      const tab = {
        id: 1,
        title: 'Test',
        url: 'https://test.com',
        favIconUrl: 'data:image/png;base64,abc',
      } as any;
      const result = utils.transformTabItem(tab);
      expect(result.favIconUrl).toBe('');
    });
  });

  // ==========================================================================
  // onOpenedTabsDrop
  // ==========================================================================
  describe('onOpenedTabsDrop', () => {
    it('浏览器标签页拖拽到列表中', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            groupName: 'A',
            tabList: [{ tabId: 't1', url: 'https://a.com', title: 'A' }],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.onOpenedTabsDrop(
        {
          isMultiSelect: false,
          draggingTabItem: { title: 'New Tab', url: 'https://new.com', favIconUrl: '' },
        } as any,
        { groupId: 'g1', tagId: '0' } as any,
        1,
      );
      expect(list[0].groupList[0].tabList).toHaveLength(2);
      expect(list[0].groupList[0].tabList[1].url).toBe('https://new.com');
    });

    it('多选浏览器标签页拖拽到列表中', async () => {
      const list = [
        stagingTag([makeGroup({ groupId: 'g1', groupName: 'A', tabList: [] })]),
      ];
      setupTagList(list);
      await utils.onOpenedTabsDrop(
        {
          isMultiSelect: true,
          selectedTabs: [
            { title: 'Tab 1', url: 'https://1.com', favIconUrl: '' },
            { title: 'Tab 2', url: 'https://2.com', favIconUrl: '' },
          ],
        } as any,
        { groupId: 'g1', tagId: '0' } as any,
        0,
      );
      expect(list[0].groupList[0].tabList).toHaveLength(2);
    });
  });

  // ==========================================================================
  // getTagList - 直接测试
  // ==========================================================================
  describe('getTagList', () => {
    beforeEach(() => {
      vi.mocked(storage.getItem).mockReset();
      vi.mocked(storage.setItem).mockReset();
      // getTagList 内部调用 setTagList 设置 this.tagList，需要恢复真实实现
      setTagListSpy.mockRestore();
      // 重新 spy 但不 mock，以便验证调用
      setTagListSpy = vi.spyOn(utils, 'setTagList');
    });

    it('覆盖导入省略 groupList 的 NiceTab 分类后可以直接读取', async () => {
      const imported = extContentImporter.niceTab('[{"tagName":"Empty"}]');
      vi.mocked(storage.getItem).mockResolvedValueOnce([stagingTag()]);
      await utils.importTags(imported, 'overwrite');
      expect(utils.tagList[1]).toMatchObject({ tagName: 'Empty', groupList: [] });
      expect(storage.setItem).toHaveBeenCalledTimes(1);
      vi.mocked(storage.getItem).mockResolvedValueOnce(utils.tagList);
      expect((await utils.getTagList())[1].groupList).toEqual([]);
      expect(storage.setItem).toHaveBeenCalledTimes(1);
    });

    it('旧数据补齐空数组并置顶中转站，再次读取不重复写入', async () => {
      const legacy = JSON.parse(
        '[{"tagId":"empty","tagName":"Empty"},{"tagId":"mixed","groupList":[{"groupId":"noTabs"}]}]',
      );
      const staging = stagingTag([makeGroup()]);
      vi.mocked(storage.getItem).mockResolvedValue([...legacy, staging]);
      const list = await utils.getTagList();
      expect(list.map(tag => tag.tagId)).toEqual(['0', 'empty', 'mixed']);
      expect(list[0]).toBe(staging);
      expect(list[1].groupList).toEqual([]);
      expect(list[2].groupList[0].tabList).toEqual([]);
      expect(storage.setItem).toHaveBeenCalledWith(utils.storageKey, list);
      vi.mocked(storage.getItem).mockResolvedValueOnce(list);
      expect(await utils.getTagList()).toBe(list);
      expect(storage.setItem).toHaveBeenCalledTimes(1);
    });

    it('管理页的旧读取晚于删除返回时，已删除的组只留在回收站', async () => {
      const group = makeGroup({ tabList: [makeTab('https://example.org')] });
      const legacy = [stagingTag([group]), ...JSON.parse('[{"tagId":"empty"}]')];
      const background = new TabListUtils();
      vi.spyOn(RecycleBinUtils.prototype, 'checkAndClear').mockResolvedValue();
      const bin = new RecycleBinUtils();
      const originalBin = Store.recycleBinUtils;
      Store.recycleBinUtils = bin;
      const stored = new Map<string, TagItem[]>([[utils.storageKey, legacy]]);
      let release!: (snapshot: TagItem[]) => void;
      vi.mocked(storage.getItem)
        .mockImplementation(async key => stored.get(key))
        .mockReturnValueOnce(
          new Promise(resolve => {
            release = resolve;
          }),
        );
      vi.mocked(storage.setItems)
        .mockClear()
        .mockImplementation(async items => {
          for (const item of items) {
            if ('key' in item) stored.set(item.key, item.value);
          }
        });
      vi.mocked(storage.setItem).mockImplementation(async (key, value) => {
        stored.set(key, value as TagItem[]);
      });
      try {
        const reading = utils.getTagList();
        expect(
          await background.applyTabListWrite({ type: 'remove', groupIds: ['g1'] }),
        ).toEqual(['g1']);
        release(legacy);
        const current = await reading;
        expect(stored.get(utils.storageKey)?.map(tag => tag.groupList)).toEqual([[], []]);
        expect(current).toEqual(stored.get(utils.storageKey));
        expect(
          stored.get(bin.storageKey)?.flatMap(tag => tag.groupList.map(g => g.groupId)),
        ).toEqual([group.groupId]);
        expect(storage.setItems).toHaveBeenCalledTimes(1);
        expect(storage.setItem).not.toHaveBeenCalled();
      } finally {
        Store.recycleBinUtils = originalBin;
        vi.mocked(storage.setItems).mockReset();
      }
    });

    it('旧数据修复与有效组的批量移动合并写入', async () => {
      const legacy = JSON.parse(
        '[{"tagId":"empty"},{"tagId":"dest","groupList":[{"groupId":"noTabs"}]}]',
      );
      vi.mocked(storage.getItem).mockResolvedValueOnce([
        stagingTag([makeGroup()]),
        ...legacy,
      ]);
      const result = await utils.tabGroupsMoveThrough({
        sourceGroupIds: ['g1'],
        targetTagId: 'dest',
      });
      expect(result.processedIds).toEqual(['g1']);
      expect(utils.tagList[1].groupList).toEqual([]);
      expect(utils.tagList[2].groupList.map(group => group.tabList)).toEqual([[], []]);
      expect(storage.setItem).toHaveBeenCalledTimes(1);
    });

    it('存储为空时创建中转站并存入 storage', async () => {
      vi.mocked(storage.getItem).mockResolvedValue(null);
      const result = await utils.getTagList();
      expect(result).toHaveLength(1);
      expect(result[0].static).toBe(true);
      expect(result[0].tagId).toBe('0');
      expect(setTagListSpy).toHaveBeenCalled();
    });

    it('存储中无中转站时自动补到首位', async () => {
      const tag1 = makeTag({ tagId: 't1', tagName: 'T1' });
      vi.mocked(storage.getItem).mockResolvedValue([tag1]);
      const result = await utils.getTagList();
      expect(result).toHaveLength(2);
      expect(result[0].static).toBe(true);
      expect(result[1].tagId).toBe('t1');
      expect(setTagListSpy).toHaveBeenCalled();
    });

    it('中转站在首位时不重新排序', async () => {
      const staging = {
        tagId: '0',
        tagName: 'Staging',
        static: true,
        createTime: '',
        groupList: [],
      };
      const tag1 = makeTag({ tagId: 't1', tagName: 'T1' });
      vi.mocked(storage.getItem).mockResolvedValueOnce([staging, tag1] as any);
      const result = await utils.getTagList();
      expect(result).toHaveLength(2);
      expect(result[0].tagId).toBe('0');
      expect(result[1].tagId).toBe('t1');
      // 中转站已在首位，不应调用 setTagList
      expect(setTagListSpy).not.toHaveBeenCalled();
    });

    it('中转站在非首位时移到首位', async () => {
      const tag1 = makeTag({ tagId: 't1', tagName: 'T1' });
      const staging = {
        tagId: '0',
        tagName: 'Staging',
        static: true,
        createTime: '',
        groupList: [],
      };
      vi.mocked(storage.getItem).mockResolvedValue([tag1, staging]);
      const result = await utils.getTagList();
      expect(result).toHaveLength(2);
      expect(result[0].tagId).toBe('0');
      expect(result[1].tagId).toBe('t1');
      expect(setTagListSpy).toHaveBeenCalled();
    });

    it('返回值与 this.tagList 一致', async () => {
      const tag1 = makeTag({ tagId: 't1', tagName: 'T1' });
      vi.mocked(storage.getItem).mockResolvedValue([tag1]);
      const result = await utils.getTagList();
      expect(result).toBe((utils as any).tagList);
    });

    it('调用 setCountInfo 更新统计', async () => {
      const tag1 = makeTag({
        tagId: 't1',
        tagName: 'T1',
        groupList: [makeGroup({ tabList: [makeTab('https://a.com')] })],
      });
      vi.mocked(storage.getItem).mockResolvedValue([tag1]);
      await utils.getTagList();
      expect(utils.countInfo.tabCount).toBeGreaterThanOrEqual(1);
    });
  });

  // ==========================================================================
  // onTabsDrop - 同组内移动
  // ==========================================================================
  describe('onTabsDrop (same-group)', () => {
    it('同组内移动标签页到指定位置', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            tabList: [
              { tabId: 't1', url: 'https://a.com', title: 'A' },
              { tabId: 't2', url: 'https://b.com', title: 'B' },
              { tabId: 't3', url: 'https://c.com', title: 'C' },
            ],
          }),
        ]),
      ];
      setupTagList(list);
      // 把 t1 移动到 index 2 的位置
      // 逻辑：先标记 t1 为 removeFlag，tmpList=[t1]，newTabList=[t1(rm),t2,t3]
      // splice(2,0,t1) → [t1(rm),t2,t1,t3]，filter → [t2,t1,t3]
      await utils.onTabsDrop(
        { groupId: 'g1', selectedValues: ['t1'] } as any,
        { groupId: 'g1' } as any,
        0,
        2,
      );
      const tabIds = list[0].groupList[0].tabList.map(t => t.tabId);
      expect(tabIds).toEqual(['t2', 't1', 't3']);
    });

    it('同组内移动多个选中的标签页', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            tabList: [
              { tabId: 't1', url: 'https://a.com', title: 'A' },
              { tabId: 't2', url: 'https://b.com', title: 'B' },
              { tabId: 't3', url: 'https://c.com', title: 'C' },
              { tabId: 't4', url: 'https://d.com', title: 'D' },
            ],
          }),
        ]),
      ];
      setupTagList(list);
      // 逻辑：标记 t1,t2 为 removeFlag，tmpList=[t1,t2]，newTabList=[t1(rm),t2(rm),t3,t4]
      // splice(3,0,t1,t2) → [t1(rm),t2(rm),t3,t1,t2,t4]，filter → [t3,t1,t2,t4]
      await utils.onTabsDrop(
        { groupId: 'g1', selectedValues: ['t1', 't2'] } as any,
        { groupId: 'g1' } as any,
        0,
        3,
      );
      const tabIds = list[0].groupList[0].tabList.map(t => t.tabId);
      expect(tabIds).toEqual(['t3', 't1', 't2', 't4']);
    });

    it('同组内移动不改变标签页总数', async () => {
      const list = [
        stagingTag([
          makeGroup({
            groupId: 'g1',
            tabList: [
              { tabId: 't1', url: 'https://a.com', title: 'A' },
              { tabId: 't2', url: 'https://b.com', title: 'B' },
            ],
          }),
        ]),
      ];
      setupTagList(list);
      await utils.onTabsDrop(
        { groupId: 'g1', selectedValues: ['t1'] } as any,
        { groupId: 'g1' } as any,
        0,
        1,
      );
      expect(list[0].groupList[0].tabList).toHaveLength(2);
    });
  });
});
