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


async function verify(page, origin, directory) {
  const site=origin+'/en/Simulador';
  await page.goto(site,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>window.next?.router?.isReady === true,null,{timeout:60000});
  const chart=page.locator('svg#uci');
  const card=page.locator('div.rounded-lg').filter({has:chart}).filter({has:page.locator('table')}).last();
  const table=card.locator('table');
  const demand=card.locator('path.icu-demand');
  const form=page.locator('form').filter({has:page.locator('#uci_input')});
  await page.locator('#uci_input').waitFor({timeout:60000});
  async function run(capacity) {
    await form.locator('#uci_input').fill(String(capacity));
    await form.locator('#uci_input').press('Tab');
    const [res]=await Promise.all([page.waitForResponse(r=>{
      const url=new URL(r.url());
      return url.pathname.endsWith('/api/v1/simulations') && url.searchParams.get('UCI_threshold')===String(capacity);
    },{timeout:55000}),form.locator('button[type="submit"]').click()]);
    assert.equal(res.status(),200);
    const body=await res.json();assert.equal(body.success,true);
    const data=body.data;
    const series=Object.entries(data).filter(([key,rows]) => Array.isArray(rows) && rows.length===180 && rows[0]?.day===0);
  assert.equal(series.length,8);
  await page.waitForFunction(series=>series.every(([key,points])=>{
    const svg=document.getElementById(key);
    const rows=Array.from(svg?.closest('div.rounded-lg')?.querySelectorAll('tbody tr') || []);
    const path=svg?.querySelector('.simulation-value')?.getAttribute('d')||'';
    return (path.match(/L/g)||[]).length===179 && !path.includes('C') &&
      rows.length===((key==='uci'||key==='hospitalized')?180:19) && rows.every(row=>{
        const point=points[Number(row.cells[0].textContent)];
        const val=i=>Number(row.cells[i].textContent.replace(/\D/g,''));
        if(key==='hospitalized') {
          const icu=series.find(([id])=>id==='uci')[1][point.day];
          const waiting=icu.demand-icu.value;
          if(row.cells.length!==4 || val(2)!==Math.round(point.value-waiting) || val(3)!==Math.round(waiting)) return false;
        }
        return point && val(1)===Math.round(point.value) && (key!=='uci'||(val(2)===Math.round(point.demand)&&val(3)===Math.round(point.demand-point.value)));
      });
  }),series,{timeout:30000});

    return body.data.uci;
  }
  await demand.waitFor({state:'attached',timeout:60000});
  await run(99);
  const points=await run(100);
  const hospital=page.locator('div.rounded-lg').filter({has:page.locator('svg#hospitalized')}).filter({has:page.locator('table')}).last();
  assert.match(await page.locator('[role=tooltip]').filter({hasText:/day 23|día 23/}).innerText(), /7 days before|7 días antes/);
  await hospital.locator('button[aria-haspopup=menu]').click();
  const download=page.waitForEvent('download');
  await hospital.getByRole('menuitem',{name:'csv',exact:true}).click();
  const file=await download;
  const csv=await fs.readFile(await file.path(),'utf8');
  assert.equal(file.suggestedFilename(),'hospitalized.csv');
  const lines=csv.trim().split(/\r?\n/);
  assert.equal(lines[0],'day,hospitalized,ward,waiting');
  assert.equal(lines.length,181);
  for(const line of lines.slice(1)){
    const [day,total,ward,waiting]=line.split(',').map(Number);
    assert.ok(Math.abs(total-ward-waiting)<1e-6);
    assert.ok(Math.abs(waiting-(points[day].demand-points[day].value))<1e-6);
  }
  return {scenarios:2, charts:8, wardDays:points.length,csvDays:lines.length-1};
}
async function main(){
 const pageBrowser=await openBrowser();
 try {
  const page=await pageBrowser.newPage({locale:'en',viewport:{width:1366,height:920}});
  for(const language of ['es','en']){
    const response=await page.request.get('https://epy-model-seven.vercel.app/locales/'+language+'/common.json');
    assert.equal(response.status(),200);
    assert.match((await response.json())['rt-list-description'],/23/);
  }
  const result=await verify(page,'https://epy-model-seven.vercel.app','report');
  await fs.mkdir('report',{recursive:true});
  await fs.writeFile('report/index.html','<pre>'+JSON.stringify(result)+'</pre>');
 } finally {await pageBrowser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});