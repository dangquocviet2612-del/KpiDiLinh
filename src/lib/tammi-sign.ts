import {createPrivateKey,createPublicKey,hkdfSync,sign} from "node:crypto";
function key() {
  const secret=process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if(!secret) throw new Error("Missing auth secret");
  const seed=Buffer.from(hkdfSync("sha256",secret,"Tammi bridge","Ed25519 v1",32));
  return createPrivateKey({format:"der",type:"pkcs8",key:Buffer.concat([Buffer.from("302e020100300506032b657004220420","hex"),seed])});
}
export function publicKey(){return createPublicKey(key()).export({type:"spki",format:"pem"});}
export function ticket(claims: Record<string,unknown>){
  const payload=Buffer.from(JSON.stringify({...claims,exp:Date.now()+5*60_000})).toString("base64url");
  return payload+"."+sign(null,Buffer.from(payload),key()).toString("base64url");
}
