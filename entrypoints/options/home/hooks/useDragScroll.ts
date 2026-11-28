import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const DRAG_SCROLL_EDGE = 48;
const DRAG_SCROLL_MAX_STEP = 24;

interface DragScrollTree {
  dragNodeProps: object | null;
  onNodeDragEnd: (event: MouseEvent, nodeProps: object) => void;
}

export default function useDragScroll(
  listRef: RefObject<HTMLDivElement>,
  treeRef: RefObject<DragScrollTree>,
) {
  const dragScrollCleanupRef = useRef<(() => void) | null>(null);

  const stopDragScroll = useCallback(() => {
    dragScrollCleanupRef.current?.();
    dragScrollCleanupRef.current = null;
  }, []);

  useEffect(() => {
    const wrapper = listRef.current;
    const skipVirtualListDrag = (event: MouseEvent & { _virtualHandled?: boolean }) => {
      if (
        event.target instanceof Element &&
        event.target.closest('.nicetab-tree-treenode[draggable="true"]')
      ) {
        // 节点拖拽由目录树处理。rc-tree 截断 dragend，虚拟列表无法清除按压状态。
        event._virtualHandled = true;
      }
    };

    wrapper?.addEventListener('mousedown', skipVirtualListDrag, true);
    return () => {
      wrapper?.removeEventListener('mousedown', skipVirtualListDrag, true);
      stopDragScroll();
    };
  }, [listRef, stopDragScroll]);

  const startDragScroll = useCallback(
    (source: HTMLDivElement) => {
      stopDragScroll();
      const wrapper = listRef.current;
      const viewport = wrapper?.querySelector<HTMLDivElement>(
        '.nicetab-tree-list-holder',
      );
      if (!wrapper || !viewport) return;

      let frame = 0;
      let step = 0;
      let dropCleanupTimer: number | undefined;
      const stopScrolling = () => {
        cancelAnimationFrame(frame);
        frame = 0;
      };
      const scroll = () => {
        const previous = viewport.scrollTop;
        viewport.scrollTop += step;
        frame = viewport.scrollTop === previous ? 0 : requestAnimationFrame(scroll);
      };
      const updateScroll = ({ clientY }: DragEvent) => {
        if (dropCleanupTimer !== undefined) return;
        const { top, bottom, height } = viewport.getBoundingClientRect();
        const distanceFromTop = clientY - top;
        const distanceFromBottom = bottom - clientY;
        const distance = Math.min(distanceFromTop, distanceFromBottom);
        const edge = Math.min(DRAG_SCROLL_EDGE, height / 3);
        if (distance < 0 || distance >= edge) {
          stopScrolling();
          return;
        }
        const direction = distanceFromTop < distanceFromBottom ? -1 : 1;
        step = direction * Math.ceil(DRAG_SCROLL_MAX_STEP * (1 - distance / edge));
        if (!frame) frame = requestAnimationFrame(scroll);
      };
      const handleDragLeave = ({ relatedTarget }: DragEvent) => {
        if (!(relatedTarget instanceof Node) || !wrapper.contains(relatedTarget)) {
          stopScrolling();
        }
      };
      const finishDrag = (event: MouseEvent) => {
        stopDragScroll();
        const tree = treeRef.current;
        // 源节点被卸载或浏览器未派发 dragend 时，补上 rc-tree 的落点清理。
        if (tree?.dragNodeProps && (!source.isConnected || event.type !== 'dragend')) {
          tree.onNodeDragEnd(event, tree.dragNodeProps);
        }
      };
      const handlePointerMove = (event: PointerEvent) => {
        if (event.buttons === 0) finishDrag(event);
      };
      const handleDrop = (event: DragEvent) => {
        stopScrolling();
        // 先让目录树处理 drop，再清理仍在进行的拖拽状态。
        dropCleanupTimer = window.setTimeout(() => finishDrag(event), 0);
      };

      const listeners = new AbortController();
      const options = { capture: true, signal: listeners.signal };
      // rc-tree 会阻止节点拖拽事件冒泡，滚动监听放在捕获阶段。
      wrapper.addEventListener('dragenter', updateScroll, options);
      wrapper.addEventListener('dragover', updateScroll, options);
      wrapper.addEventListener('dragleave', handleDragLeave, options);
      source.addEventListener('dragend', finishDrag, options);
      window.addEventListener('pointermove', handlePointerMove, options);
      window.addEventListener('drop', handleDrop, { ...options, once: true });
      dragScrollCleanupRef.current = () => {
        listeners.abort();
        window.clearTimeout(dropCleanupTimer);
        stopScrolling();
      };
    },
    [listRef, stopDragScroll, treeRef],
  );

  return startDragScroll;
}
