import type { Prisma } from "@prisma/client";
import { MAX_IMAGE_FILES } from "@/lib/uploads/uploadConfig";

type ImageRow = { id: string; kind: "LOGO" | "GALLERY"; url: string; width: number | null; height: number | null; blurhash: string | null; sortOrder: number };
type Selection = { baseIds: string[]; ids: string[] };
export class PlaceMediaSelectionError extends Error {}

export function parsePlaceMediaSelection(value: unknown): Selection {
  if (!value || typeof value !== "object") throw new PlaceMediaSelectionError("Некорректный список изображений");
  const { baseIds, ids } = value as Selection;
  const valid = (list: unknown): list is string[] => Array.isArray(list) && list.length <= 1000 &&
    list.every(id => typeof id === "string" && id.length > 0 && id.length <= 200) && new Set(list).size === list.length;
  if (!valid(baseIds) || !valid(ids)) throw new PlaceMediaSelectionError("Некорректный список изображений");
  return { baseIds, ids };
}

const ordered = (rows: ImageRow[]) => [...rows].sort((a,b) => a.kind.localeCompare(b.kind) || a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
const key = (row: ImageRow) => JSON.stringify([row.kind,row.url,row.sortOrder,row.width,row.height,row.blurhash]);
const matches = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);

/** A new revision has new row ids; accept live ids only for an identical snapshot.
 *  Existing revisions always use their own ids. Never resolve client URLs. */
export function resolvePlaceMediaBaseline(selection: Selection, current: ImageRow[], live?: ImageRow[]) {
  const rows = ordered(current);
  const ownIds = rows.map(row => row.id);
  if (matches(selection.baseIds, ownIds)) return new Map(rows.map(row => [row.id, row]));
  if (live) {
    const source = ordered(live);
    if (matches(selection.baseIds, source.map(row => row.id)) &&
        matches(source.map(key), rows.map(key)) && new Set(rows.map(key)).size === rows.length) {
      return new Map(source.map((row, i) => [row.id, rows[i]]));
    }
  }
  throw new PlaceMediaSelectionError("Фотографии уже изменены. Обновите страницу и повторите.");
}

/** All media changes are part of the caller's serializable transaction.
 *  Only selected, owner/session-scoped temporary rows can be attached. */
export async function applyPlaceMediaSelection(
  tx: Prisma.TransactionClient,
  target: { placeId: string; revisionId?: string },
  input: unknown,
  userId: string,
  wizardSessionId?: string,
) {
  const selection = parsePlaceMediaSelection(input);
  const current = target.revisionId
    ? await tx.placeRevisionImage.findMany({ where: { revisionId: target.revisionId } })
    : await tx.placeImage.findMany({ where: { placeId: target.placeId } });
  const live = target.revisionId ? await tx.placeImage.findMany({ where: { placeId: target.placeId } }) : undefined;
  const saved = resolvePlaceMediaBaseline(selection, current, live);
  const newIds = selection.ids.filter(id => !saved.has(id));
  const temps = newIds.length && wizardSessionId ? await tx.tempMedia.findMany({
    where: { id: { in: newIds }, ownerUserId: userId, wizardSessionId, status: "TEMP", kind: { in: ["PLACE_LOGO", "PLACE_GALLERY"] } },
  }) : [];
  if (temps.length !== newIds.length) throw new PlaceMediaSelectionError("Изображение недоступно или сессия истекла");
  // A TempMedia row alone is not proof of ownership of the binary (legacy
  // clients could create temp rows from raw URLs). Require the registered
  // active image belonging to the current user, as used by upload/Instagram.
  const assets = temps.length ? await tx.mediaAsset.findMany({
    where: { uploadedById: userId, status: "ACTIVE", kind: "IMAGE", publicUrl: { in: temps.map(row => row.url) } },
    select: { id: true, publicUrl: true },
  }) : [];
  const assetByUrl = new Map(assets.map(asset => [asset.publicUrl, asset.id]));
  if (temps.some(row => !assetByUrl.has(row.url))) throw new PlaceMediaSelectionError("Файл отсутствует в вашей медиатеке");
  const tempById = new Map(temps.map(row => [row.id, row]));
  const desired = selection.ids.map(id => {
    const existing = saved.get(id);
    if (existing) return { existing, temp: undefined, kind: existing.kind, url: existing.url };
    const temp = tempById.get(id)!;
    return { existing: undefined, temp, kind: temp.kind === "PLACE_LOGO" ? "LOGO" as const : "GALLERY" as const, url: temp.url };
  });
  const gallery = desired.filter(row => row.kind === "GALLERY");
  if (desired.filter(row => row.kind === "LOGO").length > 1 ||
      gallery.length > Math.max(MAX_IMAGE_FILES, current.filter(row => row.kind === "GALLERY").length) ||
      new Set(gallery.map(row => row.url)).size !== gallery.length) {
    throw new PlaceMediaSelectionError("Некорректный логотип или галерея");
  }
  const keep = desired.flatMap(row => row.existing ? [row.existing.id] : []);
  if (target.revisionId) {
    await tx.placeRevisionImage.deleteMany({ where: { revisionId: target.revisionId, id: { notIn: keep } } });
  } else {
    await tx.placeImage.deleteMany({ where: { placeId: target.placeId, id: { notIn: keep } } });
  }
  let logoImageId: string | null = null;
  let sortOrder = 0;
  for (const row of desired) {
    const position = row.kind === "LOGO" ? 0 : sortOrder++;
    let id: string;
    if (row.existing) {
      id = row.existing.id;
      if (row.existing.sortOrder !== position) {
        if (target.revisionId) await tx.placeRevisionImage.update({ where: { id }, data: { sortOrder: position } });
        else await tx.placeImage.update({ where: { id }, data: { sortOrder: position } });
      }
    } else {
      const temp = row.temp!;
      const data = { kind: row.kind, url: temp.url, width: temp.width, height: temp.height, blurhash: temp.blurhash, sortOrder: position };
      const created = target.revisionId
        ? await tx.placeRevisionImage.create({ data: { ...data, revisionId: target.revisionId } })
        : await tx.placeImage.create({ data: { ...data, placeId: target.placeId } });
      id = created.id;
      const claimed = await tx.tempMedia.updateMany({
        where: { id: temp.id, ownerUserId: userId, wizardSessionId, status: "TEMP" },
        data: { status: "ATTACHED", ...(target.revisionId ? {} : { placeId: target.placeId }) },
      });
      if (claimed.count !== 1) throw new PlaceMediaSelectionError("Изображение уже использовано. Обновите страницу.");
    }
    if (row.kind === "LOGO") logoImageId = id;
  }
  // Pin private revision files against orphan cleanup. OTHER must never
  // grant public access just because the underlying Place is published.
  if (target.revisionId) {
    const registered = await tx.mediaAsset.findMany({
      where: { publicUrl: { in: desired.map(row => row.url) }, status: { in: ["ACTIVE", "ORPHANED"] }, kind: "IMAGE" },
      select: { id: true },
    });
    const usage = { entityType: "OTHER" as const, entityId: target.revisionId, field: "place-revision" };
    await tx.mediaUsage.deleteMany({ where: { ...usage, mediaId: { notIn: registered.map(asset => asset.id) } } });
    const existing = await tx.mediaUsage.findMany({ where: usage, select: { mediaId: true } });
    const existingIds = new Set(existing.map(row => row.mediaId));
    const missing = registered.filter(asset => !existingIds.has(asset.id));
    if (missing.length) await tx.mediaUsage.createMany({ data: missing.map(asset => ({ ...usage, mediaId: asset.id })) });
  } else {
    // Register the new live usage in the same commit, before any cleanup.
    for (const row of desired) {
      if (!row.temp) continue;
      const usage = { entityType: "PLACE" as const, entityId: target.placeId, field: row.kind === "LOGO" ? "logo" : "gallery", mediaId: assetByUrl.get(row.url)! };
      if (!await tx.mediaUsage.findFirst({ where: usage, select: { id: true } })) await tx.mediaUsage.create({ data: usage });
    }
  }
  return logoImageId;
}
