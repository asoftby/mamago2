/**
 * Обсуждения пока без сервера: живут на примерах и видны только при разработке.
 * Когда появится API, здесь будет единственное место включения.
 */
export const DISCUSSIONS_ENABLED = process.env.NODE_ENV !== "production";
