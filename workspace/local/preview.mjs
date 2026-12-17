import {fixture,sandbox,tool} from "./host.mjs";
import {resolve} from "node:path";
import sample from "../../templates/team/host-device.json" with {type:"json"};

const mf=await sandbox(resolve(".local/demo-db"));
const page=await fixture(mf,"synthetic-preview");
const {items}=await tool(mf,"synthetic-preview","list_my_diagrams");
if(!items.length)await tool(mf,"synthetic-preview","generate_diagram",{spec:sample,profile:"TECHNICAL"});
console.log("Local synthetic preview",page.url);
async function stop(){page.close();await mf.dispose();}
process.once("SIGINT",stop);
process.once("SIGTERM",stop);
