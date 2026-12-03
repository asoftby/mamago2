/**
 * Read-only inventory of published Offers without productType (AUDIT LX-05).
 *
 * Untyped Offers stay hidden on PROD by every release flag. This script lists
 * them with a suggested type so the owner can confirm types before any data
 * change. It never writes. Running it against PROD requires the explicit
 * --prod-read-approved flag (owner approval for a read-only PROD query).
 *
 *   pnpm exec tsx scripts/release/inventory-untyped-offers.ts [--prod-read-approved] > untyped.csv
 */
import { PrismaClient } from "@prisma/client";

const appEnv = (process.env.APP_ENV ?? "").trim().toLowerCase();
if ((appEnv === "production" || appEnv === "prod") && !process.argv.includes("--prod-read-approved")) {
  console.error("Refusing to read PROD without --prod-read-approved (owner approval).");
  process.exit(2);
}

type Row = {
  id: string; slug: string | null; title: string; kind: string; status: string;
  campProgramType: string | null; bookingMode: string | null;
  _count: { sessions: number; classGroups: number };
};

export function suggestProductType(row: Pick<Row, "kind" | "campProgramType" | "_count">): string {
  if (row.kind !== "SERVICE") return "REVIEW";
  if (row.campProgramType) return "CAMP";
  if (row._count.classGroups > 0) return "REGULAR_ACTIVITY";
  if (row._count.sessions > 0) return "ONE_TIME_ACTIVITY";
  return "PLACE_VISIT";
}

const csv = (value: unknown) => {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

async function main() {
  const db = new PrismaClient();
  try {
    const rows: Row[] = await db.offer.findMany({
      where: { productType: null, archivedAt: null },
      select: {
        id: true, slug: true, title: true, kind: true, status: true,
        campProgramType: true, bookingMode: true,
        _count: { select: { sessions: true, classGroups: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    console.log("id,slug,title,kind,status,campProgramType,bookingMode,sessions,classGroups,suggestedProductType");
    const totals = new Map<string, number>();
    for (const row of rows) {
      const suggestion = suggestProductType(row);
      totals.set(suggestion, (totals.get(suggestion) ?? 0) + 1);
      console.log([row.id, row.slug, row.title, row.kind, row.status, row.campProgramType, row.bookingMode,
        row._count.sessions, row._count.classGroups, suggestion].map(csv).join(","));
    }
    console.error(`untyped offers: ${rows.length}; suggested: ${JSON.stringify(Object.fromEntries(totals))}`);
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1]?.endsWith("inventory-untyped-offers.ts")) void main();
