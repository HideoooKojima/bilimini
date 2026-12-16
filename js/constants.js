'use strict';

const URLS = {
  HOME: 'https://m.bilibili.com/',
  FEED: 'https://t.bilibili.com/?tab=video',
  LOGIN: 'https://passport.bilibili.com/login?gourl=https%3A%2F%2Fm.bilibili.com%2F',
  VIDEO_PREFIX: 'https://www.bilibili.com/video/',
  BANGUMI_PREFIX: 'https://www.bilibili.com/bangumi/play/',
  LIVE_PREFIX: 'https://live.bilibili.com/blanc/'
};

function getChromeMajor() {
  const ver = (typeof process !== 'undefined' && process.versions && process.versions.chrome) || '136.0.0.0';
  return ver.split('.')[0] || '136';
}

function buildUserAgents() {
  const chromeMajor = getChromeMajor();
  const chromeVer = `${chromeMajor}.0.0.0`;
  let desktopPlatform = 'Windows NT 10.0; Win64; x64';
  if (typeof process !== 'undefined') {
    if (process.platform === 'darwin') {
      desktopPlatform = 'Macintosh; Intel Mac OS X 10_15_7';
    } else if (process.platform === 'linux') {
      desktopPlatform = 'X11; Linux x86_64';
    }
  }
  return {
    desktop: `Mozilla/5.0 (${desktopPlatform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVer} Safari/537.36`,
    mobile: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
  };
}

function parseVideoUrl(url) {
  if (!url) return null;
  const m = /\/video\/(BV[0-9A-Za-z]+|av\d+)/i.exec(url);
  if (!m) return null;
  const id = m[1];
  const pMatch = /[?&]p=(\d+)/i.exec(url);
  return {
    id,
    p: pMatch ? Number(pMatch[1]) : null,
    isBv: /^BV/i.test(id)
  };
}

function parseBangumiUrl(url) {
  if (!url) return null;
  const m = /\/bangumi\/play\/(ep|ss)(\d+)/i.exec(url);
  if (!m) return null;
  return {
    type: m[1].toLowerCase(),
    id: m[2]
  };
}

function parseLiveUrl(url) {
  if (!url) return null;
  const m = /live\.bilibili\.com\/(?:h5\/|blanc\/)?(\d+)/i.exec(url);
  return m ? m[1] : null;
}

function isLoginUrl(url) {
  if (!url) return false;
  return /^https?:\/\/passport\.bilibili\.com\//i.test(url) ||
    /^https?:\/\/m\.bilibili\.com\/(?:h5-app\/passport\/)?login/i.test(url);
}

function isFeedUrl(url) {
  if (!url) return false;
  return /^https?:\/\/t\.bilibili\.com\b/i.test(url);
}

function isDesktopHomeUrl(url) {
  if (!url) return false;
  return /^https?:\/\/(?:www\.)?bilibili\.com\/?(?:index\.html)?(?:[?#].*)?$/i.test(url);
}

function isBilibiliHost(url) {
  try {
    const u = new URL(url);
    return /(^|\.)(bilibili\.com|b23\.tv|biligame\.com|hdslb\.com)$/i.test(u.hostname);
  } catch (_) {
    return false;
  }
}

function parseJumpInput(raw) {
  const target = String(raw || '').trim();
  if (!target) return null;

  // Full URL (bilibili.com or b23.tv)
  if (/^https?:\/\//i.test(target)) {
    if (isBilibiliHost(target)) {
      return { type: 'url', url: target, isShort: /^https?:\/\/b23\.tv\//i.test(target) };
    }
    return null;
  }

  // Bare b23.tv short link without protocol
  if (/^b23\.tv\/\S+/i.test(target)) {
    return { type: 'url', url: `https://${target}`, isShort: true };
  }

  // Live room: lv12345
  const lv = /^lv(\d+)$/i.exec(target);
  if (lv) {
    return { type: 'url', url: `${URLS.LIVE_PREFIX}${lv[1]}?liteVersion=true` };
  }

  // Bangumi: ep12345 or ss12345
  const bgm = /^(ep|ss)(\d+)$/i.exec(target);
  if (bgm) {
    return { type: 'url', url: `${URLS.BANGUMI_PREFIX}${bgm[1].toLowerCase()}${bgm[2]}` };
  }

  // BV id (optionally with ?p=N)
  const bv = /^(BV[0-9A-Za-z]+)(?:\/?\?p=(\d+))?$/i.exec(target);
  if (bv) {
    const suffix = bv[2] ? `/?p=${bv[2]}` : '/';
    return { type: 'url', url: `${URLS.VIDEO_PREFIX}${bv[1]}${suffix}` };
  }

  // av id or pure digits
  const av = /^(?:av)?(\d+)(?:\/?\?p=(\d+))?$/i.exec(target);
  if (av) {
    const suffix = av[2] ? `/?p=${av[2]}` : '/';
    return { type: 'url', url: `${URLS.VIDEO_PREFIX}av${av[1]}${suffix}` };
  }

  return null;
}

module.exports = {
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
};
