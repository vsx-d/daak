// Inline images are raster only, and bounded BEFORE decoding to avoid bombs.
export const INLINE_MAX = 2_000_000;
const MAX_PIXELS=16_000_000;
// Parse every GIF frame before native decoding. Preserve the original animated
// bytes, but limit both the canvas and the total animation decoding work.
const GIF_MAX_FRAMES=240, GIF_MAX_PIXELS=4_000_000, GIF_MAX_ANIMATION_PIXELS=160_000_000;
export function gifDimensions(b:Uint8Array):[number,number]|undefined {
  if(b.length<14 || !["GIF87a","GIF89a"].includes(String.fromCharCode(...b.subarray(0,6))))return;
  const u16=(i:number)=>b[i]+b[i+1]*256;
  const width=u16(6),height=u16(8),pixels=width*height;
  if(!width||!height||pixels>GIF_MAX_PIXELS)return;
  let i=13,frames=0;
  const colors=(flags:number)=>flags&128?3*(2**((flags&7)+1)):0;
  i+=colors(b[10]);
  const subblocks=()=>{
    while(i<b.length){const n=b[i++];if(!n)return true;if(i+n>b.length)return false;i+=n;}
    return false;
  };
  while(i<b.length){
    const marker=b[i++];
    if(marker===0x3b)return frames>0&&i===b.length?[width,height]:undefined;
    if(marker===0x21){
      if(i>=b.length)return;
      const label=b[i++];
      if(label===0xf9){if(i+6>b.length||b[i]!==4||b[i+5]!==0)return;i+=6;}
      else if(!subblocks())return;
      continue;
    }
    if(marker!==0x2c||i+9>b.length)return;
    const left=u16(i),top=u16(i+2),w=u16(i+4),h=u16(i+6),flags=b[i+8];
    if(!w||!h||left+w>width||top+h>height||++frames>GIF_MAX_FRAMES||frames*pixels>GIF_MAX_ANIMATION_PIXELS)return;
    i+=9+colors(flags);
    if(i>=b.length||b[i]<2||b[i]>8)return;
    i++;
    if(i>=b.length||!b[i]||!subblocks())return;
  }
}
function dimensions(b:Uint8Array,mime:string):[number,number]|undefined {
  if(mime==="image/gif")return gifDimensions(b);
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
  if(mime==="image/png") {
    if(b.length<24||String.fromCharCode(...b.slice(12,16))!=="IHDR")return;
    return [v.getUint32(16),v.getUint32(20)];
  }
  if(mime==="image/jpeg"){
    let i=2;
    while(i+4<b.length){
      if(b[i++]!==255)return;
      while(b[i]===255)i++;
      const marker=b[i++];
      if(marker===217||marker===218)return;
      if(marker===216||marker===1||marker>=208&&marker<=215)continue;
      if(i+2>b.length)return;
      const n=v.getUint16(i);
      if(n<2||i+n>b.length)return;
      if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&n>=7)return [v.getUint16(i+5),v.getUint16(i+3)];
      i+=n;
    }
    return;
  }
  if(b.length<30)return;
  const kind=String.fromCharCode(...b.slice(12,16));
  if(kind==="VP8X")return [1+b[24]+(b[25]<<8)+(b[26]<<16),1+b[27]+(b[28]<<8)+(b[29]<<16)];
  if(kind==="VP8L"&&b[20]===47){const bits=v.getUint32(21,true);return [1+(bits&16383),1+((bits>>>14)&16383)];}
  if(kind==="VP8 "&&b[23]===157&&b[24]===1&&b[25]===42)return [v.getUint16(26,true)&16383,v.getUint16(28,true)&16383];
}
export async function rasterImage(blob: Blob): Promise<Blob | undefined> {
  if (!blob.size || blob.size >= INLINE_MAX) return;
  const b = new Uint8Array(await blob.arrayBuffer());
  const mime = ["GIF87a","GIF89a"].includes(String.fromCharCode(...b.subarray(0,6))) ? "image/gif" :
    b[0]===255 && b[1]===216 && b[2]===255 ? "image/jpeg" :
    b.slice(0,8).join(",")==="137,80,78,71,13,10,26,10" ? "image/png" :
    String.fromCharCode(...b.slice(0,4))==="RIFF" && String.fromCharCode(...b.slice(8,12))==="WEBP" ? "image/webp" : undefined;
  if (!mime) return;
  const d=dimensions(b,mime);
  if(!d||d[0]<1||d[1]<1||d[0]*d[1]>MAX_PIXELS)return;
  const image = new Blob([blob],{type:mime});
  try {
    const bitmap=await createImageBitmap(image);
    const ok=bitmap.width>0 && bitmap.height>0 && bitmap.width*bitmap.height<=MAX_PIXELS;
    bitmap.close();
    return ok ? image : undefined;
  } catch { return; }
}
