/** Вымышленные примеры из макета модерации. */
export type QueueKind = "flag" | "word" | "link" | "new";

export interface QueueItem {
  id: number;
  kind: QueueKind;
  why: string;
  /** true: был опубликован и скрыт по жалобе. */
  wasPublished: boolean;
  before: string;
  match: string;
  after: string;
  topic: string;
  time: string;
  author: string;
  since: string;
  published: number;
  rejected: number;
  warnings: number;
}

export const QUEUE: QueueItem[] = [
  { id: 1, kind: "link", why: "Телефон в тексте", wasPublished: false, before: "Сдаём домик рядом с зоопарком, звоните ", match: "+375 29 000-00-00", after: "", topic: "Как доехать без машины?", time: "сегодня, 14:20", author: "Виктор Р.", since: "На сайте с 24 декабря", published: 0, rejected: 2, warnings: 1 },
  { id: 2, kind: "flag", why: "3 жалобы: неправда о месте", wasPublished: true, before: "Не ходите туда, хозяин обманывает людей, животные больные.", match: "", after: "", topic: "Двухлетке не будет скучно?", time: "сегодня, 12:05", author: "Сергей Л.", since: "На сайте с марта", published: 11, rejected: 1, warnings: 0 },
  { id: 3, kind: "word", why: "Стоп-слово", wasPublished: false, before: "На кассе ", match: "идиоты", after: ", стояли в очереди сорок минут с ребёнком.", topic: "Когда меньше людей?", time: "сегодня, 11:48", author: "Кристина О.", since: "На сайте с сентября", published: 6, rejected: 0, warnings: 0 },
  { id: 4, kind: "new", why: "Первое сообщение", wasPublished: false, before: "Берите сменную обувь, в крытом павильоне мокрый пол.", match: "", after: "", topic: "Возьмите запасные варежки и влажные салфетки", time: "сегодня, 10:30", author: "Алеся Ф.", since: "На сайте с сегодняшнего дня", published: 0, rejected: 0, warnings: 0 },
  { id: 5, kind: "flag", why: "Жалоба: данные ребёнка", wasPublished: true, before: "Видели там ", match: "Ваню из 2 «Б»", after: ", он пони совсем не испугался.", topic: "Двухлетке не будет скучно?", time: "вчера, 19:15", author: "Жанна И.", since: "На сайте с июня", published: 4, rejected: 0, warnings: 0 },
];

export const PLACE_NAME = "Лесная поляна";

export const LOG: Array<{ when: string; who: string; action: string; author: string; reason: string }> = [
  { when: "Сегодня, 12:40", who: "Система", action: "Скрыто после 3 жалоб", author: "Сергей Л.", reason: "Неправда о месте" },
  { when: "Сегодня, 11:20", who: "Мария", action: "Опубликовано", author: "Дарья Н.", reason: "Первое сообщение" },
  { when: "Сегодня, 10:05", who: "Денис", action: "Отклонено", author: "Виктор Р.", reason: "Реклама или контакты" },
  { when: "Вчера, 19:16", who: "Система", action: "Скрыто после жалобы", author: "Жанна И.", reason: "Данные ребёнка" },
  { when: "Вчера, 16:03", who: "Мария", action: "Предупреждение", author: "Виктор Р.", reason: "Реклама или контакты" },
  { when: "23 декабря, 18:47", who: "Денис", action: "Блокировка на 7 дней", author: "Артём К.", reason: "Реклама или контакты" },
];

export const HOLD_WORDS = ["идиот", "обман", "развод", "мошенник", "отравил"];
export const BLOCK_WORDS = ["казино", "ставки", "займ", "порно"];
