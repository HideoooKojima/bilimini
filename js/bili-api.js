'use strict';

const { net } = require('electron');
const { buildUserAgents, parseVideoUrl, parseBangumiUrl } = require('./constants.js');

const UA = buildUserAgents();

async function fetchJson(url) {
  const res = await net.fetch(url, {
    headers: {
      'User-Agent': UA.desktop,
      'Referer': 'https://www.bilibili.com/',
      'Accept': 'application/json, text/plain, */*'
    }
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

async function fetchVideoParts(urlOrId) {
  const parsed = parseVideoUrl(urlOrId) || (
    /^BV[0-9A-Za-z]+$/i.test(urlOrId)
      ? { id: urlOrId, p: 1, isBv: true }
      : /^av(\d+)$/i.test(urlOrId)
        ? { id: urlOrId, p: 1, isBv: false }
        : null
  );
  if (!parsed) return null;

  const query = parsed.isBv
    ? `bvid=${encodeURIComponent(parsed.id)}`
    : `aid=${encodeURIComponent(parsed.id.replace(/^av/i, ''))}`;

  const json = await fetchJson(`https://api.bilibili.com/x/web-interface/view?${query}`);
  if (json.code !== 0 || !json.data) {
    return null;
  }

  const data = json.data;
  const pages = Array.isArray(data.pages) ? data.pages : [];

  // Priority 1: Traditional multi-part video
  if (pages.length > 1) {
    return {
      kind: 'parts',
      title: '视频分P',
      bvid: data.bvid,
      currentKey: String(parsed.p || 1),
      items: pages.map((p) => ({
        key: String(p.page),
        index: p.page,
        p: p.page,
        bvid: data.bvid,
        title: p.part || `P${p.page}`
      }))
    };
  }

  // Priority 2: UGC Season / Collection (视频合集)
  const sections = data.ugc_season && Array.isArray(data.ugc_season.sections)
    ? data.ugc_season.sections
    : [];
  const episodes = [];
  for (const sec of sections) {
    if (Array.isArray(sec.episodes)) {
      for (const ep of sec.episodes) {
        episodes.push(ep);
      }
    }
  }
  if (episodes.length > 1) {
    return {
      kind: 'season',
      title: data.ugc_season.title || '视频合集',
      bvid: data.bvid,
      currentKey: data.bvid,
      items: episodes.map((ep, idx) => ({
        key: ep.bvid || `av${ep.aid}`,
        index: idx + 1,
        bvid: ep.bvid || `av${ep.aid}`,
        title: ep.title || `第${idx + 1}集`
      }))
    };
  }

  return null;
}

async function fetchBangumiParts(url) {
  const parsed = parseBangumiUrl(url);
  if (!parsed) return null;

  const param = parsed.type === 'ep'
    ? `ep_id=${encodeURIComponent(parsed.id)}`
    : `season_id=${encodeURIComponent(parsed.id)}`;

  const json = await fetchJson(`https://api.bilibili.com/pgc/view/web/season?${param}`);
  if (json.code !== 0 || !json.result) {
    return null;
  }

  const result = json.result;
  const episodes = Array.isArray(result.episodes) ? result.episodes : [];
  if (episodes.length <= 1) {
    return null;
  }

  const currentEpId = parsed.type === 'ep'
    ? parsed.id
    : String(episodes[0].id);

  return {
    kind: 'bangumi',
    title: result.season_title || result.title || '番剧选集',
    currentKey: currentEpId,
    items: episodes.map((ep, idx) => {
      const epNum = ep.title || String(idx + 1);
      const label = ep.long_title ? `${epNum} ${ep.long_title}` : epNum;
      return {
        key: String(ep.id),
        index: idx + 1,
        epId: String(ep.id),
        bvid: ep.bvid || '',
        badge: ep.badge || '',
        title: label
      };
    })
  };
}

async function resolveShortUrl(shortUrl) {
  const res = await net.fetch(shortUrl, {
    method: 'GET',
    redirect: 'follow',
    headers: {
      'User-Agent': UA.desktop
    }
  });
  return res.url || shortUrl;
}

module.exports = {
  fetchVideoParts,
  fetchBangumiParts,
  resolveShortUrl
};
