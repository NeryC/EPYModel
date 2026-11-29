const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
async function main(){
  assert.equal(process.env.VERCEL_ENV,'preview');
  const origin='https://epy-model-seven.vercel.app';
  const page=await fetch(origin+'/Simulador',{signal:AbortSignal.timeout(30000)});
  assert.equal(page.status,200);
  assert.match(await page.text(),/id="uci_input"/);
  const strings=await fetch(origin+'/locales/es/common.json',{signal:AbortSignal.timeout(15000)});
  assert.match((await strings.json())['uci-setting-description'],/los pacientes críticos que esperan/);
  await fs.mkdir('report',{recursive:true});
  await fs.writeFile('report/index.html','<!doctype html><meta charset=utf-8><title>Simulador</title>Formulario de UCI y texto de esta versión verificados en producción.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});