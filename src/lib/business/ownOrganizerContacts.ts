import type { PrismaClient } from "@prisma/client";
import { isValidE164Phone, normalizePhoneToE164 } from "@/lib/phone/e164";

export type OwnOrganizerContactsInput = {
  phone?: unknown;
  website?: unknown;
  instagram?: unknown;
};

export type OwnOrganizerContacts = {
  phone: string | null;
  website: string | null;
  instagram: string | null;
};

export type OwnOrganizerContactsResult =
  | { status: "updated"; organizer: OwnOrganizerContacts & { id: string } }
  | { status: "invalid"; error: string }
  | { status: "forbidden" };

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function httpUrl(value: string): string | null {
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(candidate);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

/** Нормализует контакты организатора; пустая строка очищает поле. */
export function normalizeOwnOrganizerContacts(
  input: OwnOrganizerContactsInput,
): { ok: true; value: OwnOrganizerContacts } | { ok: false; error: string } {
  const rawPhone = text(input.phone);
  const phone = rawPhone ? normalizePhoneToE164(rawPhone) : "";
  if (rawPhone && !isValidE164Phone(phone)) return { ok: false, error: "Некорректный телефон" };

  const rawWebsite = text(input.website);
  const website = rawWebsite ? httpUrl(rawWebsite) : null;
  if (rawWebsite && !website) return { ok: false, error: "Некорректная ссылка на сайт" };

  const rawInstagram = text(input.instagram);
  const handle = rawInstagram.replace(/^@/, "");
  const instagram = !rawInstagram
    ? null
    : /^https?:\/\//i.test(rawInstagram)
      ? httpUrl(rawInstagram)
      : /^[A-Za-z0-9._]{1,30}$/.test(handle)
        ? `https://instagram.com/${handle}`
        : null;
  if (rawInstagram && !instagram) return { ok: false, error: "Некорректная ссылка на Instagram" };

  return { ok: true, value: { phone: phone || null, website, instagram } };
}

/**
 * Обновляет телефон, сайт и Instagram организатора, только если он привязан
 * к бизнесу партнёра. Проверка прав и запись делаются одним условным UPDATE,
 * чужого организатора изменить нельзя.
 */
export async function updateOwnOrganizerContacts(
  prisma: Pick<PrismaClient, "organizer">,
  args: { organizerId: string; businessId: string; input: OwnOrganizerContactsInput },
): Promise<OwnOrganizerContactsResult> {
  const normalized = normalizeOwnOrganizerContacts(args.input);
  if (!normalized.ok) return { status: "invalid", error: normalized.error };

  const { count } = await prisma.organizer.updateMany({
    where: { id: args.organizerId, linkedBusinessId: args.businessId },
    data: normalized.value,
  });
  if (count !== 1) return { status: "forbidden" };
  return { status: "updated", organizer: { id: args.organizerId, ...normalized.value } };
}
