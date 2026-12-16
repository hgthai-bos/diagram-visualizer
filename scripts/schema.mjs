import { z } from "zod";
import { semanticSpec } from "../lib/spec.mjs";

// The programmatic schema stays authoritative. Some relational checks require parseSpec().
console.log(JSON.stringify(z.toJSONSchema(semanticSpec, {target:"draft-2020-12"}),null,2));
