import {tammiRecipient} from "./tammi-recipient.mjs";
import http from "node:http";
import {createHash,verify} from "node:crypto";
import {mkdir,readFile,writeFile,mkdtemp} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";

const origin="https://kpidi-linh.vercel.app";
const jobs=new Map();
let cachedKey, keyTime=0;
async function claims(token,action){
  if(typeof token!=="string" || token.length>32768) throw Error("Phiếu gửi không hợp lệ.");
  const [payload,sig,...extra]=token.split(".");
  if(!cachedKey || Date.now()-keyTime>300000){
    const response=await fetch(origin+"/api/tammi",{signal:AbortSignal.timeout(10000),redirect:"error"});
    if(!response.ok) throw Error("Không xác thực được web Production.");
    cachedKey=(await response.json()).key;keyTime=Date.now();
  }
  if(extra.length || !sig || !verify(null,Buffer.from(payload),cachedKey,Buffer.from(sig,"base64url"))) throw Error("Chữ ký không hợp lệ.");
  const c=JSON.parse(Buffer.from(payload,"base64url").toString());
  if(c.exp<Date.now() || c.action!==action) throw Error("Phiếu gửi hết hạn.");
  return c;
}
const readJson=async f=>JSON.parse((await readFile(f,"utf8")).replace(/^\uFEFF/,""));
async function handle(b){
  if(b.action==="health")return {ready:true,channel:"TamiUser"};
  const c=await claims(b.proof,b.action);
  if(b.action==="prepare"){
    const channel=c.channel ?? "TamiUser";
    if(!["Tami","TamiUser"].includes(channel))throw Error("Cách gửi không hợp lệ.");
    if(jobs.has(c.id))throw Error("Lượt gửi đã tồn tại.");
    const helper=await readFile(path.join(process.env.APPDATA,"VietDQ","zalo_helper.ps1"),"utf8").catch(()=>"");
    if(!helper.includes("function Resolve-TamiUserPhone"))throw Error("Hãy cập nhật VietDQ hỗ trợ gửi Tammi theo User.");
    const contacts=await readJson(path.join(process.env.APPDATA,"VietDQ","zalo_contacts.json")).catch(()=>{throw Error("Chưa có danh bạ VietDQ trên máy này.");});
    const folder=await mkdtemp(path.join(os.tmpdir(),"Tammi-"));
    jobs.set(c.id,{channel,owner:c.owner,accounts:new Set(c.accounts),expires:Date.now()+1800000,folder,contacts,batch:[],started:false,done:false});
    return {ready:true,channel};
  }
  const job=jobs.get(b.id);
  if(!job || job.owner!==c.owner || job.expires<Date.now())throw Error("Lượt gửi đã hết hạn. Hãy xem trước lại.");
  if(b.action==="image"){
    if(job.started || !job.accounts.has(c.account))throw Error("CTV không thuộc lượt gửi.");
    const png=Buffer.from(b.image,"base64");
    if(createHash("sha256").update(png).digest("hex")!==c.hash)throw Error("Ảnh không khớp.");
    const {reason,phone,code}=tammiRecipient(job.contacts,c.account,job.batch,job.channel);
    if(reason)return {reason};
    if(job.batch.some(x=>x.name===c.name))throw Error("Ảnh đã chuẩn bị.");
    const file=path.join(job.folder,job.batch.length+".png");
    await writeFile(file,png,{flag:"wx"});
    job.batch.push({channel:job.channel,code,account:c.account,name:c.name,phone,file,message:""});
    return {reason:""};
  }
  if(c.id!==b.id || job.batch.some(x=>!c.accounts.includes(x.account)))throw Error("Không có quyền.");
  if(b.action==="send"){
    if(job.started || !job.batch.length)throw Error("Lượt gửi đã xử lý hoặc chưa có ảnh.");
    job.started=true;
    job.expires=Date.now()+86400000;
    try {
      await writeFile(path.join(job.folder,"batch.json"),JSON.stringify(job.batch),{flag:"wx"});
      const child=spawn("powershell.exe",["-NoProfile","-ExecutionPolicy","RemoteSigned","-File",fileURLToPath(new URL("./tammi-worker.ps1",import.meta.url)),"-Folder",job.folder],{windowsHide:true,stdio:"ignore"});
      child.once("exit",()=>{job.done=true;});child.once("error",()=>{job.done=true;});
    } catch(e){job.done=true;throw e;}
    return {started:true};
  }
  if(b.action==="status"){
    const checkpoint=await readJson(path.join(job.folder,"checkpoint.json")).catch(()=>null);
    return {done:job.done,items:job.batch.map(i=>({name:i.name,status:checkpoint?.items?.find(x=>x.name===i.name)?.status || (job.done?"NeedsReview":"Pending")}))};
  }
  throw Error("Yêu cầu không hợp lệ.");
}
setInterval(()=>{for(const [id,j] of jobs)if(j.expires<Date.now())jobs.delete(id);},60000).unref();
http.createServer(async(req,res)=>{
  if(req.headers.host!=="127.0.0.1:43861" || req.headers.origin!==origin){res.writeHead(403).end();return;}
  res.setHeader("Access-Control-Allow-Origin",origin);
  res.setHeader("Access-Control-Allow-Private-Network","true");
  res.setHeader("Cache-Control","no-store");
  if(req.method==="OPTIONS"){res.writeHead(204,{"Access-Control-Allow-Methods":"POST","Access-Control-Allow-Headers":"Content-Type"}).end();return;}
  if(req.method!=="POST" || req.url!=="/tammi" || req.headers["content-type"]!=="application/json"){res.writeHead(400).end();return;}
  try{
    const chunks=[];let size=0;
    for await(const part of req){size+=part.length;if(size>6000000)throw Error("Ảnh quá lớn.");chunks.push(part);}
    const result=await handle(JSON.parse(Buffer.concat(chunks).toString()));
    res.setHeader("Content-Type","application/json");res.end(JSON.stringify(result));
  }catch(e){res.writeHead(400,{"Content-Type":"application/json"}).end(JSON.stringify({error:e.message}));}
}).listen(43861,"127.0.0.1");
