const clean = value => String(value ?? "").trim().toLowerCase();
const phoneOf = person => clean(person.tamiPhone).replace(/[\s().-]/g,"").replace(/^\+84/,"0");

// Same key convention as VietDQ Get-TamiUserKey.
export function userKey(code) {
  const raw = clean(code);
  if (!/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(raw)) return "";
  const parts = raw.split("_");
  const key = parts[0] === "cnkd" ? parts.at(-1) : parts[0];
  return key !== "cnkd" && /^[a-z][a-z0-9]{1,63}$/.test(key) ? key : "";
}

export function tammiRecipient(contacts, account, batch, channel = "TamiUser") {
  const matches = contacts.filter(c => [c.code,c.account].some(v => clean(v) === clean(account)));
  if (matches.length !== 1) return {reason:"Danh bạ không khớp hoặc trùng mã CTV"};
  const person = matches[0];
  const code = String(person.code ?? "").trim();
  const key = userKey(code);
  const phone = phoneOf(person);
  if (person.employment && clean(person.employment) !== "active") return {reason:"CTV không còn hoạt động"};
  if (channel === "Tami" && !phone) return {reason:"Thiếu số điện thoại Tammi"};
  if (channel === "TamiUser" && (!key || key !== userKey(account))) return {reason:"User Tammi không khớp mã CTV"};
  if (channel === "TamiUser" && (contacts.filter(c => clean(c.employment) !== "inactive" && userKey(c.code) === key).length !== 1 ||
      batch.some(i => userKey(i.code) === key && i.account !== account))) return {reason:"Trùng User Tammi"};
  if (clean(person.tamiPhone) && !/^0\d{9}$/.test(phone)) return {reason:"Số Tammi không hợp lệ"};
  if (phone && (contacts.filter(c => phoneOf(c) === phone).length !== 1 ||
      batch.some(i => i.phone === phone && i.account !== account))) return {reason:"Số Tammi bị trùng"};
  return {reason:"", code, phone};
}
