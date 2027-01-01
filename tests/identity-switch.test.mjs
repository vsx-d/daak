// Exercise the real engine state machine with in-memory signaling and fake
// identity-protocol primitives. Native DTLS/identity proofs have separate tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import fs from 'node:fs';
import ts from 'typescript';

const mocks={
 'peerjs': 'export const util={defaultConfig:{iceServers:[]}}',
 './lan':'export const LAN_MODE=false,LAN_RELAY=undefined;export class LanDiscovery{}',
 './voice': 'export class VoiceCallController {static supported(){return true} closeSession(){} dispose(){} }',
 '../notifications':'export class NotificationCenter{state={};notify(){}syncCall(){}refresh(){} }',
 './contact-card':'export async function parseContactCard(){};export async function signedContactLink(){return ""}',
 './local-data':`export const readProfile=()=>({name:"Alice"}),writeProfile=()=>{},loadHistory=async()=>[],updateHistory=async()=>{},saveImage=async()=>{},removeImage=async()=>{},cleanName=x=>typeof x==="string"?x:"",validAvatar=()=>false,cleanMessage=x=>x;`,
 './protocol':`let count=1233;export const newCode=()=>"tiger"+(++count),validCode=x=>/^[a-z]{3,7}\\d{4}$/.test(x),isPermanent=x=>/^gl2-[a-f0-9]{64}$/.test(x),randomHex=(n=16)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,"0")).join(""),packet=x=>!!x&&typeof x==="object"&&typeof x.gl==="string";const id="gl2-"+"a".repeat(64);export const identityProtocol={identity:async()=>({id,pub:id}),idFor:async x=>x,storedPublicKey:async()=>id,hello:i=>({gl:"id-hello",pub:i.pub,nonce:randomHex(32)}),validPresenceNonce:x=>typeof x==="string"&&x.length===64,proof:async()=>({gl:"id-proof",sig:"ok"}),verify:async()=>true};export const relayProtocol={selectedRoute:()=>"direct"};export const filesProtocol={create:()=>({connect(){},setRoute(){},disconnect(){},dismiss(){},message(){return false},view(){return {}}})};`,
 './signaling':`export const PRESENCE_LABEL="ghostlink-presence-v1";
 class Events{handlers=new Map();on(e,fn){const s=this.handlers.get(e)||[];s.push(fn);this.handlers.set(e,s);return this}emit(e,v){for(const f of this.handlers.get(e)||[])f(v)}}
 let seq=0;
 class Raw extends Events{open=true;sent=[];connectionId="mock-"+(++seq);peerConnection={iceConnectionState:"connected",getStats:async()=>new Map(),localDescription:{sdp:"a=fingerprint:sha-256 AA\\r\\n"},remoteDescription:{sdp:"a=fingerprint:sha-256 BB\\r\\n"},close(){}};constructor(peer,label,transport){super();Object.assign(this,{peer,label,transport})}send(d){if(!this.open)throw Error("closed");this.sent.push(d);if(d.gl==="resume-key")queueMicrotask(()=>this.emit("data",{gl:"resume-key-ok",key:d.key}))}close(){if(!this.open)return;this.open=false;this.emit("close")}}
 class Peer extends Events{open=true;disconnected=false;destroyed=false;links=[];constructor(route){super();this.route=route;queueMicrotask(()=>this.emit("open"))}connect(route,opts={}){const raw=new Raw(route,opts.label||"daak-chat-v1","peerjs");this.links.push(raw);return raw}destroy(){this.destroyed=true;this.open=false;for(const r of this.links)r.close();this.emit("close")}}
 export class SignalingManager{disposed=false;links=[];pairs=[];enabled=globalThis.__modeTestTransport!=="peerjs";ready=this.enabled;nostrOnly=this.enabled;constructor(incoming,changed,pairChanged){Object.assign(this,{incoming,changed,pairChanged})}configure(route){this.route=route}warm(){}retry(){}setPairs(x){this.pairs=x}pairAvailable(){return false}pairManaged(){return false}createPeer(route){return new Peer(route)}async dial(route,label="daak-chat-v1"){const raw=new Raw(route,label,"nostr");this.links.push(raw);return raw}rejectTest(route){const raw=new Raw(route,"daak-chat-v1","nostr");this.incoming(raw);return raw}dispose(){this.disposed=true;for(const r of this.links)r.close()}blockIdentity(){this.dispose()}}
 `
};
const bundled=await build({entryPoints:[new URL('../src/engine/engine.ts',import.meta.url).pathname],bundle:true,format:'esm',platform:'node',write:false,define:{'import.meta.env.MODE':'"integration"'},plugins:[{name:'engine-test-mocks',setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:undefined);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'js'}))}}]});
const {DaakEngine}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const recoveryJs=ts.transpileModule(fs.readFileSync(new URL('../src/engine/recovery.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {resumeContext,resumeProof,RESUME_LABEL,RESUME_PRESENCE_LABEL}=await import('data:text/javascript;base64,'+Buffer.from(recoveryJs).toString('base64'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn){for(let i=0;i<250;i++){const x=fn();if(x)return x;await sleep(10)}throw Error('Timed out');}
function reset(){
 globalThis.localStorage={m:new Map(),getItem(k){return this.m.get(k)??null},setItem(k,v){this.m.set(k,v)},removeItem(k){this.m.delete(k)}};
 globalThis.window=new EventTarget();
 globalThis.document=Object.assign(new EventTarget(),{hidden:false});
}
const rawFor=(slot,peer,label)=>[...(slot.signal.links??[]),...(slot.peer?.links??[])].findLast(r=>r.peer===peer&&(!label||r.label===label));
const remote='gl2-'+'b'.repeat(64);
for(const transport of ['nostr','peerjs'])test('switch modes while both identity sessions remain connected and recover on their original '+transport+' route',async()=>{
 reset();globalThis.__modeTestTransport=transport;
 const e=new DaakEngine();
 try{
  await e.start();
  const temporary=e.snapshot().identity.code,tslot=e.activeSlot;
  const temp=await e.connect('mango1234');
  const tr=await wait(()=>rawFor(tslot,'vchat-mango1234'));assert.equal(tr.transport,transport);
  await wait(()=>e.sessions.get(temp).view.state==='pending');
  tr.emit('data',{gl:'accept'});
  await wait(()=>e.sessions.get(temp).view.state==='connected');
  await wait(()=>e.sessions.get(temp).resumeKey);
  await e.setMode('permanent');
  const pslot=e.activeSlot;
  assert.notEqual(pslot,tslot);assert(!tslot.signal.disposed);assert(tr.open);assert(e.sendMessage(temp,'temporary chat still lives'));
  assert.equal(tr.sent.at(-1),'temporary chat still lives');
  // Old temporary listener must reject fresh inbound connection requests.
  assert.equal(tslot.signal.rejectTest('vchat-other1234').open,false);
  const perm=await e.connect({id:remote,pub:remote,name:'Bob'});
  const pr=await wait(()=>rawFor(pslot,remote));
  pr.emit('data',{gl:'id-hello',pub:remote,nonce:'b'.repeat(64)});
  pr.emit('data',{gl:'id-proof',sig:'ok'});
  await wait(()=>e.sessions.get(perm).view.state==='pending');
  pr.emit('data',{gl:'accept'});await wait(()=>e.sessions.get(perm).view.state==='connected');
  await e.setMode('temporary');
  assert.equal(e.snapshot().identity.code,temporary);assert.equal(e.activeSlot,tslot);
  assert(pr.open);assert(e.sendMessage(perm,'permanent chat still lives'));assert.equal(pr.sent.at(-1),'permanent chat still lives');
  assert.equal(e.snapshot().sessions.filter(s=>s.state==='connected').length,2);
  // Force a real resume challenge with the permanent slot parked.
  const secret=await wait(()=>e.sessions.get(perm).resumeKey);
  pr.close();await wait(()=>e.sessions.get(perm).view.state==='reconnecting');e.wakeRecoveries();
  const probe=await wait(()=>rawFor(pslot,remote,RESUME_PRESENCE_LABEL));
  const challenge=await wait(()=>probe.sent.find(d=>d.gl==='daak-resume-presence-probe-v1'));
  const proof=await resumeProof(secret,'receiver',challenge.nonce,resumeContext(undefined,probe.peerConnection),RESUME_PRESENCE_LABEL);
  probe.emit('data',{gl:'daak-resume-presence-ok-v1',nonce:challenge.nonce,proof});
  const resumed=await wait(()=>rawFor(pslot,remote,RESUME_LABEL));assert.equal(resumed.transport,transport);
  resumed.emit('data',{gl:'id-hello',pub:remote,nonce:'b'.repeat(64)});resumed.emit('data',{gl:'id-proof',sig:'ok'});
  await wait(()=>resumed.sent.some(d=>d.gl==='resume-start'));
  const nonce='c'.repeat(64);resumed.emit('data',{gl:'resume-challenge',nonce});
  await wait(()=>resumed.sent.some(d=>d.gl==='resume-proof'));
  resumed.emit('data',{gl:'resume-ok',proof:await resumeProof(secret,'receiver',nonce,resumeContext(undefined,resumed.peerConnection))});
  await wait(()=>e.sessions.get(perm).view.state==='connected');
  assert(e.sendMessage(perm,'recovered under old identity'));
  assert(e.sessions.get(perm).view.messages.some(m=>m.text==='permanent chat still lives'));
  assert.equal(e.snapshot().identity.mode,'temporary');assert.equal(e.activeSlot,tslot);
  // Closing the last parked session releases the old slot, not active chats.
  e.disconnect(perm);pslot.idleSince=Date.now()-3000;e.pruneSlots();
  assert(pslot.signal.disposed);assert(tr.open);assert(e.sendMessage(temp,'still active'));
 }finally{e.dispose();await sleep(950)}
});
