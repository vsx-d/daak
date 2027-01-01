// Daak LAN companion: one per device, no internet, no central server.
// UDP multicast advertises nearby instances, HTTP forwards signed ephemeral
// Nostr signaling events between helpers. Chat/files never traverse this relay.
import http from "node:http";
import dgram from "node:dgram";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes } from "node:crypto";
import { WebSocketServer } from "ws";
import { schnorr } from "@noble/secp256k1";

const root=fileURLToPath(new URL("../dist/",import.meta.url)),group="239.255.77.77";
const maxEvent=96*1024, maxPeers=32, ttl=12000, beaconEvery=1800;
const validRoute=x=>typeof x==="string"&&/^(?:gl2-[a-f0-9]{64}|vchat-[a-z]{3,7}\d{4})$/.test(x);
const hex=(s,n)=>typeof s==="string"&&s.length===n&&/^[a-f0-9]+$/.test(s);
const cleanName=x=>typeof x==="string"?x.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"").trim().slice(0,48):"";
const ip4=s=>s.replace(/^::ffff:/,"");
const ipNum=s=>s.split(".").reduce((n,v)=>(n*256+Number(v))>>>0,0);
const interfaces=()=>{try{return Object.values(os.networkInterfaces()).flat().filter(x=>x&&x.family==="IPv4"&&!x.internal)}catch{return []}};
const random=()=>randomBytes(16).toString("hex");
const matches=(e,f)=>(!f.kinds||f.kinds.includes(e.kind))&&(!f.since||e.created_at>=f.since)&&(!f.until||e.created_at<=f.until)&&(!f["#x"]||f["#x"].includes(e.tags[0][1]));
const safeJSON=(r,code,value)=>{r.writeHead(code,{"Content-Type":"application/json","Cache-Control":"no-store"});r.end(JSON.stringify(value))};
async function read(req,limit){
 let n=0,parts=[];
 for await(const c of req){n+=c.length;if(n>limit){req.destroy();throw Error("Request too large")}parts.push(c)}
 return JSON.parse(Buffer.concat(parts).toString("utf8"));
}
async function eventValid(e){
 if(!e||!hex(e.id,64)||!hex(e.pubkey,64)||!hex(e.sig,128)||!Number.isInteger(e.kind)||e.kind<20000||e.kind>=30000||
    !Number.isInteger(e.created_at)||Math.abs(Math.floor(Date.now()/1000)-e.created_at)>180||
    typeof e.content!=="string"||e.content.length>maxEvent||!Array.isArray(e.tags)||e.tags.length!==1||
    !Array.isArray(e.tags[0])||e.tags[0].length!==2||e.tags[0][0]!=="x"||typeof e.tags[0][1]!=="string"||e.tags[0][1].length>256)return false;
 try{
  const hash=createHash("sha256").update(JSON.stringify([0,e.pubkey,e.created_at,e.kind,e.tags,e.content])).digest();
  return hash.toString("hex")===e.id&&await schnorr.verifyAsync(Buffer.from(e.sig,"hex"),hash,Buffer.from(e.pubkey,"hex"));
 }catch{return false}
}
export async function startLan({uiPort=17689,peerPort=17690,discoveryPort=17691,dist=root,networkInterfaces=interfaces}={}){
 const localIP=address=>/^\d{1,3}(?:\.\d{1,3}){3}$/.test(address)&&networkInterfaces().some(i=>(ipNum(address)&ipNum(i.netmask))===(ipNum(i.address)&ipNum(i.netmask)));
 if(!networkInterfaces().length)throw Error("No IPv4 LAN interface available. Connect to Wi-Fi/Ethernet or allow interface access, then restart Daak LAN.");
 const origin="http://127.0.0.1:"+uiPort,instance=random(),token=random(),peers=new Map(),own=new Map(),seen=new Map(),subscriptions=new Map();
 const wss=new WebSocketServer({noServer:true,maxPayload:maxEvent,perMessageDeflate:false});
 const livePeers=()=>[...peers.values()].filter(p=>Date.now()-p.at<ttl);
 const routes=()=>[...own.values()].filter(p=>Date.now()-p.at<ttl).map(({route,name})=>({route,name}));
 const udp=dgram.createSocket({type:"udp4",reuseAddr:true});
 let timer,stopped=false;
 const beacon=()=>{
  if(stopped)return;
  const payload=Buffer.from(JSON.stringify({v:1,instance,token,port:peerPort,users:routes().slice(0,6)}));
  // Every interface is local; TTL=1 prevents routing past the LAN.
  for(const i of networkInterfaces()){
   try{udp.setMulticastInterface(i.address);udp.send(payload,discoveryPort,group,()=>{})}catch{/* interface may have disappeared */}
  }
 };
 const send=(socket,value)=>{if(socket.readyState===1&&socket.bufferedAmount<256*1024)socket.send(JSON.stringify(value))};
 function publish(e){
  if(seen.has(e.id))return false;
  seen.set(e.id,Date.now());if(seen.size>2048)seen.delete(seen.keys().next().value);
  for(const [socket,subs] of subscriptions)for(const [id,filters] of subs)
   if(filters.some(f=>matches(e,f)))send(socket,["EVENT",id,e]);
  return true;
 }
 let outbound=0;
 function fanout(e){
  const body=JSON.stringify({instance,event:e});
  for(const p of livePeers()){
   // Bound signaling work, and never fetch a URL supplied by a peer.
   if(outbound>=128)break;outbound++;
   void fetch("http://"+p.address+":"+p.port+"/event",{method:"POST",headers:{"Content-Type":"application/json","X-Daak-Token":p.token},body,signal:AbortSignal.timeout(2500)}).catch(()=>{}).finally(()=>outbound--);
  }
 }
 udp.on("message",(b,info)=>{
  if(b.length>4096||!localIP(info.address))return;
  try{
   const m=JSON.parse(b.toString("utf8"));
   if(m.v!==1||m.instance===instance||!hex(m.instance,32)||!hex(m.token,32)||!Number.isInteger(m.port)||m.port<1024||m.port>65535||!Array.isArray(m.users))return;
   const previous=peers.get(m.instance);
   if(!previous&&peers.size>=maxPeers)return;
   const users=m.users.slice(0,6).filter(u=>validRoute(u?.route)&&cleanName(u?.name)).map(u=>({route:u.route,name:cleanName(u.name)}));
   peers.set(m.instance,{instance:m.instance,token:m.token,address:info.address,port:m.port,users,at:Date.now()});
   if(!previous)beacon();
  }catch{/* unrelated multicast */}
 });
 udp.on("error",e=>console.warn("LAN multicast:",e.message));
 const rate=new Map();
 function permit(address){
  const now=Date.now();let r=rate.get(address);
  if(!r||now-r.at>=1000){r={at:now,count:0};rate.set(address,r)}
  return ++r.count<=60;
 }
 const peerServer=http.createServer(async(req,res)=>{
  const address=ip4(req.socket.remoteAddress??"");
  if(req.method!=="POST"||req.url!=="/event"||!localIP(address)||req.headers["x-daak-token"]!==token||!permit(address)){res.writeHead(403);return res.end()}
  try{
   const data=await read(req,maxEvent);
   const known=peers.get(data.instance);
   if(!known||known.address!==address||Date.now()-known.at>=ttl||!await eventValid(data.event)){res.writeHead(400);return res.end()}
   publish(data.event);res.writeHead(204);res.end();
  }catch{if(!res.destroyed){res.writeHead(400);res.end()}}
 });
 peerServer.requestTimeout=5000;peerServer.headersTimeout=4000;
 const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".png":"image/png",".svg":"image/svg+xml",".webmanifest":"application/manifest+json"};
 const ui=http.createServer(async(req,res)=>{
  if(req.headers.host!=="127.0.0.1:"+uiPort){res.writeHead(403);return res.end()}
  let pathname;try{pathname=new URL(req.url,origin).pathname}catch{res.writeHead(400);return res.end()}
  if(pathname==="/__daak/discovery"&&req.method==="POST"){
   if(req.headers.origin!==origin||!req.headers["content-type"]?.startsWith("application/json"))return safeJSON(res,403,{error:"Local origin required"});
   try{
    const m=await read(req,2048);
    if(!hex(m.client,32)||!validRoute(m.route)||!cleanName(m.name))return safeJSON(res,400,{error:"Invalid discovery identity"});
    if(!own.has(m.client)&&own.size>=6)return safeJSON(res,429,{error:"Too many local tabs"});
    const name=cleanName(m.name),prior=own.get(m.client);own.set(m.client,{route:m.route,name,at:Date.now()});
    if(!prior||prior.route!==m.route||prior.name!==name)beacon();
    const list=[...new Map(livePeers().flatMap(p=>p.users).concat(routes()).filter(p=>p.route!==m.route).map(p=>[p.route,p])).values()];
    return safeJSON(res,200,{peers:list.slice(0,64)});
   }catch{return safeJSON(res,400,{error:"Invalid request"})}
  }
  if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405);return res.end()}
  const name=pathname==="/"?"index.html":pathname.slice(1);
  if(!/^(?:index\.html|sw\.js|favicon\.svg|icon-(?:192|512)\.png|manifest\.webmanifest|assets\/[A-Za-z0-9_.-]+)$/.test(name)){res.writeHead(404);return res.end()}
  const file=path.join(dist,name);
  try{
   if(!fs.statSync(file).isFile())throw Error();
   res.setHeader("Content-Type",mime[path.extname(file)]||"application/octet-stream");
   res.setHeader("X-Content-Type-Options","nosniff");
   res.setHeader("Cache-Control",name.startsWith("assets/")?"public, max-age=31536000, immutable":"no-cache");
   if(name==="index.html"){const html=fs.readFileSync(file,"utf8").replace("<head>",'<head><meta name="daak-lan" content="1">');res.end(req.method==="HEAD"?undefined:html)}
   else if(req.method==="HEAD")res.end();else fs.createReadStream(file).pipe(res);
  }catch{res.writeHead(404);res.end("Build Daak first with npm run build.")}
 });
 ui.on("upgrade",(req,socket,head)=>{
  if(req.url!=="/__daak/relay"||req.headers.host!=="127.0.0.1:"+uiPort||req.headers.origin!==origin||subscriptions.size>=16){socket.destroy();return}
  wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws,req));
 });
 wss.on("connection",socket=>{
  const subs=new Map();subscriptions.set(socket,subs);let chain=Promise.resolve(),pending=0;
  socket.on("message",(raw,binary)=>{
   if(binary||++pending>64){socket.close(1008);return}
   chain=chain.then(async()=>{
    let msg;try{msg=JSON.parse(raw.toString("utf8"))}catch{return}
    if(!Array.isArray(msg))return;
    if(msg[0]==="REQ"){
     const [,id,...filters]=msg;
     if(typeof id!=="string"||id.length>128||filters.length>32||subs.size>=128&&!subs.has(id)||filters.some(f=>!f||typeof f!=="object"||Object.values(f).some(v=>Array.isArray(v)&&v.length>256)))return;
     subs.set(id,filters);send(socket,["EOSE",id]);
    }else if(msg[0]==="CLOSE")subs.delete(msg[1]);
    else if(msg[0]==="EVENT"){
     const e=msg[1];if(!await eventValid(e)){if(hex(e?.id,64))send(socket,["OK",e.id,false,"invalid"]);return}
     send(socket,["OK",e.id,true,""]);if(publish(e))fanout(e);
    }
   }).catch(()=>{}).finally(()=>pending--);
  });
  socket.on("close",()=>subscriptions.delete(socket));
 });
 const listen=(server,port,host)=>new Promise((resolve,reject)=>{server.once("error",reject);server.listen(port,host,()=>{server.removeListener("error",reject);resolve()})});
 try{
  await listen(peerServer,peerPort,"0.0.0.0");
  await listen(ui,uiPort,"127.0.0.1");
  await new Promise((resolve,reject)=>{udp.once("error",reject);udp.bind(discoveryPort,"0.0.0.0",()=>{udp.removeListener("error",reject);resolve()})});
  udp.setMulticastTTL(1);udp.setMulticastLoopback(true);
  let joined=0;for(const i of networkInterfaces())try{udp.addMembership(group,i.address);joined++}catch(e){console.warn("Multicast unavailable on",i.address,e.message)}
  if(!joined)throw Error("Unable to join LAN discovery multicast.");
  beacon();
  timer=setInterval(()=>{
   const now=Date.now();for(const [k,p] of peers)if(now-p.at>=ttl)peers.delete(k);
   for(const [k,p] of own)if(now-p.at>=ttl)own.delete(k);
   for(const [ip,r] of rate)if(now-r.at>ttl)rate.delete(ip);
   beacon();
  },beaconEvery);
 }catch(e){try{udp.close()}catch{}ui.close();peerServer.close();throw e}
 return {origin,close(){stopped=true;clearInterval(timer);for(const s of wss.clients)s.terminate();wss.close();udp.close();ui.close();peerServer.close()}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const uiPort=Number(process.env.DAAK_LAN_UI_PORT||17689),peerPort=Number(process.env.DAAK_LAN_PEER_PORT||17690);
 if(!fs.existsSync(path.join(root,"index.html")))throw Error("Build Daak first: npm run build");
 if(![uiPort,peerPort].every(n=>Number.isInteger(n)&&n>=1024&&n<=65535))throw Error("Invalid LAN port");
 const lan=await startLan({uiPort,peerPort});
 console.log("Daak LAN · open "+lan.origin+" on this device");
 console.log("Discovery: UDP 17691 / signaling: TCP "+peerPort+"; files flow directly over WebRTC.");
 for(const sig of ["SIGINT","SIGTERM"])process.on(sig,()=>{lan.close();process.exit(0)});
}
