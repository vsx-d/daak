// A single, consent-driven audio call. Only the accepted chat link carries
// invitations, SDP and ICE; the dedicated RTC carries encrypted audio.
// A chat reconnect never silently reopens a microphone.
import type { Message } from "./types";

export type CallPhase = "preparing" | "outgoing" | "incoming" | "connecting" | "connected" | "ended";
export interface CallView {
  id: string;
  sessionId: string;
  name: string;
  avatar?: string;
  phase: CallPhase;
  incoming: boolean;
  muted: boolean;
  startedAt?: number;
  stream?: MediaStream;
  status?: string;
}
type CallPeer = {sessionId:string; name:string; avatar?:string};
type EndReason = "ended" | "declined" | "busy" | "timeout" | "failed" | "permission";
type Signal = {gl:"daak-call-v1"; id:string; kind:string; [key:string]:unknown};
type Active = { view:CallView; local?:MediaStream; pc?:RTCPeerConnection; timer?:ReturnType<typeof setTimeout>;
  disconnectTimer?:ReturnType<typeof setTimeout>; candidates:RTCIceCandidateInit[]; candidateCount:number;
  invited:boolean; logged:boolean; descriptionSet:boolean; remoteStream?:MediaStream };
const idValid = (value:unknown): value is string => typeof value==="string" && /^[a-f0-9]{32}$/.test(value);
const newId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");
const textFor:Record<EndReason,string> = {
  ended:"Call ended", declined:"Call declined", busy:"Contact is already in a call",
  timeout:"No answer", failed:"Voice connection interrupted. Try calling again.",
  permission:"Microphone unavailable. Check browser permissions.",
};
const stop=(stream?:MediaStream)=>stream?.getTracks().forEach(track=>track.stop());
const descriptionValid=(s:unknown):s is string=>{
  if(typeof s!=="string"||s.length>32768)return false;
  // This version has exactly one audio media section, no screen/video/data.
  const lines=s.split(/\r?\n/).filter(x=>x.startsWith("m="));
  return lines.length===1 && /^m=audio\s/.test(lines[0]);
};
const readCandidate=(value:unknown):RTCIceCandidateInit|undefined=>{
  if(!value||typeof value!=="object")return;
  const c=value as RTCIceCandidateInit;
  if(typeof c.candidate!=="string"||!c.candidate.startsWith("candidate:")||c.candidate.length>2048)return;
  if(c.sdpMid!==null&&c.sdpMid!==undefined&&(typeof c.sdpMid!=="string"||c.sdpMid.length>32))return;
  if(c.sdpMLineIndex!==null&&c.sdpMLineIndex!==undefined&&c.sdpMLineIndex!==0)return;
  if(c.sdpMid==null&&c.sdpMLineIndex==null)return;
  if(c.usernameFragment!=null&&(typeof c.usernameFragment!=="string"||c.usernameFragment.length>256))return;
  return {candidate:c.candidate,sdpMid:c.sdpMid,sdpMLineIndex:c.sdpMLineIndex,usernameFragment:c.usernameFragment};
};
export class VoiceCallController {
  private active?:Active;
  // Bound replay protection for recently handled inbound call invitations.
  private recentInvites=new Set<string>();
  constructor(private send:(session:string,data:Signal)=>boolean,
    private config:()=>RTCConfiguration|undefined,private change:()=>void,
    private incoming:(session:string)=>void,
    private record:(session:string,message:Message)=>void=()=>{}) {}
  static supported(){return typeof RTCPeerConnection==="function"&&typeof navigator.mediaDevices?.getUserMedia==="function";}
  get view(){return this.active ? {...this.active.view} : undefined;}
  get busy(){return !!this.active && this.active.view.phase!=="ended";}
  private current(c:Active){return this.active===c && c.view.phase!=="ended";}
  private make(peer:CallPeer,id:string,incoming:boolean):Active {
    const c:Active={view:{...peer,id,incoming,phase:incoming?"incoming":"preparing",muted:false},candidates:[],candidateCount:0,invited:incoming,logged:false,descriptionSet:false};
    this.active=c;return c;
  }
  private log(c:Active,action:"started"|"ended",text:string,at=Date.now()){
    this.record(c.view.sessionId,{id:"call:"+c.view.id+":"+action,at,
      text,direction:c.view.incoming?"in":"out",callEvent:action});
  }
  private logStart(c:Active){
    if(c.logged)return;
    c.logged=true;
    this.log(c,"started",c.view.incoming?c.view.name+" started a voice call":"You started a voice call");
  }
  private logEnd(c:Active,reason:EndReason,phase:CallPhase){
    if(!c.logged)return;
    const at=Date.now();
    let text:string;
    if(c.view.startedAt){
      const seconds=Math.max(0,Math.floor((at-c.view.startedAt)/1000));
      const duration=Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
      text=(reason==="ended"?"Voice call ended":"Voice call interrupted")+" · "+duration;
    }else if(reason==="ended"){
      text=c.view.incoming&&phase==="incoming"?"Missed voice call":"Voice call cancelled";
    }else if(reason==="timeout"){
      text=c.view.incoming&&phase==="incoming"?"Missed voice call":"Voice call · No answer";
    }else if(reason==="declined")text="Voice call declined";
    else if(reason==="busy")text="Voice call · Contact busy";
    else if(reason==="permission")text="Voice call failed · Microphone unavailable";
    else text="Voice call interrupted";
    this.log(c,"ended",text,at);
  }
  private wire(c:Active,kind:string,extra:Record<string,unknown>={}){
    return this.send(c.view.sessionId,{gl:"daak-call-v1",id:c.view.id,kind,...extra});
  }
  private deadline(c:Active,ms:number,reason:EndReason){
    clearTimeout(c.timer);c.timer=setTimeout(()=>{if(this.current(c))this.finish(c,reason,true);},ms);
  }
  private phase(c:Active,phase:CallPhase){if(this.current(c)){c.view.phase=phase;this.change();}}
  private async microphone(c:Active){
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(!this.current(c)){stop(stream);return false;}
      if(stream.getAudioTracks().length!==1){stop(stream);throw Error("Missing microphone");}
      c.local=stream;
      stream.getAudioTracks()[0].onended=()=>{if(this.current(c))this.finish(c,"permission",true);};
      return true;
    } catch {
      if(this.current(c))this.finish(c,"permission",true);
      return false;
    }
  }
  async start(peer:CallPeer){
    if(this.busy||!VoiceCallController.supported())return false;
    const c=this.make(peer,newId(),false);this.change();
    this.deadline(c,45000,"permission");
    if(!await this.microphone(c)||!this.current(c))return false;
    c.invited=true;
    c.view.phase="outgoing";
    this.deadline(c,35000,"timeout");
    if(!this.wire(c,"invite"))this.finish(c,"failed",false);
    else if(this.current(c)){this.logStart(c);this.change();}
    return true;
  }
  async accept(){
    const c=this.active;
    if(!c||c.view.phase!=="incoming")return;
    this.phase(c,"connecting");this.deadline(c,45000,"permission");
    if(!await this.microphone(c)||!this.current(c))return;
    try{
      this.createPC(c);
      this.deadline(c,25000,"failed");
      if(!this.wire(c,"accept"))this.finish(c,"failed",false);
    }catch{this.finish(c,"failed",true);}
  }
  decline(){const c=this.active;if(c?.view.phase==="incoming")this.finish(c,"declined",true);}
  hangup(){const c=this.active;if(c&&this.current(c))this.finish(c,"ended",true);}
  dismiss(){if(this.active?.view.phase==="ended"){this.active=undefined;this.change();}}
  toggleMute(){const c=this.active;if(!c||!this.current(c)||!c.local)return;
    c.view.muted=!c.view.muted;for(const track of c.local.getAudioTracks())track.enabled=!c.view.muted;this.change();}
  closeSession(session:string){const c=this.active;if(c?.view.sessionId===session&&this.current(c))this.finish(c,"failed",true);}
  dispose(){const c=this.active;if(c&&this.current(c))this.finish(c,"ended",true);this.active=undefined;}
  private finish(c:Active,reason:EndReason,tell:boolean){
    if(!this.current(c))return;
    // Deactivate first to prevent ICE/track callbacks and late permission
    // results from reviving a call which has already ended.
    const phase=c.view.phase;
    c.view.phase="ended";c.view.status=textFor[reason];c.view.stream=undefined;
    clearTimeout(c.timer);clearTimeout(c.disconnectTimer);
    if(tell&&c.invited)this.wire(c,"end",{reason});
    for(const t of c.local?.getTracks()??[])t.onended=null;
    stop(c.local);stop(c.remoteStream);
    if(c.pc){c.pc.onicecandidate=null;c.pc.onconnectionstatechange=null;c.pc.ontrack=null;try{c.pc.close();}catch{/* closed */}}
    c.local=undefined;c.pc=undefined;c.remoteStream=undefined;c.candidates=[];
    this.logEnd(c,reason,phase);
    this.change();
  }
  private createPC(c:Active){
    if(!this.current(c)||!c.local)throw Error("Call cancelled");
    if(c.pc)return c.pc;
    const pc=new RTCPeerConnection(this.config());
    c.pc=pc;
    pc.onicecandidate=e=>{
      if(this.current(c)&&e.candidate&&!this.wire(c,"ice",{candidate:e.candidate.toJSON()}))this.finish(c,"failed",false);
    };
    pc.ontrack=e=>{
      if(!this.current(c)){e.track.stop();return;}
      if(e.track.kind!=="audio"){e.track.stop();this.finish(c,"failed",true);return;}
      c.remoteStream??=new MediaStream();
      if(!c.remoteStream.getTracks().includes(e.track))c.remoteStream.addTrack(e.track);
      c.view.stream=c.remoteStream;this.maybeConnected(c);this.change();
    };
    pc.onconnectionstatechange=()=>{
      if(!this.current(c))return;
      if(pc.connectionState==="connected"){
        clearTimeout(c.disconnectTimer);
        if(c.view.startedAt){c.view.status=undefined;this.change();}
        this.maybeConnected(c);
      } else if(pc.connectionState==="disconnected"){
        clearTimeout(c.disconnectTimer);
        c.view.status="Connection interrupted…";this.change();
        c.disconnectTimer=setTimeout(()=>this.finish(c,"failed",true),6000);
      } else if(["failed","closed"].includes(pc.connectionState))this.finish(c,"failed",true);
    };
    for(const track of c.local.getAudioTracks())pc.addTrack(track,c.local);
    return pc;
  }
  private maybeConnected(c:Active){
    if(!this.current(c)||c.pc?.connectionState!=="connected"||!c.remoteStream?.getAudioTracks().length)return;
    clearTimeout(c.timer);clearTimeout(c.disconnectTimer);
    c.view.startedAt??=Date.now();c.view.status=undefined;this.phase(c,"connected");
  }
  private async localDescription(c:Active,kind:"offer"|"answer"){
    const pc=c.pc!;
    const desc=kind==="offer"?await pc.createOffer():await pc.createAnswer();
    if(!this.current(c))return;
    if(!descriptionValid(desc.sdp))throw Error("Invalid audio description");
    await pc.setLocalDescription(desc);
    if(this.current(c)&&!this.wire(c,kind,{sdp:pc.localDescription?.sdp}))this.finish(c,"failed",false);
  }
  private async remoteDescription(c:Active,kind:"offer"|"answer",sdp:string){
    const pc=c.pc!;
    await pc.setRemoteDescription({type:kind,sdp});
    if(!this.current(c))return;
    c.descriptionSet=true;
    for(const candidate of c.candidates.splice(0)){
      if(!this.current(c))return;
      try{await pc.addIceCandidate(candidate);}catch{/* stale/invalid candidate; ICE may still succeed */}
    }
  }
  async receive(peer:CallPeer,data:Record<string,unknown>){
    const {kind,id}=data;
    if(!idValid(id)||typeof kind!=="string")return;
    if(kind==="invite"){
      if(!VoiceCallController.supported()){
        this.send(peer.sessionId,{gl:"daak-call-v1",id,kind:"end",reason:"failed"});return;
      }
      if(this.busy){
        if(this.active?.view.id===id&&this.active.view.sessionId===peer.sessionId)return;
        this.send(peer.sessionId,{gl:"daak-call-v1",id,kind:"end",reason:"busy"});return;
      }
      const key=peer.sessionId+":"+id;
      if(this.recentInvites.has(key))return;
      this.recentInvites.add(key);
      if(this.recentInvites.size>128)this.recentInvites.delete(this.recentInvites.values().next().value!);
      const c=this.make(peer,id,true);
      this.logStart(c);this.change();
      this.deadline(c,35000,"timeout");this.incoming(peer.sessionId);return;
    }
    const c=this.active;
    if(!c||!this.current(c)||c.view.id!==id||c.view.sessionId!==peer.sessionId)return;
    if(kind==="end"){
      const reason=typeof data.reason==="string"&&Object.hasOwn(textFor,data.reason)?data.reason as EndReason:"ended";
      this.finish(c,reason,false);return;
    }
    try{
      if(kind==="accept"&&!c.view.incoming&&c.view.phase==="outgoing"&&c.local){
        this.phase(c,"connecting");this.deadline(c,25000,"failed");this.createPC(c);
        await this.localDescription(c,"offer");
      }else if(kind==="offer"&&c.view.incoming&&c.view.phase==="connecting"&&c.pc&&c.local&&!c.descriptionSet&&descriptionValid(data.sdp)){
        await this.remoteDescription(c,"offer",data.sdp);
        if(this.current(c))await this.localDescription(c,"answer");
      }else if(kind==="answer"&&!c.view.incoming&&c.view.phase==="connecting"&&c.pc&&!c.descriptionSet&&descriptionValid(data.sdp)){
        await this.remoteDescription(c,"answer",data.sdp);
      }else if(kind==="ice"&&c.pc&&["connecting","connected"].includes(c.view.phase)&&c.candidateCount<128){
        const candidate=readCandidate(data.candidate);
        if(!candidate)return;c.candidateCount++;
        if(c.descriptionSet){try{await c.pc.addIceCandidate(candidate);}catch{/* invalid candidate */}}
        else c.candidates.push(candidate);
      }
    }catch{if(this.current(c))this.finish(c,"failed",true);}
  }
}
