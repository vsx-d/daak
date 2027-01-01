// Local alerts only: WebRTC must deliver an event to a running Daak client.
// No Push subscription, remote mailbox, notification message bodies or keys.
export type NoticeKind="message"|"photo"|"call"|"request"|"file"|"test";
export type NotificationState={enabled:boolean;permission:NotificationPermission|"unavailable";error?:string};
type CallState={id:string;sessionId:string;phase:string};
const KEY="daak.notifications";
const texts:Record<NoticeKind,string>={
  message:"New message.",photo:"New photo.",call:"Incoming voice call. Open Daak to answer.",
  request:"New connection request.",file:"Incoming file offer.",test:"Notifications are working."
};
let configured=false,registrationTask:Promise<ServiceWorkerRegistration|undefined>|undefined;
const workerAvailable=()=>typeof navigator!=="undefined"&&"serviceWorker" in navigator;
const permission=():NotificationState["permission"]=>typeof Notification==="undefined"?"unavailable":Notification.permission;
const within=async<T>(p:Promise<T>,ms=6000):Promise<T|undefined>=>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([p,new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),ms);})]);}
  finally{clearTimeout(timer);}
};
export function registerAppWorker(){
  configured=true;
  if(!workerAvailable())return Promise.resolve(undefined);
  return registrationTask??=navigator.serviceWorker.register(new URL("./sw.js",document.baseURI).href).catch(()=>{
    registrationTask=undefined;return undefined;
  });
}
async function activeRegistration(){
  if(!workerAvailable())return;
  try{
    // Wait for first install/activation rather than falling through to a
    // constructor which is unsupported by most mobile browsers.
    const scope=new URL("./",document.baseURI).href;
    let reg=await navigator.serviceWorker.getRegistration(scope);
    if(!reg&&configured)reg=await within(registerAppWorker());
    if(reg?.scope!==scope)return;
    if(reg.active?.state==="activated")return reg;
    const ready=await within(navigator.serviceWorker.ready);
    if(ready?.scope===scope&&ready.active)return ready;
  }catch{/* unavailable; desktop fallback below */}
}
const openNotice=(session?:string)=>{
  window.focus();
  window.dispatchEvent(new CustomEvent("daak-notification-open",{detail:{session}}));
};
export class NotificationCenter {
  private enabled=false;
  private error?:string;
  private visibleSession?:string;
  private last=new Map<string,number>();
  private desktop=new Map<string,Notification>();
  private activeCall?:{session:string;id:string;tag:string};
  constructor(private change:()=>void){
    try{this.enabled=localStorage.getItem(KEY)==="1";}catch{/* storage unavailable */}
  }
  get state():NotificationState{return {enabled:this.enabled,permission:permission(),error:this.error};}
  refresh(){this.change();}
  setVisibleSession(id?:string){this.visibleSession=id;}
  private setError(error?:string){if(this.error!==error){this.error=error;this.change();}}
  async setEnabled(enabled:boolean){
    if(enabled){
      if(permission()==="unavailable")throw Error("Notifications unavailable. On iPhone or iPad, install Daak to the Home Screen first.");
      if(permission()!=="granted"&&await Notification.requestPermission()!=="granted"){
        this.refresh();throw Error("Allow Daak notifications in browser and device settings.");
      }
    }
    localStorage.setItem(KEY,enabled?"1":"0");
    this.enabled=enabled;this.last.clear();this.setError(undefined);this.refresh();
    if(!enabled){
      for(const tag of this.desktop.keys())this.close(tag);
      if(this.activeCall){this.close(this.activeCall.tag);this.activeCall=undefined;}
      if(workerAvailable())void navigator.serviceWorker.getRegistration(new URL("./",document.baseURI).href)
        .then(reg=>reg?.getNotifications()).then(list=>list?.filter(n=>n.tag.startsWith("daak-")).forEach(n=>n.close())).catch(()=>{});
    }
  }
  async test(){
    if(!this.enabled)throw Error("Enable private notifications first.");
    try{await this.show("test");this.setError(undefined);}
    catch(e){const message=(e as Error).message;this.setError(message);throw e;}
  }
  notify(kind:Exclude<NoticeKind,"call"|"test">,session?:string){
    if(!this.enabled)return;
    if((kind==="message"||kind==="photo"||kind==="file")&&session&&session===this.visibleSession&&!document.hidden&&document.hasFocus())return;
    const tag=this.tag(kind,session),now=Date.now();
    // Limit repeated messages from one conversation, not unrelated chats or calls.
    if(now-(this.last.get(tag)??0)<2000)return;
    this.last.set(tag,now);
    if(this.last.size>256)this.last.delete(this.last.keys().next().value!);
    void this.show(kind,session).then(()=>this.setError(undefined)).catch(e=>{
      this.last.delete(tag);this.setError((e as Error).message);
    });
  }
  incomingCall(session:string,id:string){
    if(!this.enabled||this.activeCall?.id===id)return;
    if(this.activeCall)this.close(this.activeCall.tag);
    const tag=this.tag("call",session,id);
    this.activeCall={session,id,tag};
    // Calls bypass message cooldown and foreground suppression.
    void this.show("call",session,id).then(()=>{
      if(this.activeCall?.tag!==tag||!this.enabled)this.close(tag);
      else this.setError(undefined);
    }).catch(e=>{if(this.activeCall?.tag===tag)this.setError((e as Error).message);});
  }
  syncCall(call?:CallState){
    if(this.activeCall&&(call?.phase!=="incoming"||call.id!==this.activeCall.id||call.sessionId!==this.activeCall.session)){
      this.close(this.activeCall.tag);this.activeCall=undefined;
    }
  }
  private tag(kind:NoticeKind,session?:string,id?:string){return "daak-"+kind+"-"+(session??"general")+(id?"-"+id:"");}
  private close(tag:string){
    const n=this.desktop.get(tag);n?.close();this.desktop.delete(tag);
    if(workerAvailable())void navigator.serviceWorker.getRegistration(new URL("./",document.baseURI).href)
      .then(reg=>reg?.getNotifications({tag})).then(list=>list?.forEach(n=>n.close())).catch(()=>{});
  }
  private async show(kind:NoticeKind,session?:string,id?:string){
    if(permission()!=="granted")throw Error("Notification permission is blocked. Check your browser and device settings.");
    const tag=this.tag(kind,session,id);
    const options:NotificationOptions & {renotify?:boolean}={
      body:texts[kind],icon:new URL("./icon-192.png",document.baseURI).href,
      badge:new URL("./icon-192.png",document.baseURI).href,
      tag,renotify:true,data:{session,kind},...(kind==="call"?{requireInteraction:true}:{}),
    };
    const reg=await activeRegistration();
    // An answered/cancelled call must not surface as a late incoming alert.
    if(!this.enabled){if(kind==="test")throw Error("Private notifications are off.");return;}
    if(kind==="call"&&this.activeCall?.tag!==tag)return;
    if(reg){
      try{await reg.showNotification("Daak",options);if(!this.enabled)this.close(tag);return;}
      catch{/* Desktop may still support the page constructor. */}
    }
    try{
      const n=new Notification("Daak",options);
      this.desktop.get(tag)?.close();this.desktop.set(tag,n);
      n.onclick=()=>{openNotice(session);n.close();};
      n.onclose=()=>{if(this.desktop.get(tag)===n)this.desktop.delete(tag);};
    }catch{throw Error("Unable to display a notification. Allow system notifications for your browser or installed Daak app, then retry the test.");}
  }
}
