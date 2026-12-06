import Store from './instanceStore';

export async function requestTabGroupRemoval(groupIds: string[]) {
  let remaining = groupIds;
  const removedIds: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      removedIds.push(
        ...(await Store.tabListUtils.requestWrite({
          type: 'remove',
          groupIds: remaining,
        })),
      );
      break;
    } catch (error) {
      // 回执可能在提交之后丢失。只重试仍存在的组，写入时会再次检查锁定状态。
      const tags = await Store.tabListUtils.getTagList();
      const present = new Set(
        tags.flatMap(tag => tag.groupList.map(group => group.groupId)),
      );
      removedIds.push(...remaining.filter(id => !present.has(id)));
      remaining = remaining.filter(id => present.has(id));
      if (!remaining.length) break;
      if (attempt === 1) throw error;
      console.warn('Retrying batch tab group removal', error);
    }
  }
  return removedIds;
}
