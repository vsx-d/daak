import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function runtime(){const c=vm.createContext({crypto:globalThis.crypto,TextEncoder,Uint8Array,ArrayBuffer,DataView,Map,Set,Array,JSON,Date,Number,Math,Promise,Error,Blob,performance,setTimeout,clearTimeout,btoa,atob,location:{protocol:'https:',origin:'https://example.test',pathname:'/daak/'}});c.window=c;c.globalThis=c;for(const name of ['identity','relay','file-legacy','file-binary','transport','file-transfer'])vm.runInContext(fs.readFileSync(new URL(`../src/engine/protocol/${name}.js`,import.meta.url),'utf8'),c,{filename:name});return c}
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
