export class SlugTakenError extends Error {
  constructor() {
    super("Этот адрес уже занят или зарезервирован в истории URL");
    this.name = "SlugTakenError";
  }
}
