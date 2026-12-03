'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const server = http.createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) {
    response.writeHead(403).end();
    return;
  }
  try {
    const data = await fs.readFile(file);
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
    response.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    response.end(data);
  } catch {
    response.writeHead(404).end();
  }
});

async function selectPickup(page, name, type) {
  await page.locator('#pickupLocation').fill(name);
  const match = page.locator('#pickupLocationSugs [data-pickup-type="' + type + '"]').getByText(name, { exact: true }).first();
  await match.click();
  assert.equal(await page.locator('#pickupLocation').inputValue(), name);
}

function addDonor(page) {
  return page.evaluate(() => {
    const donor = Object.assign(makeDonor(), { status: 'planning' });
    donors.push(donor);
    openDonor(donor.id);
    return donor.id;
  });
}

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ serviceWorkers: 'block' });
    page.setDefaultTimeout(15000);
    const origin = 'http://127.0.0.1:' + server.address().port;
    await page.route(/^https?:/, route =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.addInitScript({ path: path.join(__dirname, 'fixtures', 'research-firebase.js') });
    await page.goto(origin);
    await page.waitForFunction(() => window.PDXCoolingTimeout?.pickupChanged && document.getElementById('pickupLocation'));
    await page.locator('#cloudAuthGate.hidden').waitFor({ state: 'attached' });
    const locations = await page.evaluate(() => ({
      noMorgue: dirs.hospitals.find(x => x.code === 'MTH').name,
      withMorgue: dirs.hospitals.find(x => x.code === 'KSS').name,
      funeralHome: dirs.funerals[0].name
    }));
    const id = await addDonor(page);
    const status = page.getByRole('checkbox', { name: 'Not in cooling', includeHidden: true });
    const warning = page.locator('#pickupMorgueWarning');
    const time = page.locator('#confirmedCoolingTime');

    // A coordinator sees the warning at pickup even before enabling optional timing.
    assert.equal(await page.locator('#timingSectionEnabled').isChecked(), false);
    await selectPickup(page, locations.noMorgue, 'h');
    await warning.waitFor({ state: 'visible' });
    assert.match(await warning.innerText(), /no morgue|does not have a morgue/i);
    assert.equal(await status.isChecked(), true);
    assert.equal(await page.evaluate(() => PDXCoolingTimeout.timeoutHours(cur())), 15);

    for (const [name, type] of [[locations.withMorgue, 'h'], [locations.funeralHome, 'f']]) {
      await selectPickup(page, name, type);
      assert.equal(await status.isChecked(), false);
      assert.equal(await warning.isHidden(), true);
      await selectPickup(page, locations.noMorgue, 'h');
      assert.equal(await status.isChecked(), true);
    }

    await warning.getByRole('button').click();
    assert.equal(await status.isVisible(), true);
    assert.equal(await time.isDisabled(), true);
    assert.equal(await time.getAttribute('placeholder'), 'Not in cooling');
    await page.locator('#deathDate').fill('2026-12-03');
    await page.locator('#tod').fill('0900');
    await page.locator('#tod').press('Tab');
    const deadline = page.locator('#timeout');
    const formatDeadline = (hours, minutes) => page.evaluate(([h, m]) =>
      datefmt(new Date(2026, 11, 4, h, m)), [hours, minutes]);
    assert.equal(await deadline.textContent(), await formatDeadline(0, 0));
    await status.uncheck();
    assert.equal(await deadline.textContent(), await formatDeadline(9, 0));
    await time.fill('0000');
    await time.press('Tab');
    assert.equal(await page.evaluate(() => cur().confirmedCoolingTime), '0000');
    assert.equal(await page.evaluate(() => PDXCoolingTimeout.timeoutHours(cur())), 24);

    await selectPickup(page, locations.funeralHome, 'f');
    assert.equal(await warning.isHidden(), true);
    assert.equal(await time.inputValue(), '0000');
    await selectPickup(page, locations.noMorgue, 'h');
    assert.equal(await warning.isVisible(), true);
    assert.equal(await status.isChecked(), false);
    assert.equal(await time.inputValue(), '0000');

    await addDonor(page);
    await selectPickup(page, 'Portland Adventist Medical Center', 'h');
    assert.equal(await status.isChecked(), true);
    assert.match(await warning.innerText(), /no morgue|does not have a morgue/i);
    await selectPickup(page, locations.withMorgue, 'h');
    assert.equal(await time.inputValue(), '');
    assert.equal(await status.isChecked(), false);
    assert.equal(await warning.isHidden(), true);
    await page.evaluate(id => openDonor(id), id);
    assert.equal(await status.isChecked(), false);
    assert.equal(await warning.isVisible(), true);
    assert.equal(await time.inputValue(), '0000');
    await page.waitForFunction(async id => {
      const saved = await firebase.firestore().collection('donors').doc(id).get();
      return saved.data()?.confirmedCoolingTime === '0000' && saved.data()?.notInCooling === false;
    }, id);
    console.log('PASS: visible pickup warning, automatic reset, manual override, and saved donor cooling time');
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
