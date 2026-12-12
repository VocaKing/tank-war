import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
async function walk(dir, prefix = '') {
  const result = [];
  for (const f of await readdir(dir, {withFileTypes:true})) {
    const rel = prefix + f.name;
    if (f.isDirectory()) result.push(...await walk(join(dir,f.name),rel+'/'));
    else if (f.isFile()) result.push(rel);
  }
  return result;
}
const hash = b => createHash('sha256').update(b).digest('hex');
const assets = await walk('public');
let bytes=0;
for(const path of assets) {
  const original=await readFile(join('public',path));
  const packaged=await readFile(join('dist',path));
  if(hash(original)!==hash(packaged)) throw Error('Asset differs: '+path);
  bytes+=original.length;
}
for(const path of ['index.html','balance.html']) {
  const html=await readFile(join('dist',path),'utf8');
  if(!html.includes('/tank-war/assets/')) throw Error('Incorrect asset base in '+path);
}
console.log(JSON.stringify({verifiedPublicFiles:assets.length,verifiedPublicBytes:bytes,entryPages:2},null,2));
