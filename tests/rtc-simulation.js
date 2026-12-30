// Test-only browser init script. Nostr discovery, Trystero action framing and
// GHOSTLINK signatures run normally; only the RTC network is replaced.
// Synthetic SDP fingerprints are NEVER used by a production build.
(() => {
  const pcs = window.__testPCs = [];
  class Channel {
    constructor(pc, id, label) {
      Object.assign(this,{pc,id,label,readyState:"connecting",bufferedAmount:0});
    }
    send(data) {
      if (this.readyState !== "open") throw Error("Test data channel closed");
      const bytes = typeof data === "string" ? new TextEncoder().encode(data) :
        data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
      const buffer = new Uint8Array(bytes.length+2);
      buffer[0]=this.id; buffer[1]=typeof data==="string"?1:0;
      buffer.set(bytes,2); this.pc.socket.send(buffer);
    }
    opened() {
      if (this.readyState !== "connecting") return;
      this.readyState="open"; this.onopen?.();
    }
    close() {
      if (this.readyState==="closed") return;
      this.readyState="closed"; this.onclose?.();
      if (this.id===0) this.pc.close();
    }
  }
  class RTC extends EventTarget {
    constructor() {
      super();
      this.id=crypto.randomUUID();
      this.fp=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join(":");
      this.signalingState="stable";
      Object.defineProperty(this,"connectionState",{value:"new",writable:true,configurable:true});
      this.iceConnectionState="new";
      this.iceGatheringState="complete";
      Object.defineProperty(this,"sctp",{value:{maxMessageSize:65536},writable:true,configurable:true});
      this.channels=new Map();
      this.socket=new WebSocket("ws://127.0.0.1:9002");
      this.socket.binaryType="arraybuffer";
      this.socket.onopen=()=>this.register();
      this.socket.onclose=()=>this.close();
      this.socket.onmessage=({data})=>{
        if(typeof data==="string") {
          const msg=JSON.parse(data);
          if(msg.kind==="open") this.opened();
          if(msg.kind==="closed") this.close();
          return;
        }
        const bytes=new Uint8Array(data), channel=this.channels.get(bytes[0]);
        if(channel?.readyState==="open") channel.onmessage?.({data:bytes[1]?new TextDecoder().decode(bytes.subarray(2)):data.slice(2)});
      };
      pcs.push(this);
    }
    register() {
      if(this.socket.readyState===1) this.socket.send(JSON.stringify({kind:"register",id:this.id,remote:this.remoteId,ready:!!this.localDescription&&!!this.remoteDescription}));
    }
    createDataChannel(label, options={}) {
      const channel=new Channel(this,options.id??0,label);
      this.channels.set(channel.id,channel);
      if(this.connectionState==="connected") queueMicrotask(()=>channel.opened());
      return channel;
    }
    async setLocalDescription(desc) {
      if(desc?.type==="rollback"){this.localDescription=null;this.signalingState="stable";return;}
      const type=desc?.type || (this.signalingState==="have-remote-offer"?"answer":"offer");
      this.localDescription={type,sdp:"v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 "+this.fp+"\r\na=x-test-id:"+this.id+"\r\n"};
      this.signalingState=type==="offer"?"have-local-offer":"stable";
      console.debug("sim local", this.id.slice(0,6), type);
      this.register();
    }
    async setRemoteDescription(desc) {
      this.remoteDescription=desc;
      this.remoteId=desc.sdp.match(/a=x-test-id:([^\r\n]+)/)?.[1];
      if(!this.remoteId) throw Error("Missing simulated peer");
      this.signalingState=desc.type==="offer"?"have-remote-offer":"stable";
      console.debug("sim remote",this.id.slice(0,6),desc.type,this.remoteId?.slice(0,6));
      this.register();
    }
    async addIceCandidate() {}
    async getStats(){return new Map();}
    opened() {
      if(this.connectionState==="closed"||this.connectionState==="connected")return;
      console.debug("sim open",this.id.slice(0,6));
      this.connectionState=this.iceConnectionState="connected";
      if(!this.channels.has(0)) {
        const channel=new Channel(this,0,"data");
        this.channels.set(0,channel);this.ondatachannel?.({channel});
      }
      for(const c of this.channels.values()) c.opened();
      this.onconnectionstatechange?.();
      this.dispatchEvent(new Event("iceconnectionstatechange"));
    }
    close() {
      if(this.connectionState==="closed")return;
      this.connectionState=this.iceConnectionState=this.signalingState="closed";
      this.socket.close();
      for(const channel of this.channels.values())channel.close();
      this.onconnectionstatechange?.();
      this.dispatchEvent(new Event("iceconnectionstatechange"));
    }
  }
  window.__testRtcPolyfill=RTC;
})();
