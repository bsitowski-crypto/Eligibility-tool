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

async function select(page,query,type){
  await page.locator('#pickupLocation').fill(query);
  const match=page.locator('#pickupLocationSugs [data-pickup-type="'+type+'"]').first();
  await match.waitFor({state:'visible'});
  await match.click();
}
async function main(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch();
    const page=await browser.newPage({serviceWorkers:'block'});
    page.setDefaultTimeout(15000);
    const origin='http://127.0.0.1:'+server.address().port;
    await page.route(/^https?:/,route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.addInitScript({path:path.join(__dirname,'fixtures','research-firebase.js')});
    await page.goto(origin);
    await page.waitForFunction(()=>window.PDXCoolingTimeout?.pickupChanged&&document.getElementById('pickupLocation'));
    await page.locator('#cloudAuthGate.hidden').waitFor({state:'attached'});
    const locations=await page.evaluate(()=>{
      const h=dirs.hospitals.find(x=>x.code==='MTH');
      const good=dirs.hospitals.find(x=>x.code==='KSS');
      const f=dirs.funerals[0];
      if(!h||!good||!f)throw Error('Missing directory fixtures');
      return {h:h.name,good:good.name,f:f.name};
    });
    const fresh=()=>page.evaluate(()=>{const d=Object.assign(makeDonor(),{status:'planning'});donors.push(d);openDonor(d.id);return d.id});
    const id=await fresh();
    await select(page,locations.h,'h');
    assert.equal(await page.locator('#notInCooling').isChecked(),true);
    assert.match(await page.locator('#pickupMorgueWarning').innerText(),/does not have a morgue/i);
    assert.equal(await page.evaluate(()=>cur().notInCooling),true);
    assert.equal(await page.evaluate(()=>PDXCoolingTimeout.timeoutHours(cur())),15);
    await select(page,locations.f,'f');
    assert.equal(await page.locator('#notInCooling').isChecked(),false);
    assert.equal(await page.locator('#pickupMorgueWarning').isHidden(),true);
    await select(page,locations.h,'h');
    await page.locator('#notInCooling').uncheck();
    assert.equal(await page.evaluate(()=>cur().notInCooling),false);
    assert.equal(await page.locator('#pickupMorgueWarning').isVisible(),true);
    await fresh();
    await select(page,locations.good,'h');
    assert.equal(await page.locator('#notInCooling').isChecked(),false);
    assert.equal(await page.locator('#pickupMorgueWarning').isHidden(),true);
    await page.evaluate(id=>openDonor(id),id);
    assert.equal(await page.locator('#notInCooling').isChecked(),false);
    assert.equal(await page.locator('#pickupMorgueWarning').isVisible(),true);
    console.log('PASS: real pickup selection, 15-hour timeout, funeral reset, manual override and reopening');
  }finally{if(browser)await browser.close();server.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
