import type { EventGoneResolution } from "@/server/services/events/eventDeletedUrlResolution";

export async function prestreamEventGone(
  request: { pathname: string; method: string },
  resolve: (pathname: string) => Promise<EventGoneResolution | null>,
): Promise<EventGoneResolution | null> {
  if (!["GET","HEAD"].includes(request.method) || !/^\/[a-z0-9-]+\/events\/[^/]+$/i.test(request.pathname)) return null;
  try { return await resolve(request.pathname); }
  catch {
    // Old releases may run during additive migration rollout. No redirect without a verified row.
    console.error("[event-url-resolution] registry lookup failed");
    return null;
  }
}

export function eventGoneHttpResponse(result: EventGoneResolution, origin: string, method: string): Response {
  if (result.kind === "redirect") {
    return new Response(null, {status:301,headers:{Location:new URL(result.path,origin).href,"Cache-Control":"no-store"}});
  }
  return new Response(method==="HEAD"?null:"Событие удалено.", {
    status:410,headers:{"Content-Type":"text/plain; charset=utf-8","X-Robots-Tag":"noindex","Cache-Control":"no-store"},
  });
}
