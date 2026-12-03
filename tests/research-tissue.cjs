'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const { PDFDocument, decodePDFRawStream } = require('../vendor/pdf-lib.min.js');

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

function newCase(page, attributes) {
  return page.evaluate(values => {
    const donor = Object.assign(makeDonor(), { status: 'planning' }, values);
    donors.push(donor);
    openDonor(donor.id);
    return donor.id;
  }, attributes);
}

const recovery = page => page.evaluate(() => getRecovery());
const auth = page => page.locator('#researchAuthorization');
const inline = (page, id) => page.locator('#research_' + id);
const processor = (page, id) => page.locator('.processor-radio[value="' + id + '"]');

async function addResearch(page, id) {
  if (await page.locator('#researchPicker').isHidden()) await page.locator('#addResearchTissue').click();
  await page.locator('#researchChoice').selectOption(id);
  await page.locator('#researchAddConfirm').click();
}

async function assertMarked(page, id) {
  const value = await recovery(page);
  assert.equal(value.researchAuthorized, true);
  assert.equal(value.research.filter(item => item === id).length, 1, id + ' research designation');
  assert.equal(value.selected.filter(item => item === id).length, 1, id + ' recovery count');
  assert.ok(!value.selected.includes(id.replace('LeMaitre', 'Artivion')), 'two processors selected');
}

async function supplyPull(page) {
  return page.evaluate(() => {
    buildSupplies(getRecovery());
    return { items: latestSupplyItems, cultures: PDXBladeCultureFix.cultureTotals(getRecovery()) };
  });
}

async function casePdfText(page) {
  await page.getByRole('button', { name: /^Validate Recovery Plan$/i }).click();
  assert.equal(await page.locator('#validation .bad').allTextContents().then(v => v.join('\n')), '');
  await page.getByRole('button', { name: /^Print Case Document$/i }).click();
  const link = page.locator('[data-pdx-open][href^="blob:"]');
  await link.waitFor();
  const bytes = await link.evaluate(async anchor =>
    Array.from(new Uint8Array(await (await fetch(anchor.href)).arrayBuffer())));
  const pdf = await PDFDocument.load(Uint8Array.from(bytes));
  const lines = [];
  // The planner embeds standard PDF fonts. pdf-lib writes their text as hex strings.
  for (const pdfPage of pdf.getPages()) {
    const streams = pdfPage.node.Contents();
    for (let i = 0; i < streams.size(); i++) {
      const content = Buffer.from(decodePDFRawStream(streams.lookup(i)).decode()).toString('latin1');
      for (const match of content.matchAll(/<([\da-f]+)>\s*Tj/gi)) {
        lines.push(Buffer.from(match[1], 'hex').toString('latin1'));
      }
    }
  }
  await page.locator('[data-pdx-print-close]').click();
  return lines.join(' ').replace(/\s+/g, ' ');
}

async function testResearch(page) {
  const id = await newCase(page, {
    age: '71', sex: 'male', forProfit: 'no', organDonor: 'yes', heartLungsTransplant: 'yes',
    recovery: { initialized: true, sides: [], selected: [] }
  });
  assert.equal((await recovery(page)).researchAuthorized, false);
  for (const graft of ['heartLeMaitre', 'aiLeMaitre']) {
    assert.equal(await processor(page, graft).count(), 0);
  }
  await page.locator('#addResearchTissue').click();
  assert.deepEqual(await page.locator('#researchChoice option').allTextContents(), ['LeMaitre Heart', 'LeMaitre AI']);
  await page.locator('#researchAddConfirm').click();
  assert.deepEqual((await recovery(page)).research, []);
  await auth(page).check();
  await addResearch(page, 'heartLeMaitre');
  await addResearch(page, 'heartLeMaitre');
  await addResearch(page, 'aiLeMaitre');
  for (const graft of ['heartLeMaitre', 'aiLeMaitre']) await assertMarked(page, graft);
  const warnings = await page.locator('#researchWarnings').innerText();
  assert.match(warnings, /age/i);
  assert.match(warnings, /for-profit/i);
  assert.match(warnings, /transplant/i);
  const printed = await casePdfText(page);
  assert.match(printed, /LeMaitre Heart \(Research\)/i);
  assert.match(printed, /LeMaitre AI \(Research\)/i);
  console.log('PASS: restricted Heart and AI, authorization, all standard warnings, duplicate prevention and generated PDF');

  const blankId = await newCase(page, { age: '' });
  assert.equal((await recovery(page)).researchAuthorized, false);
  assert.deepEqual((await recovery(page)).research, []);
  await page.evaluate(savedId => openDonor(savedId), id);
  for (const graft of ['heartLeMaitre', 'aiLeMaitre']) await assertMarked(page, graft);
  await page.evaluate(() => screenDonor());
  await assertMarked(page, 'heartLeMaitre');
  await auth(page).uncheck();
  const cleared = await recovery(page);
  assert.deepEqual(cleared.research, []);
  assert.ok(!cleared.selected.includes('heartLeMaitre') && !cleared.selected.includes('aiLeMaitre'));
  await page.evaluate(savedId => openDonor(savedId), blankId);
  assert.equal((await recovery(page)).researchAuthorized, false);
  assert.deepEqual((await recovery(page)).research, []);
  console.log('PASS: blank-donor isolation, reopening, re-screen and withdrawing authorization');

  await newCase(page, { age: '35', sex: 'male' });
  await auth(page).check();
  for (const graft of ['heartLeMaitre', 'aiLeMaitre']) {
    const box = inline(page, graft);
    assert.equal(await box.isChecked(), false);
    await processor(page, graft).check();
    const standard = await supplyPull(page);
    assert.ok(standard.items.some(item => item.n === 'LeMaitre Shipping Box'), 'missing packaging');
    assert.ok(standard.items.some(item => item.n === 'Universal Kit'), 'missing LeMaitre kit');
    assert.ok(standard.items.some(item => item.n === 'TSB'), 'missing culture tube pull');
    await processor(page, graft.replace('LeMaitre', 'Artivion')).check();
    await box.check();
    await assertMarked(page, graft);
    assert.deepEqual(await supplyPull(page), standard);
    await box.uncheck();
    assert.ok((await recovery(page)).selected.includes(graft));
    assert.ok(!(await recovery(page)).research.includes(graft));
  }
  await inline(page, 'heartLeMaitre').check();
  assert.ok(!(await recovery(page)).selected.includes('radius'));
  await page.evaluate(() => {
    document.getElementById('funeral').value = 'direct';
    screenDonor();
  });
  assert.ok((await recovery(page)).selected.includes('radius'), 'refresh must select newly eligible standard grafts');
  await assertMarked(page, 'heartLeMaitre');
  console.log('PASS: inline toggles, processor exclusivity, packaging, supplies, cultures and standard re-screen defaults');

  await newCase(page, { age: '35', sex: 'male', forProfit: 'no' });
  assert.equal(await inline(page, 'heartLeMaitre').isChecked(), false);
  assert.ok(!(await recovery(page)).selected.includes('heartLeMaitre'));
  await auth(page).check();
  await inline(page, 'heartLeMaitre').check();
  await assertMarked(page, 'heartLeMaitre');
  assert.match(await page.locator('#researchWarnings').innerText(), /for-profit/i);
  await inline(page, 'heartLeMaitre').uncheck();
  assert.ok(!(await recovery(page)).selected.includes('heartLeMaitre'));

  const corruptId = await newCase(page, {
    age: '35', sex: 'female', recovery: {
      initialized: true, selected: ['heartLeMaitre'], sides: [], research: ['heartLeMaitre'], researchAuthorized: false
    }
  });
  assert.equal((await recovery(page)).researchAuthorized, false);
  assert.deepEqual((await recovery(page)).research, []);
  assert.ok(!(await recovery(page)).selected.includes('heartLeMaitre'), 'unauthorized research became standard');
  await page.evaluate(savedId => openDonor(savedId), blankId);
  await page.evaluate(savedId => openDonor(savedId), corruptId);
  assert.ok(!(await recovery(page)).selected.includes('heartLeMaitre'));
  assert.deepEqual((await recovery(page)).research, []);
  console.log('PASS: in-range standard exclusion and safe restore of an unauthorized research record');

  for (const sex of ['male', 'female']) {
    await newCase(page, { age: '70', sex });
    assert.equal((await recovery(page)).researchAuthorized, false);
    assert.equal(await processor(page, 'heartLeMaitre').count(), 1);
    assert.equal(await inline(page, 'heartLeMaitre').isChecked(), false);
    await processor(page, 'heartLeMaitre').check();
    assert.ok((await recovery(page)).selected.includes('heartLeMaitre'));
  }
  console.log('PASS: standard Heart eligibility through age 70 for both sexes');
}

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    const options = process.env.RESEARCH_BROWSER_PATH ? { executablePath: process.env.RESEARCH_BROWSER_PATH } : {};
    browser = await chromium.launch(options);
    const page = await browser.newPage({ serviceWorkers: 'block' });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
    page.on('dialog', dialog => dialog.dismiss());
    const origin = 'http://127.0.0.1:' + server.address().port;
    await page.route(/^https?:/, route =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.addInitScript({ path: path.join(__dirname, 'fixtures', 'research-firebase.js') });
    await page.goto(origin);
    await page.waitForFunction(() =>
      window.PDXResearchTissue?.ready && window.PDXPostAutopsyRules && window.printNow?.__pdxPdfShare);
    await page.locator('#cloudAuthGate.hidden').waitFor({ state: 'attached' });
    await testResearch(page);
    assert.deepEqual(errors, []);
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
