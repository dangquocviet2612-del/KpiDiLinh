import sharp from "sharp";

type Score = { displayName: string; completionPercent: number; achievedScore: number; maxScore: number };
const number = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const rect = (x:number,y:number,w:number,h:number,fill:string,r=0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" rx="${r}"/>`;
const text = (x:number,y:number,s:string,size:number,color:string,bold=false,anchor="start") =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${bold?700:400}" text-anchor="${anchor}">${xml(s)}</text>`;
const barWidth = (pct:number,max:number) => Math.max(0,Math.min(100,pct))*max/100;
const palettes = [
  {title:"Đạt / Vượt",ink:"#18704e",fill:"#e9f7ef",bar:"#56b67d"},
  {title:"Đang chạy",ink:"#925700",fill:"#fff5dc",bar:"#efbd46"},
  {title:"Chưa đạt tiến độ",ink:"#bd304e",fill:"#fff0f3",bar:"#de667c"}
];
function group(pct:number) { return pct>=100 ? 0 : pct>0 ? 1 : 2; }

export async function kpiImage(account:string,date:string,earned:number,base:number,rows:Score[]) {
  const pct = base>0 ? earned/base*100 : 0;
  const counts=[0,0,0];
  let y=412;
  const table = rows.map(row=>{
    const index=group(row.completionPercent);
    counts[index]++;
    const p=palettes[index];
    const lines=[""];
    for(const word of row.displayName.split(/\s+/)){
      const i=lines.length-1;
      if(lines[i] && lines[i].length+word.length>31) lines.push(word);
      else lines[i]=[lines[i],word].filter(Boolean).join(" ");
    }
    const h=52+lines.length*27, mid=y+h/2;
    const parts=lines.map((s,i)=>text(40,y+32+i*27,s,21,"#21364b")).join("")+
      rect(40,y+h-17,370,6,"#ecf1f5",3)+rect(40,y+h-17,barWidth(row.completionPercent,370),6,p.bar,3)+
      rect(427,mid-18,112,34,p.fill,17)+text(483,mid+6,number.format(row.completionPercent)+"%",20,p.ink,true,"middle")+
      text(635,mid+6,number.format(row.achievedScore),23,"#182d42",true,"end")+
      text(754,mid+6,number.format(row.maxScore),23,"#526b7d",false,"end")+rect(40,y+h-1,714,1,"#e6edf1");
    y+=h;
    return parts;
  }).join("");
  const stats=palettes.map((p,i)=>{
    const x=144+i*256;
    return text(x,285,p.title,20,"#506475",false,"middle")+text(x,322,counts[i]+" chỉ tiêu",23,p.ink,true,"middle");
  }).join("");
  const height=y+28;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${height}" font-family="Arial">
    <defs><linearGradient id="head"><stop stop-color="#203d40"/><stop offset="1" stop-color="#355d57"/></linearGradient>
    <clipPath id="card"><rect x="16" y="14" width="768" height="${height-28}" rx="30"/></clipPath></defs>
    ${rect(0,0,800,height,"#eef3f6")}<g clip-path="url(#card)">
    ${rect(16,14,768,height-28,"white")}${rect(16,14,768,230,"url(#head)")}
    ${text(46,76,"KPI cá nhân",39,"white",true)}${rect(46,97,310,39,"#40605e",20)}
    ${text(61,123,account,Math.min(20,450/Math.max(1,account.length)),"#e4faf3",true)}
    ${text(48,177,date.split("-").reverse().join("/"),21,"#c8e6df")}
    ${text(751,61,"TỔNG ĐIỂM",18,"#a7ead9",true,"end")}${text(752,123,number.format(earned),56,"white",true,"end")}
    ${text(751,161,"/ "+number.format(base)+" điểm chuẩn"+(base>0?" ("+number.format(pct)+"%)":""),21,"#e1f4ec",false,"end")}
    ${rect(46,203,706,9,"#244744",5)}${rect(46,203,barWidth(pct,706),9,"#a0e7ce",5)}
    ${rect(16,244,768,103,"#f6f9fa")}${stats}${rect(272,257,1,75,"#dce6e8")}${rect(528,257,1,75,"#dce6e8")}
    ${text(40,389,"CHỈ TIÊU ("+rows.length+")",17,"#526b7d",true)}${text(483,389,"HOÀN THÀNH",16,"#526b7d",true,"middle")}${text(635,389,"ĐIỂM ĐẠT",16,"#526b7d",true,"end")}${text(754,389,"ĐIỂM TỐI ĐA",16,"#526b7d",true,"end")}
    ${rect(40,409,714,1,"#dce6eb")}${table}</g></svg>`;
  return sharp(Buffer.from(svg),{density:144}).png().toBuffer();
}
