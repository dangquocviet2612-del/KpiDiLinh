import { renderTammiPng } from "./tammi-raster";

const number = new Intl.NumberFormat("vi-VN", {maximumFractionDigits: 2});
const date = (iso: string) => iso.split("-").reverse().join("/");
const xml = (value: string) => value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");

type Counts = Record<"FTTH" | "THS" | "CAMERA", number>;
export function amountImage(kind: "cuoc" | "cdt", account: string, from: string, to: string, amount: number, secondary: number, counts?:Counts) {
  const cuoc = kind === "cuoc";

  const period = from === to ? date(from) : date(from) + " – " + date(to);
  const money = number.format(amount) + " đồng";

  if (!cuoc) {
    const groups = [
      {key:"FTTH", start:"#087f80", end:"#102f50", tint:"#86e1eb", icon:'<path d="M2 10q12-11 24 0M6 15q8-7 16 0M10 20q4-4 8 0"/><circle cx="14" cy="25" r="1"/>'},
      {key:"THS", start:"#39818e", end:"#192e48", tint:"#b1eff3", icon:'<rect x="2" y="4" width="25" height="18" rx="3"/><path d="M9 26h11"/>'},
      {key:"CAMERA", start:"#697785", end:"#303e51", tint:"#e0e6ea", icon:'<path d="M2 9h6l3-4h7l3 4h5v15H2z"/><circle cx="14" cy="16" r="5"/>'},
    ] as const;
    const cards = groups.map(({key,tint,icon},i)=>{
      const x=32+i*250;
      return `<g transform="translate(${x} 460)">
        <rect x="1" y="1" width="234" height="110" rx="18" fill="url(#${key})" stroke="${tint}" stroke-opacity=".48" stroke-width="2"/>
        <text x="18" y="40" fill="${tint}" font-size="23" font-weight="700">${key}</text>
        <g transform="translate(183 18)" stroke="${tint}" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round">${icon}</g>
        <text x="18" y="91" fill="white" font-size="44" font-weight="700">${number.format(counts?.[key] ?? 0)}</text></g>`;
    }).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="598" font-family="Arial">
      <defs><linearGradient id="head" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#087b78"/><stop offset="1" stop-color="#10243e"/></linearGradient>
      ${groups.map(g=>`<linearGradient id="${g.key}" x2="100%" y2="80%"><stop stop-color="${g.start}"/><stop offset="1" stop-color="${g.end}"/></linearGradient>`).join("")}
      <clipPath id="outer"><rect width="800" height="598" rx="20"/></clipPath>
      <clipPath id="summary"><rect y="152" width="800" height="248" rx="20"/></clipPath></defs>
      <g clip-path="url(#outer)"><rect width="800" height="598" fill="#0d1d31"/><rect width="800" height="200" fill="url(#head)"/>
      <text x="31" y="69" fill="white" font-size="46" font-weight="700">CDT ĐÃ THU</text>
      <g transform="translate(330 36)" stroke="#c2e1e4" stroke-width="3" fill="none"><rect y="6" width="34" height="25" rx="4"/><path d="M3 6l23-6 2 6m6 7h-9a5 5 0 0 0 0 10h9"/></g>
      <text x="32" y="120" fill="#c7e3e6" font-size="${Math.min(26,650/Math.max(account.length,1))}">${xml(account)}</text>
      <rect x="495" y="91" width="273" height="38" rx="10" fill="#ffffff" fill-opacity=".13" stroke="#91aab8"/>
      <text x="631" y="117" text-anchor="middle" fill="white" font-size="21">${xml(period)}</text>
      <g clip-path="url(#summary)"><rect y="152" width="800" height="248" fill="white"/>
      <text x="32" y="210" fill="#182c37" font-size="26">Tổng tiền đã thu</text>
      <text x="30" y="289" fill="#087563" font-size="${Math.min(70,1080/money.length)}" font-weight="700">${money}</text>
      <rect y="325" width="800" height="75" fill="#edf2f5"/><text x="32" y="373" font-size="25" fill="#162b39">Số giao dịch</text>
      <text x="768" y="374" text-anchor="end" fill="#142c39" font-size="34" font-weight="700">${number.format(secondary)}</text></g>
      <text x="32" y="442" font-size="24" fill="#b8cbd8">Cơ cấu thuê bao</text>${cards}</g></svg>`;
    return renderTammiPng(svg);
  }
  const waves = Array.from({length:9}, (_,i) =>
    `<path d="M${335+i*18} 395 C${560+i*7} 284 600 ${270-i*13} 815 ${184+i*9}"/>`
  ).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="382" font-family="Arial">
    <defs>
      <linearGradient id="header"><stop stop-color="#103d69"/><stop offset="1" stop-color="#198690"/></linearGradient>
      <linearGradient id="paper" x2="90%" y2="100%"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#eef2f5"/></linearGradient>
      <linearGradient id="balance"><stop stop-color="#980d34"/><stop offset="1" stop-color="#c74743"/></linearGradient>
      <clipPath id="card"><rect width="800" height="382" rx="14"/></clipPath>
    </defs>
    <g clip-path="url(#card)">
      <rect width="800" height="382" fill="url(#paper)"/>
      <g fill="none" stroke="#c4d2dd" stroke-opacity=".42">${waves}</g>
      <rect width="800" height="143" fill="url(#header)"/><rect width="8" height="143" fill="#ed853d"/>
      <text x="32" y="60" fill="white" font-size="40">Cước còn thiếu</text>
      <g transform="translate(334 29)" stroke="#d3ebef" stroke-width="2.5" fill="none" stroke-linejoin="round">
        <path d="M0 0h22v28l-4-3-4 3-4-3-5 3-5-3zM5 7h12M5 13h9"/>
        <circle cx="23" cy="23" r="7" fill="#235f78"/><path d="M23 19v5m0 2v1"/>
      </g>
      <text x="32" y="111" fill="#c7e1e8" font-size="${Math.min(25,700/Math.max(1,account.length))}">${xml(account)}</text>
      <g transform="translate(620 90)" stroke="#c7e1e8" stroke-width="2.2" fill="none"><rect y="3" width="20" height="18" rx="3"/><path d="M0 9h20M5 0v6m10-6v6"/></g>
      <text x="776" y="111" text-anchor="end" fill="#d4edf0" font-size="24">${date(from)}</text>
      <text x="32" y="199" fill="#43515a" font-size="24">Số tiền còn thiếu</text>
      <text x="30" y="278" fill="${amount>0?'url(#balance)':'#126957'}" font-size="${Math.min(68,1100/money.length)}" font-weight="700">${money}</text>
      <path d="M32 313h744" stroke="#c4cdd4"/>
      <circle cx="46" cy="351" r="12" fill="#17637a"/><path d="m40 351 4 4 8-9" stroke="#fff" fill="none" stroke-width="2.5"/>
      <text x="68" y="360" fill="#203e4d" font-size="26">Đã thu</text>
      <text x="776" y="360" text-anchor="end" fill="#203e4d" font-size="27">${number.format(secondary)} đồng</text>
    </g></svg>`;
  return renderTammiPng(svg);
}
