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
  const initialRows=await table.locator('tbody tr').count();
  assert.equal(initialRows,180);
  assert.deepEqual(await table.locator('tbody tr').nth(109).locator('td').allTextContents(),['109','100','168','68']);
  await run(99);
  const points=await run(100);
  await demand.waitFor({state:'attached',timeout:20000});
  await table.locator('xpath=ancestor::details/summary').click();
  await page.waitForFunction(()=>[...document.querySelectorAll('table')].some(t=>/Occupied ICU beds/i.test(t.caption?.textContent||'')&&t.tBodies[0].rows.length===180));
  const cells=await table.locator('tbody tr').evaluateAll(rows=>rows.map(row=>[...row.cells].map(td=>Number(td.textContent.replace(/[^0-9-]/g,'')))));
  assert.equal(cells.length,points.length);
  for(const p of points) {
    assert.deepEqual(cells[p.day],[p.day,Math.round(p.value),Math.round(p.demand),Math.round(p.demand-p.value)]);
    assert.ok(Math.abs(p.value-Math.min(100,p.demand))<1e-6);
  }
  const peak=points.reduce((a,b)=>a.demand>b.demand?a:b);
  assert.deepEqual([peak.day,Math.round(peak.value),Math.round(peak.demand)], [109,100,168]);
  const hospital=page.locator('div.rounded-lg').filter({has:page.locator('svg#hospitalized')}).filter({has:page.locator('table')}).last();
  assert.match(await page.locator('[role=tooltip]').filter({hasText:'day 23'}).innerText(), /7 days before/);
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
  const saturated=points.filter(x=>x.demand>100);
  assert.deepEqual([saturated[0].day,saturated.at(-1).day,saturated.length],[78,145,68]);
  assert.notEqual(await demand.getAttribute('d'),await card.locator('.simulation-value').getAttribute('d'));
  const peakY=await demand.evaluate(node=>node.getBBox().y);
  assert.ok(peakY>0);
  await table.locator('xpath=ancestor::details/summary').click();
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({path:directory+'/icu-chart.png',timeout:30000});
  return {day:peak.day,demand:peak.demand,occupied:peak.value,waiting:peak.demand-peak.value,daysFull:saturated.length,pointsChecked:cells.length};
}
async function main(){
 assert.equal(process.env.VERCEL_ENV,'preview');
 const out='report';
 await fs.mkdir(out,{recursive:true});
 const browser=await openBrowser();
 try{
   const page=await browser.newPage({locale:'en',viewport:{width:420,height:900}});
   const result=await verify(page,'https://epy-model-seven.vercel.app',out);
   await fs.writeFile(out+'/result.json',JSON.stringify(result,null,2));
   await fs.writeFile(out+'/index.html','<!doctype html><meta charset="utf-8"><title>Verificación UCI</title><h1>Gráfico UCI en producción</h1><p><a href="result.json">Resultado del escenario de 180 días</a></p><img alt="Gráfico de demanda y ocupación en producción" src="icu-chart.png">');
 }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
