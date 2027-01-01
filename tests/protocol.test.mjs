import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function runtime(){const c=vm.createContext({crypto:globalThis.crypto,TextEncoder,Uint8Array,ArrayBuffer,DataView,Map,Set,Array,JSON,Date,Number,Math,Promise,Error,Blob,performance,setTimeout,clearTimeout,btoa,atob,location:{protocol:'https:',origin:'https://example.test',pathname:'/daak/'}});c.window=c;c.globalThis=c;for(const name of ['identity','relay','file-sink','file-legacy','file-binary','transport','file-transfer'])vm.runInContext(fs.readFileSync(new URL(`../src/engine/protocol/${name}.js`,import.meta.url),'utf8'),c,{filename:name});return c}
test('relay quota remains conservative across route transitions',()=>{const c=runtime(),b=c.GLRelay.budget(false);assert.equal(b.remaining(),20_000_000);b.setRoute('direct');assert.equal(b.remaining(),200_000_000);assert.equal(b.reserve('a',15_000_000),true);b.setRoute('relay');assert.equal(b.remaining(),5_000_000);assert.equal(b.reserve('b',5_000_000),true);assert.equal(b.reserve('b',1),false);b.setRoute('direct');assert.equal(b.remaining(),0)});
test('permanent identity proof binds both keys and DTLS fingerprints',async()=>{const c=runtime();const make=async()=>{const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);const pub=Buffer.from(await crypto.subtle.exportKey('raw',key.publicKey)).toString('base64url');return {...key,pub,id:await c.GLIdentity.idFor(pub)}};const a=await make(),b=await make();assert.equal(a.privateKey.extractable,false);const ah=c.GLIdentity.hello(a),bh=c.GLIdentity.hello(b);const desc=s=>({sdp:'a=fingerprint:sha-256 '+Array(32).fill(s).join(':')+'\r\n'});const apc={localDescription:desc('aa'),remoteDescription:desc('bb')},bpc={localDescription:desc('bb'),remoteDescription:desc('aa')};const proof=await c.GLIdentity.proof(a,ah,bh,apc);assert.equal(await c.GLIdentity.verify(bh,ah,bpc,proof.sig),true);assert.equal(await c.GLIdentity.verify(bh,ah,{...bpc,remoteDescription:desc('cc')},proof.sig),false);assert.equal(c.GLIdentity.contactURL(a.pub),`https://example.test/daak/#contact=${a.pub}`);assert.equal(c.GLIdentity.parse(`https://example.test/#contact=${a.pub}`),a.pub)});
test('binary file transfer requires consent then preserves raw bytes',async()=>{const c=runtime(),{create,CHUNK,LIMIT}=c.GLFileBinary;const a=create(),b=create();let payloadBytes=0;const channel=target=>({max:CHUNK,buffered:()=>0,wake(){},send(d){if(d instanceof ArrayBuffer)payloadBytes+=d.byteLength-20;setImmediate(()=>target.message(d))}});a.connect(channel(b));b.connect(channel(a));a.enable(LIMIT,CHUNK);b.enable(LIMIT,CHUNK);const wait=async fn=>{for(let i=0;i<1000;i++){if(fn())return;await new Promise(r=>setTimeout(r,5))}throw Error('Timed out')};try{const input=crypto.getRandomValues(new Uint8Array(64000));const blob=Object.assign(new Blob([input]),{name:'raw.bin'});a.offer(blob);await wait(()=>b.view().state?.phase==='incoming');assert.equal(payloadBytes,0);b.accept();await wait(()=>b.view().state?.phase==='complete'&&a.view().state?.phase==='complete');assert.equal(payloadBytes,input.length);assert.deepEqual(new Uint8Array(await b.view().state.blob.arrayBuffer()),input)}finally{a.disconnect();b.disconnect()}});

test('recovery presence proof is domain, role, nonce and transport bound',async()=>{
  const js=ts.transpileModule(fs.readFileSync(new URL('../src/engine/recovery.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
  const {resumeProof,equalProof,resumeContext,RESUME_LABEL,RESUME_PRESENCE_LABEL}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
  const secret='ab'.repeat(32), nonce='cd'.repeat(32);
  const pc=(a,b)=>({localDescription:{sdp:'a=fingerprint:sha-256 '+a+'\r\n'},remoteDescription:{sdp:'a=fingerprint:sha-256 '+b+'\r\n'}});
  const context=resumeContext(undefined,pc('aa','bb'));
  const signed=await resumeProof(secret,'receiver',nonce,context,RESUME_PRESENCE_LABEL);
  assert(equalProof(signed,await resumeProof(secret,'receiver',nonce,resumeContext(undefined,pc('bb','aa')),RESUME_PRESENCE_LABEL)));
  assert(!equalProof(signed,await resumeProof(secret,'receiver',nonce,context,RESUME_LABEL)));
  assert(!equalProof(signed,await resumeProof(secret,'initiator',nonce,context,RESUME_PRESENCE_LABEL)));
  assert(!equalProof(signed,await resumeProof(secret,'receiver','ef'.repeat(32),context,RESUME_PRESENCE_LABEL)));
  assert(!equalProof(signed,await resumeProof(secret,'receiver',nonce,resumeContext(undefined,pc('aa','cc')),RESUME_PRESENCE_LABEL)));
});

test('LAN quota is raised only on a confirmed direct route; memory fallback stays small',()=>{
 const c=runtime(),budget=c.GLRelay.budget(false,true);
 assert.equal(budget.remaining(),20_000_000);
 budget.setRoute('local');assert.equal(budget.remaining(),2_000_000_000);
 assert.equal(c.GLFileSink.limit(true),16_000_000);
 budget.setRoute('relay');assert.equal(budget.remaining(),20_000_000);
 budget.setRoute('local');assert.equal(budget.remaining(),20_000_000);
});

test('binary transfer applies disk backpressure, writes incrementally and cleans up',async()=>{
 const {mkdtemp,open,rm,stat,readdir}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {createHash}=await import('node:crypto');
 const dir=await mkdtemp(join(tmpdir(),'daak-file-test-'));
 const source=join(dir,'source.bin'),received=join(dir,'received.bin'),size=24*1024*1024;
 // Generate a disk-backed source; neither endpoint assembles the full file in JS.
 const fd=await open(source,'w');const block=Buffer.alloc(1024*1024,0xad);
 for(let i=0;i<size/block.length;i++)await fd.write(block);
 await fd.close();
 const c=runtime(),{create,CHUNK}=c.GLFileBinary;
 let written=0,sent=0,first=true,release,opened=false,cleaned=false;
 const gate=new Promise(r=>release=r);
 const a=create({receiveLimit:()=>2e9,sendLimit:()=>2e9});
 const b=create({receiveLimit:()=>2e9,sendLimit:()=>2e9,sinkOpen:async()=>{
  const file=await open(received,'w');opened=true;let closed=false;
  const cleanup=async()=>{await rm(received,{force:true});cleaned=true};
  return {storage:'disk',async write(bytes){if(first){first=false;await gate}await file.write(bytes);written+=bytes.length},
   async complete(){await file.close();closed=true;return {blob:await fs.openAsBlob(received),cleanup}},
   async abort(){if(!closed){await file.close();closed=true}await cleanup()}};
 }});
 const channel=(target,outbound)=>({max:CHUNK,buffered:()=>0,wake(){},send(d){if(outbound&&d instanceof ArrayBuffer)sent+=d.byteLength-20;setImmediate(()=>target.message(d))}});
 const wait=async fn=>{for(let i=0;i<2000;i++){if(await fn())return;await new Promise(r=>setTimeout(r,5))}throw Error('Timed out')};
 const digest=async path=>{const h=createHash('sha256');for await(const chunk of fs.createReadStream(path))h.update(chunk);return h.digest('hex')};
 try{
  a.connect(channel(b,true));b.connect(channel(a,false));a.enable(2e9,CHUNK);b.enable(2e9,CHUNK);
  const blob=Object.assign(await fs.openAsBlob(source),{name:'source.bin'});
  a.offer(blob);await wait(()=>b.view().state?.phase==='incoming');assert.equal(sent,0);
  b.accept();await wait(()=>opened&&sent>=512*1024);
  await new Promise(r=>setTimeout(r,100));
  assert.equal(written,0);assert.equal(a.view().state.bytes,0);assert.equal(b.view().state.bytes,0);
  assert(sent<=512*1024+CHUNK,'sender obeys initial credit while disk is blocked');
  release();
  await wait(()=>written>1024*1024);
  assert((await stat(received)).size>0);
  await wait(()=>b.view().state?.phase==='complete'&&a.view().state?.phase==='complete');
  assert.equal(written,size);assert.equal(sent,size);assert.equal(b.view().state.storage,'disk');
  assert.equal(await digest(source),await digest(received));
  b.dismiss();await wait(()=>cleaned);assert(!(await readdir(dir)).includes('received.bin'));
 }finally{release();a.disconnect();b.disconnect();a.dismiss();b.dismiss();await rm(dir,{recursive:true,force:true})}
});

test('failed disk write cancels both ends before completion',async()=>{
 const c=runtime(),{create,CHUNK,LIMIT}=c.GLFileBinary;
 let aborted=false;
 const a=create(),b=create({sinkOpen:async()=>({storage:'disk',async write(){throw Error('Disk full')},async complete(){throw Error('Must not complete')},async abort(){aborted=true}})});
 const channel=target=>({max:CHUNK,buffered:()=>0,wake(){},send:d=>setImmediate(()=>target.message(d))});
 a.connect(channel(b));b.connect(channel(a));a.enable(LIMIT,CHUNK);b.enable(LIMIT,CHUNK);
 const wait=async fn=>{for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,5))}throw Error('Timed out')};
 try{
  a.offer(Object.assign(new Blob([new Uint8Array(CHUNK*2)]),{name:'disk-full.bin'}));
  await wait(()=>b.view().state?.phase==='incoming');b.accept();
  await wait(()=>b.view().state?.phase==='failed'&&a.view().state?.phase==='cancelled'&&aborted);
  assert.equal(b.view().state.bytes,0);assert.equal(b.view().state.reason,'Disk full');
 }finally{a.disconnect();b.disconnect()}
});

test('OPFS sink opens one disk writer, commits and removes a private file',async()=>{
 const c=runtime(),writes=[],removed=[];let closed=false,aborted=false;
 const file={async createWritable(){return {async write(b){writes.push(b.length)},async close(){closed=true},async abort(){aborted=true}}},async getFile(){assert(closed);return new Blob([new Uint8Array(writes.reduce((a,b)=>a+b,0))])}};
 const directory={async getFileHandle(){return file},async removeEntry(key){removed.push(key)}};
 c.FileSystemFileHandle=class {createWritable(){}};
 c.navigator={storage:{async estimate(){return {quota:100e6,usage:0}},async getDirectory(){return {async getDirectoryHandle(name){assert.equal(name,'daak-file-inbox-v1');return directory}}}}};
 assert.equal(c.GLFileSink.limit(true),2e9);
 const sink=await c.GLFileSink.open(1024);assert.equal(sink.storage,'disk');
 await sink.write(new Uint8Array(512));await sink.write(new Uint8Array(512));
 const result=await sink.complete();assert.equal(result.blob.size,1024);assert.deepEqual(writes,[512,512]);
 await result.cleanup();assert.equal(removed.length,1);
 const interrupted=await c.GLFileSink.open(24e6);await interrupted.abort();assert(aborted);assert.equal(removed.length,2);
 await assert.rejects(c.GLFileSink.open(101e6),/Not enough available browser storage/);
});

test('legacy compatibility also acknowledges only written chunks',async()=>{
 const c=runtime(),{create,CHUNK}=c.GLFilesLegacy;
 const ownerA={},ownerB={};let release,stored=0,sent=0,remove=false;
 const gate=new Promise(r=>release=r),input=new Uint8Array(CHUNK*40);input.fill(73);
 const a=create({send:(_o,d)=>{if(d.gl==='file-chunk')sent++;setImmediate(()=>b.message(ownerB,d))}});
 const b=create({send:(_o,d)=>setImmediate(()=>a.message(ownerA,d)),sinkOpen:async()=>({
  storage:'disk',async write(buf){await gate;stored+=buf.length},
  async complete(){return {blob:new Blob([input]),cleanup:()=>{remove=true}}},
  async abort(){remove=true}
 })});
 const wait=async fn=>{for(let i=0;i<1000;i++){if(fn())return;await new Promise(r=>setTimeout(r,5))}throw Error('Timed out')};
 try{
  a.connect(ownerA);b.connect(ownerB);await wait(()=>a.view().available&&b.view().available);
  a.offer(Object.assign(new Blob([input]),{name:'legacy.bin'}));await wait(()=>b.view().state?.phase==='incoming');
  b.accept();await wait(()=>sent===32);await new Promise(r=>setTimeout(r,50));
  assert.equal(stored,0);assert.equal(a.view().state.bytes,0);assert.equal(sent,32);
  release();await wait(()=>b.view().state?.phase==='complete'&&a.view().state?.phase==='complete');
  assert.equal(stored,input.length);b.dismiss();assert(remove);
 }finally{release();a.disconnect();b.disconnect()}
});
