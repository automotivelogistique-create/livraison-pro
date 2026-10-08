import puppeteer from 'puppeteer';
import fs from 'fs';

const execPath = 'C:\\Users\\soufien\\.cache\\puppeteer\\chrome\\win64-154.0.8037.57\\chrome-win64\\chrome.exe';

const logs = [];

const browser = await puppeteer.launch({
  headless: true,
  executablePath: execPath,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
  timeout: 10000,
});

const page = await browser.newPage();
page.on('console', msg => logs.push(`[console.${msg.type()}] ${msg.text()}`));
page.on('pageerror', error => logs.push(`PAGEERROR: ${error.message}\n${error.stack}`));
page.on('requestfailed', req => { const f = req.failure(); if (f) logs.push(`REQFAIL: ${req.url()} - ${f.errorText}`); });

try {
  logs.push('Navigating...');
  await page.goto('http://localhost:3000/sessions', { waitUntil: 'networkidle0', timeout: 20000 });
  logs.push('Navigated');
  await page.waitForTimeout(3000);
  
  const content = await page.content();
  logs.push(`Content length: ${content.length}`);
  logs.push(`Has "Sessions de livraison": ${content.includes('Sessions de livraison')}`);
  logs.push(`Has "Erreur": ${content.includes('Erreur')}`);
  
  const title = await page.title();
  logs.push(`Page title: ${title}`);
} catch (e) {
  logs.push(`FATAL: ${e.message}`);
} finally {
  await browser.close();
  logs.push('Browser closed');
}

fs.writeFileSync('test-results.txt', logs.join('\n'));
process.exit(0);
