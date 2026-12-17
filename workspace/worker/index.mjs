import {store, Problem, requireValue} from "./store.mjs";
import {RevisionConflict} from "../../lib/revision.mjs";
import {tools, callTool, browserCall} from "./operations.mjs";

const common={
  "Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff",
  "Referrer-Policy":"no-referrer",
  "Content-Security-Policy":"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const json=(body,status=200)=>Response.json(body,{status,headers:common});
function safe(error) {
  if(error instanceof RevisionConflict)return new Problem(409,error.message);
  return error instanceof Problem ? error : new Problem(500,"Operation unavailable. Check Site configuration.");
}
async function readBody(req,limit) {
  requireValue(req.headers.get("content-type")?.split(";")[0].trim()==="application/json","JSON required.",415);
  const reader=req.body?.getReader();
  requireValue(reader,"JSON required.");
  const decode=new TextDecoder();
  let total=0, text="";
  while(true) {
    const {value,done}=await reader.read();
    if(done)break;
    total+=value.length;
    if(total>limit){await reader.cancel();throw new Problem(413,"Request too large.");}
    text+=decode.decode(value,{stream:true});
  }
  let input;
  try{input=JSON.parse(text+decode.decode());}catch{throw new Problem(400,"Invalid JSON.");}
  requireValue(input && typeof input==="object" && !Array.isArray(input));
  return input;
}
async function rpc(db,origin,body){
  const {id,method,params}=body;
  const fail=(code,message)=>json({jsonrpc:"2.0",id:id??null,error:{code,message}});
  if(body.jsonrpc!=="2.0" || !["number","string"].includes(typeof id))return fail(-32600,"Invalid request");
  const ok=result=>json({jsonrpc:"2.0",id,result});
  if(method==="server/discover")return ok({supportedVersions:["2026-07-28"],capabilities:{tools:{}},
    serverInfo:{name:"engineering-diagrams",version:"0.1.0"}});
  if(method==="tools/list")return ok({tools});
  if(method!=="tools/call")return fail(-32601,"Method not found");
  if(typeof params?.name!=="string")return fail(-32602,"Tool name required");
  try{
    const value=await callTool(db,origin,params.name,params.arguments??{});
    return ok({content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value});
  } catch(e) {
    const error=safe(e);
    return ok({isError:true,content:[{type:"text",text:error.message}]});
  }
}

export default {
  async fetch(req,env){
    try {
      // Only Sites Dispatch may reach this Worker. Do not add a public Worker origin.
      const who=req.headers.get("oai-authenticated-user-id");
      requireValue(who && /^[^,\s]{1,256}$/.test(who),"Private Site sign-in required.",401);
      const db=store(env.DB,who);
      const {origin,pathname}=new URL(req.url);
      if(pathname==="/mcp" || pathname.startsWith("/api/")){
        requireValue(req.method==="POST","POST required.",405);
        const source=req.headers.get("origin");
        if(pathname==="/mcp"){
          requireValue(!source || source===origin,"Unexpected origin.",403);
          return await rpc(db,origin,await readBody(req,128000));
        }
        requireValue(source===origin && req.headers.get("x-diagram-client")==="editor","Open the Site to edit.",403);
        const action=pathname.slice(5);
        const result=await browserCall(db,origin,action,await readBody(req,action==="save_native"?1500000:128000));
        return json(result);
      }
      requireValue(req.method==="GET"||req.method==="HEAD","GET required.",405);
      requireValue(pathname==="/"||pathname==="/index.html"||pathname==="/third-party-notices.txt"||/^\/(assets|fonts)\//.test(pathname),"Not found.",404);
      const asset=await env.ASSETS.fetch(req);
      const response=new Response(asset.body,asset);
      for(const [k,v] of Object.entries(common))response.headers.set(k,v);
      if(pathname.startsWith("/assets/")||pathname.startsWith("/fonts/"))response.headers.set("Cache-Control","private, max-age=3600");
      return response;
    } catch(e){
      const error=safe(e);
      return json({error:error.message},error.status);
    }
  },
};
