// 普通扩展页面和后台共用主列表写锁，覆盖从读取到提交的整个过程。
export const TAB_LIST_WRITE_LOCK = 'nicetab:tabList:write';

export async function withTabListWriteLock<T>(
  run: () => Promise<T>,
  onAcquireFailure?: () => Promise<T>,
): Promise<T> {
  let acquired = false;
  try {
    return await navigator.locks.request(TAB_LIST_WRITE_LOCK, () => {
      acquired = true;
      return run();
    });
  } catch (error) {
    if (acquired || !onAcquireFailure) throw error;
    return onAcquireFailure();
  }
}
