import {auth} from "@/auth";
import {prisma} from "@/lib/prisma";
import {reportImage} from "@/lib/tammi-report";
import {randomUUID,createHash} from "node:crypto";
import {publicKey,ticket} from "@/lib/tammi-sign";
import {mkdir,readFile,writeFile,access} from "node:fs/promises";
import path from "node:path";
import {spawn} from "node:child_process";

export const runtime = "nodejs";
export async function GET(){return Response.json({key:publicKey()});}
const jobs = () => path.join(process.cwd(),".local","tammi-jobs");
type Item = {name:string; account?:string; phone:string; file:string; channel:"Tami"; message:string};
type Job = {owner:string; batch:Item[]; created:number};
const exists = (file:string) => access(file).then(()=>true,()=>false);
const jsonFile = async (p:string) => JSON.parse((await readFile(p,"utf8")).replace(/^\uFEFF/,""));
const fail = (error:string,status=400) => Response.json({error},{status});
const date = (s:unknown): s is string => typeof s==="string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
export async function POST(req:Request) {
  const host = req.headers.get("host") ?? "";
  const local=process.platform==="win32" && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  if (req.headers.get("origin") !== (local?"http://":"https://")+host || !req.headers.get("content-type")?.startsWith("application/json")) return fail("Yêu cầu không hợp lệ.",403);
  const session = await auth();
  if (!session?.user.name || !["ADMIN","MANAGER"].includes(session.user.role)) return fail("Không có quyền gửi.",403);
  const owner = session.user.name;
  try {
    const b = await req.json();
    const users = await prisma.user.findMany({where:{role:"CTV",...(session.user.role==="MANAGER"?{managerCode:owner}:{})},select:{username:true,managerCode:true}});
    const allowed = new Set(users.map(u=>u.username));
    if (!local && b.action==="image") {
      if (!allowed.has(b.account) || !["cuoc","cdt","kpi"].includes(b.kind) || !date(b.from) || !date(b.to) || b.to<b.from || (b.kind!=="cdt" && b.from!==b.to)) return fail("Kỳ báo cáo hoặc CTV không hợp lệ.",403);
      const png=await reportImage(b.kind,b.account,b.from,b.to);
      const name=b.account+" · "+({kpi:"KPI",cuoc:"Cước",cdt:"CDT"} as Record<string,string>)[b.kind];
      return Response.json({name,image:png?.toString("base64"),proof:png?ticket({action:"image",owner,account:b.account,name,hash:createHash("sha256").update(png).digest("hex")}):null});
    }
    if (!local && ["send","status","prepare"].includes(b.action)) {
      if(typeof b.id!=="string" || !/^[0-9a-f-]{36}$/i.test(b.id) || !Array.isArray(b.accounts) || b.accounts.some((a:string)=>!allowed.has(a))) return fail("Danh sách gửi không hợp lệ.",403);
      return Response.json({proof:ticket({action:b.action,id:b.id,owner,accounts:b.accounts})});
    }
    if (b.action === "list") {
      const where = {ctvUser:{in:[...allowed]}};
      const [kpi,cuoc,cdt] = await Promise.all([
        prisma.kpiDailyResult.aggregate({where,_max:{reportDate:true}}),
        prisma.cuocDailyResult.aggregate({where,_max:{reportDate:true}}),
        prisma.cdtTransaction.aggregate({where,_max:{transactionDate:true}}),
      ]);
      return Response.json({users:[...allowed].sort(),managers:Object.fromEntries(users.map(u=>[u.username,u.managerCode?.trim() || ""])),
        latest:{kpi:kpi._max.reportDate,cuoc:cuoc._max.reportDate,cdt:cdt._max.transactionDate}});
    }
    if (!local) return fail("Yêu cầu Tammi không hợp lệ.");
    if (b.action === "preview") {
      const all = b.kind === "all";
      if (!["cuoc","cdt","kpi","all"].includes(b.kind) || !date(b.from) || !date(b.to) || b.to<b.from || (!all && b.kind!=="cdt" && b.from!==b.to) || (all && (!date(b.kpiDate)||!date(b.cuocDate)))) return fail("Kỳ báo cáo không hợp lệ.");
      const periods = all ? [
        {kind:"kpi",from:b.kpiDate,to:b.kpiDate,label:"KPI"},
        {kind:"cuoc",from:b.cuocDate,to:b.cuocDate,label:"Cước"},
        {kind:"cdt",from:b.from,to:b.to,label:"CDT"},
      ] : [{kind:b.kind,from:b.from,to:b.to,label:""}];
      if (!Array.isArray(b.accounts) || !b.accounts.length || b.accounts.some((a:string)=>!allowed.has(a))) return fail("Kiểm tra danh sách CTV.",403);
      const contacts: {account?:string; code?:string; tamiPhone?:string}[] = await jsonFile(path.join(process.env.APPDATA!,"VietDQ","zalo_contacts.json"));
      const id = randomUUID(), folder = path.join(jobs(),id);
      await mkdir(folder,{recursive:true});
      const batch: Item[] = [], previews = [];
      const phoneOf = (c: typeof contacts[number]) => String(c.tamiPhone || "").replace(/[\s().-]/g,"").replace(/^\+84/,"0");
      for (const name of new Set<string>(b.accounts)) {
        const matches = contacts.filter(c=>[c.account,c.code].some(k=>k?.trim().toLowerCase()===name.toLowerCase()));
        const phone = matches.length===1 ? phoneOf(matches[0]) : "";
        for (const period of periods) {
        const itemName = all ? name+" · "+period.label : name;
        const image = await reportImage(period.kind,name,period.from,period.to);
        const reason = !image ? "Không có dữ liệu" : !/^0\d{9}$/.test(phone) ? "Thiếu số Tammi hoặc danh bạ không khớp" : contacts.filter(c=>phoneOf(c)===phone).length!==1 ? "Số Tammi bị trùng" : "";
        previews.push({name:itemName,reason,image:image?.toString("base64")});
        if (image && !reason) {
          const file = path.join(folder,batch.length+".png");
          await writeFile(file,image);
          batch.push({channel:"Tami",name:itemName,account:name,phone,file,message:""});
        }
        }
      }
      if (new Set(batch.map(i=>i.phone)).size !== new Set(batch.map(i=>i.account)).size) return fail("Nhiều CTV cùng số Tammi. Kiểm tra lại danh bạ.");
      await writeFile(path.join(folder,"job.json"),JSON.stringify({owner,batch,created:Date.now()} satisfies Job));
      return Response.json({id,previews});
    }
    if (typeof b.id!=="string" || !/^[0-9a-f-]{36}$/.test(b.id)) return fail("Mã lượt gửi không hợp lệ.");
    const folder=path.join(jobs(),b.id);
    const job:Job = await jsonFile(path.join(folder,"job.json"));
    if (job.owner!==owner || job.batch.some(i=>!allowed.has(i.account ?? i.name))) return fail("Không có quyền.",403);
    if (b.action==="status") {
      const done = await exists(path.join(folder,"finished"));
      const file=path.join(folder,"checkpoint.json");
      const checkpoint = await exists(file) ? await jsonFile(file) : null;
      return Response.json({done,items:job.batch.map(i=>({name:i.name,status:checkpoint?.items?.find((c:{name:string})=>c.name===i.name)?.status || (done?"NeedsReview":"Pending")}))});
    }
    if (b.action!=="send" || !job.batch.length || Date.now()-job.created>1800000) return fail("Hãy chuẩn bị lại báo cáo.");
    const file=path.join(folder,"batch.json");
    try { await writeFile(file,JSON.stringify(job.batch),{flag:"wx"}); } catch { return fail("Lượt gửi đã được xử lý.",409); }
    const child=spawn("powershell.exe",["-NoProfile","-ExecutionPolicy","RemoteSigned","-File",path.join(process.cwd(),"scripts","tammi-worker.ps1"),"-Folder",folder],{windowsHide:true,stdio:"ignore"});
    const finish=()=>{void writeFile(path.join(folder,"finished"),"1").catch(()=>{});};
    child.once("error",finish);
    child.once("exit",finish);
    child.unref();
    return Response.json({started:true});
  } catch { return fail("Không xử lý được báo cáo. Kiểm tra dữ liệu và danh bạ VietDQ trên máy Windows.",500); }
}
