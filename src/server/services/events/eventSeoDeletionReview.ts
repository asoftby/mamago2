import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import { getAccessToken, gscRequest, ptDateYmd, shiftYmd, DATA_LAG_DAYS, resolveGoogleSearchConsoleConfig } from "@/server/ops/metrics/collectors/googleSearchConsole";
import { listEventPublicAddresses } from "./eventSeoHistory";

const MAX_REVIEW_AGE_MS = 24 * 3600_000;
const LOOKBACK_DAYS = 365;
export function eventAddressHash(paths: string[]) {
  return createHash("sha256").update(JSON.stringify([...new Set(paths)].sort())).digest("hex");
}

export function exactEventUrls(paths: string[], base = getCanonicalPublicAppUrl()) {
  const origin = new URL(base).origin;
  if (paths.some(path => !/^\/[a-z-]+\/events\/[^/?#]+$/i.test(path))) throw new Error("Некорректный публичный адрес события");
  return [...new Set(paths)].sort().map(path => new URL(path, origin).href);
}

function propertyCoversUrl(property: string, value: string) {
  const url = new URL(value);
  if (property.startsWith("sc-domain:")) {
    const domain = property.slice(10).toLowerCase();
    return url.hostname === domain || url.hostname.endsWith("." + domain);
  }
  return value.startsWith(property.endsWith("/") ? property : property + "/");
}

export async function collectExactEventSearchConsole(
  paths: string[],
  now = new Date(),
  options?: { base?: string; env?: Record<string,string|undefined> },
) {
  const config = resolveGoogleSearchConsoleConfig(options?.env);
  if (!config) throw new Error("Search Console не настроена или отключена");
  const urls = exactEventUrls(paths, options?.base);
  if (!urls.length || urls.length > 40 || urls.some(url=>!propertyCoversUrl(config.siteUrl,url))) {
    throw new Error("Не удалось подтвердить покрытие всех адресов события свойством Search Console");
  }
  config.deadline = Date.now() + 110_000;
  const token = await getAccessToken(config,now);
  const endDate = shiftYmd(ptDateYmd(now), -DATA_LAG_DAYS);
  const startDate = shiftYmd(endDate,-(LOOKBACK_DAYS-1));
  let clicks=0, impressions=0;
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(config.siteUrl)}/searchAnalytics/query`;
  for (const url of urls) {
    const raw = await gscRequest(endpoint,{
      method:"POST", headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},
      body:JSON.stringify({startDate,endDate,type:"web",dataState:"final",dimensions:["page"],rowLimit:1,
        dimensionFilterGroups:[{groupType:"and",filters:[{dimension:"page",operator:"equals",expression:url}]}]}),
    },config.deadline) as {rows?: unknown};
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || (raw.rows!==undefined && !Array.isArray(raw.rows))) throw new Error("Некорректный ответ Search Console");
    const rows = (raw.rows ?? []) as Array<{keys?: unknown;clicks?:unknown;impressions?:unknown}>;
    if (rows.length > 1) throw new Error("Неоднозначный ответ Search Console");
    for (const row of rows) {
      if (!row || !Array.isArray(row.keys) || row.keys.length!==1 || row.keys[0]!==url ||
        typeof row.clicks!=="number" || !Number.isFinite(row.clicks) || row.clicks<0 ||
        typeof row.impressions!=="number" || !Number.isFinite(row.impressions) || row.impressions<0) throw new Error("Некорректные данные Search Console");
      clicks+=row.clicks; impressions+=row.impressions;
    }
  }
  return { property:config.siteUrl,addressHash:eventAddressHash(paths),checkedAt:now,startDate,endDate,clicks,impressions };
}

export async function eventSeoDeletionBlockReason(tx: Prisma.TransactionClient, activityId: string, now = new Date()) {
  const [addresses,review] = await Promise.all([
    listEventPublicAddresses(tx,activityId),
    tx.eventSeoDeletionReview.findUnique({where:{activityId}}),
  ]);
  const expected = process.env.GOOGLE_SEARCH_CONSOLE_SITE_URL?.trim();
  if (!review || !expected || review.property!==expected || review.addressHash!==eventAddressHash(addresses.map(a=>a.path)) ||
    review.checkedAt.getTime()>now.getTime() || now.getTime()-review.checkedAt.getTime()>MAX_REVIEW_AGE_MS ||
    review.endDate<shiftYmd(ptDateYmd(now),-DATA_LAG_DAYS-1) || review.endDate>shiftYmd(ptDateYmd(now),-DATA_LAG_DAYS) ||
    review.startDate!==shiftYmd(review.endDate,-(LOOKBACK_DAYS-1)) || !Number.isFinite(review.clicks) || !Number.isFinite(review.impressions) || review.clicks<0 || review.impressions<0) {
    return "Требуется свежая проверка всех URL в Google Search Console. Обратитесь к администратору.";
  }
  if (review.clicks>0 || review.impressions>0) {
    const approver = review.trafficApprovedBy ? await tx.user.findFirst({where:{id:review.trafficApprovedBy,role:"ADMIN"},select:{id:true}}) : null;
    if (!approver || !review.trafficApprovalReason?.trim()) return "У события есть поисковые показы или переходы. Требуется отдельное решение администратора.";
  }
  return null;
}
