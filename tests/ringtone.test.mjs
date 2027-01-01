import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
async function load(path){
  const code=ts.transpileModule(fs.readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
  return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
const {IncomingRingtone}=await load('../src/ringtone.ts');
const {cleanMessage,cleanStoredMessage}=await load('../src/engine/local-data.ts');
test('ring repeats only while incoming and handles autoplay restrictions',async()=>{
  const old={window:globalThis.window,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};
  const connected=new Set();let context,allowed=false,starts=0,repeat,blocked;
  class AudioContext {
    state='suspended';currentTime=1;destination={};
    constructor(){context=this;}
    async resume(){if(!allowed)throw Error('gesture required');this.state='running';this.onstatechange?.();}
    async close(){this.state='closed';}
    createOscillator(){return {frequency:{},connect(){},disconnect(){},start(){starts++;},stop(){}};}
    createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){connected.add(this);},disconnect(){connected.delete(this);}};}
  }
  globalThis.window={AudioContext};
  globalThis.setInterval=(fn,ms)=>{assert.equal(ms,2400);repeat=fn;return 1;};
  globalThis.clearInterval=()=>{repeat=undefined;};
  const r=new IncomingRingtone(v=>blocked=v);
  try{
    r.start();await Promise.resolve();assert.equal(blocked,true);assert.equal(starts,0);
    allowed=true;r.unlock();await Promise.resolve();
    assert.equal(blocked,false);assert.equal(starts,4);
    repeat();assert.equal(starts,8);
    r.stop();assert.equal(blocked,false);assert.equal(repeat,undefined);assert.equal(connected.size,0);
    r.unlock();assert.equal(starts,8);
    r.start();assert.equal(starts,12);
    r.dispose();await Promise.resolve();
    assert.equal(context.state,'closed');assert.equal(connected.size,0);
    r.start();assert.equal(starts,12);
  }finally{r.dispose();Object.assign(globalThis,old);}
});
test('call events persist locally but cannot be imported from the wire',()=>{
  const entry={id:'call:'+'a'.repeat(32)+':started',at:Date.now(),text:'Alice started a voice call',direction:'in',callEvent:'started'};
  assert.deepEqual(cleanStoredMessage(entry),entry);
  assert.equal(cleanMessage(entry),undefined);
  assert.equal(cleanMessage({...entry,callEvent:undefined}),undefined);
  assert.equal(cleanStoredMessage({...entry,callEvent:'ended'}),undefined);
  const message={id:'b'.repeat(32),at:Date.now(),text:'Hello',direction:'in'};
  assert.deepEqual(cleanMessage(message),message);
});
