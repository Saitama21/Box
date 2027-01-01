import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const read = name => fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const sw = read('sw.js');
const core = [...sw.match(/const CORE\s*=\s*\[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(x=>x[1]);
const entries = new Set(core);
const root = new URL('../', import.meta.url);
test('manifest and icons have relative scope and valid dimensions',()=>{
  const m=JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.scope,'./'); assert.equal(m.start_url,'./');
  assert.equal(m.display,'standalone'); assert.equal(m.theme_color,'#101216');
  const expected = {'./assets/icons/icon-192.png':192,'./assets/icons/icon-512.png':512,
    './assets/icons/maskable-512.png':512,'./assets/icons/apple-touch-icon.png':180};
  for (const [file,size] of Object.entries(expected)){
    const png=fs.readFileSync(new URL(file,root));
    assert.equal(png.subarray(1,4).toString(),'PNG');
    assert.equal(png.readUInt32BE(16),size); assert.equal(png.readUInt32BE(20),size);
    assert.ok(entries.has(file),file);
  }
  assert.ok(m.icons.some(x=>x.purpose==='maskable'));
});
test('core is unique, scope-relative and physically present',()=>{
  assert.equal(entries.size,core.length);
  for (const file of core) {
    assert.ok(file.startsWith('./') && !file.includes('..'),file);
    assert.ok(fs.existsSync(new URL(file,root)),file);
  }
  for (const folder of ['src','assets']) {
    function walk(dir) {
      for(const d of fs.readdirSync(new URL(dir+'/',root),{withFileTypes:true})){
        const file=path.posix.join(dir,d.name);
        if(d.isDirectory()) walk(file);
        else if(/\.(js|css|svg|png|webp|woff2?)$/.test(file)) assert.ok(entries.has('./'+file),'not cached: '+file);
      }
    }
    walk(folder);
  }
});
test('worker install, scope isolation and cache handshake are present',()=>{
  assert.match(sw,/cache\.addAll\(/);
  assert.match(sw,/self\.skipWaiting\(/);
  assert.match(sw,/self\.clients\.claim\(/);
  assert.match(sw,/CACHE_PREFIX = 'capital-shell:' \+ SCOPE/);
  assert.match(sw,/key\.startsWith\(CACHE_PREFIX\)/);
  assert.match(sw,/CAPITAL_CACHE_STATUS/);
  assert.match(read('src/services/offline.js'),/status\.version === VERSION/);
  assert.match(read('src/services/offline.js'),/status\.missing\.length === 0/);
});
