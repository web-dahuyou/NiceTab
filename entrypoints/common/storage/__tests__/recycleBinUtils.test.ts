import { beforeEach, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import type { GroupItem, TagItem } from '~/entrypoints/types';
import { recycleUtils, tabListUtils } from '../index';

const deleted = { tabId: 'deleted', title: 'Deleted page', url: 'https://example.com/a' };
const kept = { tabId: 'kept', title: 'Kept page', url: 'https://example.com/b' };
const group: GroupItem = {
  groupId: 'original',
  groupName: 'Reading',
  createTime: '2025-01-01',
  tabList: [deleted, kept],
};
const source: TagItem = { tagId: 'A', tagName: 'A', createTime: '', groupList: [group] };
const destination: TagItem = { tagId: 'B', tagName: 'B', createTime: '', groupList: [] };

beforeEach(async () => {
  fakeBrowser.reset();
  await tabListUtils.setTagList([
    tabListUtils.createStagingAreaTag(),
    source,
    destination,
  ]);
  await recycleUtils.setTagList([]);
});

it.each([false, true])(
  '原组已移动时，还原到原分类并仅更换新组 ID（原分类已删除：%s）',
  async removeCategory => {
    await tabListUtils.removeTabs(group.groupId, [deleted]);
    await tabListUtils.tabGroupMoveThrough({
      sourceGroupId: group.groupId,
      targetTagId: destination.tagId,
    });
    if (removeCategory) await tabListUtils.removeTag(source.tagId);

    const [entry] = await recycleUtils.getTagList();
    const [record] = entry.groupList;
    if (removeCategory) await recycleUtils.recoverTag(entry);
    else await recycleUtils.recoverTabGroups(entry, [record]);

    const tags = await tabListUtils.getTagList();
    const restored = tags.find(tag => tag.tagId === source.tagId)!.groupList;
    expect(restored).toEqual([
      { ...record, groupId: expect.any(String), tabList: [deleted] },
    ]);
    expect(restored[0].groupId).not.toBe(group.groupId);
    expect(record.groupId).toBe(group.groupId);
    expect(tags.find(tag => tag.tagId === destination.tagId)?.groupList).toEqual([
      { ...group, tabList: [kept] },
    ]);
    expect(await recycleUtils.getTagList()).toEqual([]);
  },
);

it('原组仍在原分类时，按原 ID 合回被删页', async () => {
  await tabListUtils.removeTabs(group.groupId, [deleted]);
  const [entry] = await recycleUtils.getTagList();
  await recycleUtils.recoverTabGroups(entry, entry.groupList);

  const tags = await tabListUtils.getTagList();
  expect(tags.find(tag => tag.tagId === source.tagId)).toEqual(source);
  expect(await recycleUtils.getTagList()).toEqual([]);
});

it('整组已删除且原 ID 空闲时，还原保留原 ID', async () => {
  await tabListUtils.applyTabListWrite({ type: 'remove', groupIds: [group.groupId] });
  const [entry] = await recycleUtils.getTagList();
  await recycleUtils.recoverTag(entry);

  const tags = await tabListUtils.getTagList();
  expect(tags.find(tag => tag.tagId === source.tagId)?.groupList).toEqual([
    { ...group, isStarred: false, isLocked: false },
  ]);
  expect(await recycleUtils.getTagList()).toEqual([]);
});

it('全部还原时，不同分类中的同 ID 记录各自还原，最终组 ID 唯一', async () => {
  await tabListUtils.setTagList([tabListUtils.createStagingAreaTag()]);
  await recycleUtils.setTagList([
    { ...source, groupList: [{ ...group, tabList: [deleted] }] },
    { ...destination, groupList: [{ ...group, tabList: [kept] }] },
  ]);
  await recycleUtils.recoverAll();

  const tags = await tabListUtils.getTagList();
  const a = tags.find(tag => tag.tagId === source.tagId)!.groupList;
  const b = tags.find(tag => tag.tagId === destination.tagId)!.groupList;
  expect(a).toEqual([{ ...group, groupId: expect.any(String), tabList: [deleted] }]);
  expect(b).toEqual([{ ...group, groupId: expect.any(String), tabList: [kept] }]);
  expect(a[0].groupId).not.toBe(b[0].groupId);
  expect([a[0].groupId, b[0].groupId]).toContain(group.groupId);
  expect(await recycleUtils.getTagList()).toEqual([]);
});
