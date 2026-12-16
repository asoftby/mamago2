import { Prisma } from "@prisma/client";
import { packageAddonPriceAndDuration, PackageAddonSelectionError } from "@/lib/birthday/packageAddonPriceAndDuration";
import {
  minimumPackageMinutes, packageAddonSnapshotSchema, readPackageAddonSnapshot,
  type PackageAddonSnapshot, type PackageAddonUpdate,
} from "@/lib/birthday/packageAddonSnapshot";
import { projectPackageAddons } from "./packageAddonCatalog";
import { PartyApiError } from "./partyDraft.validation";

type Offer = Parameters<typeof projectPackageAddons>[2] extends readonly (infer R)[]
  ? { id: string; productType: string | null; currency: string; details: Prisma.JsonValue; components: R[] } : never;

export function makePackageAddonSnapshot(offer: Offer, input: PackageAddonUpdate): PackageAddonSnapshot | null {
  if (offer.id !== input.packageId || offer.productType !== "PARTY_PACKAGE") {
    throw new PartyApiError(422, "Дополнения не относятся к выбранному пакету");
  }
  if (!input.selections.length) return null;
  const catalogue = projectPackageAddons(offer.id, offer.currency, offer.components);
  if (!catalogue.packageAddonRevision || input.revision !== catalogue.packageAddonRevision) {
    throw new PartyApiError(409, "Условия дополнений изменились. Обновите страницу и выберите дополнения снова");
  }
  const details = offer.details;
  const rawDuration = details && typeof details === "object" && !Array.isArray(details) ? details.durationMinutes : null;
  const baseDurationMinutes = typeof rawDuration === "number" && Number.isInteger(rawDuration) &&
    rawDuration > 0 && rawDuration <= 1440 ? rawDuration : null;
  try {
    const totals = packageAddonPriceAndDuration(catalogue.packageAddons, input.selections);
    const snapshot = packageAddonSnapshotSchema.parse({
      packageId: offer.id, revision: catalogue.packageAddonRevision, baseDurationMinutes, ...totals,
    });
    if (new Prisma.Decimal(snapshot.knownPriceByn).gt(1_000_000) || minimumPackageMinutes(snapshot) >= 1440) {
      throw new PartyApiError(422, "Выбранные дополнения превышают допустимую стоимость или длительность праздника");
    }
    return snapshot;
  } catch (error) {
    if (error instanceof PackageAddonSelectionError) throw new PartyApiError(422, error.message);
    throw error;
  }
}

export function requirePackageAddonSnapshot(value: Prisma.JsonValue | undefined): PackageAddonSnapshot | null {
  if (value == null) return null;
  const snapshot = readPackageAddonSnapshot(value);
  if (!snapshot) throw new PartyApiError(422, "Не удалось прочитать дополнения пакета. Сохраните выбор заново");
  return snapshot;
}

/** Recompute under the same Offer row lock as moderation before creating a request. */
export function validatePackageAddonSnapshot(value: Prisma.JsonValue, offer: Offer, duration: number) {
  const saved = requirePackageAddonSnapshot(value);
  if (!saved) return;
  const current = makePackageAddonSnapshot(offer, {
    packageId: saved.packageId, revision: saved.revision,
    selections: saved.lines.map(line => ({ addonId: line.addonId, quantity: line.quantity })),
  });
  if (!current || JSON.stringify(current) !== JSON.stringify(saved)) {
    throw new PartyApiError(409, "Условия дополнений изменились. Сохраните выбор заново");
  }
  if (duration < minimumPackageMinutes(saved)) {
    throw new PartyApiError(422, "Увеличьте длительность праздника с учётом выбранных дополнений");
  }
}
