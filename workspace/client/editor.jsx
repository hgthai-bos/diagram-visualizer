import React, {useEffect,useRef,useState} from "react";
import {layoutQuality} from "../../lib/layout-quality.mjs";
import {createRoot} from "react-dom/client";
import {Excalidraw, MainMenu} from "@excalidraw/excalidraw";
import {request, snapshot, download, materialize, changeStyle} from "./diagram.mjs";
import host from "../../templates/team/host-device.json";
import tiles from "../../templates/team/tile-shards.json";
import model from "../../templates/team/model-path.json";
import "./editor.css";

const samples=[host,tiles,model];
const shapes={
  layers:"M3 7l9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4",
  plus:"M5 12h14M12 5v14", history:"M3 5v5h5 M3 10a9 9 0 1 1 1 7 M12 7v6l3 2",
  lock:"M5 11h14v10H5z M8 11V7a4 4 0 1 1 8 0v4 M12 15v2",
  file:"M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6M9 16h4",
  frame:"M4 9V4h5M15 4h5v5M4 15v5h5M15 20h5v-5",
  chips:"M6 6h12v12H6z M9 9h6v6H9z M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3",
  grid:"M3 4h18v16H3z M9 4v16M15 4v16M3 12h18",
  nodes:"M3 4h6v6H3zM15 14h6v6h-6zM9 7h9v7M6 10v7h9",
  close:"M6 6l12 12M6 18L18 6",menu:"M4 5h16v14H4zM10 5v14",
};
function Icon({name}){return <svg width="19" height="19" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7"><path d={shapes[name]}/></svg>}
const stamp=es=>es.map(e=>e.id+"/"+e.versionNonce+"/"+!!e.isDeleted).join(",");
const fit=api=>api?.scrollToContent(undefined,{fitToViewport:true,viewportZoomFactor:.78,maxZoom:1.15});
const time=value=>new Date(value).toLocaleString(undefined,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});

function Dialog({title,close,children}){
  const ref=useRef();
  useEffect(()=>{ref.current.showModal()},[]);
  return <dialog ref={ref} onCancel={close} className="popup">
    <div className="row"><h2>{title}</h2><button aria-label="Close" onClick={close}><Icon name="close"/></button></div>
    {children}
  </dialog>;
}

function Evidence(){
  const [mode,setMode]=useState("source"),[result,setResult]=useState(null),[error,setError]=useState("");
  async function submit(event){
    event.preventDefault();
    const data=new FormData(event.target),files=data.getAll("files");setError("");
    try{
      if(files.length>8 || files.reduce((n,f)=>n+f.size,0)>32000)throw Error("Use up to 8 files and 32 KB.");
      if(new Set(files.map(f=>f.name)).size!==files.length)throw Error("Filenames must be unique.");
      const payload=mode==="trace"?JSON.parse(await files[0].text()):{
        revision:data.get("revision"),files:Object.fromEntries(await Promise.all(files.map(async f=>[f.name,await f.text()])))};
      setResult(await request("authorize",{title:data.get("title"),mode,payload,confirmed:data.has("confirmed")}));
    }catch(e){setError(e.message)}
  }
  if(result)return <><p>Use this ID with <b>{mode.toUpperCase()}</b> in ChatGPT within 15 minutes. Only your account can use it.</p><code>{result.evidenceId}</code>
    <button onClick={()=>navigator.clipboard.writeText(result.evidenceId)}>Copy evidence ID</button></>;
  return <form onSubmit={submit}>
    <div className="switch">{["source","trace"].map(m=><button type="button" key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m.toUpperCase()}</button>)}</div>
    <label>Diagram title<input name="title" maxLength={150} required/></label>
    {mode==="source"&&<label>Source revision<input name="revision" required/></label>}
    <label>{mode==="source"?"C/C++ or plain text excerpts":"JSON with runId, unit and events"}<input key={mode} required type="file" name="files" multiple={mode==="source"} accept={mode==="trace"?".json":".c,.cc,.cpp,.cxx,.h,.hpp,.md,.txt"}/></label>
    <p>Selected contents go to this private Site. The derived graph, filenames and evidence references can appear in your diagram and chat. Remove secrets first.</p>
    <label className="check"><input type="checkbox" name="confirmed" required/>I authorize these files for this analysis.</label>
    {error&&<p role="alert">{error}</p>}<button className="primary">Authorize evidence</button>
  </form>;
}

function Editor(){
  const [items,setItems]=useState([]),[row,setRow]=useState(null),[api,setApi]=useState(null);
  const [busy,setBusy]=useState(true),[message,setMessage]=useState(""),[error,setError]=useState("");
  const [modal,setModal]=useState(""),[profile,setProfile]=useState("SKETCH"),[dirty,setDirty]=useState(false);
  const [historyRows,setHistory]=useState([]),[collapsed,collapse]=useState(window.innerWidth<850);
  const [exporting,showExport]=useState(false),[more,setMore]=useState(false);
  const last=useRef(null),fitted=useRef(false),inFlight=useRef(false);
  const [audit,setAudit]=useState(null);
  const doc=row?.document;
  const pinned=!!row?.pinned;
  const editorKey=row?.key;
  const close=()=>{setModal("");setError("")};
  const canLeave=()=>!dirty||window.confirm("Discard your unsaved canvas changes?");
  const run=async fn=>{
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError("");setMessage("");
    try{await fn()}catch(e){setError(e.message)}finally{setBusy(false);inFlight.current=false}
  };
  async function recent(offset=0){
    const res=await request("list_my_diagrams",{offset});
    setItems(prev=>[...(offset?prev:[]),...res.items]);setMore(res.items.length===25);
    return res.items;
  }
  function locationFor(id,revision){
    const url=new URL("/",location.origin);url.searchParams.set("diagram",id);
    if(revision)url.searchParams.set("revision",revision);
    window.history.replaceState(null,"",url);
  }
  async function open(id,revision,format){
    const next=await request("get_diagram",{diagramId:id,revision});
    const data=next.document;
    const scene=await materialize(data);
    const pending=!data.scene||data.profile!==data.nativeProfile||data.changes.length>0;
    last.current=null;fitted.current=false;setApi(null);setProfile(data.profile);
    setRow({...next,key:crypto.randomUUID(),scene,pinned:!!revision});
    setDirty(pending&&!revision);locationFor(id,revision);
    if(window.innerWidth<850)collapse(true);
    setModal("");showExport(false);
    if(format){
      await download(scene,data.spec.id,format);
      setMessage("Download requested. Use Export to download again.");
    }else if(pending&&!revision)setMessage("Save revision to keep the editable canvas.");
  }
  function select(id,rev){if(canLeave())run(()=>open(id,rev))}
  async function generate(spec,mode="standard"){
    const data=await request("generate_diagram",{spec,profile,mode});
    await recent();await open(data.diagramId);
  }
  function example(s){if(canLeave())run(()=>generate(s))}
  useEffect(()=>{
    run(async()=>{
      const q=new URLSearchParams(location.search),list=await recent();
      const id=q.get("diagram")||list[0]?.diagramId;
      if(id)await open(id,q.get("revision")||undefined,q.get("export"));
    });
  },[]);
  useEffect(()=>{
    const warn=e=>{if(dirty){e.preventDefault();e.returnValue=true}};
    window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  function changed(elements){
    if(!api)return;
    if(!fitted.current){if(!elements.length)return;fitted.current=true;fit(api)}
    const current=stamp(elements);
    if(last.current===null)last.current=current;
    else if(!pinned&&last.current!==current){setDirty(true);setMessage("")}
  }
  function save(){run(async()=>{
    const scene=snapshot(api),atSave=stamp(scene.elements);
    const reply=await request("save_native",{diagramId:row.diagramId,revision:row.revision,scene,profile});
    last.current=atSave;
    setDirty(stamp(api.getSceneElementsIncludingDeleted())!==atSave);
    setRow(prev=>({...prev,version:reply.version,revision:reply.revision,saved:reply.saved}));
    setMessage("Saved revision "+reply.version);
    await recent();
  })}
  function restyle(value){
    if(value===profile)return;
    if(!api){setProfile(value);return}
    run(async()=>{
      const scene=snapshot(api),before=stamp(scene.elements);
      const edited=await changeStyle(scene,doc.spec,value);
      if(before!==stamp(api.getSceneElementsIncludingDeleted()))throw Error("Canvas changed. Try the profile again.");
      last.current=null;fitted.current=false;setApi(null);
      setRow(prev=>({...prev,scene:edited,key:crypto.randomUUID()}));
      setProfile(value);setDirty(true);
    })
  }
  async function versions(before){
    const {items}=await request("history",{diagramId:row.diagramId,before});
    setHistory(prev=>before?[...prev,...items]:items);setModal("history");
  }
  async function restore(){
    const result=await request("save_revision",{diagramId:row.diagramId,revision:historyRows[0].revision,restoreRevision:row.revision});
    await recent();await open(result.diagramId);setMessage("Restored as a new revision.");
  }
  function create(e){
    e.preventDefault();const data=new FormData(e.target);
    if(canLeave())run(()=>generate({id:"data-flow",title:data.get("title"),version:2,flow:data.get("flow")},data.get("mode")));
  }
  const formatButtons=["svg","png","excalidraw"];
  const notice=error?<div role="alert">{error}</div>:null;
  const modes=<div className="switch">{["SKETCH","TECHNICAL"].map(p=><button key={p} aria-pressed={profile===p}
    disabled={busy||pinned||!!row&&!api} onClick={()=>restyle(p)}>{p==="SKETCH"?"Sketch":"Technical"}</button>)}</div>;
  return <main className={"studio"+(collapsed?" narrow":"")}>
    {!collapsed&&<aside className="rail">
      <div className="brand"><i><Icon name="layers"/></i>Diagram Toolkit</div>
      <button className="create" disabled={busy} onClick={()=>{setError("");setModal("create")}}><Icon name="plus"/>New diagram</button>
      <h3>My diagrams</h3>
      <div className="recents">
        {!items.length&&<p>Saved diagrams will appear here.</p>}
        {items.map(i=><button key={i.diagramId} aria-current={row?.diagramId===i.diagramId} title={i.title} onClick={()=>select(i.diagramId)}><Icon name="file"/><span>{i.title}<small>Rev {i.version} · {time(i.saved)}</small></span></button>)}
        {more&&<button onClick={()=>run(()=>recent(items.length))}>Show more</button>}
      </div>
      <h3>Start from a template</h3>
      {samples.map((s,i)=><button key={s.id} className="sample" onClick={()=>example(s)}><Icon name={["chips","grid","nodes"][i]}/>{["Host and accelerator","Tensor tiles","Model path"][i]}</button>)}
      <div className="foot"><button onClick={()=>{setError("");setModal("evidence")}}><Icon name="lock"/>Authorize evidence</button>
      <small>{location.hostname==="127.0.0.1"?"Local demo · Synthetic data":"Private · Only your diagrams"}</small>
      <a className="licenses" href="/third-party-notices.txt" target="_blank" rel="noopener noreferrer">Third-party notices</a></div>
    </aside>}
    <section className="stage">
      <header className="topbar">
        <button aria-label="Toggle diagram list" onClick={()=>collapse(!collapsed)}><Icon name="menu"/></button>
        <div className="name"><strong title={row?.title}>{row?.title||"My diagrams"}</strong>
          <small>{row?"Revision "+row.version+(pinned?" · Read only":dirty?" · Unsaved":" · Saved"):"Engineering Diagram Toolkit"}</small></div>
        {modes}
        {row&&<>
          <button aria-label="Revision history" title="Revision history" disabled={busy} onClick={()=>run(()=>versions())}><Icon name="history"/></button>
          <div className="export">
            <button aria-expanded={exporting} disabled={!api||busy} onClick={()=>showExport(!exporting)}>Export</button>
            {exporting&&<div className="menu">{formatButtons.map(f=><button key={f} onClick={()=>{showExport(false);run(async()=>{await download(snapshot(api),doc.spec.id,f);setMessage("Downloaded "+f.toUpperCase())})}}>{f==="excalidraw"?"Excalidraw":f.toUpperCase()}</button>)}</div>}
          </div>
          {pinned?<button className="primary" onClick={()=>select(row.diagramId)}>Open latest</button>:
          <button className="primary" disabled={busy||!api} onClick={save}>Save revision</button>}
        </>}
      </header>
      {!modal&&notice}
      <div className="board">
        {row?<Excalidraw key={editorKey} excalidrawAPI={setApi} theme="light" viewModeEnabled={pinned||undefined}
          initialData={{...row.scene,scrollToContent:true}} onChange={changed}
          onLinkOpen={(_,event)=>event.preventDefault()}
          UIOptions={{canvasActions:{loadScene:false,export:false,saveAsImage:false,toggleTheme:false},tools:{image:false}}}>
          <MainMenu><MainMenu.DefaultItems.SearchMenu/><MainMenu.DefaultItems.ClearCanvas/></MainMenu>
        </Excalidraw>:<div className="empty"><div className="brand"><i><Icon name="layers"/></i>Engineering Diagram Toolkit</div>
          <h1>{busy?"Opening editor…":"Create your first diagram"}</h1>
          <p>Start with a synthetic example or describe a data flow in English or Vietnamese.</p>
          <div className="examples">{samples.map((s,i)=><button key={s.id} onClick={()=>example(s)}><Icon name={["chips","grid","nodes"][i]}/>{s.title}</button>)}</div>
          <button className="primary" onClick={()=>setModal("create")}><Icon name="plus"/>New diagram</button>
        </div>}
      </div>
      <footer className="statusbar"><span role="status">{busy?"Working…":message||"Drag to edit · Hold Space to pan"}</span>
        {api&&<div><button onClick={()=>{setAudit(layoutQuality(doc.spec,snapshot(api)));setModal("audit")}}>Review layout</button>
        <button onClick={()=>fit(api)}><Icon name="frame"/>Fit canvas</button></div>}</footer>
    </section>
    {modal==="audit"&&<Dialog title="Layout review" close={close}>
      <p>Current canvas · {audit.hard} geometry errors · {audit.conflicts} routing conflicts</p>
      <p>{audit.metrics.bends} bends · {audit.metrics.crossings} crossings · {audit.metrics.sharedPixels} px of shared paths</p>
      {audit.findings.length?<ul>{audit.findings.map((f,i)=><li key={i}>{f}</li>)}</ul>:<p>No layout issues detected.</p>}
      <small>Review leaves your elements and revision history unchanged.</small>
    </Dialog>}
    {modal==="history"&&<Dialog title="Revision history" close={close}>
      {notice}<p>Opening an older version keeps the latest one intact.</p>
      {pinned&&historyRows[0]?.revision!==row.revision&&<button className="primary" disabled={busy} onClick={()=>run(restore)}>Restore as new revision</button>}
      {historyRows.map((v,i)=><button className="version" key={v.revision} onClick={()=>select(v.diagramId,i===0?undefined:v.revision)}>
        Revision {v.version}{!i?" · Latest":""}<small>{time(v.saved)}</small></button>)}
      {historyRows.at(-1)?.version>0&&<button onClick={()=>run(()=>versions(historyRows.at(-1).version))}>Older revisions</button>}
    </Dialog>}
    {modal==="create"&&<Dialog title="New data flow" close={close}>
      <form onSubmit={create}><label>Diagram title<input required name="title" maxLength={150} defaultValue="Memory transfer"/></label>
        <label>Layout search<select name="mode" defaultValue="standard"><option value="fast">FAST · quick preview</option>
          <option value="standard">STANDARD · full checks</option><option value="deep">DEEP · compare more layouts</option></select></label>
        <label>Flow<textarea name="flow" required defaultValue="From DRAM through DMA to L1 SRAM" maxLength={500}/></label>
        <p>Use a chain of registered roles, for example “Từ DRAM qua DMA đến L1”. Ask the ChatGPT plugin for more complex layouts.</p>
        {notice}<button className="primary" disabled={busy}>Create diagram</button>
      </form></Dialog>}
    {modal==="evidence"&&<Dialog title="Authorize evidence" close={close}><Evidence/></Dialog>}
  </main>
}
createRoot(document.getElementById("root")).render(<Editor/>);
