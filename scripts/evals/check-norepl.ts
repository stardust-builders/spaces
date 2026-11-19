import { freshDb, newSpace } from "./lib/server.js";
import { getContext, remember } from "../../src/context.js";
const cases: [string,string][] = [
 ["Michael's monthly Meitav savings standing order is 15,000 NIS from account 711.","Michael's monthly Meitav savings standing order was cut to 100 NIS from account 711 because Noam is on maternity leave."],
 ["Decision: the Spaces MCP server will be deployed on Render.","Changed my mind: the Spaces MCP server will be deployed on Vercel, not Render."],
 ["Michael prefers Obsidian PARA for organizing notes.","Michael no longer uses PARA; he finds project/area splits too opinionated."],
];
let ok=0;
for (const [a,b] of cases) {
  const db = await freshDb(); const p = await newSpace(db,{seed:true,client:"x"});
  await db.transaction((tx)=>remember(tx,p,{note:a}));
  const r:any = await db.transaction((tx)=>remember(tx,p,{note:b}));
  const ctx = await getContext(db,p,b);
  const lines=ctx.split("\n").filter(l=>l.startsWith("- ")&&/Render|Vercel|PARA|Meitav/.test(l));
  const lb=lines.find(l=>l.includes(b.slice(5,40))), la=lines.find(l=>l.includes(a.slice(5,40))&&l!==lb);
  const pass=!!lb && (!la || /older|superseded/.test(la) || lines.indexOf(lb)<lines.indexOf(la));
  if(pass) ok++;
  console.log(pass?"PASS":"FAIL", (r.topic||"")+" superseded="+JSON.stringify(r.superseded||null).slice(0,80)); console.log(lines.join("\n"));
}
console.log(ok+"/"+cases.length);
