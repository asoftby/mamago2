/** Текст приглашения гостям. Родитель правит его перед отправкой, поэтому лишних строк не добавляем. */
export function partyInviteText(input: { childName: string | null; date: string | null; time: string | null; place: string | null }): string {
  const when = input.date
    ? new Date(`${input.date}T00:00:00Z`).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    : null;
  return [
    input.childName ? `${input.childName} зовёт на день рождения!` : "Зовём на день рождения!",
    when ? `Когда: ${when}${input.time ? `, ${input.time}` : ""}` : null,
    input.place ? `Где: ${input.place}` : null,
    "Придёте? Ответьте, пожалуйста.",
  ].filter(Boolean).join("\n");
}
