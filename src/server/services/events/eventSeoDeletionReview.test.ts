import assert from "node:assert/strict";
import { test } from "node:test";
import { generateKeyPairSync } from "node:crypto";
import { collectExactEventSearchConsole, eventAddressHash, exactEventUrls } from "./eventSeoDeletionReview";

test("exact GSC pages are queried individually; failures do not produce deletion proof", async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original});
  const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
  const env={GOOGLE_SEARCH_CONSOLE_ENABLED:"true",GOOGLE_SEARCH_CONSOLE_SITE_URL:"sc-domain:example.com",
    GOOGLE_SEARCH_CONSOLE_CLIENT_EMAIL:"reader@example.iam.gserviceaccount.com",GOOGLE_SEARCH_CONSOLE_PRIVATE_KEY:privateKey.export({type:"pkcs8",format:"pem"}).toString()};
  const base="https://example.com";
  const paths=["/minsk/events/a","/minsk/events/old","/minsk/events/a"];
  const requested:string[]=[];
  globalThis.fetch=async (url,init)=>{
    if(String(url).includes("oauth2"))return Response.json({access_token:"test-only"});
    const body=JSON.parse(String(init?.body));
    assert.equal(body.dataState,"final");
    assert.equal(body.type,"web");
    assert.deepEqual(body.dimensions,["page"]);
    assert.equal(body.rowLimit,1);
    const filter=body.dimensionFilterGroups[0].filters[0];
    assert.equal(filter.dimension,"page");
    assert.equal(filter.operator,"equals");
    requested.push(filter.expression);
    return Response.json(filter.expression.endsWith("/a")?{rows:[{keys:[filter.expression],clicks:2,impressions:15}]}:{});
  };
  const now=new Date("2026-12-08T19:00:00Z");
  const proof=await collectExactEventSearchConsole(paths,now,{base,env});
  assert.equal(proof.endDate,"2026-12-05");
  assert.equal(proof.startDate,"2025-12-06");
  assert.deepEqual(requested,exactEventUrls(paths,base));
  assert.equal(proof.clicks,2); assert.equal(proof.impressions,15);
  assert.equal(proof.addressHash,eventAddressHash(paths.reverse()));
  await assert.rejects(collectExactEventSearchConsole(paths,now,{base:"https://another.example",env}),/покрытие/);
  globalThis.fetch=async (url)=>String(url).includes("oauth2")?Response.json({access_token:"test-only"}):new Response("",{status:403});
  await assert.rejects(collectExactEventSearchConsole(paths,now,{base,env}),/HTTP 403/);
  globalThis.fetch=async (url)=>String(url).includes("oauth2")?Response.json({access_token:"test-only"}):Response.json({rows:[null]});
  await assert.rejects(collectExactEventSearchConsole(paths,now,{base,env}),/Некорректные данные/);
  await assert.rejects(collectExactEventSearchConsole(paths,now,{base,env:{}}),/не настроена/);
});
