"use client";
import {useState,useEffect} from "react";
import {FileChartColumn, Image as ImageIcon, Search, UserRound} from "lucide-react";
import styles from "./reports.module.css";
type Preview={name:string;reason:string;image?:string};
async function call<T>(body:Record<string,unknown>):Promise<T> {
  const r=await fetch("/api/tammi",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data=await r.json();
  if (!r.ok) throw new Error(data.error || "Không kết nối được bộ gửi.");
  return data;
}
const onProduction=()=>window.location.hostname==="kpidi-linh.vercel.app";
async function bridge<T>(body:Record<string,unknown>):Promise<T>{
  const r=await fetch("http://127.0.0.1:43861/tammi",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)}).catch(()=>{throw new Error("Chưa kết nối được bộ gửi Windows. Kiểm tra máy đang chạy bộ gửi và cho phép trình duyệt kết nối mạng cục bộ.");});
  const result=await r.json();
  if(!r.ok)throw new Error(result.error || "Bộ gửi Windows gặp lỗi.");
  return result;
}
async function dispatch<T>(action:string,id:string,accounts:string[],channel?:string):Promise<T>{
  if(!onProduction())return call<T>({action,id});
  const {proof}=await call<{proof:string}>({action,id,accounts,channel});
  return bridge<T>({action,id,proof});
}
const statuses:Record<string,string>={Submitted:"Đã thao tác gửi",Pending:"Chờ gửi",Attempting:"Đang gửi",FailedBeforeSend:"Lỗi trước khi gửi",NeedsReview:"Cần kiểm tra trên Tammi"};
export default function Reports(){
  const [users,setUsers]=useState<string[]>([]),[selected,select]=useState<string[]>([]);
  const [channel,setChannel]=useState("TamiUser");
  const [kind,setKind]=useState("kpi");
  const [bundleDates,setBundleDates]=useState<{kpi?:string;cuoc?:string}>({});
  const range=kind==="cdt" || kind==="all";
  const [latest,setLatest]=useState<Record<string,string|null>>({});
  const [fromOverride,setFrom]=useState<string|null>(null),[endOverride,setEnd]=useState<string|null>(null);
  const from=fromOverride ?? latest[kind] ?? "", end=endOverride ?? latest[kind] ?? "";
  const [rows,setRows]=useState<Preview[]>([]),[active,setActive]=useState(""),[id,setId]=useState("");
  const [sending,setSending]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [results,setResults]=useState<Record<string,string>>({});
  const [managers,setManagers]=useState<Record<string,string>>({});
  const [manager,setManager]=useState<string|null>(null);
  useEffect(()=>{call<{users:string[];managers:Record<string,string>;latest:Record<string,string|null>}>({action:"list"}).then(d=>{setUsers(d.users);setManagers(d.managers);setLatest(d.latest);}).catch(e=>setError(e.message));},[]);
  useEffect(()=>{
    if (!sending) return;
    let stopped=false;
    let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{
      try{
        const d=await dispatch<{done:boolean;items:{name:string;status:string}[]}>("status",sending,selected);
        if(stopped)return;
        setResults(Object.fromEntries(d.items.map(i=>[i.name,statuses[i.status]??i.status])));
        setError("");
        if(d.done){setSending("");return;}
      }catch{if(!stopped)setError("Đang chờ kết nối lại để đọc kết quả gửi.");}
      if(!stopped)timer=setTimeout(poll,2000);
    };
    void poll();
    return ()=>{stopped=true;clearTimeout(timer);};
  },[sending,selected]);
  function clear(){setRows([]);setId("");setResults({});setError("");}
  function changeReport(nextKind:string){
    clear();
    setKind(nextKind);
    setBundleDates({});
    const today=nextKind==="cdt" || nextKind==="all" ? new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Ho_Chi_Minh"}) : null;
    setFrom(today ? today.slice(0,8)+"01" : null);
    setEnd(today);
  }
  async function preview(){
    clear();setBusy(true);
    try{
      if(onProduction()){
        const batchId=crypto.randomUUID();
        const prepared=await dispatch<{channel?:string}>("prepare",batchId,selected,channel);
        if(prepared.channel!==channel) throw new Error("Hãy cập nhật bộ gửi Tammi trên Windows để chọn cách gửi.");
        const periods=kind==="all"?[
          {kind:"kpi",from:bundleDates.kpi??latest.kpi,to:bundleDates.kpi??latest.kpi},
          {kind:"cuoc",from:bundleDates.cuoc??latest.cuoc,to:bundleDates.cuoc??latest.cuoc},
          {kind:"cdt",from,to:end}
        ]:[{kind,from,to:range?end:from}];
        const list:Preview[]=[];
        for(const account of selected)for(const period of periods){
          const item=await call<{name:string;image?:string;proof?:string}>({action:"image",account,...period});
          const {reason}=item.image ? await bridge<{reason:string}>({action:"image",id:batchId,image:item.image,proof:item.proof}) : {reason:"Không có dữ liệu"};
          list.push({name:item.name,image:item.image,reason});
        }
        setRows(list);setId(batchId);setActive(list.find(i=>i.image)?.name??"");
        return;
      }
      const d=await call<{id:string;previews:Preview[]}>({action:"preview",channel,accounts:selected,kind,from,to:range?end:from,kpiDate:bundleDates.kpi??latest.kpi,cuocDate:bundleDates.cuoc??latest.cuoc});
      setRows(d.previews);setId(d.id);setActive(d.previews.find(i=>i.image)?.name??"");
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function send(){
    setBusy(true);
    try{await dispatch("send",id,selected);setSending(id);setId("");}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  const image=rows.find(r=>r.name===active)?.image;
  const ready=rows.filter(r=>!r.reason).length;
  const [search,setSearch]=useState("");
  const groups=[...new Set(Object.values(managers))].sort();
  const visible=users.filter(u=>(manager===null || managers[u]===manager) && u.toLowerCase().includes(search.trim().toLowerCase()));
  return <main className={styles.page}><h1><FileChartColumn aria-hidden="true" size={28}/>Gửi báo cáo Tammi</h1>
    <fieldset disabled={busy||!!sending} className={styles.panel}>
      <legend className={styles.srOnly}>Thiết lập báo cáo</legend><div className={styles.controls}>
      <label>Loại báo cáo<select value={kind} onChange={e=>changeReport(e.target.value)}>
        <option value="kpi">KPI cá nhân</option><option value="cuoc">Cước còn thiếu</option><option value="cdt">CDT đã thu</option><option value="all">Cả 3 báo cáo</option></select></label>
      <label>Cách gửi<select value={channel} onChange={e=>{clear();setChannel(e.target.value);}}>
        <option value="TamiUser">Theo username</option><option value="Tami">Theo số điện thoại</option>
      </select></label>
      {kind==="all"&&(["kpi","cuoc"] as const).map(k=><label key={k}>{k==="kpi"?"Ngày KPI":"Ngày Cước"}<input type="date" value={bundleDates[k]??latest[k]??""} onChange={e=>{clear();setBundleDates({...bundleDates,[k]:e.target.value});}}/></label>)}
      <label>{kind==="all"?"CDT từ ngày":range?"Từ ngày":"Ngày báo cáo"}<input type="date" value={from} onChange={e=>{clear();setFrom(e.target.value);}}/></label>
      {range&&<label>Đến ngày<input type="date" min={from} value={end} onChange={e=>{clear();setEnd(e.target.value);}}/></label>}</div>
      <div className={styles.toolbar}><h2>Người nhận</h2><div className={styles.search}><Search size={18} aria-hidden="true"/><input type="search" aria-label="Tìm mã CTV" placeholder="Tìm mã CTV…" value={search} onChange={e=>setSearch(e.target.value)}/></div></div>
      <div className={styles.controls}><label>Nhân viên quản lý<select value={JSON.stringify(manager)} onChange={e=>{setManager(JSON.parse(e.target.value));setSearch("");}}>
        <option value="null">Tất cả nhân viên quản lý</option>
        {groups.map(code=><option key={code} value={JSON.stringify(code)}>{code || "Chưa phân quản lý"} ({users.filter(u=>managers[u]===code).length} CTV)</option>)}
      </select></label></div>
      <label className={styles.all}><input type="checkbox" disabled={!visible.length} checked={!!visible.length&&visible.every(u=>selected.includes(u))} onChange={e=>{clear();select(e.target.checked?[...new Set([...selected,...visible])]:selected.filter(u=>!visible.includes(u)));}}/> {search.trim()?"Chọn tất cả kết quả":manager!==null?"Chọn cả nhóm":"Chọn tất cả"} ({visible.length})</label>
      <div className={styles.people}>{visible.map(u=><label key={u}><input type="checkbox" checked={selected.includes(u)} onChange={e=>{clear();select(e.target.checked?[...selected,u]:selected.filter(n=>n!==u));}}/> <span>{u}</span><UserRound className={styles.personIcon} size={15} aria-hidden="true"/></label>)}{search&&!visible.length&&<p>Không tìm thấy CTV.</p>}</div>
      <div className={styles.footer}><span aria-live="polite">Đã chọn <strong>{selected.length}</strong> / {users.length} CTV</span><button className="ui-action-btn ui-action-btn--primary" disabled={!selected.length||!from||(range&&end<from)||(kind==="all"&&(!(bundleDates.kpi??latest.kpi)||!(bundleDates.cuoc??latest.cuoc)))} onClick={preview}>Xem trước ảnh <ImageIcon size={18} aria-hidden="true"/></button></div>
    </fieldset>
    {error&&<p role="alert">{error}</p>}
    {rows.length>0&&<section className={styles.panel}><h2>Danh sách gửi</h2>
      {rows.map(r=><div key={r.name}><button disabled={!r.image} onClick={()=>setActive(r.name)}>{r.name}</button> {r.reason||results[r.name]||"Sẵn sàng"}</div>)}
      {image&&<img className={styles.preview} src={"data:image/png;base64,"+image} alt={"Ảnh báo cáo của "+active}/>}
      <button disabled={busy||!id||!ready} onClick={send}>Gửi qua Tammi theo {channel==="Tami"?"SĐT":"username"} ({ready} ảnh)</button>
    </section>}</main>;
}
