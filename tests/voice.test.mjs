import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const code=ts.transpileModule(fs.readFileSync(new URL('../src/engine/voice.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {VoiceCallController}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const SDP='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n';
class Track {
  kind='audio';enabled=true;readyState='live';
  stop(){this.readyState='ended';}
}
class Stream {
  constructor(tracks=[]){this.tracks=[...tracks];}
  getTracks(){return this.tracks;}
  getAudioTracks(){return this.tracks.filter(t=>t.kind==='audio');}
  addTrack(track){this.tracks.push(track);}
}
class PC {
  connectionState='new';localDescription=null;remoteDescription=null;
  addTrack(track){this.track=track;}
  async createOffer(){return {type:'offer',sdp:SDP};}
  async createAnswer(){return {type:'answer',sdp:SDP};}
  async setLocalDescription(d){
    this.localDescription=d;
    this.onicecandidate?.({candidate:{toJSON:()=>({candidate:'candidate:1 1 udp 1 127.0.0.1 5000 typ host',sdpMid:'0',sdpMLineIndex:0})}});
    this.connected();
  }
  async setRemoteDescription(d){this.remoteDescription=d;this.ontrack?.({track:new Track()});this.connected();}
  async addIceCandidate(c){(this.ice??=[]).push(c);}
  connected(){if(this.localDescription&&this.remoteDescription){this.connectionState='connected';this.onconnectionstatechange?.();}}
  close(){this.connectionState='closed';}
}
test('voice consent, audio-only negotiation, busy, mute, hangup and cancelled permission',async()=>{
  const old={navigator:Object.getOwnPropertyDescriptor(globalThis,'navigator'),RTCPeerConnection:globalThis.RTCPeerConnection,MediaStream:globalThis.MediaStream};
  let streams=[],micRequests=0,hold,denied=false;
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:async c=>{
    assert.equal(c.video,false);micRequests++;
    if(denied)throw Error('permission denied');
    if(hold)await hold;
    const s=new Stream([new Track()]);streams.push(s);return s;
  }}}});
  globalThis.RTCPeerConnection=PC;globalThis.MediaStream=Stream;
  const ab={sessionId:'ab',name:'Bob'},ba={sessionId:'ba',name:'Alice'};
  const queue=[],aLog=[],bLog=[];let a,b,notifications=0;
  a=new VoiceCallController((id,d)=>{assert.equal(id,'ab');queue.push(()=>b.receive(ba,d));return true;},()=>({}),()=>{},()=>{},(session,m)=>aLog.push({session,...m}));
  b=new VoiceCallController((id,d)=>{if(id==='ba')queue.push(()=>a.receive(ab,d));else queue.push(()=>assert.equal(d.reason,'busy'));return true;},()=>({}),()=>{},()=>notifications++,(session,m)=>bLog.push({session,...m}));
  async function flush(){while(queue.length)await queue.shift()();}
  try {
    await a.start(ab);await flush();
    assert.equal(a.view.phase,'outgoing');assert.equal(b.view.phase,'incoming');
    assert.equal(micRequests,1);assert.equal(notifications,1);
    const finishedId=a.view.id;
    assert.equal(aLog[0].text,'You started a voice call');
    assert.equal(bLog[0].text,'Alice started a voice call');
    assert.equal(aLog[0].session,'ab');assert.equal(bLog[0].session,'ba');
    assert.equal(aLog[0].id,bLog[0].id);
    assert.equal(aLog[0].callEvent,'started');
    await b.receive({sessionId:'other',name:'Other'},{id:a.view.id,kind:'end',reason:'ended'});
    assert.equal(b.view.phase,'incoming');
    await b.receive(ba,{id:a.view.id,kind:'offer',sdp:SDP});
    assert.equal(micRequests,1); // an offer cannot bypass consent
    await b.accept();await flush();
    assert.equal(a.view.phase,'connected');assert.equal(b.view.phase,'connected');
    assert(a.view.stream.getAudioTracks().length===1&&b.view.stream.getAudioTracks().length===1);
    a.toggleMute();assert.equal(a.view.muted,true);assert.equal(streams[0].getTracks()[0].enabled,false);
    a.toggleMute();assert.equal(streams[0].getTracks()[0].enabled,true);
    await b.receive({sessionId:'other',name:'Other'},{id:'a'.repeat(32),kind:'invite'});
    await flush();assert.equal(b.view.phase,'connected');assert.equal(micRequests,2);
    a.hangup();await flush();
    assert.equal(a.view.phase,'ended');assert.equal(b.view.phase,'ended');
    assert(streams.every(s=>s.getTracks().every(t=>t.readyState==='ended')));
    assert.equal(aLog.length,2);assert.equal(bLog.length,2);
    for(const log of [aLog,bLog]){
      assert.match(log[1].text,/^Voice call ended · \d+:\d{2}$/);
      assert.equal(log[1].callEvent,'ended');
    }
    a.dismiss();b.dismiss();
    await b.receive(ba,{id:finishedId,kind:'invite'});
    assert.equal(b.view,undefined);assert.equal(bLog.length,2);
    let release;hold=new Promise(r=>release=r);
    const pending=a.start(ab);assert.equal(a.view.phase,'preparing');a.hangup();
    release();hold=undefined;await pending;await flush();
    assert.equal(b.view,undefined);assert.equal(streams.at(-1).getTracks()[0].readyState,'ended');
    a.dismiss();
    denied=true;await a.start(ab);assert.match(a.view.status,/Microphone/);await flush();assert.equal(b.view,undefined);
    assert.equal(aLog.length,2);assert.equal(bLog.length,2);
    denied=false;a.dismiss();
    await a.start(ab);await flush();b.decline();await flush();
    assert.equal(aLog.at(-1).text,'Voice call declined');
    assert.equal(bLog.at(-1).text,'Voice call declined');
    a.dismiss();b.dismiss();
    await a.start(ab);await flush();a.hangup();await flush();
    assert.equal(aLog.at(-1).text,'Voice call cancelled');
    assert.equal(bLog.at(-1).text,'Missed voice call');
    assert.equal(aLog.length,6);assert.equal(bLog.length,6);
  } finally {
    a.dispose();b.dispose();
    if(old.navigator)Object.defineProperty(globalThis,'navigator',old.navigator);else delete globalThis.navigator;
    globalThis.RTCPeerConnection=old.RTCPeerConnection;globalThis.MediaStream=old.MediaStream;
  }
});
