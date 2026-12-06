const puppeteer = require('puppeteer-core');
const fs = require('fs');

function getBrowserExecutablePath() {
  const possiblePaths = [
    process.env.PUPPETEER_EXECUTABLE_PATH || '',
    process.env.CHROME_PATH || '',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ];

  for (const p of possiblePaths) {
    if (p && fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge/Chromium executable not found.');
}

/**
 * Safely unescape a JSON-escaped URL or string
 */
function unescapeJsonString(str) {
  if (!str) return '';
  try {
    return JSON.parse(`"${str}"`);
  } catch (e) {
    return str
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\\//g, '/')
      .replace(/\\"/g, '"')
      .replace(/\\n/g, '\n')
      .replace(/&amp;/g, '&');
  }
}

/**
 * Format large numbers compactly (e.g., 5565 -> 5,565)
 */
function formatCount(val) {
  if (val === undefined || val === null || val === '') return '—';
  const num = Number(val);
  if (!Number.isNaN(num)) {
    return num.toLocaleString('en-US');
  }
  return String(val);
}

/**
 * Extract meta tag content regardless of attribute order
 */
function getMetaContent(html, attrName, attrValue) {
  const re1 = new RegExp(`<meta[^>]+${attrName}=["']${attrValue}["'][^>]+content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+${attrName}=["']${attrValue}["']`, 'i');
  const m = html.match(re1) || html.match(re2);
  return m ? m[1].replace(/&amp;/g, '&') : '';
}

/**
 * Extract media nodes and profile metadata from Instagram HTML payload
 */
function extractFromInstagramHtml(html, username) {
  const ogTitle = getMetaContent(html, 'property', 'og:title');
  const ogDesc = getMetaContent(html, 'property', 'og:description') || getMetaContent(html, 'name', 'description');
  const ogImage = getMetaContent(html, 'property', 'og:image');

  let followers = '—';
  let following = '—';
  let postsCount = '—';

  const descMatch = ogDesc.match(/([\d.,]+[KkMmB]?)\s+Followers?,\s+([\d.,]+[KkMmB]?)\s+Following,\s+([\d.,]+[KkMmB]?)\s+Posts?/i);
  if (descMatch) {
    followers = descMatch[1];
    following = descMatch[2];
    postsCount = descMatch[3];
  }

  // Fallback / enrichment from embedded JSON in HTML
  const jsonFollowerMatch = html.match(/"follower_count"\s*:\s*(\d+)/) || html.match(/"edge_followed_by"\s*:\s*\{\s*"count"\s*:\s*(\d+)/);
  const jsonFollowingMatch = html.match(/"following_count"\s*:\s*(\d+)/) || html.match(/"edge_follow"\s*:\s*\{\s*"count"\s*:\s*(\d+)/);
  const jsonPostsMatch = html.match(/"media_count"\s*:\s*(\d+)/) || html.match(/"edge_owner_to_timeline_media"\s*:\s*\{\s*"count"\s*:\s*(\d+)/);

  if (followers === '—' && jsonFollowerMatch) followers = formatCount(jsonFollowerMatch[1]);
  if (following === '—' && jsonFollowingMatch) following = formatCount(jsonFollowingMatch[1]);
  if (postsCount === '—' && jsonPostsMatch) postsCount = formatCount(jsonPostsMatch[1]);

  let fullName = username;
  if (ogTitle && ogTitle.includes('(') && !/instagram/i.test(ogTitle.split('(')[0])) {
    fullName = ogTitle.split('(')[0].replace(/•.*/, '').replace(/\|.*/, '').trim() || ogTitle.split('(')[0].trim();
  } else {
    const fnMatch = html.match(/"full_name"\s*:\s*"([^"]+)"/);
    if (fnMatch) fullName = unescapeJsonString(fnMatch[1]) || username;
  }

  // Prefer actual user profile_pic_url_hd / profile_pic_url from JSON over generic og:image logos
  const isGenericIgLogo = (u) => !u || /static\.cdninstagram\.com|rsrc\.php|\/static\//i.test(u);
  const picMatch = html.match(/"profile_pic_url_hd"\s*:\s*"([^"]+)"/) || html.match(/"profile_pic_url"\s*:\s*"([^"]+)"/);
  let avatar = picMatch ? unescapeJsonString(picMatch[1]) : '';
  if (!avatar && !isGenericIgLogo(ogImage)) {
    avatar = ogImage;
  }

  let bio = '';
  const isGenericOgDesc = /Create an account or log in|Share what you/i.test(ogDesc);
  if (!isGenericOgDesc && ogDesc.includes(' - ')) {
    bio = ogDesc.split(' - ').slice(1).join(' - ').trim();
  } else {
    const bioMatch = html.match(/"biography"\s*:\s*"((?:\\.|[^"\\])*)"/);
    if (bioMatch && bioMatch[1]) bio = unescapeJsonString(bioMatch[1]);
  }

  const isVerified = /"is_verified"\s*:\s*true/.test(html);

  const profile = {
    username,
    fullName: fullName || username,
    avatar: avatar || '',
    followers,
    following,
    postsCount,
    bio: bio || `Public profile of @${username}`,
    isVerified,
    profileUrl: `https://www.instagram.com/${username}/`
  };

  const items = [];
  const regex = /"__typename"\s*:\s*"(XIGPolaris(?:Video|Image|Carousel)Media)"[\s\S]*?"code"\s*:\s*"([A-Za-z0-9_-]+)"[\s\S]*?"display_uri"\s*:\s*"([^"]+)"/g;
  let m;

  while ((m = regex.exec(html)) !== null) {
    const isVideo = m[1].includes('Video');
    const code = m[2];
    const thumb = unescapeJsonString(m[3]);

    const idx = html.indexOf(`"code":"${code}"`);
    let caption = `${isVideo ? 'Video' : 'Photo'} by ${profile.fullName}`;
    let videoUrl = '';
    let views = isVideo ? 'Reel' : 'Post';
    let likes;
    let comments;

    if (idx !== -1) {
      const afterStart = idx + `"code":"${code}"`.length;
      const nextCodeIdx = html.indexOf('"code":"', afterStart);
      const nextTypeIdx = html.indexOf('"__typename":"XIGPolaris', afterStart);
      let endBound = Math.min(html.length, idx + 1200);
      if (nextCodeIdx !== -1) endBound = Math.min(endBound, nextCodeIdx);
      if (nextTypeIdx !== -1) endBound = Math.min(endBound, nextTypeIdx);

      const prevTypeIdx = html.lastIndexOf('"__typename":"XIGPolaris', idx);
      const startBound = prevTypeIdx !== -1 ? Math.max(prevTypeIdx, idx - 600) : Math.max(0, idx - 500);

      const chunk = html.substring(startBound, endBound);
      const capMatch = chunk.match(/"caption"\s*:\s*\{"text"\s*:\s*"((?:\\.|[^"\\])*)"/);
      const altMatch = chunk.match(/"accessibility_caption"\s*:\s*"((?:\\.|[^"\\])*)"/);
      if (capMatch && capMatch[1]) {
        caption = unescapeJsonString(capMatch[1]);
      } else if (altMatch && altMatch[1]) {
        caption = unescapeJsonString(altMatch[1]);
      }

      const likeMatch = chunk.match(/"like_count"\s*:\s*(\d+)/);
      const commentMatch = chunk.match(/"comment_count"\s*:\s*(\d+)/);
      const playMatch = chunk.match(/"play_count"\s*:\s*(\d+)/) || chunk.match(/"view_count"\s*:\s*(\d+)/);
      const takenMatch = chunk.match(/"taken_at(?:_timestamp)?"\s*:\s*(\d{9,12})/);

      if (likeMatch) likes = formatCount(likeMatch[1]);
      if (commentMatch) comments = formatCount(commentMatch[1]);
      if (playMatch) views = formatCount(playMatch[1]);
      var uploadedAt = takenMatch ? new Date(Number(takenMatch[1]) * 1000).toISOString() : undefined;

      if (isVideo) {
        const vvMatch = chunk.match(/"video_versions"\s*:\s*\[\s*\{[^}]*"url"\s*:\s*"([^"]+)"/);
        if (vvMatch && vvMatch[1]) {
          videoUrl = unescapeJsonString(vvMatch[1]);
        }
      }
    }

    items.push({
      id: code,
      shortcode: code,
      url: `https://www.instagram.com/${isVideo ? 'reel' : 'p'}/${code}/`,
      type: isVideo ? 'reel' : 'post',
      thumbnail: thumb,
      videoUrl: videoUrl || undefined,
      views,
      likes,
      comments,
      uploadedAt,
      caption: caption.replace(/\n+/g, ' ').trim(),
      scrapedAt: new Date().toISOString()
    });
  }

  return { profile, items };
}

/**
 * Extract media items from GraphQL response JSON (e.g. ProfileReelsTabContentQuery_connection)
 */
function extractFromGraphqlJson(json, combinedMap) {
  let added = 0;
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }

    const media = node.media || node;
    if (media && typeof media.code === 'string' && (media.image_versions2 || media.display_uri || media.carousel_media)) {
      const code = media.code;
      const isReel = media.product_type === 'clips' || media.media_type === 2 || Boolean(media.video_versions);
      let thumb = media.display_uri || '';
      if (!thumb && media.image_versions2?.candidates?.length) {
        thumb = media.image_versions2.candidates[0].url || '';
      }
      if (!thumb && media.carousel_media?.length) {
        thumb = media.carousel_media[0].image_versions2?.candidates?.[0]?.url || '';
      }

      let videoUrl = '';
      if (Array.isArray(media.video_versions) && media.video_versions.length > 0) {
        videoUrl = media.video_versions[0].url || '';
      }

      const captionText = media.caption?.text || '';
      const playCount = media.play_count ?? media.view_count;
      const likeCount = media.like_count;
      const commentCount = media.comment_count;
      const takenAt = media.taken_at ?? media.taken_at_timestamp;

      const existing = combinedMap.get(code) || {};
      const merged = {
        id: code,
        shortcode: code,
        url: `https://www.instagram.com/${isReel ? 'reel' : 'p'}/${code}/`,
        type: isReel ? 'reel' : 'post',
        thumbnail: thumb || existing.thumbnail || '',
        videoUrl: videoUrl || existing.videoUrl || undefined,
        views: playCount !== undefined ? formatCount(playCount) : (existing.views || (isReel ? 'Reel' : 'Post')),
        likes: likeCount !== undefined ? formatCount(likeCount) : existing.likes,
        comments: commentCount !== undefined ? formatCount(commentCount) : existing.comments,
        uploadedAt: takenAt ? new Date(Number(takenAt) * 1000).toISOString() : existing.uploadedAt,
        caption: (captionText || existing.caption || (isReel ? 'Instagram Reel' : 'Instagram Post')).replace(/\n+/g, ' ').trim(),
        scrapedAt: existing.scrapedAt || new Date().toISOString()
      };

      if (!combinedMap.has(code)) added++;
      combinedMap.set(code, merged);
    }

    for (const key of Object.keys(node)) {
      if (typeof node[key] === 'object' && node[key] !== null) {
        walk(node[key]);
      }
    }
  }

  walk(json);
  return added;
}

/**
 * Fallback: Extract profile info from rendered DOM header
 */
async function extractProfileFromDom(page, currentProfile) {
  try {
    const domProfile = await page.evaluate(() => {
      const header = document.querySelector('header');
      if (!header) return null;

      const img = header.querySelector('img');
      const avatar = img ? img.src : '';

      let followers = '';
      let following = '';
      let postsCount = '';

      const linksAndItems = Array.from(header.querySelectorAll('a, li, span'));
      for (const el of linksAndItems) {
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
        let m = txt.match(/^([\d.,]+[KkMmB]?)\s+followers?$/i);
        if (m && !followers) followers = m[1];
        m = txt.match(/^([\d.,]+[KkMmB]?)\s+following$/i);
        if (m && !following) following = m[1];
        m = txt.match(/^([\d.,]+[KkMmB]?)\s+posts?$/i);
        if (m && !postsCount) postsCount = m[1];
      }

      const h2 = header.querySelector('h2, h1');
      const fullName = h2 ? h2.textContent.trim() : '';

      return { avatar, followers, following, postsCount, fullName };
    });

    if (domProfile) {
      const isGeneric = (u) => !u || /static\.cdninstagram\.com|rsrc\.php|\/static\//i.test(u);
      if (isGeneric(currentProfile.avatar) && !isGeneric(domProfile.avatar)) currentProfile.avatar = domProfile.avatar;
      if (currentProfile.followers === '—' && domProfile.followers) currentProfile.followers = domProfile.followers;
      if (currentProfile.following === '—' && domProfile.following) currentProfile.following = domProfile.following;
      if (currentProfile.postsCount === '—' && domProfile.postsCount) currentProfile.postsCount = domProfile.postsCount;
      if (currentProfile.fullName === currentProfile.username && domProfile.fullName) {
        currentProfile.fullName = domProfile.fullName;
      }
    }
  } catch (e) {
    // Ignore DOM fallback errors
  }
}

/**
 * Dismiss login dialogs and scroll the actual scroll container via scrollIntoView
 */
async function scrollAndCollect(page, selector, combinedMap, limit, maxRounds, onRoundProgress) {
  let staleRounds = 0;
  let lastSize = combinedMap.size;

  for (let round = 1; round <= maxRounds; round++) {
    if (combinedMap.size >= limit) break;

    await page.keyboard.press('Escape').catch(() => {});

    const anchors = await page.evaluate((sel) => {
      document.querySelectorAll('[role="dialog"]').forEach(d => d.remove());
      document.documentElement.style.setProperty('overflow', 'auto', 'important');
      document.body.style.setProperty('overflow', 'auto', 'important');

      const els = Array.from(document.querySelectorAll(sel));
      if (els.length > 0) {
        els[els.length - 1].scrollIntoView({ behavior: 'instant', block: 'end' });
      }
      window.scrollBy(0, 1500);

      return els.map(a => {
        const m = a.href.match(/\/(?:p|reel)\/([A-Za-z0-9_-]+)/);
        if (!m) return null;
        const isReel = a.href.includes('/reel/');
        const img = a.querySelector('img');
        const txt = (a.innerText || '').replace(/\s+/g, ' ').trim();
        const domViews = /^[\d.,]+[KkMmBb]?$/.test(txt) ? txt : '';
        return {
          id: m[1],
          shortcode: m[1],
          url: a.href.split('?')[0],
          type: isReel ? 'reel' : 'post',
          thumbnail: img ? (img.src || img.getAttribute('data-src') || '') : '',
          views: domViews || (isReel ? 'Reel' : 'Post'),
          caption: img ? (img.alt || (isReel ? 'Instagram Reel' : 'Instagram Post')) : (isReel ? 'Instagram Reel' : 'Instagram Post'),
          scrapedAt: new Date().toISOString()
        };
      }).filter(Boolean);
    }, selector);

    anchors.forEach(it => {
      if (!combinedMap.has(it.shortcode)) {
        combinedMap.set(it.shortcode, it);
      } else {
        const prev = combinedMap.get(it.shortcode);
        if (!prev.thumbnail && it.thumbnail) prev.thumbnail = it.thumbnail;
        if ((prev.views === 'Reel' || prev.views === 'Post' || !prev.views) && it.views && it.views !== 'Reel' && it.views !== 'Post') {
          prev.views = it.views;
        }
      }
    });

    if (onRoundProgress) onRoundProgress(round, combinedMap.size);

    if (combinedMap.size >= limit) break;

    if (combinedMap.size === lastSize) {
      staleRounds++;
      if (staleRounds >= 3) break;
    } else {
      staleRounds = 0;
      lastSize = combinedMap.size;
    }

    await new Promise(r => setTimeout(r, 1600));
  }
}

/**
 * Decode basic HTML entities from meta tags
 */
function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

/**
 * Enrich items missing likes, comments, views, or real captions using parallel lightweight tabs
 */
async function enrichMissingItems(browser, items, sessionId, onItemDone) {
  const needsEnrich = items.filter(it => {
    const genericCap = !it.caption || it.caption === 'Instagram Reel' || it.caption === 'Instagram Post' || /^(Video|Photo) by /i.test(it.caption);
    return it.likes === undefined || it.comments === undefined || !it.uploadedAt || genericCap || (it.type === 'reel' && (it.views === 'Reel' || !it.videoUrl));
  });

  if (needsEnrich.length === 0) return;

  const CONCURRENCY = Math.min(4, needsEnrich.length);
  let cursor = 0;
  let completed = 0;

  async function worker() {
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36');
    await page.setRequestInterception(true);
    page.on('request', req => {
      const rt = req.resourceType();
      if (rt === 'image' || rt === 'stylesheet' || rt === 'font' || rt === 'media') {
        req.abort().catch(() => {});
      } else {
        req.continue().catch(() => {});
      }
    });

    if (sessionId) {
      await page.setCookie({
        name: 'sessionid',
        value: sessionId,
        domain: '.instagram.com',
        path: '/',
        httpOnly: true,
        secure: true
      }).catch(() => {});
    }

    try {
      while (cursor < needsEnrich.length) {
        const item = needsEnrich[cursor++];
        try {
          await page.goto(item.url, { waitUntil: 'domcontentloaded', timeout: 15000 });
          const html = await page.content();

          // 1. Parse og:description: "23 likes, 4 comments - user on date: \"caption\"."
          const ogDesc = decodeHtmlEntities(getMetaContent(html, 'property', 'og:description'));
          if (ogDesc) {
            const lcMatch = ogDesc.match(/([\d.,]+[KkMmB]?)\s+likes?/i);
            const ccMatch = ogDesc.match(/([\d.,]+[KkMmB]?)\s+comments?/i);
            const dateMatch = ogDesc.match(/\bon\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})\b/i);
            if (item.likes === undefined && lcMatch) item.likes = lcMatch[1];
            if (item.comments === undefined && ccMatch) item.comments = ccMatch[1];
            if (!item.uploadedAt && dateMatch) {
              const parsed = Date.parse(dateMatch[1]);
              item.uploadedAt = Number.isNaN(parsed) ? dateMatch[1] : new Date(parsed).toISOString();
            }

            const capQuoteMatch = ogDesc.match(/:\s*"([\s\S]+)"\.?\s*$/);
            if (capQuoteMatch && (!item.caption || item.caption === 'Instagram Reel' || item.caption === 'Instagram Post' || /^(Video|Photo) by /i.test(item.caption))) {
              item.caption = capQuoteMatch[1].replace(/\n+/g, ' ').trim();
            }
          }

          // 2. Parse exact shortcode JSON block (bounded before next media object)
          const codeIdx = html.indexOf(`"code":"${item.shortcode}"`);
          if (codeIdx !== -1) {
            const afterStart = codeIdx + `"code":"${item.shortcode}"`.length;
            const nextCodeIdx = html.indexOf('"code":"', afterStart);
            const nextTypeIdx = html.indexOf('"__typename":"XIGPolaris', afterStart);
            let endBound = Math.min(html.length, codeIdx + 1600);
            if (nextCodeIdx !== -1) endBound = Math.min(endBound, nextCodeIdx);
            if (nextTypeIdx !== -1) endBound = Math.min(endBound, nextTypeIdx);

            const prevTypeIdx = html.lastIndexOf('"__typename":"XIGPolaris', codeIdx);
            const startBound = prevTypeIdx !== -1 ? Math.max(prevTypeIdx, codeIdx - 800) : Math.max(0, codeIdx - 600);

            const chunk = html.substring(startBound, endBound);
            const likeM = chunk.match(/"like_count"\s*:\s*(\d+)/);
            const commM = chunk.match(/"comment_count"\s*:\s*(\d+)/);
            const playM = chunk.match(/"play_count"\s*:\s*(\d+)/) || chunk.match(/"view_count"\s*:\s*(\d+)/);
            const takenM = chunk.match(/"taken_at(?:_timestamp)?"\s*:\s*(\d{9,12})/);
            const capM = chunk.match(/"caption"\s*:\s*\{"text"\s*:\s*"((?:\\.|[^"\\])*)"/);

            if (likeM && item.likes === undefined) item.likes = formatCount(likeM[1]);
            if (commM && item.comments === undefined) item.comments = formatCount(commM[1]);
            if (playM && (item.views === 'Reel' || item.views === 'Post' || !item.views)) item.views = formatCount(playM[1]);
            if (takenM) item.uploadedAt = new Date(Number(takenM[1]) * 1000).toISOString();
            if (capM && capM[1]) {
              item.caption = unescapeJsonString(capM[1]).replace(/\n+/g, ' ').trim();
            }
            if (item.type === 'reel' && !item.videoUrl) {
              const vvM = chunk.match(/"video_versions"\s*:\s*\[\s*\{[^}]*"url"\s*:\s*"([^"]+)"/);
              if (vvM && vvM[1]) item.videoUrl = unescapeJsonString(vvM[1]);
            }
          }
        } catch (e) {
          // Skip failed item enrichment silently
        }
        completed++;
        if (onItemDone) onItemDone(completed, needsEnrich.length);
      }
    } finally {
      await page.close().catch(() => {});
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
}

/**
 * Main Scraper Function
 */
async function scrapeInstagramUser(rawUsername, options = {}, onProgress = () => {}) {
  const username = rawUsername
    .replace(/^https?:\/\/(?:www\.)?instagram\.com\//i, '')
    .replace(/^@+/, '')
    .trim()
    .split('/')[0]
    .split('?')[0];

  if (!username) throw new Error('A valid Instagram username is required.');

  const mode = options.mode || 'all';
  const rawLimit = options.limit;
  const isWholeAccount = rawLimit === 'all' || parseInt(rawLimit, 10) >= 9999;
  const limit = isWholeAccount ? 1000 : (parseInt(rawLimit, 10) || 24);
  const sessionId = (options.sessionId || '').trim();

  onProgress({ percent: 10, step: 'INIT', message: `Initializing browser engine for @${username}...` });

  const executablePath = getBrowserExecutablePath();
  const browser = await puppeteer.launch({
    executablePath,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--window-size=1280,900']
  });

  const combinedMap = new Map();
  let finalProfile = null;

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36');

    // Capture GraphQL pagination payloads automatically
    page.on('response', async (res) => {
      if (res.url().includes('/api/graphql') && res.status() === 200) {
        try {
          const json = await res.json();
          extractFromGraphqlJson(json, combinedMap);
        } catch (e) {
          // Ignore non-JSON or aborted responses
        }
      }
    });

    if (sessionId) {
      onProgress({ percent: 15, step: 'AUTH', message: 'Injected optional sessionid cookie...' });
      await page.setCookie({
        name: 'sessionid',
        value: sessionId,
        domain: '.instagram.com',
        path: '/',
        httpOnly: true,
        secure: true
      });
    }

    // Pass 1: Main profile page (always visit for profile stats + posts)
    onProgress({ percent: 25, step: 'MAIN_FEED', message: `Scanning profile & feed of @${username}...` });
    await page.goto(`https://www.instagram.com/${username}/`, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 1200));
    await page.keyboard.press('Escape').catch(() => {});

    const mainHtml = await page.content();
    const mainParsed = extractFromInstagramHtml(mainHtml, username);
    finalProfile = mainParsed.profile;
    await extractProfileFromDom(page, finalProfile);

    mainParsed.items.forEach(it => combinedMap.set(it.shortcode, it));

    // Scroll main feed if we want more items and mode isn't strictly reels-only
    if (mode !== 'reels' && (limit > 12 || isWholeAccount)) {
      const mainScrollRounds = isWholeAccount ? 35 : Math.min(Math.ceil(limit / 6), 25);
      await scrollAndCollect(page, 'a[href*="/p/"], a[href*="/reel/"]', combinedMap, limit, mainScrollRounds, (round, count) => {
        const pct = Math.min(55, 25 + Math.round((round / mainScrollRounds) * 30));
        onProgress({ percent: pct, step: 'MAIN_SCROLL', message: `Feed scan round ${round}: collected ${count} items...` });
      });
    }

    // Pass 2: Reels tab aggregation + deep scroll pagination
    if (combinedMap.size < limit || mode === 'reels' || isWholeAccount) {
      onProgress({ percent: 60, step: 'REELS_TAB', message: `Scanning Reels archive tab for @${username}...` });
      await page.goto(`https://www.instagram.com/${username}/reels/`, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
      await new Promise(r => setTimeout(r, 1200));
      await page.keyboard.press('Escape').catch(() => {});

      const reelsHtml = await page.content();
      const reelsParsed = extractFromInstagramHtml(reelsHtml, username);

      // Enrich profile if main page missed anything
      if (finalProfile) {
        if (!finalProfile.avatar && reelsParsed.profile.avatar) finalProfile.avatar = reelsParsed.profile.avatar;
        if (finalProfile.followers === '—' && reelsParsed.profile.followers !== '—') finalProfile.followers = reelsParsed.profile.followers;
        if (finalProfile.following === '—' && reelsParsed.profile.following !== '—') finalProfile.following = reelsParsed.profile.following;
        if (finalProfile.postsCount === '—' && reelsParsed.profile.postsCount !== '—') finalProfile.postsCount = reelsParsed.profile.postsCount;
      }

      reelsParsed.items.forEach(it => {
        if (!combinedMap.has(it.shortcode)) {
          combinedMap.set(it.shortcode, it);
        } else {
          const prev = combinedMap.get(it.shortcode);
          if ((prev.views === 'Reel' || prev.views === 'Post' || !prev.views) && it.views && it.views !== 'Reel' && it.views !== 'Post') prev.views = it.views;
          if (prev.likes === undefined && it.likes !== undefined) prev.likes = it.likes;
          if (prev.comments === undefined && it.comments !== undefined) prev.comments = it.comments;
          if (!prev.uploadedAt && it.uploadedAt) prev.uploadedAt = it.uploadedAt;
          if (!prev.videoUrl && it.videoUrl) prev.videoUrl = it.videoUrl;
          if (!prev.thumbnail && it.thumbnail) prev.thumbnail = it.thumbnail;
        }
      });

      const reelsScrollRounds = isWholeAccount ? 50 : Math.min(Math.ceil(limit / 4) + 2, 30);
      await scrollAndCollect(page, 'a[href*="/reel/"]', combinedMap, limit, reelsScrollRounds, (round, count) => {
        const pct = Math.min(82, 62 + Math.round((round / reelsScrollRounds) * 20));
        onProgress({ percent: pct, step: 'REELS_SCROLL', message: `Reels tab scan round ${round}: collected ${count} items...` });
      });
    }

    let items = Array.from(combinedMap.values());
    if (mode === 'reels') {
      items = items.filter(it => it.type === 'reel');
    }
    if (!isWholeAccount) {
      items = items.slice(0, limit);
    }

    // Pass 3: Enrich items missing likes, comments, views, or real captions
    await enrichMissingItems(browser, items, sessionId, (done, total) => {
      const pct = Math.min(98, 82 + Math.round((done / Math.max(total, 1)) * 16));
      onProgress({ percent: pct, step: 'ENRICH', message: `Fetching likes, comments & captions (${done}/${total})...` });
    });

    onProgress({
      percent: 100,
      step: 'COMPLETE',
      message: `Extracted ${items.length} items from @${username}!`,
      profile: finalProfile,
      itemsCount: items.length
    });

    return {
      success: true,
      username,
      profile: finalProfile,
      count: items.length,
      items
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

/**
 * Resolve full progressive MP4 video URL (avoiding DASH audio/video bytestart chunks)
 */
async function resolveDirectVideo(reelUrl) {
  const executablePath = getBrowserExecutablePath();
  const browser = await puppeteer.launch({
    executablePath,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36');

    let fullVideoUrl = null;

    // Only accept non-chunked progressive video URLs from network if available
    page.on('response', (res) => {
      const u = res.url();
      const ct = res.headers()['content-type'] || '';
      if (
        (u.includes('.mp4') || ct.includes('video/mp4')) &&
        !u.includes('bytestart=') &&
        !u.includes('byteend=') &&
        !fullVideoUrl
      ) {
        fullVideoUrl = u;
      }
    });

    await page.goto(reelUrl, { waitUntil: 'networkidle2', timeout: 25000 }).catch(() => {});
    const html = await page.content();

    // 1. Primary: Extract progressive MP4 from "video_versions" in embedded JSON
    const vvMatch = html.match(/"video_versions"\s*:\s*\[\s*\{[^}]*"url"\s*:\s*"([^"]+)"/);
    if (vvMatch && vvMatch[1]) {
      return unescapeJsonString(vvMatch[1]);
    }

    // 2. Secondary: Look for any non-bytestart .mp4 URL in embedded JSON
    const mp4Match = html.match(/"url"\s*:\s*"(https?:[^"]*\.mp4[^"]*)"/);
    if (mp4Match && mp4Match[1] && !mp4Match[1].includes('bytestart=')) {
      return unescapeJsonString(mp4Match[1]);
    }

    // 3. Tertiary: og:video meta tag
    const ogVideo = getMetaContent(html, 'property', 'og:video:secure_url') || getMetaContent(html, 'property', 'og:video');
    if (ogVideo) return ogVideo;

    // 4. Fallback: <video> element src if not blob:
    if (!fullVideoUrl) {
      const domSrc = await page.evaluate(() => {
        const v = document.querySelector('video');
        return v && v.src && !v.src.startsWith('blob:') ? v.src : null;
      });
      if (domSrc) fullVideoUrl = domSrc;
    }

    return fullVideoUrl;
  } finally {
    await browser.close().catch(() => {});
  }
}

module.exports = {
  scrapeInstagramUser,
  resolveDirectVideo
};
