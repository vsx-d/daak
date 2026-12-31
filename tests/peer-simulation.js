// TEST ONLY. Simulates data-channel delivery, never used by normal builds.
// Identity signatures use real Web Crypto and synthetic per-link fingerprints.
class Events {
  listeners = new Map();
  on(name, callback) {
    const list = this.listeners.get(name) || [];
    list.push(callback); this.listeners.set(name, list); return this;
  }
  emit(name, ...args) { for (const f of this.listeners.get(name) || []) f(...args); }
}
const fingerprint = () => 'a=fingerprint:sha-256 ' + [...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join(':')+'\r\n';
class Connection extends Events {
  open = false;
  readyState = 'connecting';
  constructor(host, peer, connectionId, label, local, remote) {
    super(); Object.assign(this,{host,peer,connectionId,label});
    this.peerConnection={localDescription:{sdp:local},remoteDescription:{sdp:remote},iceConnectionState:'connected',getStats:async()=>new Map(),close:()=>this.close()};
    (window.__testDataChannels ||= []).push(this);
  }
  started(remote) {
    this.peerConnection.remoteDescription={sdp:remote};
    this.open=true; this.readyState='open'; this.emit('open');
  }
  send(data) {
    if (!this.open) throw Error('Test channel closed');
    this.host.send({kind:'data',to:this.peer,id:this.connectionId,data});
  }
  closed() {
    if(this.readyState==='closed')return;
    this.open=false;this.readyState='closed';this.peerConnection.iceConnectionState='closed';
    this.host.connections.delete(this.connectionId);this.emit('close');
  }
  close() {
    if(this.readyState==='closed')return;
    this.host.send({kind:'close',to:this.peer,id:this.connectionId});this.closed();
  }
}
export const util={defaultConfig:{iceServers:[]}};
export default class Peer extends Events {
  open=false; disconnected=false; destroyed=false; connections=new Map();
  constructor(id) {
    super();this.id=id;this.socket=new WebSocket('ws://127.0.0.1:9000');
    this.socket.onopen=()=>this.send({kind:'register',id});
    this.socket.onmessage=({data})=>this.receive(JSON.parse(data));
    this.socket.onclose=()=>{this.open=false;this.disconnected=true;for(const c of this.connections.values())c.closed();if(!this.destroyed)this.emit('disconnected');};
  }
  send(message) { if(this.socket.readyState===WebSocket.OPEN)this.socket.send(JSON.stringify(message)); }
  receive(m) {
    if(m.kind==='registered'){this.open=true;this.emit('open',this.id);return;}
    if(m.kind==='error'){this.emit('error',{type:m.type,message:m.message,peer:m.peer});return;}
    if(m.kind==='dial'){
      const fp=fingerprint();const c=new Connection(this,m.from,m.id,m.label,fp,m.fp);
      this.connections.set(m.id,c);this.emit('connection',c);
      this.send({kind:'answer',to:m.from,id:m.id,fp});c.started(m.fp);return;
    }
    const c=this.connections.get(m.id);if(!c)return;
    if(m.kind==='answer')c.started(m.fp);
    if(m.kind==='data')c.emit('data',m.data);
    if(m.kind==='close')c.closed();
  }
  connect(peer,options={}) {
    if(!this.open)throw Error('Registration not ready');
    console.debug('Test logical dial',options.label||'manual-chat');
    const id='dc_'+crypto.randomUUID(),fp=fingerprint(),label=options.label||id;
    const c=new Connection(this,peer,id,label,fp,'');this.connections.set(id,c);
    this.send({kind:'dial',to:peer,id,label,fp});return c;
  }
  destroy(){if(this.destroyed)return;this.destroyed=true;for(const c of [...this.connections.values()])c.close();this.socket.close();this.open=false;this.emit('close');}
  reconnect(){throw Error('Test transport does not reconnect signaling');}
}
