import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const port = Number(process.env.E2E_PORT ?? 3199);
const baseUrl = `http://127.0.0.1:${port}`;
const nextCli = 'node_modules/next/dist/bin/next';

const server = spawn(process.execPath, [nextCli, 'start', '-H', '127.0.0.1', '-p', String(port)], {
  env: {
    ...process.env,
    AUTH_SECRET: process.env.AUTH_SECRET ?? 'e2e-test-secret-with-32-plus-characters',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let logs = '';
server.stdout.on('data', (d) => (logs += d.toString()));
server.stderr.on('data', (d) => (logs += d.toString()));

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // Wait for server startup
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Next server did not become healthy in time:\n${logs}`);
}

let browser;
try {
  await waitForHealth();
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  const email = `e2e-${Date.now()}@example.com`;
  const mainRes = await page.goto(baseUrl, { waitUntil: 'networkidle' });
  assert.equal(mainRes?.headers()['x-content-type-options'], 'nosniff');
  assert.equal(mainRes?.headers()['x-frame-options'], 'DENY');
  assert.ok(mainRes?.headers()['content-security-policy']?.includes("frame-ancestors 'none'"));

  // 1. Register new user
  await page.click('button:has-text("Create account")');
  await page.fill('#name', 'Test Builder');
  await page.fill('#email', email);
  await page.fill('#password', 'StrongPass!123');
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Today\'s ledger');

  // 2. Create habit
  await page.fill('input[aria-label="Habit title"]', 'Ship clean CI checks');
  await page.click('button:has-text("Add habit")');
  await page.waitForSelector('text=Ship clean CI checks');

  // 3. Toggle today's completion and test Edit + Filter + reload persistence
  await page.click('button[aria-label="Toggle Ship clean CI checks"]');
  await page.waitForSelector('text=1/1');
  await page.click('button[aria-label="Edit Ship clean CI checks"]');
  await page.fill('input[aria-label="Edit habit title"]', 'Ship clean CI + CRUD');
  await page.fill('input[aria-label="Edit minutes"]', '35');
  await page.click('button:has-text("Save")');
  await page.waitForSelector('text=Ship clean CI + CRUD');
  await page.click('button:has-text("pending")');
  await page.waitForSelector('text=No pending habits match this view.');
  await page.click('button:has-text("done")');
  await page.waitForSelector('text=Ship clean CI + CRUD');
  await page.click('button:has-text("all")');

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('text=1/1');
  await page.waitForSelector('text=1d streak');
  await page.waitForSelector('text=Ship clean CI + CRUD');

  // 4. Sign out and sign back in
  await page.click('button:has-text("Sign out")');
  await page.waitForSelector('text=Sign in to your ledger');
  await page.fill('#email', email);
  await page.fill('#password', 'StrongPass!123');
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Ship clean CI + CRUD');

  // 5. Remove habit
  await page.click('button[aria-label="Delete Ship clean CI + CRUD"]');
  await page.waitForSelector('text=No habits added yet');

  assert.deepEqual(errors, [], `Browser errors detected: ${errors.join('; ')}`);
  console.log('Playwright Full-Stack Auth + Postgres E2E PASSED (0 console/page errors)');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
