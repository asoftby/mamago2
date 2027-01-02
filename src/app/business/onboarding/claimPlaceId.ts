/** Place the applicant came for from «Это моё место»: carried through the registration, grants nothing. */
export function parseClaimPlaceId(value: unknown): string | null {
  return typeof value === "string" && /^[a-z0-9]{8,40}$/i.test(value) ? value : null;
}
