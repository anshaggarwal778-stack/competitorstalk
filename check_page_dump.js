const puppeteer = require('puppeteer-core');
const fs = require('fs');

async function testWhatPageIsLoaded() {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled',
      '--window-size=1280,900'
    ]
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36');

  console.log('Navigating to anshaggarwals...');
  const res = await page.goto('https://www.instagram.com/anshaggarwals/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  console.log('HTTP Status:', res.status());
  console.log('Final URL:', page.url());
  const content = await page.content();
  console.log('Content length:', content.length);
  console.log('Title:', await page.title());
  fs.writeFileSync('page_dump.html', content);
  console.log('Saved page_dump.html');
  await browser.close();
}

testWhatPageIsLoaded().catch(console.error);
