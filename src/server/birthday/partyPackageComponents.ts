import { PartyCategory, type Prisma } from "@prisma/client";
import { includedCategories, type CatalogOffer } from "./partySelection";

type PackageComponent = {
  id: string; title: string; category: PartyCategory; refOfferId: string | null; isOptional: boolean;
  priceSnapshot: Prisma.Decimal | null; priceDelta: Prisma.Decimal | null;
  removalPolicy: string | null; removalCreditByn: Prisma.Decimal | null;
};
export type PackageOffer = Omit<CatalogOffer, "components"> & { components: PackageComponent[] };

/** Same rows the draft creates for a package: one INCLUDED row per mandatory component and per declared category. */
export function includedRowsForPackage(input: {
  partyOrderId: string; anchorItemId: string; businessId: string; offer: PackageOffer; startPosition: number;
}): Prisma.PartyOrderItemCreateManyInput[] {
  const components = input.offer.components.filter(component => !component.isOptional);
  const componentCategories = new Set(components.map(component => component.category));
  let position = input.startPosition;
  return [
    ...components.map(component => ({
      partyOrderId: input.partyOrderId, category: component.category, businessId: input.businessId,
      parentItemId: input.anchorItemId, packageComponentId: component.id,
      packageComponentSnapshot: {
        id: component.id, title: component.title, category: component.category,
        refOfferId: component.refOfferId, isOptional: component.isOptional,
        priceSnapshot: component.priceSnapshot?.toFixed(2) ?? null,
        priceDelta: component.priceDelta?.toFixed(2) ?? null,
        removalPolicy: component.removalPolicy,
        removalCreditByn: component.removalCreditByn?.toFixed(2) ?? null,
      },
      role: "INCLUDED" as const, position: position++,
    })),
    ...includedCategories(input.offer).filter(category => !componentCategories.has(category)).map(category => ({
      partyOrderId: input.partyOrderId, category, businessId: input.businessId,
      parentItemId: input.anchorItemId, role: "INCLUDED" as const, position: position++,
    })),
  ];
}
