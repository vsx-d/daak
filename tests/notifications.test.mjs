import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const code=ts.transpileModule(fs.readFileSync(new URL('../src/notifications.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {NotificationCenter,registerAppWorker}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('notification opt-in, active worker, per-conversation cooldown, call lifecycle and permission error',async()=>{
  const old={};
  const set=(name,value)=>{old[name]=Object.getOwnPropertyDescriptor(globalThis,name);Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});};
  const notices=[],stored=new Map();let status='default',ready,deliver,workerFails=false,desktop=0;
  const reg={scope:'https://example.test/daak/',active:{state:'installing'},
    showNotification:async(title,options)=>{
      if(workerFails)throw Error('worker failed');
      if(deliver)await deliver;
      notices.push({title,...options,closed:false,close(){this.closed=true;}});
    },
    getNotifications:async({tag}={})=>notices.filter(n=>!n.closed&&(!tag||n.tag===tag))
  };
  const worker={getRegistration:async()=>reg,register:async()=>reg,ready:new Promise(resolve=>ready=resolve)};
  class DesktopNotification{
    static get permission(){return status;}
    static async requestPermission(){status='granted';return status;}
    constructor(){desktop++;throw Error('mobile constructor unavailable');}
  }
  const doc={baseURI:'https://example.test/daak/',hidden:false,hasFocus:()=>true};
  set('document',doc);set('navigator',{serviceWorker:worker});set('Notification',DesktopNotification);
  set('localStorage',{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)});
  try{
    const n=new NotificationCenter(()=>{});
    n.notify('message','a');await settle();assert.equal(notices.length,0);
    await n.setEnabled(true);assert.equal(n.state.permission,'granted');
    await registerAppWorker();
    // Active worker not yet installed: wait, do not attempt a mobile constructor.
    const pending=n.test();await settle();assert.equal(notices.length,0);assert.equal(desktop,0);
    reg.active.state='activated';ready(reg);await pending;assert.equal(notices[0].data.kind,'test');
    n.setVisibleSession('a');
    n.notify('message','a');n.notify('message','b');n.notify('message','b');n.notify('message','c');
    await settle();
    assert.deepEqual(notices.slice(1).map(x=>x.data.session),['b','c']);
    doc.hidden=true;n.notify('message','a');n.incomingCall('a','call-1');await settle();
    assert.equal(notices.at(-2).data.kind,'message');
    assert.equal(notices.at(-1).data.kind,'call');
    assert.notEqual(notices.at(-1).tag,notices.at(-2).tag);
    n.syncCall({id:'call-1',sessionId:'a',phase:'connecting'});await settle();assert.equal(notices.at(-1).closed,true);
    let resolve;deliver=new Promise(r=>resolve=r);
    n.incomingCall('b','call-2');await settle();n.syncCall(undefined);resolve();await settle();deliver=undefined;
    assert.equal(notices.at(-1).data.kind,'call');assert.equal(notices.at(-1).closed,true);
    status='denied';await assert.rejects(n.test(),/permission is blocked/);assert.match(n.state.error,/permission/);
    status='granted';workerFails=true;await assert.rejects(n.test(),/Unable to display/);assert.equal(desktop,1);
    workerFails=false;await n.test();assert.equal(n.state.error,undefined);
    await n.setEnabled(false);await settle();assert(notices.every(x=>x.closed));assert.equal(stored.get('daak.notifications'),'0');
  }finally{
    for(const [key,desc] of Object.entries(old)){if(desc)Object.defineProperty(globalThis,key,desc);else delete globalThis[key];}
  }
});
