import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TagItem } from '~/entrypoints/types';
import Store from '../instanceStore';
import { requestTabGroupRemoval } from '../batchRemoval';
import {
  requestTabListWrite,
  TAB_LIST_WRITE_PORT,
  type TabListWriteReply,
  type TabListWriteRequest,
} from '../tabListWrite';

const { connect } = vi.hoisted(() => ({ connect: vi.fn() }));
vi.mock('wxt/browser', () => ({
  browser: {
    extension: { inIncognitoContext: false },
    runtime: { connect, getURL: () => 'chrome-extension://nicetab/' },
  },
}));
vi.mock('../instanceStore', () => ({
  default: { tabListUtils: { getTagList: vi.fn() } },
}));

function port(reply?: TabListWriteReply) {
  let receive: (message: TabListWriteReply) => void;
  let disconnect: () => void;
  return {
    onMessage: {
      addListener: (listener: typeof receive) => {
        receive = listener;
      },
    },
    onDisconnect: {
      addListener: (listener: typeof disconnect) => {
        disconnect = listener;
      },
    },
    postMessage: vi.fn(() =>
      queueMicrotask(() => (reply ? receive(reply) : disconnect())),
    ),
    disconnect: vi.fn(),
  };
}

function stored(...ids: string[]): TagItem[] {
  return [
    {
      tagId: 'tag',
      tagName: 'Tag',
      createTime: '',
      groupList: ids.map(groupId => ({
        groupId,
        groupName: groupId,
        createTime: '',
        tabList: [],
      })),
    },
  ];
}

beforeEach(() => {
  vi.resetAllMocks();
  Store.tabListUtils.requestWrite = request =>
    requestTabListWrite(request, Store.tabListUtils);
  vi.stubGlobal('navigator', {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('回执丢失时读取已提交的状态，只将仍存在的组发给后台重试', async () => {
  const first = port();
  const retry = port({ processedIds: ['b'] });
  connect.mockReturnValueOnce(first).mockReturnValueOnce(retry);
  vi.mocked(Store.tabListUtils.getTagList)
    .mockResolvedValueOnce(stored('b'))
    .mockResolvedValueOnce(stored());

  await expect(requestTabGroupRemoval(['a', 'b'])).resolves.toEqual(['a', 'b']);
  expect(connect.mock.calls).toEqual([
    [{ name: TAB_LIST_WRITE_PORT }],
    [{ name: TAB_LIST_WRITE_PORT }],
  ]);
  expect(first.postMessage).toHaveBeenCalledWith({
    type: 'remove',
    groupIds: ['a', 'b'],
  });
  expect(retry.postMessage).toHaveBeenCalledWith({ type: 'remove', groupIds: ['b'] });
  expect(Store.tabListUtils.getTagList).toHaveBeenCalledTimes(2);
});

it('回执丢失但全部提交时直接返回，不发起重复删除', async () => {
  connect.mockReturnValue(port());
  vi.mocked(Store.tabListUtils.getTagList).mockResolvedValue(stored());

  await expect(requestTabGroupRemoval(['a', 'b'])).resolves.toEqual(['a', 'b']);
  expect(connect).toHaveBeenCalledTimes(1);
});

it('网页有 Web Locks 时仍通过后台 Port 提交，按回执刷新列表', async () => {
  const lock = vi.fn();
  vi.stubGlobal('navigator', { locks: { request: lock } });
  vi.stubGlobal('location', { href: 'https://example.test/' });
  const response = port({ processedIds: ['a'] });
  connect.mockReturnValue(response);
  const request: TabListWriteRequest = {
    type: 'merge',
    groupIds: ['a', 'b'],
    targetTagId: '0',
    targetGroupId: 'b',
  };
  await expect(Store.tabListUtils.requestWrite(request)).resolves.toEqual(['a']);
  expect(response.postMessage).toHaveBeenCalledWith(request);
  expect(Store.tabListUtils.getTagList).toHaveBeenCalledTimes(1);
  expect(lock).not.toHaveBeenCalled();
});
