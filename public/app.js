/**
 * InstaHarvest Pro - Interactive Application Logic
 */

document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const scrapeForm = document.getElementById('scrapeForm');
  const usernameInput = document.getElementById('usernameInput');
  const clearBtn = document.getElementById('clearBtn');
  const submitBtn = document.getElementById('submitBtn');
  const limitSelect = document.getElementById('limitSelect');
  const modePills = document.querySelectorAll('.pill');

  // Progress Section Elements
  const progressSection = document.getElementById('progressSection');
  const currentStepText = document.getElementById('currentStepText');
  const percentBadge = document.getElementById('percentBadge');
  const progressBarFill = document.getElementById('progressBarFill');
  const terminalBox = document.getElementById('terminalBox');

  // Error Card
  const errorCard = document.getElementById('errorCard');
  const errorMessage = document.getElementById('errorMessage');
  const errorClose = document.getElementById('errorClose');

  // Results Section
  const resultsSection = document.getElementById('resultsSection');
  const profileAvatar = document.getElementById('profileAvatar');
  const profileFullName = document.getElementById('profileFullName');
  const profileUsername = document.getElementById('profileUsername');
  const profileVerified = document.getElementById('profileVerified');
  const profileBio = document.getElementById('profileBio');
  const statFollowers = document.getElementById('statFollowers');
  const statFollowing = document.getElementById('statFollowing');
  const statPosts = document.getElementById('statPosts');
  const statScraped = document.getElementById('statScraped');
  const profileDirectLink = document.getElementById('profileDirectLink');

  // Toolbar & Grid
  const captionSearchInput = document.getElementById('captionSearchInput');
  const typeTabs = document.querySelectorAll('.tab-btn');
  const countAll = document.getElementById('countAll');
  const countReels = document.getElementById('countReels');
  const countPosts = document.getElementById('countPosts');
  const sortSelect = document.getElementById('sortSelect');
  const mediaGrid = document.getElementById('mediaGrid');
  const noMatchBox = document.getElementById('noMatchBox');

  // Export Dropdown
  const exportBtn = document.getElementById('exportBtn');
  const exportMenu = document.getElementById('exportMenu');
  const exportJsonBtn = document.getElementById('exportJsonBtn');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const copyLinksBtn = document.getElementById('copyLinksBtn');

  // Video Modal
  const videoModal = document.getElementById('videoModal');
  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalCloseBtn = document.getElementById('modalCloseBtn');
  const modalVideoPlayer = document.getElementById('modalVideoPlayer');
  const modalVideoSpinner = document.getElementById('modalVideoSpinner');
  const modalAvatar = document.getElementById('modalAvatar');
  const modalUsername = document.getElementById('modalUsername');
  const modalMediaType = document.getElementById('modalMediaType');
  const modalViews = document.getElementById('modalViews');
  const modalLikes = document.getElementById('modalLikes');
  const modalComments = document.getElementById('modalComments');
  const modalCaption = document.getElementById('modalCaption');
  const modalDownloadMp4 = document.getElementById('modalDownloadMp4');
  const modalInstagramLink = document.getElementById('modalInstagramLink');

  // Toast
  const toast = document.getElementById('toast');

  // State
  let currentDataset = null;
  let activeFilterType = 'all';
  let activeSearchTerm = '';
  let activeSort = 'default';

  // Handle Pill Selection
  modePills.forEach(pill => {
    pill.addEventListener('click', () => {
      modePills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
    });
  });

  // Username Input controls
  usernameInput.addEventListener('input', () => {
    clearBtn.style.display = usernameInput.value ? 'block' : 'none';
  });

  clearBtn.addEventListener('click', () => {
    usernameInput.value = '';
    clearBtn.style.display = 'none';
    usernameInput.focus();
  });

  // Quick Demo Buttons
  document.querySelectorAll('.tag-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const u = btn.getAttribute('data-user');
      usernameInput.value = u;
      clearBtn.style.display = 'block';
      startScrape(u);
    });
  });

  // Form Submission
  scrapeForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const rawVal = usernameInput.value.trim();
    if (!rawVal) return;
    startScrape(rawVal);
  });

  // Clean raw username
  function cleanUsername(raw) {
    if (!raw) return '';
    let clean = raw.trim();
    clean = clean.replace(/^https?:\/\/(?:www\.)?instagram\.com\//i, '');
    clean = clean.replace(/^@+/, '').trim();
    clean = clean.split('/')[0].split('?')[0].trim();
    return clean;
  }

  // Log to terminal
  function logToTerminal(message, type = 'info') {
    const time = new Date().toLocaleTimeString();
    const line = document.createElement('div');
    line.className = `log-line ${type}`;
    line.textContent = `[${time}] ${message}`;
    terminalBox.appendChild(line);
    terminalBox.scrollTop = terminalBox.scrollHeight;
  }

  // Toast Helper
  function showToast(text, duration = 3000) {
    toast.textContent = text;
    toast.style.display = 'block';
    setTimeout(() => {
      toast.style.display = 'none';
    }, duration);
  }

  // Start Scrape Routine via SSE Stream with Live Progress
  function startScrape(targetUser) {
    const username = cleanUsername(targetUser);
    if (!username) return;

    const selectedMode = document.querySelector('input[name="mode"]:checked').value;
    const rawLimit = limitSelect.value;
    const limit = rawLimit === 'all' ? 'all' : (parseInt(rawLimit, 10) || 24);
    const sessionId = '';

    errorCard.style.display = 'none';
    resultsSection.style.display = 'none';
    progressSection.style.display = 'block';
    terminalBox.innerHTML = '';

    submitBtn.disabled = true;
    submitBtn.querySelector('.btn-text').textContent = 'Scraping...';
    submitBtn.querySelector('.spinner').style.display = 'inline-block';
    submitBtn.querySelector('.btn-icon').style.display = 'none';

    updateProgress(5, `Initializing browser engine for @${username}...`);
    logToTerminal(`Target acquired: @${username} (Mode: ${selectedMode}, Limit: ${limit === 'all' ? 'Whole Account' : limit})`, 'info');
    progressSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    const params = new URLSearchParams({
      username,
      mode: selectedMode,
      limit: String(limit),
      sessionId
    });

    const evtSource = new EventSource(`/api/scrape/stream?${params.toString()}`);

    evtSource.addEventListener('progress', (e) => {
      try {
        const data = JSON.parse(e.data);
        updateProgress(data.percent || 10, data.message || 'Scraping...');
        logToTerminal(data.message || 'Working...', 'info');
      } catch (err) {}
    });

    evtSource.addEventListener('result', (e) => {
      evtSource.close();
      try {
        const dataset = JSON.parse(e.data);
        currentDataset = dataset;
        logToTerminal(`Success! Captured ${dataset.items.length} items from @${username}`, 'success');
        updateProgress(100, 'Done! Displaying results...');

        setTimeout(() => {
          progressSection.style.display = 'none';
          resetSubmitBtn();
          displayResults(dataset);
        }, 400);
      } catch (err) {
        logToTerminal(`Parse error: ${err.message}`, 'warn');
        showError('Scraping Error', 'Failed to parse scraper response.');
        resetSubmitBtn();
      }
    });

    evtSource.addEventListener('error', (e) => {
      evtSource.close();
      let msg = 'Connection lost or scraping failed.';
      if (e.data) {
        try {
          const errObj = JSON.parse(e.data);
          msg = errObj.message || msg;
        } catch (_) {}
      }
      logToTerminal(`Error: ${msg}`, 'warn');
      showError('Scraping Error', msg);
      resetSubmitBtn();
    });
  }

  function updateProgress(percent, message) {
    progressBarFill.style.width = `${percent}%`;
    percentBadge.textContent = `${percent}%`;
    currentStepText.textContent = message;
  }

  function resetSubmitBtn() {
    submitBtn.disabled = false;
    submitBtn.querySelector('.btn-text').textContent = 'Scrape Whole Content';
    submitBtn.querySelector('.spinner').style.display = 'none';
    submitBtn.querySelector('.btn-icon').style.display = 'inline-block';
  }

  function showError(title, msg) {
    document.getElementById('errorTitle').textContent = title;
    errorMessage.textContent = msg;
    errorCard.style.display = 'flex';
  }

  errorClose.addEventListener('click', () => {
    errorCard.style.display = 'none';
  });

  // Display Results
  function displayResults(dataset) {
    resultsSection.style.display = 'block';
    renderProfileHeader(dataset.profile);
    renderGrid();
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    showToast(`Successfully extracted ${dataset.items.length} items from @${dataset.username}!`);
  }

  function renderProfileHeader(profile) {
    if (!profile) return;
    profileAvatar.src = profile.avatar ? `/api/proxy-image?url=${encodeURIComponent(profile.avatar)}` : '';
    profileFullName.textContent = profile.fullName || profile.username;
    profileUsername.textContent = `@${profile.username}`;
    profileVerified.style.display = profile.isVerified ? 'inline-flex' : 'none';
    profileBio.textContent = profile.bio || 'No public bio available';
    statFollowers.textContent = profile.followers || '—';
    statFollowing.textContent = profile.following || '—';
    statPosts.textContent = profile.postsCount || '—';
    statScraped.textContent = currentDataset?.items?.length || '0';
    profileDirectLink.href = profile.profileUrl || `https://www.instagram.com/${profile.username}/`;
  }

  // Filter and Sort media items
  function getFilteredItems() {
    if (!currentDataset || !currentDataset.items) return [];

    let items = [...currentDataset.items];

    // Filter by Tab Type (All, Reel, Post)
    if (activeFilterType !== 'all') {
      items = items.filter(item => item.type === activeFilterType);
    }

    // Filter by Caption Search Term
    if (activeSearchTerm) {
      const term = activeSearchTerm.toLowerCase();
      items = items.filter(item => 
        (item.caption && item.caption.toLowerCase().includes(term)) ||
        (item.shortcode && item.shortcode.toLowerCase().includes(term))
      );
    }

    // Sort items
    if (activeSort === 'views') {
      items.sort((a, b) => parseStatValue(b.views) - parseStatValue(a.views));
    } else if (activeSort === 'likes') {
      items.sort((a, b) => parseStatValue(b.likes) - parseStatValue(a.likes));
    }

    return items;
  }

  function parseStatValue(val) {
    if (!val) return 0;
    const str = val.toString().replace(/,/g, '').toUpperCase().trim();
    if (str.endsWith('B')) return parseFloat(str) * 1000000000;
    if (str.endsWith('M')) return parseFloat(str) * 1000000;
    if (str.endsWith('K')) return parseFloat(str) * 1000;
    return parseFloat(str) || 0;
  }

  // Render Grid
  function renderGrid() {
    if (!currentDataset) return;

    const allCount = currentDataset.items.length;
    const reelsCount = currentDataset.items.filter(i => i.type === 'reel').length;
    const postsCount = currentDataset.items.filter(i => i.type === 'post').length;

    countAll.textContent = allCount;
    countReels.textContent = reelsCount;
    countPosts.textContent = postsCount;

    const items = getFilteredItems();
    mediaGrid.innerHTML = '';

    if (items.length === 0) {
      noMatchBox.style.display = 'block';
      return;
    }
    noMatchBox.style.display = 'none';

    items.forEach(item => {
      const card = document.createElement('div');
      card.className = 'media-card';

      const isReel = item.type === 'reel';
      const proxyThumb = item.thumbnail ? `/api/proxy-image?url=${encodeURIComponent(item.thumbnail)}` : '';

      card.innerHTML = `
        <div class="media-thumb-box" data-id="${item.id}">
          <img class="media-thumb" src="${proxyThumb}" alt="${escapeHtml(item.caption || '')}" loading="lazy" onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=\\'http://www.w3.org/2000/svg\\' width=\\'300\\' height=\\'375\\'><rect width=\\'100%\\' height=\\'100%\\' fill=\\'%231e293b\\'/><text x=\\'50%\\' y=\\'50%\\' dominant-baseline=\\'middle\\' text-anchor=\\'middle\\' fill=\\'%2364748b\\' font-size=\\'20\\'>No Preview</text></svg>'">
          <div class="type-badge-overlay ${isReel ? 'reel' : 'post'}">
            <span>${isReel ? '🎬 Reel' : '📸 Post'}</span>
          </div>
          <div class="views-badge-overlay">
            <span>▶ ${item.views || (isReel ? 'Reel' : 'Post')}</span>
          </div>
          <div class="play-hover-overlay">
            <div class="play-circle-icon">
              <svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
            </div>
          </div>
        </div>
        <div class="media-body">
          <div class="media-stats-line">
            ${item.likes ? `<span class="stat-pill">❤️ ${item.likes}</span>` : ''}
            ${item.comments ? `<span class="stat-pill">💬 ${item.comments}</span>` : ''}
            <span class="stat-pill" style="margin-left:auto; font-size:0.75rem;" title="${escapeHtml(formatUploadFull(item.uploadedAt))}">${formatUploadShort(item.uploadedAt)}</span>
          </div>
          <p class="media-caption" title="${escapeHtml(item.caption)}">${escapeHtml(item.caption || 'No caption available')}</p>
          <div class="media-card-actions">
            <button type="button" class="card-action-btn primary play-btn" data-id="${item.id}">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
              <span>${isReel ? 'Play Reel' : 'View Media'}</span>
            </button>
            <a href="${item.url}" target="_blank" rel="noopener" class="card-action-btn" title="Open on Instagram">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
            </a>
          </div>
        </div>
      `;

      const thumbBox = card.querySelector('.media-thumb-box');
      const playBtn = card.querySelector('.play-btn');

      const openHandler = () => openMediaModal(item);
      thumbBox.addEventListener('click', openHandler);
      playBtn.addEventListener('click', openHandler);

      mediaGrid.appendChild(card);
    });
  }

  // Type Tabs
  typeTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      typeTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeFilterType = tab.getAttribute('data-type');
      renderGrid();
    });
  });

  // Search input filter
  captionSearchInput.addEventListener('input', (e) => {
    activeSearchTerm = e.target.value.trim();
    renderGrid();
  });

  // Sort select
  sortSelect.addEventListener('change', (e) => {
    activeSort = e.target.value;
    renderGrid();
  });

  // Open Media Cinema Modal
  async function openMediaModal(item) {
    modalVideoPlayer.pause();
    modalVideoPlayer.removeAttribute('src');
    modalVideoPlayer.removeAttribute('poster');
    modalVideoSpinner.style.display = 'none';

    const proxyPoster = item.thumbnail ? `/api/proxy-image?url=${encodeURIComponent(item.thumbnail)}` : '';
    if (proxyPoster) modalVideoPlayer.poster = proxyPoster;

    const avatarUrl = item.authorAvatar || currentDataset?.profile?.avatar || '';
    const authorName = item.authorUsername || currentDataset?.profile?.username || 'user';
    modalAvatar.src = avatarUrl ? `/api/proxy-image?url=${encodeURIComponent(avatarUrl)}` : '';
    modalUsername.textContent = `@${authorName}`;
    modalMediaType.textContent = item.type === 'reel' ? '🎬 Instagram Reel' : '📸 Instagram Post';
    modalViews.textContent = item.views || '—';
    modalLikes.textContent = item.likes || '—';
    modalComments.textContent = item.comments || '—';
    modalCaption.textContent = item.caption || 'No caption';
    modalInstagramLink.href = item.url;
    modalDownloadMp4.querySelector('span').textContent = item.type === 'reel' ? 'Download Video (MP4)' : 'Download Image';

    videoModal.style.display = 'flex';

    const attachPlayableVideo = (rawVideoUrl) => {
      const streamUrl = `/api/proxy-video?url=${encodeURIComponent(rawVideoUrl)}`;
      const downloadUrl = `/api/proxy-video?url=${encodeURIComponent(rawVideoUrl)}&download=1&filename=reel_${item.shortcode}.mp4`;
      modalVideoPlayer.src = streamUrl;
      modalVideoPlayer.load();
      modalVideoPlayer.play().catch(() => {});
      modalDownloadMp4.href = downloadUrl;
      modalDownloadMp4.setAttribute('download', `reel_${item.shortcode}.mp4`);
      modalDownloadMp4.style.display = 'flex';
    };

    if (item.videoUrl) {
      attachPlayableVideo(item.videoUrl);
      return;
    }

    if (item.type === 'reel') {
      modalVideoSpinner.style.display = 'flex';
      modalDownloadMp4.style.display = 'none';

      try {
        const res = await fetch(`/api/resolve-video?url=${encodeURIComponent(item.url)}`);
        const json = await res.json();
        modalVideoSpinner.style.display = 'none';

        if (json.videoUrl) {
          item.videoUrl = json.videoUrl;
          attachPlayableVideo(json.videoUrl);
        } else {
          showToast('Could not resolve direct MP4 stream for this reel.');
        }
      } catch (err) {
        modalVideoSpinner.style.display = 'none';
        showToast('Error resolving video stream.');
      }
    } else {
      modalDownloadMp4.href = `/api/proxy-image?url=${encodeURIComponent(item.thumbnail)}&download=1&filename=post_${item.shortcode}.jpg`;
      modalDownloadMp4.setAttribute('download', `post_${item.shortcode}.jpg`);
      modalDownloadMp4.style.display = 'flex';
    }
  }

  // Close Modal
  function closeModal() {
    modalVideoPlayer.pause();
    modalVideoPlayer.removeAttribute('src');
    videoModal.style.display = 'none';
  }

  modalCloseBtn.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && videoModal.style.display === 'flex') {
      closeModal();
    }
  });

  // Export Menu Toggle
  exportBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isClosed = exportMenu.style.display === 'none';
    exportMenu.style.display = isClosed ? 'block' : 'none';
  });

  document.addEventListener('click', () => {
    exportMenu.style.display = 'none';
  });

  // Export JSON
  exportJsonBtn.addEventListener('click', () => {
    if (!currentDataset) return;
    const blob = new Blob([JSON.stringify(currentDataset, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `${currentDataset.username}_instagram_dataset.json`);
    showToast('Dataset exported as JSON!');
  });

  // Export CSV
  exportCsvBtn.addEventListener('click', () => {
    if (!currentDataset || !currentDataset.items) return;
    const headers = ['id', 'shortcode', 'type', 'url', 'views', 'likes', 'comments', 'uploadedAt', 'thumbnail', 'videoUrl', 'caption', 'scrapedAt'];
    const rows = currentDataset.items.map(item => [
      item.id,
      item.shortcode,
      item.type,
      item.url,
      item.views || '',
      item.likes || '',
      item.comments || '',
      item.uploadedAt || '',
      item.thumbnail || '',
      item.videoUrl || '',
      `"${(item.caption || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`,
      item.scrapedAt
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, `${currentDataset.username}_instagram_dataset.csv`);
    showToast('Dataset exported as CSV!');
  });

  // Copy All Media URLs
  copyLinksBtn.addEventListener('click', () => {
    if (!currentDataset || !currentDataset.items) return;
    const urls = currentDataset.items.map(i => i.url).join('\n');
    navigator.clipboard.writeText(urls).then(() => {
      showToast('Copied all media URLs to clipboard!');
    });
  });

  function downloadBlob(blob, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function formatUploadShort(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return escapeHtml(String(val));
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatUploadFull(val) {
    if (!val) return 'Upload time unavailable';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/"/g, '&quot;')
              .replace(/'/g, '&#039;');
  }

  // =========================================================================
  // Multi-Account Watchlist & Viral Feed
  // =========================================================================
  const viewTabs = document.querySelectorAll('.view-tab');
  const singleAccountView = document.getElementById('singleAccountView');
  const watchlistView = document.getElementById('watchlistView');
  const watchlistCountBadge = document.getElementById('watchlistCountBadge');
  const watchlistAddForm = document.getElementById('watchlistAddForm');
  const watchlistUsernameInput = document.getElementById('watchlistUsernameInput');
  const watchlistAccountsList = document.getElementById('watchlistAccountsList');
  const wlAccountCount = document.getElementById('wlAccountCount');
  const wlScheduleMeta = document.getElementById('wlScheduleMeta');
  const watchlistIntervalSelect = document.getElementById('watchlistIntervalSelect');
  const watchlistLimitSelect = document.getElementById('watchlistLimitSelect');
  const watchlistAutoToggle = document.getElementById('watchlistAutoToggle');
  const watchlistSyncBtn = document.getElementById('watchlistSyncBtn');
  const watchlistSyncBanner = document.getElementById('watchlistSyncBanner');
  const watchlistSyncText = document.getElementById('watchlistSyncText');
  const wlSearchInput = document.getElementById('wlSearchInput');
  const wlAccountFilter = document.getElementById('wlAccountFilter');
  const wlSortSelect = document.getElementById('wlSortSelect');
  const watchlistGrid = document.getElementById('watchlistGrid');
  const wlEmptyBox = document.getElementById('wlEmptyBox');

  let watchlistState = null;
  let wlPollTimer = null;

  viewTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      viewTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const view = tab.getAttribute('data-view');
      if (view === 'watchlist') {
        singleAccountView.style.display = 'none';
        watchlistView.style.display = 'block';
        loadWatchlistState();
      } else {
        watchlistView.style.display = 'none';
        singleAccountView.style.display = 'block';
      }
    });
  });

  async function loadWatchlistState() {
    try {
      const res = await fetch('/api/watchlist');
      if (!res.ok) return;
      watchlistState = await res.json();
      renderWatchlistUI();

      if (watchlistState.isRunning && !wlPollTimer) {
        wlPollTimer = setInterval(loadWatchlistState, 2000);
      } else if (!watchlistState.isRunning && wlPollTimer) {
        clearInterval(wlPollTimer);
        wlPollTimer = null;
      }
    } catch (err) {
      console.error('Failed to load watchlist:', err);
    }
  }

  function renderWatchlistUI() {
    if (!watchlistState) return;
    const { accounts, intervalHours, itemsPerAccount, autoSyncEnabled, lastRunAt, nextRunAt, isRunning, syncProgress, feed } = watchlistState;

    watchlistCountBadge.textContent = accounts.length;
    wlAccountCount.textContent = accounts.length;
    watchlistIntervalSelect.value = String(intervalHours || 6);
    watchlistLimitSelect.value = String(itemsPerAccount || 12);
    watchlistAutoToggle.checked = Boolean(autoSyncEnabled);

    // Schedule meta text
    if (accounts.length === 0) {
      wlScheduleMeta.textContent = 'Add accounts to enable auto-sync';
    } else if (!autoSyncEnabled) {
      wlScheduleMeta.textContent = lastRunAt ? `Auto-sync paused • Last: ${formatUploadFull(lastRunAt)}` : 'Auto-sync paused';
    } else {
      const nextStr = nextRunAt ? formatUploadFull(nextRunAt) : 'Pending';
      const lastStr = lastRunAt ? `Last: ${formatUploadFull(lastRunAt)} • ` : '';
      wlScheduleMeta.textContent = `${lastStr}Next: ${nextStr}`;
    }

    // Sync banner & button
    watchlistSyncBtn.disabled = isRunning || accounts.length === 0;
    watchlistSyncBtn.querySelector('.btn-text').textContent = isRunning ? 'Syncing...' : '↻ Sync All Now';
    watchlistSyncBtn.querySelector('.spinner').style.display = isRunning ? 'inline-block' : 'none';
    if (isRunning) {
      watchlistSyncBanner.style.display = 'flex';
      watchlistSyncText.textContent = syncProgress?.message || 'Scraping tracked accounts...';
    } else {
      watchlistSyncBanner.style.display = 'none';
    }

    // Tracked account chips
    if (accounts.length === 0) {
      watchlistAccountsList.innerHTML = '<span class="wl-empty-hint">No accounts added yet. Add accounts above to start aggregating videos.</span>';
    } else {
      watchlistAccountsList.innerHTML = '';
      accounts.forEach(acc => {
        const chip = document.createElement('div');
        chip.className = 'wl-account-chip';
        const avatarSrc = acc.avatar ? `/api/proxy-image?url=${encodeURIComponent(acc.avatar)}` : 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
        const statusLabel = acc.status === 'syncing' ? 'syncing...' : (acc.itemCount ? `${acc.itemCount} videos` : 'pending');
        chip.innerHTML = `
          <img src="${avatarSrc}" class="wl-chip-avatar" alt="@${escapeHtml(acc.username)}">
          <span>@${escapeHtml(acc.username)}</span>
          <span class="wl-chip-meta">(${statusLabel})</span>
          <button type="button" class="wl-chip-remove" title="Remove @${escapeHtml(acc.username)}">&times;</button>
        `;
        chip.querySelector('.wl-chip-remove').addEventListener('click', () => removeWatchlistAccount(acc.username));
        watchlistAccountsList.appendChild(chip);
      });
    }

    // Account filter dropdown
    const prevFilter = wlAccountFilter.value;
    wlAccountFilter.innerHTML = '<option value="all">All Accounts (' + (feed?.length || 0) + ')</option>';
    accounts.forEach(acc => {
      const count = (feed || []).filter(i => i.authorUsername === acc.username).length;
      const opt = document.createElement('option');
      opt.value = acc.username;
      opt.textContent = `@${acc.username} (${count})`;
      wlAccountFilter.appendChild(opt);
    });
    if (Array.from(wlAccountFilter.options).some(o => o.value === prevFilter)) {
      wlAccountFilter.value = prevFilter;
    }

    renderWatchlistGrid();
  }

  function renderWatchlistGrid() {
    if (!watchlistState) return;
    let items = [...(watchlistState.feed || [])];

    const accFilter = wlAccountFilter.value;
    if (accFilter && accFilter !== 'all') {
      items = items.filter(i => i.authorUsername === accFilter);
    }

    const q = wlSearchInput.value.trim().toLowerCase();
    if (q) {
      items = items.filter(i =>
        (i.caption && i.caption.toLowerCase().includes(q)) ||
        (i.authorUsername && i.authorUsername.toLowerCase().includes(q))
      );
    }

    const sortBy = wlSortSelect.value;
    if (sortBy === 'viral') {
      items.sort((a, b) => (b.viralScore || 0) - (a.viralScore || 0));
    } else if (sortBy === 'views') {
      items.sort((a, b) => parseStatValue(b.views) - parseStatValue(a.views));
    } else if (sortBy === 'likes') {
      items.sort((a, b) => parseStatValue(b.likes) - parseStatValue(a.likes));
    } else if (sortBy === 'comments') {
      items.sort((a, b) => parseStatValue(b.comments) - parseStatValue(a.comments));
    } else if (sortBy === 'newest') {
      items.sort((a, b) => new Date(b.uploadedAt || 0) - new Date(a.uploadedAt || 0));
    }

    watchlistGrid.innerHTML = '';
    if (items.length === 0) {
      wlEmptyBox.style.display = 'block';
      return;
    }
    wlEmptyBox.style.display = 'none';

    items.forEach(item => {
      const card = document.createElement('div');
      card.className = 'media-card';
      const proxyThumb = item.thumbnail ? `/api/proxy-image?url=${encodeURIComponent(item.thumbnail)}` : '';

      const viralNum = Number(item.viralScore || 0);
      const viralLabel = Number.isInteger(viralNum) ? `${viralNum}x` : `${viralNum.toFixed(1)}x`;

      card.innerHTML = `
        <div class="media-thumb-box">
          <img class="media-thumb" src="${proxyThumb}" alt="${escapeHtml(item.caption || '')}" loading="lazy">
          <div class="type-badge-overlay reel"><span>🎬 Reel</span></div>
          <div class="viral-badge-overlay" title="Viral Score: views ÷ account average views">🔥 ${viralLabel}</div>
          <div class="views-badge-overlay"><span>▶ ${item.views || 'Reel'}</span></div>
          <div class="author-badge-overlay">@${escapeHtml(item.authorUsername || 'user')}</div>
          <div class="play-hover-overlay">
            <div class="play-circle-icon">
              <svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
            </div>
          </div>
        </div>
        <div class="media-body">
          <div class="media-stats-line">
            ${item.likes !== undefined ? `<span class="stat-pill">❤️ ${item.likes}</span>` : ''}
            ${item.comments !== undefined ? `<span class="stat-pill">💬 ${item.comments}</span>` : ''}
            <span class="stat-pill" style="margin-left:auto; font-size:0.75rem;" title="${escapeHtml(formatUploadFull(item.uploadedAt))}">${formatUploadShort(item.uploadedAt)}</span>
          </div>
          <p class="media-caption" title="${escapeHtml(item.caption)}">${escapeHtml(item.caption || 'No caption available')}</p>
          <div class="media-card-actions">
            <button type="button" class="card-action-btn primary play-btn">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
              <span>Play Reel</span>
            </button>
            <a href="${item.url}" target="_blank" rel="noopener" class="card-action-btn" title="Open on Instagram">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
            </a>
          </div>
        </div>
      `;

      const openHandler = () => openMediaModal(item);
      card.querySelector('.media-thumb-box').addEventListener('click', openHandler);
      card.querySelector('.play-btn').addEventListener('click', openHandler);
      watchlistGrid.appendChild(card);
    });
  }

  watchlistAddForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = watchlistUsernameInput.value.trim();
    if (!raw) return;
    try {
      const res = await fetch('/api/watchlist/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: raw })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add account');
      watchlistUsernameInput.value = '';
      watchlistState = data.state;
      renderWatchlistUI();
      showToast(`Added @${data.account.username} to watchlist!`);
    } catch (err) {
      showToast(err.message);
    }
  });

  async function removeWatchlistAccount(username) {
    try {
      const res = await fetch(`/api/watchlist/accounts/${encodeURIComponent(username)}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok) {
        watchlistState = data.state;
        renderWatchlistUI();
        showToast(`Removed @${username} from watchlist.`);
      }
    } catch (err) {
      showToast('Failed to remove account.');
    }
  }

  async function saveWatchlistConfig() {
    try {
      const res = await fetch('/api/watchlist/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          intervalHours: Number(watchlistIntervalSelect.value),
          itemsPerAccount: Number(watchlistLimitSelect.value),
          autoSyncEnabled: watchlistAutoToggle.checked
        })
      });
      const data = await res.json();
      if (res.ok) {
        watchlistState = data.state;
        renderWatchlistUI();
        showToast('Schedule settings saved!');
      }
    } catch (err) {}
  }

  watchlistIntervalSelect.addEventListener('change', saveWatchlistConfig);
  watchlistLimitSelect.addEventListener('change', saveWatchlistConfig);
  watchlistAutoToggle.addEventListener('change', saveWatchlistConfig);

  watchlistSyncBtn.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/watchlist/sync', { method: 'POST' });
      const data = await res.json();
      if (data.state) {
        watchlistState = data.state;
        renderWatchlistUI();
        if (!wlPollTimer) wlPollTimer = setInterval(loadWatchlistState, 2000);
      }
      showToast(data.message || 'Sync started!');
    } catch (err) {
      showToast('Failed to start sync.');
    }
  });

  wlSearchInput.addEventListener('input', renderWatchlistGrid);
  wlAccountFilter.addEventListener('change', renderWatchlistGrid);
  wlSortSelect.addEventListener('change', renderWatchlistGrid);

  // Load initial badge count on startup
  loadWatchlistState();
});
