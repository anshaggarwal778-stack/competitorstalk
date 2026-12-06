const https = require('https');

async function testEndpoint(url, headers = {}) {
  return new Promise((resolve) => {
    https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        'x-ig-app-id': '936619743392459',
        'Accept': '*/*',
        ...headers
      }
    }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          url: url.substring(0, 80),
          statusCode: res.statusCode,
          length: data.length,
          snippet: data.slice(0, 200)
        });
      });
    }).on('error', e => resolve({ url, error: e.message }));
  });
}

async function run() {
  const userId = '64143436953';
  console.log(await testEndpoint(`https://www.instagram.com/api/v1/feed/user/${userId}/?count=50`));
  console.log(await testEndpoint(`https://www.instagram.com/graphql/query/?query_hash=69cba40317214236af40e7efa697781d&variables=%7B%22id%22%3A%22${userId}%22%2C%22first%22%3A50%7D`));
  console.log(await testEndpoint(`https://www.instagram.com/graphql/query/?query_hash=e74f297b49d3f6b1718107d64f77d816&variables=%7B%22id%22%3A%22${userId}%22%2C%22first%22%3A50%7D`));
}

run();
