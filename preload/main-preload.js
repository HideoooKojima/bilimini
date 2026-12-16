'use strict';

const { contextBridge, ipcRenderer } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const {
  URLS,
  buildUserAgents,
  parseVideoUrl,
  parseBangumiUrl,
  parseLiveUrl,
  isLoginUrl,
  isFeedUrl,
  isDesktopHomeUrl,
  isBilibiliHost,
  parseJumpInput
} = require('../js/constants.js');

const webviewPreloadPath = pathToFileURL(path.resolve(__dirname, 'webview-preload.js')).href;

contextBridge.exposeInMainWorld('bilimini', {
  platform: process.platform.startsWith('win') ? 'win' : process.platform,
  urls: URLS,
  userAgents: buildUserAgents(),
  webviewPreloadPath,

  // Pure URL helpers
  parseVideoUrl,
  parseBangumiUrl,
  parseLiveUrl,
  isLoginUrl,
  isFeedUrl,
  isDesktopHomeUrl,
  isBilibiliHost,
  parseJumpInput,

  // App info & config
  getAppVersion: () => ipcRenderer.invoke('app:get-version'),
  getConfig: (key) => ipcRenderer.invoke('config:get', key),
  setConfig: (key, value) => ipcRenderer.invoke('config:set', key, value),

  // Window actions
  closeMainWindow: () => ipcRenderer.send('window:close-main'),
  resizeForWindowType: (windowType) => ipcRenderer.invoke('window:resize-for-type', windowType),
  saveCurrentWindowSize: (windowType) => ipcRenderer.send('window:save-size', windowType),
  toggleSelectPartWindow: () => ipcRenderer.send('window:toggle-select-part'),
  toggleConfigWindow: () => ipcRenderer.send('window:toggle-config'),
  openExternal: (url) => ipcRenderer.send('shell:open-external', url),

  // Bilibili API lookups (via main process net.fetch)
  fetchVideoParts: (urlOrId) => ipcRenderer.invoke('bili:fetch-video-parts', urlOrId),
  fetchBangumiParts: (url) => ipcRenderer.invoke('bili:fetch-bangumi-parts', url),
  resolveShortUrl: (url) => ipcRenderer.invoke('bili:resolve-short-url', url),

  // Part list sync to selectP child window
  updateParts: (payload) => ipcRenderer.send('part:update', payload),
  notifyUrlChanged: (url) => ipcRenderer.send('part:url-changed', url),

  // Logging
  log: (message, data) => ipcRenderer.send('log:info', message, data),
  error: (message, data) => ipcRenderer.send('log:error', message, data),

  // Event listeners from main process
  on: (channel, handler) => {
    const allowed = new Set([
      'topbar:visibility',
      'part:select',
      'shortcut:esc',
      'shortcut:volume',
      'boss-key:hide',
      'boss-key:show',
      'webview:navigate',
      'webview:open-devtools'
    ]);
    if (!allowed.has(channel)) return () => {};
    const wrapped = (_ev, ...args) => handler(...args);
    ipcRenderer.on(channel, wrapped);
    return () => ipcRenderer.removeListener(channel, wrapped);
  }
});
