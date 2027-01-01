// Receiving uses OPFS (browser-private disk storage) when available.
// Only small transfers may fall back to JS memory. The caller owns cleanup.
(function(root){
"use strict";
const MEMORY_MAX=16_000_000, LAN_MAX=2_000_000_000;
const diskSupported=()=>typeof root.navigator?.storage?.getDirectory==="function"&&typeof root.FileSystemFileHandle?.prototype?.createWritable==="function";
const limit=lan=>diskSupported()?(lan?LAN_MAX:200_000_000):MEMORY_MAX;
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,"0")).join("");
async function open(size){
 if(!Number.isSafeInteger(size)||size<0)throw Error("Invalid file size.");
 if(diskSupported()){
  let dir,file,writer,key;
  try{
   const estimate=await root.navigator.storage.estimate?.();
   if(Number.isFinite(estimate?.quota)&&Number.isFinite(estimate?.usage)&&size>estimate.quota-estimate.usage)throw Error("Not enough available browser storage.");
   dir=await (await root.navigator.storage.getDirectory()).getDirectoryHandle("daak-file-inbox-v1",{create:true});
   key=randomId()+".part";
   file=await dir.getFileHandle(key,{create:true});writer=await file.createWritable();
   let closed=false,deleted=false;
   const remove=async()=>{if(deleted)return;deleted=true;try{await dir.removeEntry(key)}catch{/* cleanup best effort */}};
   return {
    storage:"disk",
    async write(bytes){if(closed||deleted)throw Error("File is closed");await writer.write(bytes)},
    async complete(){await writer.close();closed=true;const blob=await file.getFile();if(blob.size!==size){await remove();throw Error("File size mismatch.")}return {blob,cleanup:remove}},
    async abort(){if(!closed){closed=true;try{await writer.abort()}catch{/* already closed */}}await remove()}
   };
  }catch(e){try{await writer?.abort()}catch{}if(dir&&key)try{await dir.removeEntry(key)}catch{};if(size>MEMORY_MAX)throw Error(e?.message||"Disk storage unavailable.");}
 }
 if(size>MEMORY_MAX)throw Error("This browser cannot save large files to disk.");
 let chunks=[],closed=false;
 return {
  storage:"memory",
  async write(bytes){if(closed)throw Error("File is closed");chunks.push(bytes)},
  async complete(){closed=true;const blob=new Blob(chunks,{type:"application/octet-stream"});chunks=[];if(blob.size!==size)throw Error("File size mismatch.");return {blob,cleanup:()=>{}}},
  async abort(){closed=true;chunks=[]}
 };
}
root.GLFileSink={open,limit,diskSupported,MEMORY_MAX,LAN_MAX};
})(typeof window==="object"?window:globalThis);
