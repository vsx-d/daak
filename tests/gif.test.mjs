import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const load=async path=>{
 const js=ts.transpileModule(fs.readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
};
// Original two-frame red/blue GIF, 3x2px, generated for this test.
const bytes=Buffer.from('R0lGODlhAwACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQADwAAACwAAAAAAwACAAAIBgABCBwYEAAh+QQBDwABACwAAAAAAwACAIEAAP8AAAAAAAAAAAAIBgABCBwYEAA7','base64');
test('GIF validation preserves all original frames and infers MIME safely',async()=>{
 const {gifDimensions,rasterImage}=await load('../src/engine/images.ts');
 assert.deepEqual(gifDimensions(bytes),[3,2]);
 const old=globalThis.createImageBitmap;
 let calls=0;
 globalThis.createImageBitmap=async blob=>{calls++;assert.equal(blob.type,'image/gif');return {width:3,height:2,close(){}}};
 try{
  const blob=await rasterImage(new Blob([bytes],{type:'application/octet-stream'}));
  assert.equal(blob.type,'image/gif');
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()),bytes);
  assert.equal(calls,1);
  const huge=Buffer.from(bytes);huge.writeUInt16LE(65535,6);huge.writeUInt16LE(65535,8);
  assert.equal(await rasterImage(new Blob([huge])),undefined);
  assert.equal(await rasterImage(new Blob([bytes.subarray(0,-1)])),undefined);
  assert.equal(await rasterImage(new Blob([bytes,Buffer.alloc(2_000_000)])),undefined);
  // A late frame extending beyond the canvas is rejected before any decoding.
  const badFrame=Buffer.from(bytes),second=badFrame.lastIndexOf(0x2c);badFrame.writeUInt16LE(5,second+5);
  assert.equal(await rasterImage(new Blob([badFrame])),undefined);
  const frame=bytes.subarray(bytes.indexOf(0x2c),bytes.lastIndexOf(0x21));
  const many=Buffer.concat([bytes.subarray(0,bytes.indexOf(0x2c)),...Array(241).fill(frame),Buffer.from([0x3b])]);
  assert.equal(gifDimensions(many),undefined);
  assert.equal(calls,1);
 }finally{if(old)globalThis.createImageBitmap=old;else delete globalThis.createImageBitmap}
});
test('stored GIF message retains attachment metadata and avatars remain restricted',async()=>{
 const {cleanStoredMessage,validAvatar}=await load('../src/engine/local-data.ts');
 const msg={id:'a'.repeat(32),direction:'in',at:Date.now(),text:'GIF',image:{size:bytes.length,mime:'image/gif'}};
 assert.deepEqual(cleanStoredMessage(msg),msg);
 assert.equal(validAvatar('data:image/gif;base64,'+bytes.toString('base64')),false);
});
