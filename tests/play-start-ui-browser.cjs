const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { chromium, webkit } = require('playwright');

const origin = 'https://chameleonjp-lab.github.io';
const startTime = Date.parse('2026-12-10T14:59:59Z');
const gamePath = '/songen_wo_kakeyouka/';
const dbName = 'chameleonjp-lab:pre-client-start-backup:v1:songen_wo_kakeyouka';
const modulePath = '/chameleonjp_lab/play-start.js';

async function main() {
  const engine = process.env.BROWSER_ENGINE === 'webkit' ? webkit : chromium;
  const browser = await engine.launch(engine === chromium ? {
    executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'],
  } : {});
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const html = await readFile(resolve(__dirname, '../index.html'), 'utf8');
    const attempts = [];
    const errors = [];
    await context.route('**/*', async route => {
      const u = new URL(route.request().url());
      if (u.origin === origin && u.pathname === gamePath) {
        return route.fulfill({ contentType: 'text/html', body: html });
      }
      if (u.origin === origin && u.pathname === modulePath) {
        attempts.push(u.href);
        return route.fulfill({ contentType: 'text/javascript', body: `
          export const PLAY_START_DURABLE_HANDOFF = 1;
          export function recordPlayStart(slug, receipt) {
            window.calls.push({ slug, receipt, method: 'sync' });
            return false;
          }
          recordPlayStart.durable = async (slug, receipt) => {
            window.calls.push({ slug, receipt, method: 'durable' });
            return new Promise(resolve => { window.acknowledge = resolve; });
          };
        ` });
      }
      if (u.origin === origin && /^\/songen_wo_kakeyouka\/js\/(audio|i18n|messages|participation)\.js$/.test(u.pathname)) {
        return route.fulfill({
          contentType: 'text/javascript',
          body: await readFile(resolve(__dirname, '../js', u.pathname.split('/').pop())),
        });
      }
      // No ranking, analytics, or other requests can leave the browser.
      return route.abort();
    });
    await context.addInitScript(({ startTime }) => {
      const which = new URLSearchParams(location.search).get('window');
      const first = which === 'first';
      window.denyBackupGetter = which === 'second';
      window.localRetry = [];
      const realBackup = window.indexedDB;
      Object.defineProperty(window,'indexedDB',{configurable:true,get(){
        if(window.denyBackupGetter)throw new DOMException('fixture temporarily denies backup access','SecurityError');
        return realBackup;
      }});
      const nativeTimer = window.setTimeout.bind(window);
      window.setTimeout = (fn, delay, ...args) => {
        if (which === 'second' && delay === 15_000 && typeof fn === 'function') {
          window.localRetry.push(()=>fn(...args));
          return 1;
        }
        return nativeTimer(fn,delay,...args);
      };
      Date.now = () => startTime + (first ? 0 : 120000);
      Object.defineProperty(navigator, 'onLine', { get: () => !first });
      const original = Storage.prototype.setItem;
      window.seedFixtureReceipt=(key, value)=>original.call(localStorage,key,value);
      Storage.prototype.setItem = function (key, value) {
        if (String(key).startsWith('songen_wo_kakeyouka:play-start-handoff:v1:')) {
          throw new DOMException('play-start quota', 'QuotaExceededError');
        }
        return original.call(this, key, value);
      };
      window.calls = [];
      window.countWarnings = [];
      window.addEventListener('songen_wo_kakeyouka-count-warning', e => window.countWarnings.push(e.detail.code));
    }, { startTime });
    async function open(label) {
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin + gamePath + '?window=' + label);
      return page;
    }
    const backup = page => page.evaluate(async dbName => {
      const req = indexedDB.open(dbName);
      const db = await new Promise((resolve, reject) => {
        req.onupgradeneeded = () => req.transaction.abort();
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result);
      }).catch(e => {
        if (e?.name === 'AbortError') return null;
        throw e;
      });
      if (!db) return [];
      try {
        const store = db.transaction('receipts').objectStore('receipts');
        const get = method => new Promise((resolve, reject) => {
          const r = store[method]();
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const [ids, rows] = await Promise.all([get('getAllKeys'), get('getAll')]);
        return ids.map((id, i) => ({ id, ...JSON.parse(rows[i]) }));
      } finally { db.close(); }
    }, dbName);
    async function until(read, predicate) {
      for (let i = 0; i < 80; ++i) {
        const value = await read();
        if (predicate(value)) return value;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      assert.fail('Expected durable receipt transition did not occur');
    }
    const first = await open('first');
    await first.fill('#playerNameInput', '');
    await first.click('#homeCpuBtn');
    assert.deepEqual(await backup(first), [], 'CPU setup must not count a match');
    await first.click('#setupStartBtn');
    await first.locator('#countdown.active').waitFor({ state: 'visible' });
    assert.deepEqual(await backup(first), [], 'countdown must not count a match');
    await first.locator('#countdown').waitFor({ state: 'hidden' });
    const [row] = await until(() => backup(first), rows => rows.length === 1);
    assert.match(row.id, /^[a-f0-9-]{36}$/);
    assert.equal(row.startedAt, startTime);
    assert.equal(attempts.length, 0);
    await first.close();

    const expected = [{
      slug: 'songen_wo_kakeyouka',
      receipt: { id: row.id, mode: 'default', startedAt: startTime },
      method: 'durable',
    }];
    const second = await open('second');
    await second.waitForFunction(() => window.localRetry.length === 1, undefined, {timeout:5000});
    assert.deepEqual(await second.evaluate(() => window.calls), []);
    assert.equal(attempts.length,0,'backup access denied must not load or start a shared transfer');
    await second.evaluate(()=>{
      window.denyBackupGetter=false;
      window.localRetry.shift()();
    });
    await second.waitForFunction(() => typeof window.acknowledge === 'function');
    assert.deepEqual(await second.evaluate(() => window.calls), expected);
    assert.deepEqual(await backup(second), [row], 'the source survives until durable ACK');
    await second.evaluate(() => window.acknowledge(false));
    await second.waitForFunction(() => window.countWarnings.includes('start_handoff_deferred'));
    assert.deepEqual(await backup(second), [row], 'a rejected ACK must not clear the source');
    await second.close();

    const third = await open('third');
    await third.waitForFunction(() => typeof window.acknowledge === 'function');
    assert.deepEqual(await third.evaluate(() => window.calls), expected);
    await third.evaluate(() => window.acknowledge(true));
    await until(() => backup(third), rows => rows.length === 0);
    await third.reload();
    await third.locator('#homeCpuBtn').waitFor({ state: 'visible' });
    await third.evaluate(() => window.dispatchEvent(new Event('online')));
    await third.waitForLoadState('networkidle');
    assert.deepEqual(await third.evaluate(() => window.calls), []);
    assert.equal(attempts.length, 2);

    // Emulate a committed transfer to the shared client's IndexedDB with no
    // LocalStorage wake marker. The game must wake it but never mint a new start.
    await third.evaluate(async ({ id, startedAt }) => {
      const req = indexedDB.open('chameleonjp-lab-play-start-fallback-v1');
      const db = await new Promise((resolve, reject) => {
        req.onupgradeneeded = () => req.result.createObjectStore('receipts', { keyPath: 'id' });
        req.onerror = () => reject(req.error);
        req.onsuccess = () => resolve(req.result);
      });
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction('receipts', 'readwrite');
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
          tx.objectStore('receipts').put({
            id, slug: 'songen_wo_kakeyouka', mode: 'default', time: startedAt, batch: false,
          });
        });
      } finally { db.close(); }
    }, row);
    const fourth = await open('fourth');
    await until(async () => attempts.length, n => n === 3);
    await fourth.waitForLoadState('networkidle');
    assert.deepEqual(await fourth.evaluate(() => window.calls), [], 'a shared-only wake must not register a second game');
    assert.deepEqual(await backup(fourth), []);
    const conflictingKey='songen_wo_kakeyouka:play-start-handoff:v1:'+row.id;
    await fourth.evaluate(async ({dbName,row,conflictingKey})=>{
      const request=indexedDB.open(dbName,1);
      const db=await new Promise((resolve,reject)=>{
        request.onupgradeneeded=()=>request.result.createObjectStore('receipts');
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
      });
      try {
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('receipts','readwrite');
          tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
          const {id,...rest}=row;
          tx.objectStore('receipts').put(JSON.stringify(rest),id);
        });
      } finally {db.close();}
      window.seedFixtureReceipt(conflictingKey,JSON.stringify({startedAt:row.startedAt+2000,legacyAttempted:false}));
    },{dbName,row,conflictingKey});
    const fifth=await open('fifth');
    await fifth.waitForFunction(()=>window.countWarnings.includes('start_backup_identity_conflict'),undefined,{timeout:5000});
    assert.ok((await fifth.evaluate(()=>window.countWarnings)).every(code=>code!=='start_handoff_deferred'));
    assert.deepEqual(await fifth.evaluate(()=>window.calls),[],'two dates for the same ID must not be recorded');
    assert.equal(await fifth.evaluate(key=>JSON.parse(localStorage.getItem(key)).startedAt,conflictingKey),row.startedAt+2000);
    assert.deepEqual(await backup(fifth),[row],'the original previous-day receipt must also survive');
    assert.deepEqual(errors, []);
    console.log('setup and countdown=0; actual CPU match=1; IDB-only after reopen preserves UUID/JST day; durable ACK clears; no resend; production writes=0');
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
