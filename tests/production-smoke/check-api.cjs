const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
async function main(){
  assert.equal(process.env.VERCEL_ENV,'preview');
  const base = 'https://adminrent-frontend-production.up.railway.app/api/v1/';
  const defaults = await fetch(base+'simulation-defaults',{signal:AbortSignal.timeout(30000)});
  assert.equal(defaults.status,200);
  const {data:d}=await defaults.json();
  const results=[];
  for(const beds of [1,5000]){
    const url=new URL('simulations',base);
    url.search=new URLSearchParams({Rt:JSON.stringify(d.Rt),UCI_threshold:String(beds),V_filtered:String(d.V_filtered),lambda_I_to_H:String(d.lambda_I_to_H)});
    const response=await fetch(url,{signal:AbortSignal.timeout(45000)});
    assert.equal(response.status,200);
    const {data}=await response.json();
    assert.equal(data.uci.length,180);
    const peak=Math.max(...data.uci.map(p=>p.value));
    assert.ok(peak<=beds);
    results.push({beds,peak,deaths:data.cumulative_deaths.at(-1).value-data.cumulative_deaths[0].value});
  }
  assert.equal(results[0].peak,1);
  assert.ok(results[1].peak>1 && results[1].peak<5000);
  assert.ok(results[0].deaths>results[1].deaths);
  assert.deepEqual(results.map(r=>[Math.round(r.peak),Math.round(r.deaths)]),[[1,1941],[168,1514]]);
  await fs.mkdir('report',{recursive:true});
  await fs.writeFile('report/index.html','<!doctype html><meta charset="utf-8"><title>API de producción</title><pre>'+JSON.stringify(results,null,2)+'</pre>');
}
main().catch(error=>{console.error(error);process.exitCode=1});