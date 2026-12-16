'use strict';

const path = require('path');
const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  globalShortcut,
  Menu,
  screen,
  session,
  shell
} = require('electron');
const isAccelerator = require('electron-is-accelerator');
const utils = require('./js/utils.js');
const biliApi = require('./js/bili-api.js');
const { URLS, isBilibiliHost, isDesktopHomeUrl, buildUserAgents } = require('./js/constants.js');

const platform = process.platform.startsWith('win') ? 'win' : process.platform;
const UA = buildUserAgents();

let mainWindow = null;
let selectPartWindow = null;
let configWindow = null;
let cursorCheckTimer = null;
let currentShortcut = '';
let isQuitting = false;

// Ensure single instance: re-launching while hidden restores main window
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('boss-key:show');
    }
  });
}

process.on('uncaughtException', (err) => {
  console.error('主线程意外报错', err);
  utils.error(`主线程意外报错\n${err && err.stack ? err.stack : err}`);
});

process.on('unhandledRejection', (reason) => {
  console.error('未处理的 Promise 拒绝', reason);
  utils.error(`未处理的 Promise 拒绝\n${reason && reason.stack ? reason.stack : reason}`);
});

function clampOpacity(val) {
  const num = Number(val);
  if (Number.isNaN(num)) return 1;
  return Math.min(1, Math.max(0.1, num));
}

function positionSelectPartWindow() {
  if (!mainWindow || mainWindow.isDestroyed() || !selectPartWindow || selectPartWindow.isDestroyed()) {
    return;
  }
  const [mx, my] = mainWindow.getPosition();
  const [mw] = mainWindow.getSize();
  const [sw] = selectPartWindow.getSize();
  const display = screen.getDisplayMatching(mainWindow.getBounds());
  const wa = display.workArea;

  // Prefer right side of mainWindow; flip to left if overflowing right edge
  let x = mx + mw + 10;
  if (x + sw > wa.x + wa.width) {
    x = Math.max(wa.x, mx - sw - 10);
  }
  const y = Math.min(Math.max(wa.y, my), wa.y + wa.height - selectPartWindow.getSize()[1]);
  selectPartWindow.setPosition(Math.round(x), Math.round(y));
}

function positionConfigWindow() {
  if (!mainWindow || mainWindow.isDestroyed() || !configWindow || configWindow.isDestroyed()) {
    return;
  }
  const [mx, my] = mainWindow.getPosition();
  const [mw] = mainWindow.getSize();
  const [cw, ch] = configWindow.getSize();
  const display = screen.getDisplayMatching(mainWindow.getBounds());
  const wa = display.workArea;

  // Prefer left side of mainWindow; flip to right if overflowing left edge
  let x = mx - cw - 10;
  if (x < wa.x) {
    x = Math.min(wa.x + wa.width - cw, mx + mw + 10);
  }
  const y = Math.min(Math.max(wa.y, my), wa.y + wa.height - ch);
  configWindow.setPosition(Math.round(x), Math.round(y));
}

function showSelectPartWindow() {
  if (!mainWindow || !selectPartWindow) return;
  utils.log('选p窗口：打开');
  positionSelectPartWindow();
  selectPartWindow.show();
}

function showConfigWindow() {
  if (!mainWindow || !configWindow) return;
  utils.log('设置窗口：打开');
  positionConfigWindow();
  configWindow.show();
}

function applyAlwaysOnTop(enabled) {
  const flag = Boolean(enabled);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(flag, 'torn-off-menu');
  }
  if (selectPartWindow && !selectPartWindow.isDestroyed()) {
    selectPartWindow.setAlwaysOnTop(flag, 'modal-panel');
  }
  if (configWindow && !configWindow.isDestroyed()) {
    configWindow.setAlwaysOnTop(flag, 'modal-panel');
  }
}

function openMainWindow() {
  utils.log('主窗口：开始创建');
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.destroy();
  }

  const defaultSize = utils.config.get('windowSizeDefault');
  const opacity = clampOpacity(utils.config.get('opacity'));
  const alwaysOnTop = utils.config.get('alwaysOnTop');

  mainWindow = new BrowserWindow({
    width: defaultSize[0],
    height: defaultSize[1],
    minWidth: 260,
    minHeight: 160,
    frame: false,
    resizable: true,
    backgroundColor: '#ffffff',
    icon: path.join(__dirname, 'build', platform === 'win' ? 'icon.ico' : 'icon256.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload', 'main-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false
    }
  });

  mainWindow.setOpacity(opacity);
  mainWindow.setAlwaysOnTop(Boolean(alwaysOnTop), 'torn-off-menu');
  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.on('move', () => {
    if (selectPartWindow && !selectPartWindow.isDestroyed() && selectPartWindow.isVisible()) {
      positionSelectPartWindow();
    }
    if (configWindow && !configWindow.isDestroyed() && configWindow.isVisible()) {
      positionConfigWindow();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    utils.log('主窗口：已关闭');
    if (platform !== 'darwin' && !isQuitting) {
      app.quit();
    }
  });

  utils.log('主窗口：已创建');
}

function initSelectPartWindow() {
  utils.log('选p窗口：开始创建');
  selectPartWindow = new BrowserWindow({
    width: 230,
    height: 340,
    frame: false,
    show: false,
    skipTaskbar: true,
    resizable: true,
    backgroundColor: '#f25d8e',
    webPreferences: {
      preload: path.join(__dirname, 'preload', 'child-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  selectPartWindow.loadFile(path.join(__dirname, 'selectP.html'));
  selectPartWindow.setAlwaysOnTop(Boolean(utils.config.get('alwaysOnTop')), 'modal-panel');
  selectPartWindow.on('closed', () => {
    selectPartWindow = null;
  });
}

function initConfigWindow() {
  utils.log('设置窗口：开始创建');
  configWindow = new BrowserWindow({
    width: 230,
    height: 330,
    frame: false,
    show: false,
    skipTaskbar: true,
    resizable: false,
    backgroundColor: '#f25d8e',
    webPreferences: {
      preload: path.join(__dirname, 'preload', 'child-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  configWindow.loadFile(path.join(__dirname, 'config.html'));
  configWindow.setAlwaysOnTop(Boolean(utils.config.get('alwaysOnTop')), 'modal-panel');
  configWindow.on('closed', () => {
    configWindow = null;
  });
}

function startTopbarCursorMonitor() {
  if (cursorCheckTimer) clearInterval(cursorCheckTimer);
  let lastStatus = 'OUT';

  cursorCheckTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) {
      if (lastStatus === 'IN') {
        lastStatus = 'OUT';
      }
      return;
    }

    const mouse = screen.getCursorScreenPoint();
    const bounds = mainWindow.getBounds();
    const triggerRightMargin = lastStatus === 'IN' ? 0 : 16;
    const minHeight = lastStatus === 'IN' ? 110 : 36;
    const triggerHeight = Math.max(minHeight, Math.round(bounds.height * 0.1));

    const inside =
      mouse.x >= bounds.x &&
      mouse.x <= bounds.x + bounds.width - triggerRightMargin &&
      mouse.y >= bounds.y &&
      mouse.y <= bounds.y + triggerHeight;

    if (inside && lastStatus === 'OUT') {
      lastStatus = 'IN';
      mainWindow.webContents.send('topbar:visibility', true);
    } else if (!inside && lastStatus === 'IN') {
      lastStatus = 'OUT';
      mainWindow.webContents.send('topbar:visibility', false);
    }
  }, 150);
}

function setupWebviewGuards() {
  // Strip Electron/bilimini tokens from default session UA globally
  session.defaultSession.setUserAgent(UA.desktop);

  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') return;

    // Replace deprecated 'new-window' event with setWindowOpenHandler
    contents.setWindowOpenHandler(({ url }) => {
      utils.log(`Webview 新窗口拦截：${url}`);
      if (!url || !/^https?:\/\//i.test(url)) {
        return { action: 'deny' };
      }
      if (isBilibiliHost(url)) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('webview:navigate', url);
        }
      } else {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    });

    // Block bilibili:// or other external app launch schemes, and keep homepage / mobile routes on mobile UA
    contents.on('will-navigate', (e, url) => {
      if (!/^https?:\/\//i.test(url)) {
        utils.log(`阻止非 HTTP(S) 协议跳转：${url}`);
        e.preventDefault();
        return;
      }
      if (isDesktopHomeUrl(url)) {
        utils.log(`拦截 PC 主页跳转并重定向到移动版首页：${url}`);
        e.preventDefault();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('webview:navigate', URLS.HOME);
        }
        return;
      }
      // When redirecting from a desktop-UA page (e.g. passport.bilibili.com login) back to m.bilibili.com,
      // re-enter through host router so mobile UA is applied before m.bilibili.com sees desktop UA.
      if (/^https?:\/\/m\.bilibili\.com\b/i.test(url) && contents.getUserAgent() !== UA.mobile) {
        utils.log(`检测到桌面 UA 跳转移动页，切回移动 UA 加载：${url}`);
        e.preventDefault();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('webview:navigate', url);
        }
      }
    });

    // Also catch HTTP 302 redirects (e.g. after QR/account login) landing on PC homepage
    contents.on('did-redirect-navigation', (_e, url, _isInPlace, isMainFrame) => {
      if (!isMainFrame) return;
      if (isDesktopHomeUrl(url)) {
        utils.log(`拦截服务端重定向到 PC 主页，跳转移动版首页：${url}`);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('webview:navigate', URLS.HOME);
        }
      }
    });

    // Forward Esc / ArrowUp / ArrowDown shortcuts cleanly to host
    contents.on('before-input-event', (_e, input) => {
      if (input.type !== 'keyDown' || input.isAutoRepeat) return;
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (input.key === 'Escape') {
        mainWindow.webContents.send('shortcut:esc');
      } else if ((input.key === 'ArrowUp' || input.key === 'ArrowDown') && !input.control && !input.alt && !input.meta) {
        mainWindow.webContents.send('shortcut:volume', input.key === 'ArrowUp' ? 'up' : 'down');
      }
    });
  });
}

async function applyProxy(isUpdate) {
  const proxy = String(utils.config.get('proxy') || '').trim();
  if (!proxy && !isUpdate) {
    return { ok: true };
  }
  utils.log(`代理：设置代理 "${proxy}", isUpdate: ${Boolean(isUpdate)}`);
  try {
    if (!proxy) {
      await session.defaultSession.setProxy({ mode: 'system' });
    } else {
      await session.defaultSession.setProxy({ proxyRules: proxy });
    }
    utils.log('代理：设置成功');
    if (isUpdate) {
      dialog.showMessageBox(configWindow || mainWindow, {
        type: 'info',
        message: proxy ? `代理设置成功：${proxy}` : '已清除自定义代理，恢复系统代理'
      });
    }
    return { ok: true };
  } catch (err) {
    utils.error(`代理设置失败：${err.message}`);
    if (isUpdate) {
      dialog.showErrorBox('代理设置失败', err.message);
    }
    return { ok: false, error: err.message };
  }
}

function handleBossKey() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    openMainWindow();
    return;
  }
  if (mainWindow.isVisible()) {
    mainWindow.hide();
    mainWindow.webContents.send('boss-key:hide');
    if (selectPartWindow && !selectPartWindow.isDestroyed() && selectPartWindow.isVisible()) {
      selectPartWindow.hide();
    }
    if (configWindow && !configWindow.isDestroyed() && configWindow.isVisible()) {
      configWindow.hide();
    }
  } else {
    mainWindow.showInactive();
    mainWindow.webContents.send('boss-key:show');
  }
}

function registerBossShortcut(shortcut, isUpdate) {
  const normalized = String(shortcut || '').replace(/\s+/g, '');
  if (!normalized || !isAccelerator(normalized)) {
    return { ok: false, error: 'INVALID_ACCELERATOR' };
  }

  const prev = currentShortcut;
  if (prev) {
    globalShortcut.unregister(prev);
  }

  let ok = false;
  try {
    ok = globalShortcut.register(normalized, handleBossKey);
  } catch (_) {
    ok = false;
  }

  if (!ok) {
    // Roll back to previous working shortcut
    if (prev) {
      try {
        globalShortcut.register(prev, handleBossKey);
      } catch (_) {}
    }
    utils.log(`老板键注册失败：${normalized}`);
    if (isUpdate) {
      dialog.showErrorBox('修改老板键失败', `「${normalized}」不能用作全局快捷键或已被其他程序占用`);
    }
    return { ok: false, error: 'REGISTER_FAILED' };
  }

  currentShortcut = normalized;
  utils.config.set('hideShortcut', normalized);
  utils.log(`老板键注册成功：${normalized}`);

  if (isUpdate) {
    dialog.showMessageBox(configWindow || mainWindow, {
      type: 'info',
      message: `修改成功，老板键已替换为「${normalized}」`
    });
  }
  return { ok: true, shortcut: normalized };
}

function initIpc() {
  // App & Config
  ipcMain.handle('app:get-version', () => app.getVersion());
  ipcMain.handle('config:get', (_ev, key) => utils.config.get(key));
  ipcMain.handle('config:get-all', () => utils.config.getAll());
  ipcMain.handle('config:set', (_ev, key, value) => {
    utils.config.set(key, value);
    return true;
  });

  ipcMain.handle('config:set-opacity', (_ev, val) => {
    const opacity = clampOpacity(val);
    utils.config.set('opacity', opacity);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setOpacity(opacity);
    }
    return opacity;
  });

  ipcMain.handle('config:set-always-on-top', (_ev, val) => {
    const flag = Boolean(val);
    utils.config.set('alwaysOnTop', flag);
    applyAlwaysOnTop(flag);
    return flag;
  });

  ipcMain.handle('config:set-auto-pause', (_ev, val) => {
    const flag = Boolean(val);
    utils.config.set('autoPause', flag);
    return flag;
  });

  ipcMain.handle('config:set-hide-shortcut', (_ev, shortcut) => {
    return registerBossShortcut(shortcut, true);
  });

  ipcMain.handle('config:set-proxy', async (_ev, proxy) => {
    utils.config.set('proxy', String(proxy || '').trim());
    return applyProxy(true);
  });

  // Window management
  ipcMain.on('window:close-main', () => {
    if (platform === 'darwin') {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
      if (selectPartWindow && !selectPartWindow.isDestroyed()) selectPartWindow.hide();
      if (configWindow && !configWindow.isDestroyed()) configWindow.hide();
    } else {
      isQuitting = true;
      app.quit();
    }
  });

  ipcMain.on('window:hide-self', (ev) => {
    const win = BrowserWindow.fromWebContents(ev.sender);
    if (win && !win.isDestroyed()) {
      win.hide();
    }
  });

  ipcMain.on('window:toggle-select-part', () => {
    if (!selectPartWindow || selectPartWindow.isDestroyed()) return;
    if (selectPartWindow.isVisible()) {
      selectPartWindow.hide();
    } else {
      showSelectPartWindow();
    }
  });

  ipcMain.on('window:toggle-config', () => {
    if (!configWindow || configWindow.isDestroyed()) return;
    if (configWindow.isVisible()) {
      configWindow.hide();
    } else {
      showConfigWindow();
    }
  });

  ipcMain.handle('window:resize-for-type', (_ev, windowType) => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const targetSize = utils.config.get(windowType);
    if (!Array.isArray(targetSize) || targetSize.length !== 2) return false;

    const currentBounds = mainWindow.getBounds();
    const display = screen.getDisplayMatching(currentBounds);
    const wa = display.workArea;

    // Anchor to bottom-right corner like original bilimini
    const rightBottomX = currentBounds.x + currentBounds.width;
    const rightBottomY = currentBounds.y + currentBounds.height;

    let targetX = rightBottomX - targetSize[0];
    let targetY = rightBottomY - targetSize[1];

    // Clamp cleanly inside current display workArea
    targetX = Math.max(wa.x + 10, Math.min(targetX, wa.x + wa.width - targetSize[0] - 10));
    targetY = Math.max(wa.y + 10, Math.min(targetY, wa.y + wa.height - targetSize[1] - 10));

    mainWindow.setBounds({
      x: Math.round(targetX),
      y: Math.round(targetY),
      width: Math.round(targetSize[0]),
      height: Math.round(targetSize[1])
    }, true);

    if (selectPartWindow && !selectPartWindow.isDestroyed() && selectPartWindow.isVisible()) {
      positionSelectPartWindow();
    }
    if (configWindow && !configWindow.isDestroyed() && configWindow.isVisible()) {
      positionConfigWindow();
    }
    return true;
  });

  ipcMain.on('window:save-size', (_ev, windowType) => {
    if (!mainWindow || mainWindow.isDestroyed() || !windowType) return;
    const [w, h] = mainWindow.getSize();
    const prev = utils.config.get(windowType);
    if (!Array.isArray(prev) || prev[0] !== w || prev[1] !== h) {
      utils.config.set(windowType, [w, h]);
    }
  });

  ipcMain.on('shell:open-external', (_ev, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
  });

  // Bilibili API helpers
  ipcMain.handle('bili:fetch-video-parts', async (_ev, urlOrId) => {
    try {
      return await biliApi.fetchVideoParts(urlOrId);
    } catch (err) {
      utils.error(`获取视频分P/合集失败：${err.message}`);
      return null;
    }
  });

  ipcMain.handle('bili:fetch-bangumi-parts', async (_ev, url) => {
    try {
      return await biliApi.fetchBangumiParts(url);
    } catch (err) {
      utils.error(`获取番剧选集失败：${err.message}`);
      return null;
    }
  });

  ipcMain.handle('bili:resolve-short-url', async (_ev, url) => {
    try {
      return await biliApi.resolveShortUrl(url);
    } catch (err) {
      utils.error(`解析短链失败：${err.message}`);
      return url;
    }
  });

  // Part window message forwarding
  ipcMain.on('part:update', (_ev, payload) => {
    if (!payload) {
      if (selectPartWindow && !selectPartWindow.isDestroyed()) {
        selectPartWindow.webContents.send('part:update', null);
        if (selectPartWindow.isVisible()) {
          selectPartWindow.hide();
        }
      }
      return;
    }
    if (selectPartWindow && !selectPartWindow.isDestroyed()) {
      selectPartWindow.webContents.send('part:update', payload);
    }
  });

  ipcMain.on('part:url-changed', (_ev, url) => {
    if (selectPartWindow && !selectPartWindow.isDestroyed()) {
      selectPartWindow.webContents.send('part:url-changed', url);
    }
  });

  ipcMain.on('part:select', (_ev, item) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('part:select', item);
    }
  });

  // Logging from renderers
  ipcMain.on('log:info', (_ev, msg, data) => utils.log(msg, data));
  ipcMain.on('log:error', (_ev, msg, data) => utils.error(msg, data));
}

function initMenu() {
  const template = [
    ...(platform === 'darwin'
      ? [{
          label: app.name,
          submenu: [
            { role: 'hide' },
            { role: 'hideOthers' },
            { role: 'unhide' },
            { type: 'separator' },
            { role: 'quit' }
          ]
        }]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'Debug',
      submenu: [
        {
          label: 'Inspect Main Window',
          accelerator: 'CmdOrCtrl+1',
          click() {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.openDevTools({ mode: 'detach' });
            }
          }
        },
        {
          label: 'Inspect Select Part Window',
          accelerator: 'CmdOrCtrl+2',
          click() {
            if (selectPartWindow && !selectPartWindow.isDestroyed()) {
              selectPartWindow.webContents.openDevTools({ mode: 'detach' });
            }
          }
        },
        {
          label: 'Inspect Config Window',
          accelerator: 'CmdOrCtrl+3',
          click() {
            if (configWindow && !configWindow.isDestroyed()) {
              configWindow.webContents.openDevTools({ mode: 'detach' });
            }
          }
        },
        {
          label: 'Inspect Webview',
          accelerator: 'CmdOrCtrl+4',
          click() {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('webview:open-devtools');
            }
          }
        }
      ]
    },
    {
      role: 'window',
      submenu: [
        { role: 'minimize' },
        { role: 'close' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(async () => {
  utils.log(`主线程：初始化；Platform: ${process.platform}; Electron: ${process.versions.electron}`, null, true);
  setupWebviewGuards();
  initIpc();
  initMenu();
  await applyProxy(false);
  openMainWindow();
  initSelectPartWindow();
  initConfigWindow();
  startTopbarCursorMonitor();

  const savedShortcut = utils.config.get('hideShortcut');
  registerBossShortcut(savedShortcut, false);
  utils.log('主线程：初始化流程结束');
});

app.on('activate', () => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    openMainWindow();
  } else {
    mainWindow.show();
    mainWindow.webContents.send('boss-key:show');
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  if (cursorCheckTimer) {
    clearInterval(cursorCheckTimer);
    cursorCheckTimer = null;
  }
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  utils.log('主线程：所有窗口关闭');
  if (platform !== 'darwin') {
    app.quit();
  }
});
