// A local, non-musical phone-like double pulse. Keep a single unlocked audio
// context: remote events cannot themselves grant browser autoplay permission.
export class IncomingRingtone {
  private context?:AudioContext;
  private interval?:ReturnType<typeof setInterval>;
  private ringing=false;
  private disposed=false;
  private nodes=new Set<{tone:OscillatorNode;gain:GainNode}>();
  constructor(private onBlocked:(blocked:boolean)=>void) {}

  unlock(){
    if(this.disposed)return;
    try{
      if(!this.context){
        const Context=window.AudioContext??(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
        if(!Context){this.sync();return;}
        this.context=new Context();
        this.context.onstatechange=()=>this.sync();
      }
      if(this.context.state!=="running")void this.context.resume().then(()=>this.sync()).catch(()=>this.sync());
    }catch{/* The visible incoming-call prompt remains available. */}
    this.sync();
  }
  start(){
    if(this.disposed||this.ringing)return;
    this.ringing=true;this.unlock();
  }
  stop(){
    this.ringing=false;this.stopLoop();this.onBlocked(false);
  }
  dispose(){
    this.stop();this.disposed=true;
    if(this.context){this.context.onstatechange=null;void this.context.close().catch(()=>{});}
    this.context=undefined;
  }
  private sync(){
    if(this.disposed)return;
    const ready=this.context?.state==="running";
    this.onBlocked(this.ringing&&!ready);
    if(!this.ringing||!ready){this.stopLoop();return;}
    if(this.interval!==undefined)return;
    this.interval=setInterval(()=>this.pulse(),2400);this.pulse();
  }
  private pulse(){
    const ctx=this.context;
    if(!this.ringing||ctx?.state!=="running")return;
    const start=ctx.currentTime+.015;
    try{
      // Two simultaneous tones per pulse (not a melody); short fades avoid clicks.
      for(const delay of [0,.43])for(const frequency of [480,620]){
        const tone=ctx.createOscillator(),gain=ctx.createGain(),node={tone,gain};
        this.nodes.add(node);
        tone.type="sine";tone.frequency.value=frequency;
        gain.gain.setValueAtTime(0,start+delay);
        gain.gain.linearRampToValueAtTime(.11,start+delay+.026);
        gain.gain.setValueAtTime(.11,start+delay+.21);
        gain.gain.linearRampToValueAtTime(0,start+delay+.27);
        tone.connect(gain);gain.connect(ctx.destination);
        tone.onended=()=>{tone.disconnect();gain.disconnect();this.nodes.delete(node);};
        tone.start(start+delay);tone.stop(start+delay+.28);
      }
    }catch{this.stopLoop();this.onBlocked(true);}
  }
  private stopLoop(){
    clearInterval(this.interval);this.interval=undefined;
    for(const {tone,gain} of this.nodes){
      tone.onended=null;
      try{gain.disconnect();tone.disconnect();tone.stop();}catch{/* already stopped */}
    }
    this.nodes.clear();
  }
}
