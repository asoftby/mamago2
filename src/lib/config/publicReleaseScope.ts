export type PublicReleaseEnvironment = {
  APP_ENV?: string;
  ENABLE_PUBLIC_CLASSES?: string;
  ENABLE_PUBLIC_BIRTHDAY?: string;
  ENABLE_PUBLIC_PLACES_CATALOG?: string;
  ENABLE_PUBLIC_CAMPS?: string;
};

export type DeferredPublicFeature =
  | "classes"
  | "birthday"
  | "birthdayBuilder"
  | "camps";

const FULL_SCOPE_ENVIRONMENTS = new Set([
  "dev",
  "development",
  "local",
  "staging",
  "preview",
  "test",
]);

function currentPublicReleaseEnvironment(): PublicReleaseEnvironment {
  return {
    APP_ENV: process.env.APP_ENV,
    ENABLE_PUBLIC_CLASSES: process.env.ENABLE_PUBLIC_CLASSES,
    ENABLE_PUBLIC_BIRTHDAY: process.env.ENABLE_PUBLIC_BIRTHDAY,
    ENABLE_PUBLIC_PLACES_CATALOG: process.env.ENABLE_PUBLIC_PLACES_CATALOG,
    ENABLE_PUBLIC_CAMPS: process.env.ENABLE_PUBLIC_CAMPS,
  };
}

export function hasFullPublicReleaseScope(
  env: PublicReleaseEnvironment = currentPublicReleaseEnvironment(),
): boolean {
  const appEnv = env.APP_ENV?.trim().toLowerCase() ?? "";
  return FULL_SCOPE_ENVIRONMENTS.has(appEnv);
}

export function isDeferredPublicFeatureEnabled(
  feature: DeferredPublicFeature,
  env: PublicReleaseEnvironment = currentPublicReleaseEnvironment(),
): boolean {
  if (hasFullPublicReleaseScope(env)) return true;
  // Camps have their own policy (AUDIT LX-05): switching «Занятия» off must
  // not hide camps, and switching them on must not publish camps.
  const flag = feature === "birthday" || feature === "birthdayBuilder"
    ? env.ENABLE_PUBLIC_BIRTHDAY
    : feature === "camps"
      ? env.ENABLE_PUBLIC_CAMPS
      : env.ENABLE_PUBLIC_CLASSES;
  return flag?.trim().toLowerCase() === "true";
}

export function isOfferTypeInPublicReleaseScope(
  productType: string | null | undefined,
  env: PublicReleaseEnvironment = currentPublicReleaseEnvironment(),
): boolean {
  if (hasFullPublicReleaseScope(env)) return true;
  if (productType === "PLACE_VISIT") return true;
  if (productType === "PARTY_SERVICE" || productType === "PARTY_PACKAGE") {
    return isDeferredPublicFeatureEnabled("birthday", env);
  }
  if (productType === "CAMP") return isDeferredPublicFeatureEnabled("camps", env);
  if (productType === "ONE_TIME_ACTIVITY" || productType === "REGULAR_ACTIVITY") {
    return isDeferredPublicFeatureEnabled("classes", env);
  }
  // Offers without a confirmed productType stay out of PROD until typed (LX-05).
  return false;
}

const DEFERRED_PUBLIC_SECTIONS = new Set([
  "classes",
  "programs",
  "birthday",
]);

export function isDeferredPublicPath(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);

  if (segments.length < 2) return false;

  const [city, section] = segments;

  if (
    ["admin", "business", "me", "api", "editor", "_next"].includes(city)
  ) {
    return false;
  }

  return DEFERRED_PUBLIC_SECTIONS.has(section);
}

export function isPublicPathBlockedByReleaseScope(
  pathname: string,
  env: PublicReleaseEnvironment = currentPublicReleaseEnvironment(),
): boolean {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length < 2 || !isDeferredPublicPath(pathname)) return false;
  const feature = segments[1] === "birthday" ? "birthday" : "classes";
  return !isDeferredPublicFeatureEnabled(feature, env);
}
