import "server-only";

import { randomBytes } from "node:crypto";
import { prismaBase as prisma } from "@/lib/prisma";

export const INVITE_PARAM = "invite";

/** One personal link per place. It only opens the invitation on the page and grants no rights. */
export async function inviteToken(placeId: string): Promise<string> {
  const known = await prisma.placeSalesState.findUnique({ where: { placeId }, select: { token: true } });
  if (known?.token) return known.token;
  const token = randomBytes(12).toString("base64url");
  await prisma.placeSalesState.createMany({ data: [{ placeId, token }], skipDuplicates: true });
  await prisma.placeSalesState.updateMany({ where: { placeId, token: null }, data: { token } });
  return (await prisma.placeSalesState.findUniqueOrThrow({ where: { placeId }, select: { token: true } })).token!;
}

/** What the page of an ownerless place offers to its owner; null for a place marked «Не предлагать». */
export async function loadPlaceClaimOffer(placeId: string, token: unknown): Promise<{ token: string | null } | null> {
  const state = await prisma.placeSalesState.findUnique({ where: { placeId }, select: { token: true, doNotOffer: true } });
  if (state?.doNotOffer) return null;
  return { token: state?.token && state.token === token ? state.token : null };
}

/** First opening by a person; previews of messengers do not run scripts and are not counted. */
export async function markInviteOpened(token: string): Promise<void> {
  await prisma.placeSalesState.updateMany({ where: { token, openedAt: null }, data: { openedAt: new Date() } });
}
