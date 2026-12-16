'use strict';

const { ipcRenderer } = require('electron');

function injectStyle(id, cssText) {
  if (document.getElementById(id)) return;
  const style = document.createElement('style');
  style.id = id;
  style.textContent = cssText;
  (document.head || document.documentElement).appendChild(style);
}

// Transient volume HUD overlay
let hudTimer = null;
function showVolumeHud(percent) {
  let hud = document.getElementById('bilimini-volume-hud');
  if (!hud) {
    hud = document.createElement('div');
    hud.id = 'bilimini-volume-hud';
    Object.assign(hud.style, {
      position: 'fixed',
      top: '14px',
      right: '14px',
      padding: '4px 10px',
      borderRadius: '4px',
      background: 'rgba(0, 0, 0, 0.72)',
      color: '#fff',
      fontSize: '12px',
      fontFamily: 'system-ui, "Microsoft YaHei", sans-serif',
      zIndex: '2147483647',
      pointerEvents: 'none',
      transition: 'opacity 0.2s ease'
    });
    document.body.appendChild(hud);
  }
  hud.textContent = `音量 ${percent}%`;
  hud.style.opacity = '1';
  clearTimeout(hudTimer);
  hudTimer = setTimeout(() => {
    if (hud) hud.style.opacity = '0';
  }, 900);
}

function getActiveVideo() {
  return (
    document.querySelector('.bpx-player-video-wrap video') ||
    document.querySelector('#live-player video') ||
    document.querySelector('video')
  );
}

function isEditableFocused() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
}

// ============================================================
// 1. Mobile Homepage & Browsing (m.bilibili.com)
// ============================================================
function adaptMobileSite() {
  injectStyle('bilimini-mobile-clean', `
    m-open-app,
    .m-open-app,
    .m-nav-openapp,
    .fixed-openapp,
    .m-fixed-openapp,
    .open-app-img,
    .launch-app-btn,
    .open-app-btn,
    .m-home-app-download,
    .m-video-app-download,
    .download-app-btn,
    .m-footer-open-app,
    [class*="open-app" i],
    [class*="openapp" i],
    [class*="launch-app" i] {
      display: none !important;
      visibility: hidden !important;
      pointer-events: none !important;
    }
  `);

  const removeAppModals = () => {
    const candidates = document.querySelectorAll(
      '.v-dialog, .m-dialog, [class*="dialog" i], [class*="popup" i], [class*="modal" i]'
    );
    candidates.forEach((node) => {
      const text = (node.innerText || '').trim();
      if (/打开.*App|App内打开|下载.*哔哩哔哩|打开客户端/i.test(text) && text.length < 180) {
        node.remove();
      }
    });
  };

  removeAppModals();
  const observer = new MutationObserver(removeAppModals);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  // Intercept mobile login clicks -> open desktop QR/password login cleanly
  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;

    const link = target.closest('a[href]');
    if (link) {
      const href = link.getAttribute('href') || '';
      if (/^bilibili:\/\//i.test(href)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (/passport\.bilibili\.com|\/h5-app\/passport\/login|\/login\b/i.test(href)) {
        e.preventDefault();
        e.stopPropagation();
        ipcRenderer.sendToHost('open-login');
        return;
      }
    }

    const loginBtn = target.closest('.login, .m-navbar .face, [class*="login-btn" i]');
    if (loginBtn) {
      const text = (loginBtn.innerText || '').trim();
      const hasLoggedAvatar = Boolean(loginBtn.querySelector('img[src*="face"]')) && !/登录/.test(text);
      if (!hasLoggedAvatar && (/登录/.test(text) || loginBtn.classList.contains('login'))) {
        e.preventDefault();
        e.stopPropagation();
        ipcRenderer.sendToHost('open-login');
      }
    }
  }, true);
}

// ============================================================
// 2. Desktop Login Page (passport.bilibili.com)
// ============================================================
function adaptLoginPage() {
  injectStyle('bilimini-login-compact', `
    .bili-header,
    #biliMainHeader,
    .top-banner,
    .login-banner,
    .international-footer,
    .bili-footer,
    .footer,
    .login-scan__tv-img,
    .sns_bind_line,
    .login-line {
      display: none !important;
    }
    html, body {
      min-width: 0 !important;
      width: 100% !important;
      overflow-x: hidden !important;
      background: #fff !important;
    }
    #app,
    .login_wp,
    .login-app-content,
    .bili-mini-content-wp {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      margin: 0 auto !important;
      padding: 12px 10px !important;
      box-sizing: border-box !important;
    }
    .login__main {
      display: flex !important;
      flex-direction: column !important;
      align-items: center !important;
      justify-content: flex-start !important;
      width: 100% !important;
      min-width: 0 !important;
      gap: 16px !important;
      padding: 0 !important;
      margin: 0 auto !important;
    }
    .login-scan,
    .main__left,
    .login-pwd,
    .main__right {
      width: 100% !important;
      max-width: 360px !important;
      min-width: 0 !important;
      margin: 0 auto !important;
      padding: 0 !important;
      border: none !important;
    }
    .login-scan__qrcode {
      margin: 8px auto !important;
    }
    .login-protocol {
      max-width: 360px !important;
      margin: 8px auto !important;
      text-align: center !important;
    }
  `);
}

// ============================================================
// 3. Desktop Video & Bangumi Player (bpx-player)
// ============================================================
function adaptBpxPlayerPage() {
  let enteredWebFull = false;
  let attempts = 0;

  const isWebFullscreen = () => {
    const container = document.querySelector('.bpx-player-container');
    if (container) {
      if (container.classList.contains('bpx-state-web-full')) return true;
      if (container.getAttribute('data-screen') === 'web') return true;
    }
    return document.body.classList.contains('webscreen-fix');
  };

  const tryEnterWebFullscreen = () => {
    if (isWebFullscreen()) {
      enteredWebFull = true;
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      return true;
    }
    const webBtn = document.querySelector(
      '.bpx-player-ctrl-btn.bpx-player-ctrl-web, [aria-label="网页全屏"], [class*="bilibili-player-iconfont-web-fullscreen"], [class*="squirtle-video-pagefullscreen"]'
    );
    if (webBtn) {
      webBtn.click();
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      // Verify after short delay in case hydration swallowed first click
      setTimeout(() => {
        if (!isWebFullscreen()) {
          const retryBtn = document.querySelector('.bpx-player-ctrl-btn.bpx-player-ctrl-web, [aria-label="网页全屏"]');
          if (retryBtn) retryBtn.click();
        }
      }, 400);
      enteredWebFull = true;
      return true;
    }
    return false;
  };

  const timer = setInterval(() => {
    attempts++;
    if (tryEnterWebFullscreen() || attempts > 150) {
      clearInterval(timer);
    }
  }, 100);

  // Also ensure scrollbar stays hidden once web fullscreen is active
  injectStyle('bilimini-player-clean', `
    html, body {
      overflow: hidden !important;
    }
  `);

  // Keep reference to stop redundant checks if already entered
  void enteredWebFull;
}

// ============================================================
// 4. Dynamic / Feed Page (t.bilibili.com)
// ============================================================
function adaptDynamicPage() {
  injectStyle('bilimini-dynamic-clean', `
    .bili-header,
    #biliMainHeader,
    #bili-header-m,
    .bili-dyn-home--member > aside,
    .bili-dyn-home--visitor > aside,
    aside.left,
    aside.right,
    .left-panel,
    .right-panel,
    .bili-dyn-sidebar,
    .bili-dyn-banner,
    .bili-dyn-publishing,
    .sticky-bar {
      display: none !important;
    }
    html, body {
      min-width: 0 !important;
      overflow-x: hidden !important;
      background: #f1f2f3 !important;
    }
    #app,
    .bili-dyn-home--member,
    .bili-dyn-home--visitor {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      margin: 0 !important;
      padding: 8px !important;
      display: block !important;
      box-sizing: border-box !important;
    }
    .bili-dyn-home--member > main,
    .bili-dyn-home--visitor > main,
    .bili-dyn-home--member > section,
    .bili-dyn-home--visitor > section,
    .home-content,
    .center-panel {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    .bili-dyn-up-list,
    .bili-dyn-list-tabs,
    .bili-dyn-list,
    .bili-dyn-list__items,
    .bili-dyn-list__item,
    .bili-dyn-item,
    .bili-dyn-login-register,
    .card {
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      box-sizing: border-box !important;
    }
  `);
}

// ============================================================
// 5. Live Room Page (live.bilibili.com)
// ============================================================
function adaptLivePage() {
  const href = window.location.href;

  // Non-blanc live room (may wrap actual player in /blanc/:id iframe)
  const nonBlanc = /^https?:\/\/live\.bilibili\.com\/(\d+)(?:[/?#]|$)/i.exec(href);
  if (nonBlanc) {
    let waited = 0;
    const iframeCheck = setInterval(() => {
      waited++;
      const ifr = document.querySelector('iframe[src*="live.bilibili.com/blanc/"]');
      if (ifr && ifr.src) {
        clearInterval(iframeCheck);
        window.location.replace(ifr.src);
      } else if (waited > 20) {
        clearInterval(iframeCheck);
        window.location.replace(`https://live.bilibili.com/blanc/${nonBlanc[1]}?liteVersion=true`);
      }
    }, 80);
    return;
  }

  // Blanc live player page
  if (/\/\/live\.bilibili\.com\/blanc\/\d+/i.test(href)) {
    injectStyle('bilimini-live-clean', `
      html, body {
        overflow: hidden !important;
      }
      #my-dear-haruna-vm,
      .haruna-ctnr {
        display: none !important;
      }
    `);

    let userToggledAside = false;
    let boundToggle = false;
    let checks = 0;

    const applyLiveFullWin = () => {
      const player = document.querySelector('#live-player, .live-player-mounter, video');
      if (!player) return false;

      if (!document.body.classList.contains('player-full-win')) {
        document.body.classList.add('player-full-win');
      }
      if (!userToggledAside && !document.body.classList.contains('hide-aside-area')) {
        document.body.classList.add('hide-aside-area');
      }

      const toggleBtn = document.querySelector('.aside-area-toggle-btn');
      if (toggleBtn) {
        toggleBtn.classList.remove('dp-none');
        if (!boundToggle) {
          boundToggle = true;
          toggleBtn.addEventListener('click', () => {
            userToggledAside = true;
          }, true);
        }
      }

      const haruna = document.getElementById('my-dear-haruna-vm');
      if (haruna) haruna.remove();
      return true;
    };

    const timer = setInterval(() => {
      checks++;
      const applied = applyLiveFullWin();
      // Keep reinforcing for ~3s in case live hydration resets body classes, then stop
      if ((applied && checks > 25) || checks > 150) {
        clearInterval(timer);
      }
    }, 120);
  }
}

// ============================================================
// Host <-> Webview Commands
// ============================================================
ipcRenderer.on('toggle-danmaku', () => {
  // 1. bpx-player (normal video & bangumi)
  const dmInput = document.querySelector('.bpx-player-dm-switch .bui-danmaku-switch-input');
  if (dmInput) {
    dmInput.click();
    return;
  }
  const dmSwitch = document.querySelector('.bpx-player-dm-switch, .bpx-player-ctrl-danmaku, .bilibili-player-video-danmaku-switch .bui-switch-input');
  if (dmSwitch) {
    dmSwitch.click();
    return;
  }

  // 2. Live player danmaku layer toggle
  const liveDm = document.querySelector('.web-player-danmaku');
  if (liveDm) {
    const hidden = liveDm.style.display === 'none';
    liveDm.style.display = hidden ? '' : 'none';
    return;
  }

  // 3. Fallback keyboard shortcut 'D'
  document.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'd',
    code: 'KeyD',
    keyCode: 68,
    which: 68,
    bubbles: true
  }));
});

ipcRenderer.on('change-volume', (_ev, direction) => {
  if (isEditableFocused()) return;
  const video = getActiveVideo();
  if (!video) return;

  const step = 0.1;
  const current = video.muted ? 0 : video.volume;
  const next = direction === 'up'
    ? Math.min(1, Math.round((current + step) * 100) / 100)
    : Math.max(0, Math.round((current - step) * 100) / 100);

  if (next > 0 && video.muted) {
    video.muted = false;
  }
  video.volume = next;
  showVolumeHud(Math.round(next * 100));
});

ipcRenderer.on('pause-media', () => {
  const mediaEls = document.querySelectorAll('video, audio');
  mediaEls.forEach((el) => {
    try {
      if (!el.paused) {
        el.pause();
      }
    } catch (_) {}
  });
});

// ============================================================
// Entrypoint per page type
// ============================================================
window.addEventListener('DOMContentLoaded', () => {
  const host = window.location.hostname.toLowerCase();
  const href = window.location.href;

  if (host === 'm.bilibili.com') {
    adaptMobileSite();
  } else if (host === 'passport.bilibili.com') {
    adaptLoginPage();
  } else if (host === 't.bilibili.com') {
    adaptDynamicPage();
  } else if (host === 'live.bilibili.com') {
    adaptLivePage();
  } else if (/\/video\/(BV|av)|\/bangumi\/play\//i.test(href)) {
    adaptBpxPlayerPage();
  }
});
