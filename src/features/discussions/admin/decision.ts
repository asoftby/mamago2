import type { QueueItem } from "./fixtures";

export type Decision = "reject" | "hide" | "warn" | "ban";

export const BAN_TERMS = ["1 день", "7 дней", "30 дней", "Навсегда"];
export const REASONS = ["Реклама или контакты", "Оскорбление", "Данные ребёнка", "Непроверенное обвинение"];

/** Причина, которую окно предлагает по тому, почему сообщение попало в очередь. */
export function suggestedReason(item: QueueItem): number {
  if (item.why.includes("ребёнка")) return 2;
  return { link: 0, word: 1, flag: 3, new: 0 }[item.kind];
}

/** Тексты окна решения: заголовок, кнопка, что увидит автор и что увидит модератор после. */
export function describeDecision(decision: Decision, author: string, reasonIndex: number, termIndex: number) {
  const reason = REASONS[reasonIndex].toLowerCase();
  const forever = termIndex === BAN_TERMS.length - 1;
  const term = BAN_TERMS[termIndex];
  return {
    reject: {
      title: "Отклонить сообщение",
      confirm: "Отклонить",
      preview: `Сообщение не опубликовано. Причина: ${reason}.`,
      done: "Сообщение отклонено",
    },
    hide: {
      title: "Скрыть сообщение",
      confirm: "Скрыть",
      preview: `Сообщение скрыто. Причина: ${reason}.`,
      done: "Сообщение скрыто",
    },
    warn: {
      title: `Предупредить: ${author}`,
      confirm: "Предупредить",
      preview: `Предупреждение. Сообщение не опубликовано, причина: ${reason}. После второго предупреждения мы можем закрыть вам обсуждения.`,
      done: "Предупреждение отправлено, сообщение скрыто",
    },
    ban: {
      title: `Заблокировать: ${author}`,
      confirm: "Заблокировать",
      preview: `${forever ? "Вы больше не можете писать в обсуждениях. " : `Вы не можете писать в обсуждениях ${term}. `}Причина: ${reason}.`,
      done: `Автор заблокирован: ${term.toLowerCase()}`,
    },
  }[decision];
}
