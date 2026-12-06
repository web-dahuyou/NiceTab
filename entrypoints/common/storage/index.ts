import type { Storage } from 'wxt/browser';

import type { SettingsProps, TagItem, ScheduledSnapshot } from '~/entrypoints/types';

import Store from './instanceStore';
import SettingsUtils from './settingsUtils';
import ThemeUtils from './themeUtils';
import TabListUtils from './tabListUtils';
import RecycleBinUtils from './recycleBinUtils';
import SyncUtils from './syncUtils';
import SyncWebDAVUtils from './syncWebDAVUtils';
import StateUtils from './stateUtils';
import NewTabUtils from './newTabUtils';
import SnapshotUtils from './snapshotUtils';
import IncognitoUtils, { INCOGNITO_TAB_LIST_WRITE_PREFIX } from './incognitoUtils';

Store.settingsUtils = new SettingsUtils();
Store.themeUtils = new ThemeUtils();
Store.tabListUtils = new TabListUtils();
Store.recycleBinUtils = new RecycleBinUtils();
Store.syncUtils = new SyncUtils();
Store.syncWebDAVUtils = new SyncWebDAVUtils();
Store.stateUtils = new StateUtils();
Store.newTabUtils = new NewTabUtils();
Store.snapshotUtils = new SnapshotUtils();
Store.incognitoUtils = new IncognitoUtils();

export const settingsUtils = Store.settingsUtils;
export const themeUtils = Store.themeUtils;
export const tabListUtils = Store.tabListUtils;
export const recycleUtils = Store.recycleBinUtils;
export const syncUtils = Store.syncUtils;
export const syncWebDAVUtils = Store.syncWebDAVUtils;
export const stateUtils = Store.stateUtils;
export const newTabUtils = Store.newTabUtils;
export const snapshotUtils = Store.snapshotUtils;
export const incognitoUtils = Store.incognitoUtils;

// 监听settings storage变化
export function initSettingsStorageListener(
  callback: (settings: SettingsProps, oldSettings: SettingsProps) => void,
) {
  return storage.watch<SettingsProps>(
    settingsUtils.storageKey,
    (settings, oldSettings) => {
      callback(
        settings || settingsUtils.initialSettings,
        oldSettings || settingsUtils.initialSettings,
      );
    },
  );
}

// 监听tabList storage变化
export function initTabListStorageListener(callback: (tabList: TagItem[]) => void) {
  return storage.watch<TagItem[]>(tabListUtils.storageKey, tabList => {
    callback(tabList || []);
  });
}

// 隐私窗口的写入请求使用独立键，由普通后台处理。
export function initIncognitoTabListWriteListener(
  callback: (id: string, request: unknown) => Promise<void>,
) {
  const onChanged = async (changes: Record<string, Storage.StorageChange>) => {
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (!key.startsWith(INCOGNITO_TAB_LIST_WRITE_PREFIX)) continue;
      if (!newValue || typeof newValue !== 'object' || !('request' in newValue)) continue;
      const id = key.slice(INCOGNITO_TAB_LIST_WRITE_PREFIX.length);
      try {
        await callback(id, newValue.request);
      } finally {
        await browser.storage.local.remove(key);
        await incognitoUtils.removeResult(id);
      }
    }
  };
  browser.storage.local.onChanged.addListener(onChanged);
  return () => browser.storage.local.onChanged.removeListener(onChanged);
}

// 监听回收站 storage变化
export function initRecycleStorageListener(callback: (tabList: TagItem[]) => void) {
  return storage.watch<TagItem[]>(recycleUtils.storageKey, tabList => {
    callback(tabList || []);
  });
}

// 监听gists sync storage变化
export function initSyncGistsStorageListener(callback: () => void) {
  const configUnwatch = storage.watch(syncUtils.storageConfigKey, () => {
    callback();
  });
  const resultUnwatch = storage.watch(syncUtils.storageResultKey, () => {
    callback();
  });
  const statusUnwatch = storage.watch(syncUtils.storageStatusKey, () => {
    callback();
  });

  return () => {
    configUnwatch();
    resultUnwatch();
    statusUnwatch();
  };
}

// 监听webdav sync storage变化
export function initSyncWebdavStorageListener(callback: () => void) {
  return storage.watch(syncWebDAVUtils.storageConfigKey, () => {
    callback();
  });
}

// 监听gists 和 webdav sync storage变化
export function initSyncStorageListener(callback: () => void) {
  const gistsUnwatch = initSyncGistsStorageListener(callback);
  const webdavUnwatch = initSyncWebdavStorageListener(callback);

  return () => {
    gistsUnwatch();
    webdavUnwatch();
  };
}

// 监听state storage变化
export function initStateStorageListener(callback: () => void) {
  return storage.watch(stateUtils.storageKey, () => {
    callback();
  });
}

export function initSnapshotStorageListener(callback: () => void) {
  return storage.watch(snapshotUtils.storageKey, () => {
    callback();
  });
}

// 监听定时快照历史变化
export function initScheduledSnapshotStorageListener(
  callback: (records: ScheduledSnapshot[]) => void,
) {
  return storage.watch<ScheduledSnapshot[]>(snapshotUtils.scheduledKey, records => {
    callback(records || []);
  });
}

// 监听theme storage变化
export function initThemeStorageListener(callback: () => void) {
  return storage.watch(themeUtils.storageKey, () => {
    callback();
  });
}
