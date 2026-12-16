'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('biliminiChild', {
  platform: process.platform.startsWith('win') ? 'win' : process.platform,

  // Config
  getAllConfig: () => ipcRenderer.invoke('config:get-all'),
  setOpacity: (val) => ipcRenderer.invoke('config:set-opacity', val),
  setAlwaysOnTop: (val) => ipcRenderer.invoke('config:set-always-on-top', val),
  setAutoPause: (val) => ipcRenderer.invoke('config:set-auto-pause', val),
  setHideShortcut: (shortcut) => ipcRenderer.invoke('config:set-hide-shortcut', shortcut),
  setProxy: (proxy) => ipcRenderer.invoke('config:set-proxy', proxy),

  // Window
  hideSelf: () => ipcRenderer.send('window:hide-self'),

  // Part selection
  selectPartItem: (item) => ipcRenderer.send('part:select', item),

  // Logging
  log: (message, data) => ipcRenderer.send('log:info', message, data),
  error: (message, data) => ipcRenderer.send('log:error', message, data),

  // Listeners
  on: (channel, handler) => {
    const allowed = new Set(['part:update', 'part:url-changed']);
    if (!allowed.has(channel)) return () => {};
    const wrapped = (_ev, ...args) => handler(...args);
    ipcRenderer.on(channel, wrapped);
    return () => ipcRenderer.removeListener(channel, wrapped);
  }
});
