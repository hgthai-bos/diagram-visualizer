import {layoutQuality} from "../../lib/layout-quality.mjs";
import {z} from "zod";
import style, {library, edges, layouts, profiles, tokens} from "../../lib/standard.mjs";
import {requireValue, Problem} from "./store.mjs";
import {inputs, newDocument, parsed, nativeSave, history, authorize, checkedScene} from "./inputs.mjs";

const descriptions = {
  generate_diagram: "Create an editable engineering diagram. Return the authenticated editorUrl immediately. Default standard. Use fast for quick or simple diagrams and deep for complex or publication-quality layouts. For source or trace use an evidenceId explicitly authorized in the Site, omit spec.",
  get_diagram: "Read one owned graph and up to 50 current native element summaries. Pending changes apply when opened. Keep its revision for writes. Pass mode review for read-only geometry checks on saved native elements.",
  update_diagram: "Queue targeted native edits or a profile change against the latest revision. Open editorUrl to apply them with browser font metrics.",
  save_revision: "Checkpoint the latest saved state or copy a prior restoreRevision into a new head. Browser-only unsaved changes require Save revision in the editor.",
  export_diagram: "Get an authenticated export link pinned to a saved revision. The browser renders and downloads the file when the owner opens the link.",
  list_my_diagrams: "List up to 25 diagrams owned by the caller, newest first.",
  get_visual_standard: "Return the private editorUrl for evidence consent, visual tokens, component roles, edges, layouts and profiles.",
};
const readers = new Set(["get_diagram","export_diagram","list_my_diagrams","get_visual_standard"]);
export const tools = Object.entries(inputs).map(([name,schema])=>{
  const { $schema, ...inputSchema }=z.toJSONSchema(schema,{io:"input"});
  return {name,description:descriptions[name],inputSchema,
    annotations:{readOnlyHint:readers.has(name),destructiveHint:false,openWorldHint:false}};
});
function metadata(row, origin, format, pinned=false) {
  const {document, ...info}=row;
  const link=new URL("/",origin);
  link.searchParams.set("diagram",row.diagramId);
  if (format || pinned) link.searchParams.set("revision",row.revision);
  if (format) link.searchParams.set("export",format);
  return {...info,profile:document.profile,mode:document.mode,
    state:!document.scene?"compile_on_open":document.changes.length || document.profile!==document.nativeProfile?"apply_on_open":"native",
    ...(format?{downloadUrl:link.href,format,delivery:"Open in the signed-in browser to download."}:{editorUrl:link.href})};
}
export async function callTool(db, origin, name, args, browser=false) {
  requireValue(Object.hasOwn(inputs,name),"Unknown tool.",404);
  const a=parsed(inputs[name],args);
  const {diagramId,revision}=a;
  switch(name) {
    case "generate_diagram":
      return metadata(await db.create(await newDocument(db,a)),origin);
    case "get_diagram": {
      const row=await db.read(diagramId,revision);
      if(browser) return row;
      const {spec,scene,changes}=row.document;
      const elements=scene?.elements.filter(e=>!e.isDeleted) || [];
      const excerpt=elements.slice(a.offset,a.offset+50).map(({id,type,text,x,y,locked})=>
        ({id,type,text:text?.slice(0,220),x,y,locked}));
      const review=a.mode==="review"?{review:scene?
        {scope:"Last saved native elements",pending:!!changes.length||row.document.profile!==row.document.nativeProfile,
          ...layoutQuality(spec,scene)}:
        {scope:"Specification only",message:"Open and save a native revision to review geometry."}}:{};
      return {...metadata(row,origin,null,!!revision),...review,spec,changes,elements:excerpt,
        elementCount:elements.length,history:await db.history(diagramId)};
    }
    case "list_my_diagrams": return {items:await db.list(a.offset)};
    case "update_diagram": {
      const updated=await db.change(diagramId,revision,doc=>{
        const edits=a.changes || [];
        requireValue(edits.length || a.profile,"Supply changes or profile.");
        requireValue(!doc.changes.length,"Open the pending revision and save it before another patch.",409);
        for (const edit of edits) {
          const target=doc.scene?.elements.find(e=>e.id===edit.id && !e.isDeleted);
          requireValue(target && (!target.locked || Object.keys(edit.set).every(k=>k==="locked")) &&
            (edit.set.text===undefined || target.type==="text"),"Open the scene first and check editable element IDs.");
        }
        requireValue(new Set(edits.map(e=>e.id)).size===edits.length,"Duplicate edit target.");
        return {...doc,changes:edits,profile:a.profile||doc.profile};
      });
      return metadata(updated,origin);
    }
    case "save_revision": {
      const saved=await db.change(diagramId,revision,async doc=>a.restoreRevision?
        (await db.read(diagramId,a.restoreRevision)).document:doc);
      return metadata(saved,origin);
    }
    case "export_diagram":return metadata(await db.read(diagramId,revision),origin,a.format);
    case "get_visual_standard":return {editorUrl:new URL("/",origin).href,tokens,components:library,edges,layouts,profiles,export:style.export};
    default:throw new Problem(404,"Unknown tool.");
  }
}

export async function browserCall(db,origin,action,data) {
  if(action==="authorize")return authorize(db,data);
  if(action==="history"){
    const a=parsed(history,data);
    return {items:await db.history(a.diagramId,a.before)};
  }
  if(action==="save_native"){
    const a=parsed(nativeSave,data);
    const row=await db.change(a.diagramId,a.revision,doc=>({...doc,scene:checkedScene(a.scene),
      profile:a.profile,nativeProfile:a.profile,changes:[]}));
    return metadata(row,origin);
  }
  return callTool(db,origin,action,data,true);
}
