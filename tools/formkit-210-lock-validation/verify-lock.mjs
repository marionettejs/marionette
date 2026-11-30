import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const meta=JSON.parse(readFileSync(new URL('./release-provenance.json',import.meta.url),'utf8'));
assert.equal(meta.officialPublishRun,45333951659);
const version=meta.version;
export const published=Object.keys(meta.packages);
const regular=/^node_modules\/@formkit\/([^/]+)$/;
const vendorPath=p=>regular.test(p);
const containsVendor=p=>p.includes('node_modules/@formkit/');
const hash=b=>createHash('sha256').update(b).digest('hex');
const integrity=s=>/^sha512-[A-Za-z0-9+/]{86}==$/.test(s)&&
  Buffer.from(s.slice(7),'base64').length===64&&'sha512-'+Buffer.from(s.slice(7),'base64').toString('base64')===s;
function exact(o,keys){assert.deepEqual(Object.keys(o).sort(),[...keys].sort());}
export function verify(old,proposed,manifest,distByName){
  assert.equal(version,'2.10.0');
  exact(distByName,published);
  assert.equal(old.lockfileVersion,3);assert.equal(proposed.lockfileVersion,3);
  assert.deepEqual(Object.keys(proposed).sort(),Object.keys(old).sort());
  const outside=({packages,...top})=>top;
  assert.deepEqual(outside(proposed),outside(old));
  const [a,b]=[old.packages,proposed.packages];
  assert.deepEqual(Object.keys(b).sort(),Object.keys(a).sort());
  for(const [key,entry] of Object.entries(a)){
    if(key==='')continue;
    if(containsVendor(key))assert.ok(vendorPath(key));
    if(!vendorPath(key))assert.deepEqual(b[key],entry,'unexpected unrelated lock change: '+key);
  }
  const identity=p=>(Object.keys(p).filter(vendorPath).map(k=>regular.exec(k)[1])).sort();
  assert.deepEqual(identity(b),published.sort());
  const bump=obj=>Object.fromEntries(Object.entries(obj??{}).map(([k,v])=>[k,k.startsWith('@formkit/')?v.replace('2.9.0','2.10.0'):v]));
  const bumpRoot=p=>({...p,dependencies:bump(p.dependencies),devDependencies:bump(p.devDependencies)});
  assert.deepEqual(b[''],bumpRoot(a['']));
  assert.deepEqual(b[''].dependencies,manifest.dependencies);
  assert.deepEqual(b[''].devDependencies,manifest.devDependencies);
  const publicPackages={};
  for(const name of published){
    const dist=distByName[name], oldEntry=a['node_modules/@formkit/'+name], entry=b['node_modules/@formkit/'+name];
    assert.equal(oldEntry.version,'2.9.0');
    const path='https://registry.npmjs.org/@formkit/'+name+'/-/'+name+'-2.10.0.tgz';
    assert.equal(dist.tarball,path);
    assert.ok(integrity(dist.integrity),'incomplete/noncanonical registry SRI');
    assert.equal(dist.shasum,meta.packages[name].digest[0],'registry bytes differ from upstream publish receipt');
    const expected={...oldEntry,version,resolved:path,integrity:dist.integrity};
    if(oldEntry.dependencies)expected.dependencies=bump(oldEntry.dependencies);
    assert.deepEqual(entry,expected,'unexpected FormKit dependency metadata: '+name);
    publicPackages[name]={registryTar:path,sha1:dist.shasum,integrity:dist.integrity};
  }
  return {protocol:'public-formkit-210-lock-recovery-v1',version,upstreamPublishRun:meta.officialPublishRun,node:process.version,packages:publicPackages};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [old,updated,manifest,registry]=process.argv.slice(2);
  assert.equal(process.version,'v24.19.0');assert.equal(process.argv.length,6);
  const b=readFileSync(updated);
  const read=path=>JSON.parse(readFileSync(path,'utf8'));
  const all=Object.fromEntries(published.map(name=>[name,read(join(registry,name+'.json'))]));
  const result=verify(read(old),JSON.parse(b),read(manifest),all);
  console.log(JSON.stringify({...result,oldLockSHA256:hash(readFileSync(old)),manifestSHA256:hash(readFileSync(manifest)),newLockSHA256:hash(b)}));
}
