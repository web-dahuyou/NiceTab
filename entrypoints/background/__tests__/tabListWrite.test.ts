import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TAB_LIST_WRITE_PORT,
  type TabListWriteRequest,
} from '~/entrypoints/common/storage/tabListWrite';
import { initTabListWrite } from '../tabListWrite';

const { onConnect, initIncognitoTabListWriteListener, setResult } = vi.hoisted(() => ({
  onConnect: vi.fn(),
  initIncognitoTabListWriteListener: vi.fn(),
  setResult: vi.fn(),
}));
vi.mock('wxt/browser', () => ({
  browser: {
    runtime: { onConnect: { addListener: onConnect } },
  },
}));
vi.mock('~/entrypoints/common/storage', () => ({
  incognitoUtils: { setResult },
  initIncognitoTabListWriteListener,
}));

function regularRequest(request: unknown) {
  const addListener = vi.fn();
  const postMessage = vi.fn();
  onConnect.mock.calls[0][0]({
    name: TAB_LIST_WRITE_PORT,
    onMessage: { addListener },
    postMessage,
  });
  return addListener.mock.calls[0][0](request).then(() => postMessage.mock.calls[0][0]);
}

function privateRequest(id: string, request: TabListWriteRequest) {
  return initIncognitoTabListWriteListener.mock.calls[0][0](id, request);
}

function remove(...groupIds: string[]): TabListWriteRequest {
  return { type: 'remove', groupIds };
}

describe('后台标签列表写入队列', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    { type: 'repair' },
    { type: 'remove', groupIds: ['a'] },
    { type: 'merge', groupIds: ['a', 'b'], targetTagId: 'tag', targetGroupId: 'b' },
  ] satisfies TabListWriteRequest[])('接收仅包含 $type 所需字段的请求', async request => {
    const apply = vi.fn().mockResolvedValue([]);
    initTabListWrite(apply);
    expect(await regularRequest(request)).toEqual({ processedIds: [] });
    expect(apply.mock.calls).toEqual([[request]]);
  });

  it('拒绝参数不完整、字段类型错误或类型未知的请求，后续合法请求仍能执行', async () => {
    const apply = vi.fn().mockResolvedValue(['a']);
    initTabListWrite(apply);
    const mergeTarget = { type: 'merge', targetTagId: 'tag', targetGroupId: 'b' };
    for (const invalid of [
      { type: 'remove' },
      { type: 'remove', groupIds: 'a' },
      { type: 'remove', groupIds: [1] },
      mergeTarget,
      { ...mergeTarget, groupIds: ['a', 1] },
      { type: 'merge', groupIds: ['a', 'b'], targetGroupId: 'b' },
      { type: 'merge', groupIds: ['a', 'b'], targetTagId: 'tag' },
      { ...mergeTarget, groupIds: ['a', 'b'], targetTagId: 1 },
      { ...mergeTarget, groupIds: ['a', 'b'], targetGroupId: 1 },
      { type: 'clear', groupIds: ['a'] },
    ]) {
      expect(await regularRequest(invalid)).toEqual({
        error: 'Invalid tab list write request',
      });
    }
    expect(apply).not.toHaveBeenCalled();
    expect(await regularRequest(remove('a'))).toEqual({ processedIds: ['a'] });
  });

  it.each(['regular', 'incognito'])(
    '在 %s 请求中按合并参数处理并回传结果',
    async mode => {
      const apply = vi.fn().mockResolvedValue(['a']);
      initTabListWrite(apply);
      const request: TabListWriteRequest = {
        type: 'merge',
        groupIds: ['a', 'b'],
        targetGroupId: 'b',
        targetTagId: '0',
        groupRefs: [
          { tagId: '0', groupId: 'a', groupIndex: 0 },
          { tagId: '0', groupId: 'b' },
        ],
      };
      if (mode === 'regular') {
        await expect(regularRequest(request)).resolves.toEqual({ processedIds: ['a'] });
      } else {
        await privateRequest('merge-1', request);
        expect(setResult).toHaveBeenCalledWith(
          expect.objectContaining({ id: 'merge-1', processedIds: ['a'], failed: false }),
        );
      }
      expect(apply.mock.calls).toEqual([[request]]);
    },
  );

  it.each(['regular', 'incognito'])('第一批提交后才开始读取 %s 的请求', async mode => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    const stored = new Set(['A', 'B']);
    const apply = vi.fn(async (request: TabListWriteRequest) => {
      const ids = request.type === 'remove' ? request.groupIds : [];
      const removed = ids.filter(id => stored.has(id));
      if (ids.length === 1) await gate;
      removed.forEach(id => stored.delete(id));
      return removed;
    });
    initTabListWrite(apply);
    const first = regularRequest(remove('A'));
    const second =
      mode === 'regular'
        ? regularRequest(remove('A', 'B'))
        : privateRequest('second', remove('A', 'B'));
    await Promise.resolve();
    expect(apply.mock.calls).toEqual([[remove('A')]]);
    release();
    expect(await first).toEqual({ processedIds: ['A'] });
    const reply = await second;
    if (mode === 'regular') expect(reply).toEqual({ processedIds: ['B'] });
    else
      expect(setResult).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'second', processedIds: ['B'], failed: false }),
      );
    expect(stored.size).toBe(0);
  });

  it('后台修复等到无痕窗口的删除提交后再读取', async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    const apply = vi.fn(async (request: TabListWriteRequest) => {
      const ids = request.type === 'remove' ? request.groupIds : [];
      if (ids.length) await gate;
      return ids;
    });
    const enqueue = initTabListWrite(apply);
    const deletion = privateRequest('delete', remove('A'));
    const repairing = enqueue({ type: 'repair' });
    await Promise.resolve();
    expect(apply.mock.calls).toEqual([[remove('A')]]);
    release();
    await Promise.all([deletion, repairing]);
    expect(apply.mock.calls).toEqual([[remove('A')], [{ type: 'repair' }]]);
  });

  it('写入失败后，下一个请求和重试都能执行', async () => {
    const apply = vi
      .fn(async (request: TabListWriteRequest) =>
        request.type === 'remove' ? request.groupIds : [],
      )
      .mockRejectedValueOnce(new Error('write failed'));
    initTabListWrite(apply);
    const first = privateRequest('failure', remove('A'));
    const second = regularRequest(remove('B'));
    await first;
    expect(setResult).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'failure', processedIds: [], failed: true }),
    );
    expect(await second).toEqual({ processedIds: ['B'] });
    expect(await regularRequest(remove('A'))).toEqual({ processedIds: ['A'] });
  });
});
