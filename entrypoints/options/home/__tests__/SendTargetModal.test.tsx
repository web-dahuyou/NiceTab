// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { afterEach, expect, it, vi } from 'vitest';

import commonMessages from '~/entrypoints/common/locale/modules/common/enUS';
import homeMessages from '~/entrypoints/common/locale/modules/home/enUS';
import { tabListUtils } from '~/entrypoints/common/storage';

import SendTargetModal from '../SendTargetModal';

vi.mock('~/entrypoints/common/storage', () => ({
  settingsUtils: { getSettings: async () => ({ language: 'en-US' }) },
  stateUtils: { getState: async () => ({}), setStateByModule: vi.fn() },
  tabListUtils: { getTagList: vi.fn() },
}));

afterEach(cleanup);

it('发送到目录分别显示分类和标签组的锁，仍可选择锁定的目标', async () => {
  const createTime = '2024-01-01';
  vi.mocked(tabListUtils.getTagList).mockResolvedValue([
    { tagId: '0', tagName: 'Staging Area', createTime, static: true, groupList: [] },
    {
      tagId: 'category',
      tagName: 'Category',
      isLocked: true,
      createTime,
      groupList: [
        { groupId: 'open', groupName: 'Open group', createTime, tabList: [] },
        {
          groupId: 'locked',
          groupName: 'Locked group',
          isLocked: true,
          createTime,
          tabList: [],
        },
      ],
    },
  ]);
  const onOk = vi.fn();
  render(
    <IntlProvider locale="en-US" messages={{ ...commonMessages, ...homeMessages }}>
      <SendTargetModal visible onOk={onOk} />
    </IntlProvider>,
  );
  const category = await screen.findByText('Category');
  expect(category.parentElement?.querySelector('svg')?.getAttribute('data-icon')).toBe(
    'lock',
  );
  fireEvent.click(category);
  const lockedGroup = await screen.findByText('Locked group');
  expect(lockedGroup.parentElement?.querySelector('svg')?.getAttribute('data-icon')).toBe(
    'lock',
  );
  expect(
    screen
      .getByText('Open group')
      .parentElement?.querySelector('svg')
      ?.getAttribute('data-icon'),
  ).toBe('product');
  fireEvent.click(lockedGroup);
  fireEvent.click(screen.getByRole('button', { name: 'OK' }));
  expect(onOk).toHaveBeenCalledWith({ targetTagId: 'category', targetGroupId: 'locked' });
});
