const EMAIL_LIKE = /[^\s@]+@[^\s@]+/;

/** Имя для публичного показа. Адрес почты именем не считается и наружу не отдаётся. */
export function publicPersonName(name: string | null | undefined): string | null {
  const trimmed = name?.trim();
  return trimmed && !EMAIL_LIKE.test(trimmed) ? trimmed : null;
}
