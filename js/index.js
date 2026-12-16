'use strict';

const api = window.bilimini;
const userAgent = api.userAgents;

let wv = null;
let wrapper = null;
let loadingTimer = null;
let mutedByBossKey = false;
let currentWindowType = 'windowSizeDefault';
let lastPartLookupKey = '';

function showLoading() {
  if (!wrapper) return;
  wrapper.classList.add('loading');
  clearTimeout(loadingTimer);
  // Safety guard so loading overlay can never hang permanently
  loadingTimer = setTimeout(() => {
    if (wrapper) wrapper.classList.remove('loading');
  }, 8000);
}

function hideLoading() {
  clearTimeout(loadingTimer);
  if (wrapper) wrapper.classList.remove('loading');
}

function getWindowTypeForUrl(url) {
  if (!url) return 'windowSizeDefault';
  if (api.parseVideoUrl(url) || api.parseBangumiUrl(url) || api.parseLiveUrl(url)) {
    return 'windowSizeMini';
  }
  if (api.isFeedUrl(url)) {
    return 'windowSizeFeed';
  }
  if (api.isLoginUrl(url)) {
    return 'windowSizeLogin';
  }
  return 'windowSizeDefault';
}

function isPlayerUrl(url) {
  return Boolean(api.parseVideoUrl(url) || api.parseBangumiUrl(url) || api.parseLiveUrl(url));
}

function normalizeRoute(target) {
  const video = api.parseVideoUrl(target);
  if (video) {
    const suffix = video.p ? `/?p=${video.p}` : '/';
    return {
      url: `${api.urls.VIDEO_PREFIX}${video.id}${suffix}`,
      ua: userAgent.desktop,
      isPlayer: true,
      label: '视频播放页'
    };
  }

  const bangumi = api.parseBangumiUrl(target);
  if (bangumi) {
    return {
      url: `${api.urls.BANGUMI_PREFIX}${bangumi.type}${bangumi.id}`,
      ua: userAgent.desktop,
      isPlayer: true,
      label: '番剧播放页'
    };
  }

  const liveId = api.parseLiveUrl(target);
  if (liveId) {
    return {
      url: `${api.urls.LIVE_PREFIX}${liveId}?liteVersion=true`,
      ua: userAgent.desktop,
      isPlayer: true,
      label: '直播间'
    };
  }

  if (api.isFeedUrl(target)) {
    return {
      url: target,
      ua: userAgent.desktop,
      isPlayer: false,
      label: '动态页'
    };
  }

  if (api.isLoginUrl(target)) {
    return {
      url: api.urls.LOGIN,
      ua: userAgent.desktop,
      isPlayer: false,
      label: '登录页'
    };
  }

  if (api.isDesktopHomeUrl(target)) {
    return {
      url: api.urls.HOME,
      ua: userAgent.mobile,
      isPlayer: false,
      label: '移动端首页'
    };
  }

  // Keep desktop UA for explicit desktop hosts (space, www, search) and mobile UA for m.bilibili.com
  const isMobileHost = /^https?:\/\/m\.bilibili\.com\b/i.test(target);
  return {
    url: target,
    ua: isMobileHost ? userAgent.mobile : userAgent.desktop,
    isPlayer: false,
    label: isMobileHost ? '移动端页面' : '桌面端页面'
  };
}

let lastNavigationTs = 0;
const _history = {
  stack: [api.urls.HOME],
  pos: 0,
  lastTarget: '',
  lastLoadedUrl: '',
  isNavigating: false,

  async go(rawTarget, options = {}) {
    const { noNewHistory = false, force = false } = options;
    if (!rawTarget || !wv) return false;

    let target = String(rawTarget).trim();
    if (!/^https?:\/\//i.test(target)) return false;

    // Resolve b23.tv short URLs transparently
    if (/^https?:\/\/b23\.tv\//i.test(target)) {
      showLoading();
      target = await api.resolveShortUrl(target);
    }

    const route = normalizeRoute(target);

    if (!force && (route.url === _history.lastTarget || route.url === _history.lastLoadedUrl)) {
      return false;
    }

    _history.lastTarget = route.url;
    _history.isNavigating = true;
    showLoading();

    const now = Date.now();
    if (!noNewHistory && now - lastNavigationTs < 1500 && _history.pos > 0) {
      // Collapse rapid redirect hops
      _history.pop();
    }
    lastNavigationTs = now;

    if (!noNewHistory) {
      _history.add(route.url);
    }

    v.disableDanmakuButton = !route.isPlayer;
    if (!route.isPlayer) {
      api.updateParts(null);
      v.disablePartButton = true;
      lastPartLookupKey = '';
    }

    api.log(`路由：${route.label}\n原地址：${target}\n加载地址：${route.url}`);
    try {
      wv.loadURL(route.url, { userAgent: route.ua });
    } catch (err) {
      api.error(`webview.loadURL 失败：${err.message}`);
      hideLoading();
    }
    updateNaviState();
    return true;
  },

  goPart(item) {
    if (!item) return;
    if (item.kind === 'bangumi' && item.epId) {
      _history.go(`${api.urls.BANGUMI_PREFIX}ep${item.epId}`, { force: true });
      return;
    }
    if (item.kind === 'season' && item.bvid) {
      _history.go(`${api.urls.VIDEO_PREFIX}${item.bvid}/`, { force: true });
      return;
    }
    if (item.kind === 'parts' && item.bvid && item.p) {
      const url = `${api.urls.VIDEO_PREFIX}${item.bvid}/?p=${item.p}`;
      _history.replace(url);
      _history.go(url, { noNewHistory: true, force: true });
    }
  },

  add(url) {
    _history.stack.length = _history.pos + 1;
    _history.stack.push(url);
    _history.pos = _history.stack.length - 1;
  },

  replace(url) {
    if (_history.pos >= 0 && _history.pos < _history.stack.length) {
      _history.stack[_history.pos] = url;
    }
  },

  pop() {
    if (_history.stack.length > 1) {
      _history.stack.pop();
      _history.pos = Math.max(0, _history.stack.length - 1);
    }
  },

  goBack() {
    if (!_history.canGoBack()) return false;
    api.log('路由：后退');
    _history.pos--;
    _history.go(_history.stack[_history.pos], { noNewHistory: true, force: true });
    return true;
  },

  goForward() {
    if (!_history.canGoForward()) return false;
    api.log('路由：前进');
    _history.pos++;
    _history.go(_history.stack[_history.pos], { noNewHistory: true, force: true });
    return true;
  },

  canGoBack() {
    return _history.pos > 0;
  },

  canGoForward() {
    return _history.pos + 1 < _history.stack.length;
  }
};

function updateNaviState() {
  v.naviCanGoBack = _history.canGoBack();
  v.naviCanGoForward = _history.canGoForward();
}

async function refreshPartsForUrl(url) {
  const video = api.parseVideoUrl(url);
  if (video) {
    const lookupKey = `video:${video.id}`;
    if (lookupKey === lastPartLookupKey) {
      api.notifyUrlChanged(url);
      return;
    }
    lastPartLookupKey = lookupKey;
    const payload = await api.fetchVideoParts(url);
    if (payload && payload.items && payload.items.length > 1) {
      api.updateParts(payload);
      v.disablePartButton = false;
      api.log(`已加载 ${payload.kind} 列表（${payload.items.length} 项）`);
    } else {
      api.updateParts(null);
      v.disablePartButton = true;
    }
    return;
  }

  const bangumi = api.parseBangumiUrl(url);
  if (bangumi) {
    const lookupKey = `bangumi:${bangumi.type}:${bangumi.id}`;
    if (lookupKey === lastPartLookupKey) {
      api.notifyUrlChanged(url);
      return;
    }
    lastPartLookupKey = lookupKey;
    const payload = await api.fetchBangumiParts(url);
    if (payload && payload.items && payload.items.length > 1) {
      api.updateParts(payload);
      v.disablePartButton = false;
      api.log(`已加载番剧选集（${payload.items.length} 集）`);
    } else {
      api.updateParts(null);
      v.disablePartButton = true;
    }
    return;
  }

  lastPartLookupKey = '';
  api.updateParts(null);
  v.disablePartButton = true;
}

function resizeMainWindowForUrl(url) {
  const nextType = getWindowTypeForUrl(url);
  if (nextType !== currentWindowType) {
    currentWindowType = nextType;
    api.resizeForWindowType(nextType);
  }
}

// UI Vue instance
const v = new Vue({
  el: '#wrapper',
  data: {
    version: '2.0.0',
    naviGotoTarget: '',
    naviGotoInputShow: false,
    naviCanGoBack: false,
    naviCanGoForward: false,
    showNaviGotoOverlay: false,
    showAboutOverlay: false,
    disableDanmakuButton: true,
    disablePartButton: true
  },
  methods: {
    naviBack() {
      _history.goBack();
    },
    naviForward() {
      _history.goForward();
    },
    naviGoHome() {
      _history.go(api.urls.HOME, { force: true });
    },
    naviGotoShow() {
      this.naviGotoTarget = '';
      this.naviGotoInputShow = true;
      this.showNaviGotoOverlay = true;
      this.$nextTick(() => {
        const input = document.getElementById('av-input');
        if (input) input.focus();
      });
    },
    naviGotoHide() {
      this.naviGotoInputShow = false;
      this.showNaviGotoOverlay = false;
    },
    async naviGoto() {
      const parsed = api.parseJumpInput(this.naviGotoTarget);
      if (!parsed) {
        alert('请输入有效的 B 站网址、BV/av 号、ep/ss 番剧号、lv 直播间号或 b23.tv 短链');
        return;
      }
      api.log(`路由：手动输入地址 ${this.naviGotoTarget}`);
      this.naviGotoHide();
      await _history.go(parsed.url, { force: true });
    },
    showAbout() {
      api.log('主窗口：点击关于');
      this.showAboutOverlay = !this.showAboutOverlay;
      wrapper.classList.toggle('showAbout');
    },
    hideAbout() {
      this.showAboutOverlay = false;
      wrapper.classList.remove('showAbout');
    },
    toggleSelectPartWindow() {
      if (this.disablePartButton) return false;
      api.log('主窗口：点击 P');
      api.toggleSelectPartWindow();
    },
    showFeed() {
      api.log('主窗口：点击动态');
      _history.go(api.urls.FEED, { force: true });
    },
    toggleConfig() {
      api.log('主窗口：点击设置');
      api.toggleConfigWindow();
    },
    turnOff() {
      api.log('主窗口：点击退出');
      api.closeMainWindow();
    },
    toggleDanmaku() {
      if (this.disableDanmakuButton || !wv) return false;
      api.log('主窗口：点击弹幕开关');
      wv.send('toggle-danmaku');
    },
    openExternal(url) {
      api.openExternal(url);
    }
  }
});

function detectPlatform() {
  if (api.platform === 'win') {
    document.body.classList.add('win');
  } else if (api.platform === 'darwin') {
    document.body.classList.add('macos');
  }
}

function initWindowResizePersistence() {
  let saveTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      api.saveCurrentWindowSize(currentWindowType);
    }, 600);
  });
}

function handlePotentialRouteUpgrade(url) {
  if (!url || !/^https?:\/\//i.test(url)) return false;

  // Never land on PC desktop homepage (e.g. after QR/account login redirect or clicking logo)
  if (api.isDesktopHomeUrl(url)) {
    api.log(`检测到 PC 首页地址，自动切换至移动版首页：${url}`);
    _history.go(api.urls.HOME, { force: true });
    return true;
  }

  // Upgrade mobile video / bangumi / live / login URLs to canonical desktop URLs
  const route = normalizeRoute(url);
  const needsUpgrade =
    (api.parseVideoUrl(url) && /^https?:\/\/m\.bilibili\.com/i.test(url)) ||
    (api.parseBangumiUrl(url) && /^https?:\/\/m\.bilibili\.com/i.test(url)) ||
    (api.parseLiveUrl(url) && !/\/blanc\/\d+/i.test(url)) ||
    (api.isLoginUrl(url) && !/^https?:\/\/passport\.bilibili\.com\/login(?:[?#]|$)/i.test(url));

  if (needsUpgrade && route.url !== _history.lastTarget) {
    _history.go(route.url);
    return true;
  }
  return false;
}

function initWebviewEvents() {
  wv.setAttribute('preload', api.webviewPreloadPath);
  wv.setAttribute('useragent', userAgent.mobile);
  wv.setAttribute('src', api.urls.HOME);

  wv.addEventListener('did-navigate', (e) => {
    if (!e.url) return;
    if (handlePotentialRouteUpgrade(e.url)) return;
  });

  wv.addEventListener('did-finish-load', () => {
    const url = wv.getURL();
    api.log(`触发 did-finish-load，当前 url: ${url}`);
    _history.isNavigating = false;

    if (handlePotentialRouteUpgrade(url)) return;

    _history.lastLoadedUrl = url;
    updateNaviState();
    hideLoading();

    v.disableDanmakuButton = !isPlayerUrl(url);
    resizeMainWindowForUrl(url);
    refreshPartsForUrl(url);
    api.notifyUrlChanged(url);
  });

  wv.addEventListener('did-fail-load', (e) => {
    // Ignore benign ERR_ABORTED (-3) caused by intentional redirect/navigation
    if (e.errorCode === -3) return;
    api.error(`Webview 加载失败 (${e.errorCode}): ${e.errorDescription} - ${e.validatedURL}`);
    hideLoading();
  });

  wv.addEventListener('will-navigate', (e) => {
    if (!e.url || !/^https?:\/\//i.test(e.url)) {
      return;
    }
    api.log(`触发 will-navigate，目标: ${e.url}`);
    if (handlePotentialRouteUpgrade(e.url)) {
      return;
    }
    // Track normal in-webview navigation in history
    if (e.url !== _history.stack[_history.pos]) {
      _history.lastTarget = e.url;
      _history.add(e.url);
      updateNaviState();
    }
  });

  // Modern SPA pushState/replaceState navigation (replaces legacy 500ms dirty-check)
  wv.addEventListener('did-navigate-in-page', (e) => {
    if (!e.isMainFrame || !e.url) return;
    const url = e.url;
    api.log(`触发 did-navigate-in-page，目标: ${url}`);
    _history.lastLoadedUrl = url;

    if (handlePotentialRouteUpgrade(url)) return;

    if (url !== _history.stack[_history.pos]) {
      _history.lastTarget = url;
      _history.add(url);
      updateNaviState();
    }
    v.disableDanmakuButton = !isPlayerUrl(url);
    resizeMainWindowForUrl(url);
    refreshPartsForUrl(url);
    api.notifyUrlChanged(url);
  });

  wv.addEventListener('ipc-message', (e) => {
    if (e.channel === 'open-login') {
      api.log('收到登录请求，跳转桌面登录页');
      _history.go(api.urls.LOGIN, { force: true });
    }
  });

  wv.addEventListener('console-message', (e) => {
    if (e.level >= 3) {
      api.error(`Webview 报错 Line ${e.line}: ${e.message} (${wv.getURL()})`);
    }
  });
}

function initMainListeners() {
  api.on('topbar:visibility', (visible) => {
    if (!wrapper) return;
    if (visible) {
      wrapper.classList.add('showTopBar');
    } else if (!v.showAboutOverlay && !v.showNaviGotoOverlay) {
      wrapper.classList.remove('showTopBar');
    }
  });

  api.on('webview:navigate', (url) => {
    _history.go(url, { force: true });
  });

  api.on('webview:open-devtools', () => {
    if (wv) wv.openDevTools();
  });

  api.on('part:select', (item) => {
    _history.goPart(item);
  });

  api.on('shortcut:esc', () => {
    if (v.showNaviGotoOverlay) {
      v.naviGotoHide();
      return;
    }
    if (v.showAboutOverlay) {
      v.hideAbout();
      return;
    }
    if (wv && isPlayerUrl(wv.getURL())) {
      api.log('在播放器页面按下 ESC，后退至上一页');
      _history.goBack();
    }
  });

  api.on('shortcut:volume', (direction) => {
    if (wv && isPlayerUrl(wv.getURL())) {
      wv.send('change-volume', direction);
    }
  });

  api.on('boss-key:hide', async () => {
    const autoPause = await api.getConfig('autoPause');
    if (autoPause && wv) {
      wv.send('pause-media');
      if (!wv.isAudioMuted()) {
        wv.setAudioMuted(true);
        mutedByBossKey = true;
      }
    }
  });

  api.on('boss-key:show', () => {
    if (mutedByBossKey && wv) {
      wv.setAudioMuted(false);
      mutedByBossKey = false;
    }
  });
}

window.addEventListener('DOMContentLoaded', async () => {
  wrapper = document.getElementById('wrapper');
  wv = document.getElementById('wv');
  detectPlatform();
  v.version = await api.getAppVersion();
  initWebviewEvents();
  initMainListeners();
  initWindowResizePersistence();
});

window.onerror = function (err, file, line) {
  const name = String(file || '').split('/').pop();
  api.error(`${name} : Line ${line}\n> ${err}`);
};
