const https = require('https');

https.get('https://www.instagram.com/anshaggarwals/', {
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9'
  }
}, res => {
  let html = '';
  res.on('data', c => html += c);
  res.on('end', () => {
    const pageInfo = html.match(/"page_info"\s*:\s*(\{[^}]+\})/);
    const endCursor = html.match(/"end_cursor"\s*:\s*"([^"]+)"/);
    const hasNext = html.match(/"has_next_page"\s*:\s*(true|false)/);
    const pk = html.match(/"pk"\s*:\s*"(\d+)"/);

    console.log('page_info:', pageInfo ? pageInfo[1] : null);
    console.log('end_cursor:', endCursor ? endCursor[1] : null);
    console.log('has_next_page:', hasNext ? hasNext[1] : null);
    console.log('User PK:', pk ? pk[1] : null);

    // Look for all occurrences of polaris or timeline
    const allPk = [...html.matchAll(/"pk":"(\d+)"/g)].map(m => m[1]);
    console.log('All unique PKs count:', new Set(allPk).size);
  });
});
