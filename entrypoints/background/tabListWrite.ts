import {
  incognitoUtils,
  initIncognitoTabListWriteListener,
} from '~/entrypoints/common/storage';
import { withTabListWriteLock } from '~/entrypoints/common/storage/locks';
import {
  TAB_LIST_WRITE_PORT,
  type TabListWriteRequest,
  type TabListWriteReply,
  isMergePreview,
} from '~/entrypoints/common/storage/tabListWrite';

function hasGroupIds(value: object): value is { groupIds: string[] } {
  return (
    'groupIds' in value &&
    Array.isArray(value.groupIds) &&
    value.groupIds.every(id => typeof id === 'string')
  );
}

function isTabListWriteRequest(value: unknown): value is TabListWriteRequest {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  switch (value.type) {
    case 'repair':
      return true;
    case 'remove':
      return hasGroupIds(value);
    case 'merge':
      return (
        hasGroupIds(value) &&
        (!('groupRefs' in value) ||
          (Array.isArray(value.groupRefs) &&
            value.groupRefs.every(
              ref =>
                ref &&
                typeof ref.tagId === 'string' &&
                typeof ref.groupId === 'string' &&
                (ref.groupIndex === undefined ||
                  (Number.isSafeInteger(ref.groupIndex) && ref.groupIndex >= 0)),
            ))) &&
        'targetTagId' in value &&
        typeof value.targetTagId === 'string' &&
        'targetGroupId' in value &&
        typeof value.targetGroupId === 'string' &&
        (!('preview' in value) || isMergePreview(value.preview))
      );
    default:
      return false;
  }
}

export function initTabListWrite(
  apply: (request: TabListWriteRequest) => Promise<string[]>,
) {
  let pending = Promise.resolve();
  function serialize<T>(run: () => Promise<T>) {
    const result = pending.then(async () =>
      globalThis.navigator?.locks ? await withTabListWriteLock(run) : run(),
    );
    pending = result.then(
      () => {},
      () => {},
    );
    return result;
  }

  const enqueue = (request: TabListWriteRequest) => serialize(() => apply(request));
  async function handle(request: unknown): Promise<TabListWriteReply> {
    try {
      if (!isTabListWriteRequest(request))
        return { error: 'Invalid tab list write request' };
      return { processedIds: await enqueue(request) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  browser.runtime.onConnect.addListener(port => {
    if (port.name !== TAB_LIST_WRITE_PORT) return;
    port.onMessage.addListener(async request => {
      const result = await handle(request);
      try {
        port.postMessage(result);
      } catch (error) {
        console.warn('Tab list write caller disconnected', error);
      }
    });
  });

  initIncognitoTabListWriteListener(async (id, request) => {
    const result = await handle(request);
    await incognitoUtils.setResult({
      id,
      processedIds: 'processedIds' in result ? result.processedIds : [],
      failed: 'error' in result,
      ...('error' in result ? { error: result.error } : {}),
      finishedAt: Date.now(),
    });
  });

  // 普通后台自身直接入队，避免向自己打开端口。
  return enqueue;
}
