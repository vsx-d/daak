// Loopback-only NIP-01 subset for real WebRTC integration tests.
// Never used in the production build. No persistent storage.
import { WebSocketServer } from "ws";
const server = new WebSocketServer({ host: "127.0.0.1", port: 9001 });
const subscriptions = new Map();
const events = new Map();
const send = (socket, value) => { if (socket.readyState === 1) socket.send(JSON.stringify(value)); };
const matches = (event, filter) =>
  (!filter.kinds || filter.kinds.includes(event.kind)) &&
  (!filter.since || event.created_at >= filter.since) &&
  (!filter["#x"] || event.tags?.some(tag => tag[0] === "x" && filter["#x"].includes(tag[1])));
server.on("connection", socket => {
  const subs = new Map();
  subscriptions.set(socket, subs);
  socket.on("message", raw => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg[0] === "REQ") {
      const [, id, ...filters] = msg;
      subs.set(id, filters);
      if (process.env.DAAK_TEST_TRACE) console.log("REQ", filters.map(f=>f["#x"]?.map(x=>x.slice(0,10))));
      for (const event of events.values()) if (!(event.kind >= 20000 && event.kind < 30000) && filters.some(f => matches(event, f))) send(socket, ["EVENT", id, event]);
      send(socket, ["EOSE", id]);
    } else if (msg[0] === "CLOSE") subs.delete(msg[1]);
    else if (msg[0] === "EVENT") {
      const event = msg[1];
      if (!event?.id || !Array.isArray(event.tags)) return;
      send(socket, ["OK", event.id, true, ""]);
      if (events.has(event.id)) return;
      events.set(event.id, event);
      if (process.env.DAAK_TEST_TRACE) console.log("EVENT",event.kind,event.tags.map(t=>String(t[1]).slice(0,10)), "matches", [...subscriptions.values()].reduce((n,s)=>n+[...s.values()].filter(fs=>fs.some(f=>matches(event,f))).length,0));
      if (events.size > 2000) events.delete(events.keys().next().value);
      for (const [client, clientSubs] of subscriptions) for (const [id, filters] of clientSubs)
        if (filters.some(f => matches(event, f))) send(client, ["EVENT", id, event]);
    }
  });
  socket.on("close", () => subscriptions.delete(socket));
});
console.log("Loopback Nostr test relay listening on 9001");
// Optional simulated RTC data pipe for restricted CI environments with no ICE
// candidates. Trystero still uses the Nostr relay above for actual discovery.
if (process.env.DAAK_RTC_SIMULATION === "1") {
  const pipe = new WebSocketServer({host:"127.0.0.1",port:9002});
  const peers = new Map();
  pipe.on("connection", socket => {
    let id;
    socket.on("message",(data,binary) => {
      if (binary) {
        const own=peers.get(id), other=peers.get(own?.remote);
        if(own?.paired && other?.paired && other.socket.readyState===1) other.socket.send(data,{binary:true});
        return;
      }
      let msg;
      try {msg=JSON.parse(data);} catch {return;}
      if(msg.kind!=="register") return;
      id=msg.id;
      const own={socket,remote:msg.remote,ready:msg.ready,paired:peers.get(id)?.paired};
      peers.set(id,own);
      const other=peers.get(own.remote);
      if (!own.paired && own.ready && other?.ready && other.remote===id) {
        own.paired=other.paired=true;
        send(socket,{kind:"open"}); send(other.socket,{kind:"open"});
      }
    });
    socket.on("close",()=>{
      const own=peers.get(id);
      peers.delete(id);
      const other=peers.get(own?.remote);
      if (own?.paired&&other?.paired) send(other.socket,{kind:"closed"});
    });
  });
}
