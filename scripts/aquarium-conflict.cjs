const assert = require('node:assert/strict');

function record(page, operation) {
  return page.evaluate(operation => new Promise((resolve, reject) => {
    const open = indexedDB.open('after-hours-aquarium', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('records');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('records', operation === 'read' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('records');
      const request = operation === 'read' ? store.get('pond') :
        operation === 'delete' ? store.delete('pond') : store.put({
          version: 1, savedAt: 1, fish: [], experiments: [],
          settings: { lang: 'en', time: 'day', hour: 12, quality: 'low', social: true, speed: 1 },
        }, 'pond');
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), operation);
}

module.exports = async function aquariumConflict(browser, url, viewport, baseline = false) {
  const touch = viewport.width < 500;
  const context = await browser.newContext({
    viewport, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce', locale: 'en-US',
  });
  const errors = [];
  const page = async () => {
    const p = await context.newPage();
    p.on('pageerror', error => errors.push(error.message));
    p.setDefaultTimeout(12000);
    return p;
  };
  const helper = await page();
  const inert = new URL('?storage-fixture', url).href;
  await helper.route(inert, route => route.fulfill({ contentType: 'text/html', body: '<title>Storage fixture</title>' }));
  await helper.goto(inert);
  await record(helper, 'seed');
  const app = async () => {
    const tab = await page();
    await tab.goto(new URL('?lang=en', url).href);
    await tab.locator('#stage[data-ready=true][data-restored=true]').waitFor();
    assert.equal(await tab.locator('#time').inputValue(), 'day');
    return tab;
  };
  const on = (tab, selector, action = touch ? 'tap' : 'click') => tab.locator(selector)[action]();
  const storedTime = () => record(helper, 'read').then(value => value?.settings.time);
  const poll = async expected => {
    for (let attempt = 0; attempt < 160; attempt++) {
      if (await storedTime() === expected) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(await storedTime(), expected);
  };
  try {
    const first = await app();
    const second = await app();
    assert.equal(new URL(first.url()).origin, new URL(second.url()).origin);
    await first.locator('#time').selectOption('midnight');
    await poll('midnight');
    // Keep an unrelated draft setting in the second tab and exercise its next
    // automatic visibility save through the actual application handler.
    await second.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
    });
    if (baseline) {
      await on(second, '[data-action="lang:pl"]');
      await poll('day');
      assert.equal((await record(helper, 'read')).settings.lang, 'pl');
    } else {
      await second.locator('#storage-replace:visible').waitFor();
      await on(second, '[data-action="lang:pl"]');
      assert.equal(await second.locator('html').getAttribute('lang'), 'pl');
      assert.equal(await storedTime(), 'midnight');
      const reviewed = await record(helper, 'read');

      await first.locator('#time').selectOption('gold');
      await poll('gold');
      await on(second, '#storage-replace');
      await second.waitForFunction(() => /ponownie|again/.test(document.querySelector('#storage-message').textContent));
      await second.locator('#storage-replace:not([disabled])').waitFor();
      assert.equal(await storedTime(), 'gold');
      assert.notEqual((await record(helper, 'read')).revision, reviewed.revision);

      await record(helper, 'delete');
      await first.locator('#time').selectOption('morning');
      await first.locator('#storage-replace:visible').waitFor();
      assert.equal(await record(helper, 'read'), undefined);
      assert.equal(await first.locator('#time').inputValue(), 'morning');
      await on(first, '#storage-replace');
      await poll('morning');
    }
    assert.deepEqual(errors, []);
    return { viewport, baseline, storedTime: await storedTime(), pageErrors: errors.length };
  } finally { await context.close(); }
};
