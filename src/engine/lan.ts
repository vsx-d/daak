// The companion serves the same production bundle on a secure loopback
// origin and explicitly marks it as LAN-only. No online client probes localhost.
export const LAN_MODE=location.hostname==="127.0.0.1"&&document.querySelector('meta[name="daak-lan"][content="1"]')!==null;
export const LAN_RELAY=LAN_MODE?"ws://"+location.host+"/__daak/relay":undefined;
export type NearbyPeer={route:string;name:string};
const client=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
const valid=(x:unknown):x is NearbyPeer=>{
 if(!x||typeof x!=="object")return false;
 const p=x as NearbyPeer;
 return typeof p.route==="string"&&/^(?:gl2-[a-f0-9]{64}|vchat-[a-z]{3,7}\d{4})$/.test(p.route)&&typeof p.name==="string"&&p.name.length>0&&p.name.length<=48;
};
export class LanDiscovery {
 private id=client();
 async list(route:string,name:string):Promise<NearbyPeer[]>{
  if(!LAN_MODE||!name)return [];
  const r=await fetch("/__daak/discovery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({client:this.id,route,name}),signal:AbortSignal.timeout(3000),cache:"no-store"});
  if(!r.ok)throw Error("LAN companion unavailable");
  const data=await r.json();
  return Array.isArray(data?.peers)?data.peers.slice(0,64).filter(valid).filter((p:NearbyPeer)=>p.route!==route):[];
 }
}
