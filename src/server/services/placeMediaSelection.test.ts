import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import { applyPlaceMediaSelection, parsePlaceMediaSelection, resolvePlaceMediaBaseline } from "./placeMediaSelection";

const img = (id: string, url: string, sortOrder: number, kind: "LOGO" | "GALLERY" = "GALLERY") =>
  ({ id, url, sortOrder, kind, width: 100, height: 100, blurhash: null });
const live = [img("live-a", "/a", 0), img("live-b", "/b", 1), img("live-logo", "/logo", 0, "LOGO")];
const revision = live.map(row => ({ ...row, id: row.id.replace("live-", "rev-") }));
const base = ["live-a", "live-b", "live-logo"];
assert.equal(resolvePlaceMediaBaseline({ baseIds: base, ids: base }, revision, live).get("live-a")?.id, "rev-a");
assert.throws(() => resolvePlaceMediaBaseline({ baseIds: base, ids: base }, [revision[0]], live), /изменены/);
assert.throws(() => parsePlaceMediaSelection({ baseIds: [], ids: ["a","a"] }), /Некорректный/);

const newGallery = { ...img("tmp-new", "/new", 0), kind: "PLACE_GALLERY", ownerUserId: "owner", wizardSessionId: "session", status: "TEMP" };
const newLogo = { ...img("tmp-logo", "/new-logo", 0), kind: "PLACE_LOGO", ownerUserId: "owner", wizardSessionId: "session", status: "TEMP" };
const foreign = { ...newGallery, id: "foreign", url: "/foreign", ownerUserId: "other" };
const wrongSession = { ...newGallery, id: "wrong-session", wizardSessionId: "another" };
const forged = { ...newGallery, id: "forged", url: "/foreign" };
function mock(target: "revision" | "live") {
  let rows = (target === "revision" ? revision : live).map(row => ({ ...row }));
  let nextId = 0;
  let liveWrites = 0;
  const tempRows = [newGallery, newLogo, foreign, wrongSession, forged].map(row => ({ ...row }));
  const assets = [
    { id: "asset-a", publicUrl: "/a", uploadedById: "legacy" },
    { id: "asset-b", publicUrl: "/b", uploadedById: "legacy" },
    { id: "asset-logo", publicUrl: "/logo", uploadedById: "legacy" },
    { id: "asset-new", publicUrl: "/new", uploadedById: "owner" },
    { id: "asset-new-logo", publicUrl: "/new-logo", uploadedById: "owner" },
    { id: "asset-foreign", publicUrl: "/foreign", uploadedById: "other" },
  ];
  const usages: Array<Record<string, string>> = [];
  const delegate = (isLive: boolean) => ({
    findMany: async () => isLive && target === "revision" ? live : rows,
    deleteMany: async ({ where }: any) => { if (isLive) liveWrites++; rows = rows.filter(row => where.id.notIn.includes(row.id)); },
    update: async ({ where, data }: any) => { if (isLive) liveWrites++; const row = rows.find(row => row.id === where.id)!; Object.assign(row, data); return row; },
    create: async ({ data }: any) => { if (isLive) liveWrites++; const row = { ...data, id: "created-" + (++nextId) }; rows.push(row); return row; },
  });
  const tx = {
    placeImage: delegate(true), placeRevisionImage: delegate(false),
    tempMedia: {
      findMany: async ({ where }: any) => tempRows.filter(row => where.id.in.includes(row.id) && row.ownerUserId === where.ownerUserId && row.wizardSessionId === where.wizardSessionId && row.status === where.status),
      updateMany: async ({ where, data }: any) => {
        const row = tempRows.find(row => row.id === where.id && row.ownerUserId === where.ownerUserId && row.wizardSessionId === where.wizardSessionId && row.status === where.status);
        if (!row) return { count: 0 }; Object.assign(row, data); return { count: 1 };
      },
    },
    mediaAsset: { findMany: async ({ where }: any) => assets.filter(asset => where.publicUrl.in.includes(asset.publicUrl) && (!where.uploadedById || asset.uploadedById === where.uploadedById)) },
    mediaUsage: {
      deleteMany: async ({ where }: any) => { for (let i=usages.length-1;i>=0;i--) if (usages[i].entityId===where.entityId && !where.mediaId.notIn.includes(usages[i].mediaId)) usages.splice(i,1); },
      findMany: async () => usages,
      createMany: async ({ data }: any) => { usages.push(...data); },
      findFirst: async () => null,
      create: async ({ data }: any) => { usages.push(data); },
    },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, rows: () => rows, tempRows, usages, liveWrites: () => liveWrites };
}
async function run() {
  const m = mock("revision");
  const target = { placeId: "place", revisionId: "rev" };
  const logo = await applyPlaceMediaSelection(m.tx, target, { baseIds: base, ids: ["live-b", "tmp-new", "live-a", "live-logo"] }, "owner", "session");
  assert.equal(logo, "rev-logo");
  assert.deepEqual(m.rows().filter(row => row.kind === "GALLERY").sort((a,b)=>a.sortOrder-b.sortOrder).map(row=>row.url), ["/b","/new","/a"]);
  assert.equal(m.liveWrites(), 0, "business revision must not mutate published media");
  assert.equal(m.tempRows.find(row=>row.id==="tmp-new")?.status,"ATTACHED");
  assert.equal(m.tempRows.find(row=>row.id==="tmp-logo")?.status,"TEMP","unused temp must not be attached");
  assert.ok(m.usages.some(u=>u.mediaId==="asset-new" && u.entityType==="OTHER"));
  const baseline = m.rows().sort((a,b)=>a.kind.localeCompare(b.kind)||a.sortOrder-b.sortOrder||a.id.localeCompare(b.id)).map(row=>row.id);
  const galleryB = m.rows().find(row=>row.url==="/b")!.id;
  const newLogoId = await applyPlaceMediaSelection(m.tx,target,{baseIds:baseline,ids:[galleryB,"tmp-logo"]},"owner","session");
  assert.ok(newLogoId);
  assert.deepEqual(m.rows().map(row=>row.url).sort(),["/b","/new-logo"]);
  assert.equal(m.liveWrites(),0);
  assert.ok(!m.usages.some(u=>u.mediaId==="asset-new"));
  for (const id of ["foreign","wrong-session","forged","arbitrary"]) {
    const bad=mock("revision");
    await assert.rejects(applyPlaceMediaSelection(bad.tx,target,{baseIds:base,ids:[...base,id]},"owner","session"));
    assert.deepEqual(bad.rows(),revision,"invalid selection must fail before writes");
  }
  const empty=mock("revision");
  assert.equal(await applyPlaceMediaSelection(empty.tx,target,{baseIds:base,ids:[]},"owner","session"),null);
  assert.deepEqual(empty.rows(),[]);
  assert.equal(empty.liveWrites(),0);
  const admin=mock("live");
  await applyPlaceMediaSelection(admin.tx,{placeId:"place"},{baseIds:base,ids:["live-b","tmp-new","live-logo"]},"owner","session");
  assert.ok(admin.liveWrites()>0);
  assert.deepEqual(admin.rows().map(row=>row.url).sort(),["/b","/logo","/new"]);
  assert.ok(admin.usages.some(u=>u.mediaId==="asset-new" && u.entityType==="PLACE"));
  console.log("Place media selection: revision snapshot, preservation, order, removal, logo replacement, session/asset ACL, private pins, direct admin — OK");
}
run().catch(error=>{console.error(error);process.exitCode=1;});
