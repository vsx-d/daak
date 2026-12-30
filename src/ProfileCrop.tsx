import {useEffect,useRef,useState} from "react";
export default function ProfileCrop({file,onApply,onCancel}:{file:File;onApply:(image:string)=>void;onCancel:()=>void}){
  const [url,setUrl]=useState(""),[dimensions,setDimensions]=useState({w:1,h:1}),[zoom,setZoom]=useState(1),[x,setX]=useState(0),[y,setY]=useState(0),[error,setError]=useState(""),[ready,setReady]=useState(false);
  const img=useRef<HTMLImageElement>(null),drag=useRef<{x:number;y:number;left:number;top:number}|undefined>(undefined);
  useEffect(()=>{if(file.size>15*1024*1024 || !/^image\/(jpeg|png|webp|gif|avif)$/.test(file.type)){setError("Choose a supported image under 15 MB.");return;} const u=URL.createObjectURL(file);setUrl(u);return()=>URL.revokeObjectURL(u);},[file]);
  const ratio=dimensions.w/dimensions.h, w=Math.max(1,ratio)*zoom,h=Math.max(1,1/ratio)*zoom;
  const clamp=(n:number,max:number)=>Math.max(-max,Math.min(max,n));
  function apply(){
    if(!img.current?.naturalWidth)return;
    const c=document.createElement("canvas");c.width=c.height=160;const ctx=c.getContext("2d");if(!ctx)return;
    ctx.fillStyle="#e3e7fc";ctx.fillRect(0,0,160,160);
    ctx.drawImage(img.current,80-80*w+x*160,80-80*h+y*160,w*160,h*160);
    onApply(c.toDataURL("image/jpeg",.76));
  }
  return <section className="crop-editor">
    <div className="crop-window" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,left:x,top:y};}} onPointerMove={e=>{if(!drag.current)return; const d=drag.current,side=e.currentTarget.clientWidth;setX(clamp(d.left+(e.clientX-d.x)/side,(w-1)/2));setY(clamp(d.top+(e.clientY-d.y)/side,(h-1)/2));}} onPointerUp={()=>{drag.current=undefined;}} onPointerCancel={()=>{drag.current=undefined;}}>
      {url&&<img draggable={false} ref={img} src={url} alt="Crop preview" onLoad={e=>{setDimensions({w:e.currentTarget.naturalWidth,h:e.currentTarget.naturalHeight});setReady(true);}} onError={()=>setError("This image couldn't be opened.")} style={{width:w*100+"%",height:h*100+"%",left:(.5-w/2+x)*100+"%",top:(.5-h/2+y)*100+"%"}}/>}
    </div>
    <label className="field-label">Zoom<input type="range" min="1" max="3" step=".02" value={zoom} onChange={e=>{setZoom(+e.target.value);setX(0);setY(0);}}/></label>
    <label className="field-label">Horizontal position<input type="range" min={-(w-1)/2} max={(w-1)/2} step=".005" value={x} onChange={e=>setX(+e.target.value)}/></label>
    <label className="field-label">Vertical position<input type="range" min={-(h-1)/2} max={(h-1)/2} step=".005" value={y} onChange={e=>setY(+e.target.value)}/></label>
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="button-row"><button type="button" className="primary" disabled={!!error||!ready} onClick={apply}>Apply crop</button><button type="button" className="secondary" onClick={onCancel}>Cancel</button></div>
  </section>;
}
