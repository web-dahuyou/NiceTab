// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ConfigProvider, Tree } from 'antd';
import { useRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import useDragScroll from '../useDragScroll';

const groups = Array.from({ length: 20 }, (_, index) => ({
  key: index,
  title: `Group ${index}`,
}));

function DirectoryTree({ onDragEnd }: { onDragEnd: () => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef(null);
  const startDragScroll = useDragScroll(listRef, treeRef);

  return (
    <ConfigProvider prefixCls="nicetab">
      <div ref={listRef}>
        <Tree
          draggable
          height={120}
          treeData={groups}
          onDragStart={({ event }) => startDragScroll(event.currentTarget)}
          onDragEnd={onDragEnd}
        />
      </div>
    </ConfigProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('拖拽结束后，在虚拟列表外移动鼠标不会滚动目录树', () => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  const onDragEnd = vi.fn();
  render(<DirectoryTree onDragEnd={onDragEnd} />);
  const group = screen.getByText('Group 1');
  const viewport = group.closest<HTMLElement>('.nicetab-tree-list-holder');
  if (!viewport) throw new Error('未渲染目录树滚动容器');
  vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 100, 200, 120),
  );
  viewport.scrollTop = 40;

  fireEvent.mouseDown(group, { button: 0, buttons: 1 });
  fireEvent.dragStart(group, { dataTransfer: new DataTransfer() });
  fireEvent.dragEnd(group);
  expect(onDragEnd).toHaveBeenCalledOnce();

  fireEvent.mouseMove(document.body, { clientY: 60, buttons: 0 });
  act(() => vi.advanceTimersByTime(64));
  expect(viewport.scrollTop).toBe(40);

  fireEvent.mouseMove(document.body, { clientY: 260, buttons: 0 });
  act(() => vi.advanceTimersByTime(64));
  expect(viewport.scrollTop).toBe(40);
});
