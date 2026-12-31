import { cache } from "react";
import { prismaBase } from "@/lib/prisma";
import { IMPORT_PENDING_REVIEW_WHERE } from "./queuePredicates";
import type { Prisma } from "@prisma/client";

export const getImportPendingReviewCount = cache(async function getImportPendingReviewCount(): Promise<number> {
  try {
    const db = prismaBase as unknown as {
      importedRecord?: {
        count: (args: { where: Prisma.ImportedRecordWhereInput }) => Promise<number>;
      };
    };

    if (!db.importedRecord) {
      return 0;
    }

    return await db.importedRecord.count({
      where: IMPORT_PENDING_REVIEW_WHERE,
    });
  } catch (e) {
    console.error("getImportPendingReviewCount failed:", e);
    return 0;
  }
});
