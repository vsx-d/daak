import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { schnorr } from '@noble/secp256k1';
import { startLan } from '../tools/lan.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(fn,ms=8000)=>{const until=Date.now()+ms;do{const v=await fn();if(v)return v;await sleep(50)}while(Date.now()<until);throw Error("Timed out")};
const socket=async origin=>{const s=new WebSocket(origin.replace("http:","ws:")+"/__daak/relay",{origin});await once(s,"open");return s};
const register=(helper,route,name,client)=>fetch(helper.origin+"/__daak/discovery",{method:"POST",headers:{"Content-Type":"application/json",Origin:helper.origin},body:JSON.stringify({route,name,client})}).then(r=>r.json());
test("two LAN companions discover over multicast and exchange signed signaling events without internet", {timeout:20000}, async()=>{
 const networkInterfaces=()=>[{address:"127.0.0.1",netmask:"255.0.0.0"}]; // real loopback multicast, no external NIC required
 const a=await startLan({uiPort:18689,peerPort:18690,discoveryPort:18695,networkInterfaces});
 let b,sa,sb;
 try{
  b=await startLan({uiPort:18691,peerPort:18692,discoveryPort:18695,networkInterfaces});
  const ax=randomBytes(16).toString("hex"),bx=randomBytes(16).toString("hex");
  const ar="vchat-tiger1234",br="vchat-mango5678";
  await register(a,ar,"Alice",ax);await register(b,br,"Bob",bx);
  assert.equal((await wait(async()=>{const p=await register(a,ar,"Alice",ax);return p.peers.find(x=>x.route===br)})).name,"Bob");
  assert.equal((await wait(async()=>{const p=await register(b,br,"Bob",bx);return p.peers.find(x=>x.route===ar)})).name,"Alice");
  const forbidden=await fetch(a.origin+"/__daak/discovery",{method:"POST",headers:{Origin:"https://outside.test","Content-Type":"application/json"},body:"{}"});
  assert.equal(forbidden.status,403);
  sa=await socket(a.origin);sb=await socket(b.origin);
  const inbox=[],outbox=[];sb.on("message",m=>inbox.push(JSON.parse(m)));sa.on("message",m=>outbox.push(JSON.parse(m)));
  sb.send(JSON.stringify(["REQ","topic",{kinds:[20000],"#x":["daak-test"]}]));
  await wait(()=>inbox.some(m=>m[0]==="EOSE"));
  const {secretKey,publicKey}=schnorr.keygen();
  const event={pubkey:Buffer.from(publicKey).toString("hex"),created_at:Math.floor(Date.now()/1000),kind:20000,tags:[["x","daak-test"]],content:"encrypted signaling test"};
  const hash=createHash("sha256").update(JSON.stringify([0,event.pubkey,event.created_at,event.kind,event.tags,event.content])).digest();
  event.id=hash.toString("hex");event.sig=Buffer.from(await schnorr.signAsync(hash,secretKey)).toString("hex");
  sa.send(JSON.stringify(["EVENT",{...event,content:"tampered"}]));
  await wait(()=>outbox.some(m=>m[0]==="OK"&&m[2]===false));
  sa.send(JSON.stringify(["EVENT",event]));
  assert.deepEqual(await wait(()=>inbox.find(m=>m[0]==="EVENT")),["EVENT","topic",event]);
  assert.equal(inbox.filter(m=>m[0]==="EVENT").length,1);
 }finally{sa?.terminate();sb?.terminate();b?.close();a.close();}
});
