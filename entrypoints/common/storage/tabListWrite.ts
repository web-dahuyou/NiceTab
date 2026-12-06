import type { TagItem } from '~/entrypoints/types';

import {
  INCOGNITO_TAB_LIST_WRITE_PREFIX,
  type IncognitoOpenResult,
} from './incognitoUtils';
import Store from './instanceStore';
import { withTabListWriteLock } from './locks';
import type TabListUtils from './tabListUtils';

export const TAB_LIST_WRITE_PORT = 'tabListWrite';

export interface SavedGroupRef {
  groupIndex?: number;
  tagId: string;
  groupId: string;
}

export interface MergeTabGroupsParams {
  groupRefs?: SavedGroupRef[];
  groupIds: string[];
  targetTagId: string;
  targetGroupId: string;
  preview?: { key: string; targetIndex: number; skippedIndices: number[] };
}

export type TabListWriteRequest =
  | { type: 'repair' }
  | { type: 'remove'; groupIds: string[] }
  | ({ type: 'merge' } & MergeTabGroupsParams);

export type TabListWriteReply = { processedIds: string[] } | { error: string };

export function getMergeGroups(
  tags: TagItem[],
  groupIds: string[],
  groupRefs?: SavedGroupRef[],
) {
  const selected = new Set(groupIds);
  const refKey = (tagId: string, groupId: string, index?: number) =>
    JSON.stringify([tagId, groupId, index]);
  const scoped =
    groupRefs &&
    new Set(groupRefs.map(ref => refKey(ref.tagId, ref.groupId, ref.groupIndex)));
  return tags.flatMap(tag =>
    tag.groupList.flatMap((group, index) => {
      if (!selected.has(group.groupId)) return [];
      const indexed = scoped?.has(refKey(tag.tagId, group.groupId, index)) ?? false;
      if (scoped && !indexed && !scoped.has(refKey(tag.tagId, group.groupId))) return [];
      return [{ tag, group, indexed }];
    }),
  );
}

// 目标位置只在同一份候选列表中有效。旧数据的分类、组 ID、名称和创建时间都可能相同。
export function getMergePreviewKey(groups: ReturnType<typeof getMergeGroups>) {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  const keys = groups.map(({ tag, group }) => {
    const key = JSON.stringify([
      tag.tagId,
      tag.tagName,
      group.groupId,
      group.groupName,
      group.createTime,
      !!group.isStarred,
    ]);
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
    return key;
  });
  return JSON.stringify(
    keys.map((key, i) =>
      groups[i].indexed || repeated.has(key)
        ? [
            key,
            !!groups[i].tag.isLocked,
            !!groups[i].group.isLocked,
            groups[i].group.tabList.map(tab => [
              tab.tabId,
              tab.title,
              tab.url,
              tab.favIconUrl,
            ]),
          ]
        : key,
    ),
  );
}

type Check = (arg: unknown) => boolean;
const record = (arg: unknown): arg is Record<string, unknown> =>
  !!arg && typeof arg === 'object' && !Array.isArray(arg);
const key: Check = arg => typeof arg === 'string' || typeof arg === 'number';
const index: Check = arg => Number.isSafeInteger(arg) && Number(arg) >= 0;
export function isMergePreview(
  value: unknown,
): value is NonNullable<MergeTabGroupsParams['preview']> {
  return (
    record(value) &&
    typeof value.key === 'string' &&
    index(value.targetIndex) &&
    Array.isArray(value.skippedIndices) &&
    value.skippedIndices.every(index)
  );
}
function requestFromBackground(request: TabListWriteRequest) {
  const port = browser.runtime.connect({ name: TAB_LIST_WRITE_PORT });
  return new Promise<string[]>((resolve, reject) => {
    port.onDisconnect.addListener(() => {
      reject(
        new Error(
          browser.runtime.lastError?.message || 'Tab list write port disconnected',
        ),
      );
    });
    port.onMessage.addListener(message => {
      const reply = message as TabListWriteReply;
      if ('error' in reply) reject(new Error(reply.error));
      else resolve(reply.processedIds);
      port.disconnect();
    });
    port.postMessage(request);
  });
}

function newIncognitoRequestId() {
  return crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
}

function submitIncognitoRequest(request: TabListWriteRequest, id: string) {
  return browser.storage.local.set({
    [INCOGNITO_TAB_LIST_WRITE_PREFIX + id]: { request, createdAt: Date.now() },
  });
}

async function requestFromIncognito(request: TabListWriteRequest) {
  const id = newIncognitoRequestId();
  // 先监听再发请求。后台写入回执后即可清理，页面无需轮询。
  let stop: () => void;
  let timer: ReturnType<typeof setTimeout>;
  const reply = new Promise<IncognitoOpenResult>((resolve, reject) => {
    stop = storage.watch<IncognitoOpenResult>(
      Store.incognitoUtils.getResultStorageKey(id),
      value => {
        if (value?.id === id) resolve(value);
      },
    );
    timer = setTimeout(
      () => reject(new Error('Incognito tab list write timed out')),
      60000,
    );
  });
  try {
    const [, result] = await Promise.all([submitIncognitoRequest(request, id), reply]);
    if (result.failed) throw new Error(result.error || 'Incognito tab list write failed');
    return result.processedIds;
  } finally {
    stop!();
    clearTimeout(timer!);
  }
}

export function requestTabListWrite(request: TabListWriteRequest, list: TabListUtils) {
  const incognito = browser.extension.inIncognitoContext;
  const remote = async () => {
    const ids = await (incognito
      ? requestFromIncognito(request)
      : requestFromBackground(request));
    // 旧列表修复由调用方重新读取，其他写入先刷新发起页缓存。
    if (request.type !== 'repair') {
      try {
        await list.getTagList();
      } catch (error) {
        console.warn('Unable to refresh tab list after write', error);
      }
    }
    return ids;
  };

  if (
    incognito ||
    !globalThis.navigator?.locks ||
    !globalThis.location?.href.startsWith(browser.runtime.getURL('/'))
  )
    return remote();
  return withTabListWriteLock(() => list.applyTabListWrite(request), remote);
}
