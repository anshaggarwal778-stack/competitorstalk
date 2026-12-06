const fs = require('fs');
const path = require('path');
const { scrapeInstagramUser } = require('./scraper');

const DATA_DIR = path.join(__dirname, 'data');
const WATCHLIST_FILE = path.join(DATA_DIR, 'watchlist.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function cleanUsername(raw) {
  if (!raw) return '';
  return raw
    .replace(/^https?:\/\/(?:www\.)?instagram\.com\//i, '')
    .replace(/^@+/, '')
    .trim()
    .split('/')[0]
    .split('?')[0]
    .trim()
    .toLowerCase();
}

function parseMetricNumber(val) {
  if (val === undefined || val === null) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const s = String(val).replace(/,/g, '').trim().toUpperCase();
  if (!s || s === '—' || s === 'REEL' || s === 'POST') return 0;
  if (s.endsWith('B')) return (parseFloat(s) || 0) * 1_000_000_000;
  if (s.endsWith('M')) return (parseFloat(s) || 0) * 1_000_000;
  if (s.endsWith('K')) return (parseFloat(s) || 0) * 1_000;
  return parseFloat(s) || 0;
}

/**
 * Compute Viral Score as a multiplier of the account's average views (e.g. 3 -> 3x)
 */
function computeViralScore(item, avgViews) {
  const views = parseMetricNumber(item.views);
  if (!avgViews || avgViews <= 0 || views <= 0) return 0;
  return Math.round((views / avgViews) * 10) / 10;
}

const DEFAULT_STATE = {
  accounts: [],
  intervalHours: 6,
  itemsPerAccount: 12,
  autoSyncEnabled: true,
  lastRunAt: null,
  nextRunAt: null,
  feed: []
};

let state = { ...DEFAULT_STATE };
let isRunning = false;
let syncProgress = { currentAccount: null, completed: 0, total: 0, message: '' };
let schedulerTimer = null;

function loadState() {
  ensureDataDir();
  try {
    if (fs.existsSync(WATCHLIST_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(WATCHLIST_FILE, 'utf8'));
      state = {
        ...DEFAULT_STATE,
        ...parsed,
        accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
        feed: Array.isArray(parsed.feed) ? parsed.feed : []
      };
    }
  } catch (err) {
    console.error('[Watchlist] Failed to load state:', err.message);
  }
}

function saveState() {
  ensureDataDir();
  try {
    fs.writeFileSync(WATCHLIST_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[Watchlist] Failed to save state:', err.message);
  }
}

loadState();

function getPublicState() {
  return {
    accounts: state.accounts,
    intervalHours: state.intervalHours,
    itemsPerAccount: state.itemsPerAccount,
    autoSyncEnabled: state.autoSyncEnabled,
    lastRunAt: state.lastRunAt,
    nextRunAt: state.nextRunAt,
    isRunning,
    syncProgress,
    feed: state.feed
  };
}

function scheduleNextRun() {
  if (!state.autoSyncEnabled || state.accounts.length === 0) {
    state.nextRunAt = null;
  } else {
    const ms = Math.max(1, Number(state.intervalHours) || 6) * 3600 * 1000;
    state.nextRunAt = new Date(Date.now() + ms).toISOString();
  }
  saveState();
}

function addAccount(rawUsername) {
  const username = cleanUsername(rawUsername);
  if (!username) throw new Error('Valid Instagram username is required.');

  const existing = state.accounts.find(a => a.username === username);
  if (existing) {
    return existing;
  }

  const entry = {
    username,
    addedAt: new Date().toISOString(),
    lastScrapedAt: null,
    status: 'pending',
    followers: '—',
    postsCount: '—',
    avatar: '',
    itemCount: 0
  };
  state.accounts.push(entry);
  if (!state.nextRunAt && state.autoSyncEnabled) {
    scheduleNextRun();
  } else {
    saveState();
  }
  return entry;
}

function removeAccount(rawUsername) {
  const username = cleanUsername(rawUsername);
  state.accounts = state.accounts.filter(a => a.username !== username);
  state.feed = state.feed.filter(item => item.authorUsername !== username);
  if (state.accounts.length === 0) {
    state.nextRunAt = null;
  }
  saveState();
  return getPublicState();
}

function updateConfig({ intervalHours, itemsPerAccount, autoSyncEnabled }) {
  if (intervalHours !== undefined) {
    const parsed = Number(intervalHours);
    if (parsed >= 1 && parsed <= 168) state.intervalHours = parsed;
  }
  if (itemsPerAccount !== undefined) {
    const parsed = Number(itemsPerAccount);
    if (parsed >= 4 && parsed <= 100) state.itemsPerAccount = parsed;
  }
  if (autoSyncEnabled !== undefined) {
    state.autoSyncEnabled = Boolean(autoSyncEnabled);
  }
  scheduleNextRun();
  return getPublicState();
}

async function runSyncNow() {
  if (isRunning) return { started: false, message: 'Sync already in progress.' };
  if (state.accounts.length === 0) return { started: false, message: 'No accounts in watchlist.' };

  isRunning = true;
  const total = state.accounts.length;
  syncProgress = { currentAccount: null, completed: 0, total, message: 'Starting multi-account sync...' };

  // Run asynchronously so HTTP request returns immediately
  (async () => {
    try {
      const feedMap = new Map(state.feed.map(item => [item.shortcode, item]));

      for (let i = 0; i < state.accounts.length; i++) {
        const acc = state.accounts[i];
        syncProgress = {
          currentAccount: acc.username,
          completed: i,
          total,
          message: `Scraping @${acc.username} (${i + 1}/${total})...`
        };
        acc.status = 'syncing';

        try {
          const result = await scrapeInstagramUser(
            acc.username,
            { mode: 'reels', limit: state.itemsPerAccount || 12 },
            (p) => {
              syncProgress.message = `@${acc.username} (${i + 1}/${total}): ${p.message}`;
            }
          );

          acc.avatar = result.profile?.avatar || acc.avatar;
          acc.followers = result.profile?.followers || acc.followers;
          acc.postsCount = result.profile?.postsCount || acc.postsCount;
          acc.lastScrapedAt = new Date().toISOString();
          acc.status = 'synced';
          acc.itemCount = result.items.length;

          for (const item of result.items) {
            feedMap.set(item.shortcode, {
              ...item,
              authorUsername: acc.username,
              authorAvatar: acc.avatar,
              authorFollowers: acc.followers
            });
          }

          // Recalculate average views & viralScore (Nx average views) across all videos for this account
          const accountVideos = Array.from(feedMap.values()).filter(v => v.authorUsername === acc.username);
          const viewNums = accountVideos.map(v => parseMetricNumber(v.views)).filter(n => n > 0);
          const avgViews = viewNums.length > 0 ? viewNums.reduce((a, b) => a + b, 0) / viewNums.length : 0;
          acc.avgViews = Math.round(avgViews);
          for (const v of accountVideos) {
            v.viralScore = computeViralScore(v, avgViews);
          }
        } catch (err) {
          console.error(`[Watchlist] Error syncing @${acc.username}:`, err.message);
          acc.status = 'error';
          acc.lastError = err.message;
        }

        state.feed = Array.from(feedMap.values());
        saveState();
      }

      state.lastRunAt = new Date().toISOString();
      scheduleNextRun();
      syncProgress = { currentAccount: null, completed: total, total, message: 'All accounts synced!' };
    } finally {
      isRunning = false;
      saveState();
    }
  })();

  return { started: true, message: 'Multi-account sync started.' };
}

function startScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    if (
      state.autoSyncEnabled &&
      !isRunning &&
      state.accounts.length > 0 &&
      state.nextRunAt &&
      Date.now() >= new Date(state.nextRunAt).getTime()
    ) {
      console.log('[Watchlist] Scheduled auto-sync triggered.');
      runSyncNow();
    }
  }, 60 * 1000);
}

module.exports = {
  getPublicState,
  addAccount,
  removeAccount,
  updateConfig,
  runSyncNow,
  startScheduler
};

