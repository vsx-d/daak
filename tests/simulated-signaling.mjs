// Test-only relay of JSON frames, bound to loopback. Not a production transport.
import { WebSocketServer } from "ws";
const peers = new Map();
const server = new WebSocketServer({ host: "127.0.0.1", port: 9000 });
server.on('connection', socket => {
  let id;
  const send=(s,m)=>{if(s?.readyState===1)s.send(JSON.stringify(m));};
  socket.on('message', data => {
    const m=JSON.parse(data.toString());
    if(m.kind==='register'){
      if(peers.has(m.id)){send(socket,{kind:'error',type:'unavailable-id',message:'ID already used'});return;}
      id=m.id;peers.set(id,socket);
      // Deliberately asynchronous: catches the permanent-mode registration race.
      setTimeout(()=>send(socket,{kind:'registered'}),400);return;
    }
    if(!id)return;
    const to=peers.get(m.to);
    if(!to){if(m.kind==='dial')send(socket,{kind:'error',type:'peer-unavailable',peer:m.to,message:'Peer unavailable'});return;}
    send(to,{...m,from:id});
  });
  socket.on('close',()=>{if(peers.get(id)===socket)peers.delete(id);});
});
console.log('Simulated test signaling on loopback:9000');
