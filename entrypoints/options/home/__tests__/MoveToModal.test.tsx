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
import { useContext, type ReactNode } from 'react';
import { IntlProvider } from 'react-intl';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { GlobalContext } from '~/entrypoints/common/hooks/global';
import commonMessages from '~/entrypoints/common/locale/modules/common/enUS';
import homeMessages from '~/entrypoints/common/locale/modules/home/enUS';
import { settingsUtils, tabListUtils } from '~/entrypoints/common/storage';
import type { TagItem } from '~/entrypoints/types';

import MoveToModal from '../MoveToModal';

vi.mock('~/entrypoints/common/storage', () => ({
  settingsUtils: { getSettings: vi.fn() },
  tabListUtils: {
    getTagList: vi.fn(),
    createTabGroup: vi.fn(),
    tagList: [],
    tabMoveThrough: vi.fn(),
  },
}));

const createTime = '2024-01-01';
const tab = { tabId: 'tab', title: 'Saved tab', url: 'https://saved.test' };
const empty = { tagId: 'empty', tagName: 'Empty category', groupList: [], createTime };
const target = {
  tagId: 'target',
  tagName: 'Target category',
  groupList: [
    { groupId: 'available', groupName: 'Available group', tabList: [], createTime },
  ],
  createTime,
};
let snapshot: TagItem[];

function TestProviders({ children }: { children: ReactNode }) {
  const global = useContext(GlobalContext);
  const [messageApi, holder] = message.useMessage();
  return (
    <ConfigProvider prefixCls="nicetab" theme={{ token: { motion: false } }}>
      <IntlProvider locale="en-US" messages={{ ...commonMessages, ...homeMessages }}>
        <GlobalContext.Provider value={{ ...global, $message: messageApi }}>
          {holder}
          {children}
        </GlobalContext.Provider>
      </IntlProvider>
    </ConfigProvider>
  );
}

async function findDialog(title: string) {
  const heading = await screen.findByText(title, { selector: '.nicetab-modal-title' });
  const dialog = heading.closest<HTMLElement>('[role=dialog]');
  if (!dialog) throw new Error(`Expected the ${title} dialog to be open`);
  return within(dialog);
}

async function renderMove() {
  const onOk = vi.fn();
  const onDestinationCreated = vi.fn();
  render(
    <MoveToModal
      visible
      moveData={{ sourceTagId: 'source-category', groupId: 'source', tabs: [tab] }}
      onOk={onOk}
      onDestinationCreated={onDestinationCreated}
    />,
    { wrapper: TestProviders },
  );
  return { move: await findDialog('Move To'), onOk, onDestinationCreated };
}

async function submitGroupName() {
  const form = await findDialog('Create Tab Group');
  fireEvent.change(form.getByRole('textbox'), { target: { value: 'New group' } });
  fireEvent.click(form.getByRole('button', { name: 'OK' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  snapshot = structuredClone([empty, target]);
  vi.mocked(settingsUtils.getSettings).mockResolvedValue({ language: 'en-US' });
  vi.mocked(tabListUtils.getTagList).mockImplementation(async () =>
    structuredClone(snapshot),
  );
  vi.mocked(tabListUtils.tabMoveThrough).mockResolvedValue(true);
  vi.mocked(tabListUtils.createTabGroup).mockImplementation(async (tagId, data) => {
    const category = snapshot.find(tag => tag.tagId === tagId)!;
    const tabGroup = {
      groupId: 'new-group',
      groupName: data?.groupName || '',
      tabList: [],
      createTime,
    };
    category.groupList.push(tabGroup);
    tabListUtils.tagList = structuredClone(snapshot);
    return { tagId, tabGroup };
  });
});

afterEach(cleanup);

it('组内移动可在锁定的空分类建组，创建后以新组为目标', async () => {
  snapshot[0].isLocked = true;
  const { move, onOk } = await renderMove();
  fireEvent.click(await move.findByText('Empty category'));
  const confirm = move.getByRole<HTMLButtonElement>('button', { name: 'OK' });
  expect(confirm.disabled).toBe(true);
  fireEvent.click(move.getByRole('button', { name: /Create Tab Group/ }));
  await submitGroupName();
  await move.findByText('New group');
  fireEvent.click(confirm);

  await waitFor(() =>
    expect(onOk).toHaveBeenCalledWith({
      targetTagId: 'empty',
      targetGroupId: 'new-group',
    }),
  );
  expect(tabListUtils.tabMoveThrough).toHaveBeenCalledWith({
    sourceTagId: 'source-category',
    sourceGroupId: 'source',
    targetTagId: 'empty',
    targetGroupId: 'new-group',
    tabs: [tab],
    isCopy: false,
    autoMerge: false,
  });
});

it('组内移动确认时目标组已删除，提示失败并允许重新选组', async () => {
  vi.mocked(tabListUtils.tabMoveThrough).mockResolvedValueOnce(false);
  const { move, onOk } = await renderMove();
  fireEvent.click(await move.findByText('Target category'));
  fireEvent.click(move.getByText('Available group'));
  const confirm = move.getByRole<HTMLButtonElement>('button', { name: 'OK' });
  expect(confirm.disabled).toBe(false);

  snapshot[1].groupList = [
    { groupId: 'replacement', groupName: 'Replacement group', tabList: [], createTime },
  ];
  fireEvent.click(confirm);
  await screen.findByText(commonMessages['common.operationFailed']);
  expect(onOk).not.toHaveBeenCalled();
  expect(move.queryByText('Available group')).toBeNull();
  expect(confirm.disabled).toBe(true);

  fireEvent.click(move.getByText('Replacement group'));
  fireEvent.click(confirm);
  await waitFor(() =>
    expect(onOk).toHaveBeenCalledWith({
      targetTagId: 'target',
      targetGroupId: 'replacement',
    }),
  );
});

it('创建目标组时分类已删除，刷新选项并提示失败', async () => {
  const { move, onDestinationCreated } = await renderMove();
  fireEvent.click(await move.findByText('Empty category'));
  const createGroup = move.getByRole<HTMLButtonElement>('button', {
    name: /Create Tab Group/,
  });
  fireEvent.click(createGroup);
  snapshot.shift();

  await submitGroupName();

  await screen.findByText(commonMessages['common.operationFailed']);
  expect(tabListUtils.createTabGroup).not.toHaveBeenCalled();
  expect(move.queryByText('New group')).toBeNull();
  expect(createGroup.disabled).toBe(true);
  expect(onDestinationCreated).not.toHaveBeenCalled();
});
