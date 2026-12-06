const http = require('http');
const https = require('https');
const url = require('url');
const fs = require('fs');
const path = require('path');
const { scrapeInstagramUser, resolveDirectVideo } = require('./scraper');
const watchlist = require('./watchlist');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp'
};

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;
  console.log(`[${new Date().toISOString()}] ${req.method} ${pathname}`);

  // 1. SSE Live Scraping Stream
  if (pathname === '/api/scrape/stream' && req.method === 'GET') {
    const { username, mode = 'all', limit = 24, sessionId = '' } = parsedUrl.query;

    if (!username) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Username is required' }));
      return;
    }

    console.log(`[SSE] Starting scrape stream for @${username} (mode: ${mode}, limit: ${limit})`);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Connection': 'keep-alive'
    });

    const sendEvent = (event, data) => {
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch (err) {
        console.error('[SSE] Write error:', err.message);
      }
    };

    sendEvent('progress', {
      percent: 5,
      step: 'START',
      message: `Initiating browser engine for @${username}...`
    });

    try {
      const parsedLimit = limit === 'all' ? 'all' : (parseInt(limit, 10) || 24);
      const result = await scrapeInstagramUser(
        username,
        { mode, limit: parsedLimit, sessionId },
        (progress) => {
          sendEvent('progress', progress);
        }
      );

      console.log(`[SSE] Success for @${username}: captured ${result.items.length} items`);
      sendEvent('result', result);
    } catch (err) {
      console.error(`[SSE] Error scraping @${username}:`, err);
      sendEvent('error', {
        message: err.message || 'Scraping failed',
        details: err.stack
      });
    } finally {
      res.end();
    }
    return;
  }

  // 2. Direct JSON POST /api/scrape
  if (pathname === '/api/scrape' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body || '{}');
        const { username, mode = 'all', limit = 24, sessionId = '' } = payload;

        if (!username) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Username is required' }));
          return;
        }

        console.log(`[POST] Starting scrape for @${username}`);
        const parsedLimit = limit === 'all' ? 'all' : (parseInt(limit, 10) || 24);
        const result = await scrapeInstagramUser(username, { mode, limit: parsedLimit, sessionId });
        console.log(`[POST] Success for @${username}: captured ${result.items.length} items`);

        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache, no-store, must-revalidate'
        });
        res.end(JSON.stringify(result));
      } catch (err) {
        console.error('[POST] Error:', err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // 3. Resolve Direct MP4 Video URL
  if (pathname === '/api/resolve-video' && req.method === 'GET') {
    const videoUrl = parsedUrl.query.url;
    if (!videoUrl) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'url parameter is required' }));
      return;
    }

    try {
      const directVideo = await resolveDirectVideo(videoUrl);
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache, no-store'
      });
      res.end(JSON.stringify({ success: !!directVideo, videoUrl: directVideo }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // 3b. Watchlist / Multi-Account Auto-Feed Endpoints
  if (pathname === '/api/watchlist' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache, no-store' });
    res.end(JSON.stringify(watchlist.getPublicState()));
    return;
  }

  if (pathname === '/api/watchlist/accounts' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { username } = JSON.parse(body || '{}');
        const entry = watchlist.addAccount(username);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, account: entry, state: watchlist.getPublicState() }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  if (pathname.startsWith('/api/watchlist/accounts/') && req.method === 'DELETE') {
    const targetUser = decodeURIComponent(pathname.replace('/api/watchlist/accounts/', ''));
    const updated = watchlist.removeAccount(targetUser);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, state: updated }));
    return;
  }

  if (pathname === '/api/watchlist/config' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        const updated = watchlist.updateConfig(payload);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, state: updated }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  if (pathname === '/api/watchlist/sync' && req.method === 'POST') {
    const result = await watchlist.runSyncNow();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ...result, state: watchlist.getPublicState() }));
    return;
  }

  // 4. Image/Thumbnail Proxy to bypass Instagram CDN referer checks
  if (pathname === '/api/proxy-image' && req.method === 'GET') {
    const targetUrl = parsedUrl.query.url;
    const isDownload = parsedUrl.query.download === '1';
    const filename = (parsedUrl.query.filename || 'instagram_image.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');

    if (!targetUrl || !targetUrl.startsWith('http')) {
      res.writeHead(400);
      res.end('Bad URL');
      return;
    }

    const fetchImage = (imgUrl, redirectsLeft = 3) => {
      const client = imgUrl.startsWith('https') ? https : http;
      client.get(imgUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
          'Referer': 'https://www.instagram.com/'
        }
      }, (proxyRes) => {
        if ([301, 302, 303, 307, 308].includes(proxyRes.statusCode) && proxyRes.headers.location && redirectsLeft > 0) {
          proxyRes.resume();
          return fetchImage(proxyRes.headers.location, redirectsLeft - 1);
        }
        const headers = {
          'Content-Type': proxyRes.headers['content-type'] || 'image/jpeg',
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*'
        };
        if (isDownload) {
          headers['Content-Disposition'] = `attachment; filename="${filename}"`;
        }
        res.writeHead(proxyRes.statusCode, headers);
        proxyRes.pipe(res);
      }).on('error', (e) => {
        if (!res.headersSent) {
          res.writeHead(502);
          res.end('Proxy Error: ' + e.message);
        }
      });
    };

    try {
      fetchImage(targetUrl);
    } catch (err) {
      res.writeHead(500);
      res.end('Proxy Exception');
    }
    return;
  }

  // 4b. Video MP4 Proxy with Range support for <video> playback & Content-Disposition for download
  if (pathname === '/api/proxy-video' && req.method === 'GET') {
    const targetUrl = parsedUrl.query.url;
    const isDownload = parsedUrl.query.download === '1';
    const filename = (parsedUrl.query.filename || 'instagram_reel.mp4').replace(/[^a-zA-Z0-9._-]/g, '_');

    if (!targetUrl || !targetUrl.startsWith('http')) {
      res.writeHead(400);
      res.end('Bad Video URL');
      return;
    }

    const streamVideo = (videoUrl, redirectsLeft = 3) => {
      const client = videoUrl.startsWith('https') ? https : http;
      const reqHeaders = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        'Referer': 'https://www.instagram.com/'
      };
      if (req.headers.range && !isDownload) {
        reqHeaders['Range'] = req.headers.range;
      }

      client.get(videoUrl, { headers: reqHeaders }, (proxyRes) => {
        if ([301, 302, 303, 307, 308].includes(proxyRes.statusCode) && proxyRes.headers.location && redirectsLeft > 0) {
          proxyRes.resume();
          return streamVideo(proxyRes.headers.location, redirectsLeft - 1);
        }

        const headers = {
          'Content-Type': proxyRes.headers['content-type'] || 'video/mp4',
          'Accept-Ranges': proxyRes.headers['accept-ranges'] || 'bytes',
          'Access-Control-Allow-Origin': '*'
        };
        if (proxyRes.headers['content-length']) {
          headers['Content-Length'] = proxyRes.headers['content-length'];
        }
        if (proxyRes.headers['content-range']) {
          headers['Content-Range'] = proxyRes.headers['content-range'];
        }
        if (isDownload) {
          headers['Content-Disposition'] = `attachment; filename="${filename}"`;
        }

        res.writeHead(proxyRes.statusCode, headers);
        proxyRes.pipe(res);
      }).on('error', (e) => {
        if (!res.headersSent) {
          res.writeHead(502);
          res.end('Video Proxy Error: ' + e.message);
        }
      });
    };

    try {
      streamVideo(targetUrl);
    } catch (err) {
      res.writeHead(500);
      res.end('Video Proxy Exception');
    }
    return;
  }

  // 5. Serve Static Frontend Files with Cache-Control headers
  let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(filePath, (readErr, content) => {
      if (readErr) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0'
      });
      res.end(content);
    });
  });
});

server.listen(PORT, '0.0.0.0', () => {
  watchlist.startScheduler();
  console.log(`Instagram Reels Scraper running at: http://localhost:${PORT}`);
});
