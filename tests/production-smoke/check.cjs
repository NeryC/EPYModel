const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require('playwright-core');
const serverChromium = require('@sparticuz/chromium');
const path=require('node:path');
const {tmpdir}=require('node:os');
async function openBrowser(){
  const buildDir=path.dirname(require.resolve('@sparticuz/chromium'));
  const lambdaFS=require(path.join(buildDir,'lambdafs.js')).default;
  await lambdaFS.inflate(path.join(buildDir,'../bin/al2023.tar.br'));
  const libraryPath=path.join(tmpdir(),'al2023/lib');
  const env={...process.env, LD_LIBRARY_PATH:[libraryPath,process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),FONTCONFIG_PATH:path.join(tmpdir(),'fonts')};
  const args=serverChromium.args.filter(arg=>!['--disable-web-security','--disable-site-isolation-trials','--allow-running-insecure-content','--ignore-certificate-errors'].includes(arg));
  return chromium.launch({args,env,executablePath:await serverChromium.executablePath(),headless:true});
}

async function simulate(page, capacity) {
  await page.locator('#uci_input').fill(String(capacity));
  const responsePromise = page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === 'GET' &&
      url.pathname.endsWith('/api/v1/simulations') &&
      url.searchParams.get('UCI_threshold') === String(capacity);
  }, { timeout: 55000 });
  const [response] = await Promise.all([responsePromise, page.locator('form button[type=submit]').click()]);
  assert.equal(response.status(), 200, 'HTTP de simulación');
  const {data, success} = await response.json();
  assert.equal(success, true);
  assert.equal(data.uci.length, 180);
  const series=Object.entries(data).filter(([key,rows]) => Array.isArray(rows) && rows.length===180 && rows[0]?.day===0);
  assert.equal(series.length,8);
  await page.waitForFunction(series=>series.every(([key,points])=>{
    const svg=document.getElementById(key);
    const rows=Array.from(svg?.closest('div.rounded-lg')?.querySelectorAll('tbody tr') || []);
    const path=svg?.querySelector('.simulation-value')?.getAttribute('d')||'';
    return (path.match(/L/g)||[]).length===179 && !path.includes('C') &&
      rows.length===(key==='uci'?180:19) && rows.every(row=>{
        const point=points[Number(row.cells[0].textContent)];
        const val=i=>Number(row.cells[i].textContent.replace(/\D/g,''));
        return point && val(1)===Math.round(point.value) && (key!=='uci'||(val(2)===Math.round(point.demand)&&val(3)===Math.round(point.demand-point.value)));
      });
  }),series,{timeout:30000});
  const peak = Math.max(...data.uci.map(point => point.value));
  assert.ok(peak <= capacity);
  const firstDeaths = data.cumulative_deaths[0].value;
  const lastDeaths = data.cumulative_deaths.at(-1).value;
  const query = new URL(response.url());
  const deathTable = page.locator('table').filter({has: page.locator('caption', {hasText: /muertes|deaths/i})});
  await page.waitForFunction(expected => [...document.querySelectorAll('table')].some(table =>
    /muertes|deaths/i.test(table.caption?.textContent || '') &&
    Number(table.querySelector('tbody tr:last-child td:last-child')?.textContent.replace(/\D/g,'')) === expected
  ), Math.round(lastDeaths));
  await deathTable.locator('xpath=ancestor::details/summary').click();
  const displayed = await deathTable.locator('tbody tr:last-child td:last-child').innerText();
  assert.equal(Number(displayed.replace(/\D/g, '')), Math.round(lastDeaths));
  await deathTable.locator('xpath=ancestor::details/summary').click();
  await page.screenshot({path: 'report/camas-' + capacity + '.png', fullPage:true});
  return {capacity, peak, newDeaths:lastDeaths-firstDeaths, firstDeaths,
    otherInputs: ['Rt','V_filtered','lambda_I_to_H'].map(key => query.searchParams.get(key)),
    apiOrigin:query.origin};
}
async function main() {
  assert.equal(process.env.VERCEL_ENV, 'preview', 'Verificación exclusiva de vista previa');
  await fs.mkdir('report', {recursive:true});
  const browser=await openBrowser();
  try {
    const page=await browser.newPage({locale:'es-PY',viewport:{width:1366,height:920}});
    const site='https://epy-model-seven.vercel.app/Simulador';
    const response=await page.goto(site,{waitUntil:'load',timeout:60000});
    assert.equal(response.status(),200);
    await page.locator('#uci_input').waitFor({timeout:60000});
    const dictionary=await page.request.get('https://epy-model-seven.vercel.app/locales/es/common.json');
    assert.match((await dictionary.json())['uci-setting-description'], /los pacientes críticos que esperan/);
    await page.waitForFunction(()=>window.next?.router?.isReady);
    const limited=await simulate(page, 1);
    const spare=await simulate(page, 5000);
    assert.deepEqual(limited.otherInputs,spare.otherInputs);
    assert.equal(limited.firstDeaths,spare.firstDeaths);
    assert.equal(limited.peak,1);
    assert.ok(spare.peak>1 && spare.peak<5000);
    assert.ok(limited.newDeaths>spare.newDeaths);
    const result=JSON.stringify({site,limited,spare},null,2);
    console.log(result);
    await fs.writeFile('report/result.json', result);
    await fs.writeFile('report/index.html','<!doctype html><html lang="es"><meta charset="utf-8"><title>Prueba del simulador</title><h1>Prueba del simulador en producción</h1><p><a href="result.json">Resultados de los dos escenarios</a></p><p><a href="camas-1.png">Una cama UCI</a> · <a href="camas-5000.png">5.000 camas UCI</a></p></html>');
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
