import test from "node:test";
import assert from "node:assert/strict";
import {tammiRecipient, userKey} from "../scripts/tammi-recipient.mjs";

const person = {code:"CTV01_LDG_CNKD",account:"CNKD_LDG_CTV01"};
test("VietDQ user aliases and optional phone",()=>{
  assert.equal(userKey(person.account),"ctv01");
  assert.equal(userKey(person.code),"ctv01");
  assert.deepEqual(tammiRecipient([person],person.account,[]),{reason:"",code:person.code,phone:""});
  const saved = {...person,tamiPhone:"+84 912345678"};
  assert.equal(tammiRecipient([saved],person.code,[]).phone,"0912345678");
});
test("reject ambiguous, inactive, invalid and conflicting recipients",()=>{
  for (const directory of [
    [], [person,{code:"CTV01_ABC_CNKD"}], [{...person,employment:"inactive"}],
    [{...person,tamiPhone:"invalid"}], [{...person,code:"OTHER_LDG_CNKD"}],
    [{...person,tamiPhone:"0912345678"},{code:"OTHER",tamiPhone:"+84912345678"}]
  ]) assert.ok(tammiRecipient(directory,person.account,[]).reason);
  assert.ok(tammiRecipient([person],person.account,[{code:person.code,account:person.code}]).reason);
});

test("ignore only former staff for username collisions, keep phone checks", () => {
  const current = {...person, tamiPhone:"0912345678"};
  const former = {code:"CNKD_CSHGD_LDG_CTV01", employment:"inactive"};
  const directory = [current, former];
  assert.equal(tammiRecipient(directory,current.code,[]).reason,"");
  assert.ok(tammiRecipient(directory,former.code,[]).reason);
  assert.ok(tammiRecipient([current,{...former,employment:"active"}],current.code,[]).reason);
  assert.ok(tammiRecipient([current,{...former,tamiPhone:current.tamiPhone}],current.code,[]).reason);
});

test("phone mode requires a unique phone and permits matching usernames", () => {
  const current = {...person,tamiPhone:"0912345678"};
  const other = {code:"CTV01_ABC_CNKD",tamiPhone:"0987654321"};
  const check = contacts => tammiRecipient(contacts,current.code,[],"Tami").reason;
  assert.equal(check([current,other]),"");
  assert.ok(check([person]));
  assert.ok(check([{...current,employment:"inactive"}]));
  assert.ok(check([current,{...other,tamiPhone:current.tamiPhone}]));
  assert.ok(tammiRecipient([current],current.code,[{phone:current.tamiPhone,account:current.account}],"Tami").reason);
});
