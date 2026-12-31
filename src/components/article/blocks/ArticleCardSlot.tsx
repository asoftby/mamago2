/** Размеры обложки карточки в статье — для загрузки картинки нужной ширины. */
export const ARTICLE_CARD_IMAGE_SIZES = "(min-width: 768px) 360px, 100vw";

/**
 * Карточка внутри публикации: на телефоне во всю ширину, на компьютере в половину колонки,
 * чтобы обложка не занимала весь экран. Стили текста статьи внутрь не проходят.
 */
export function ArticleCardSlot({ children }: { children: React.ReactNode }) {
  return (
    <div className="not-prose my-8 grid grid-cols-1 gap-x-6 font-sans md:grid-cols-2 [&_a]:!no-underline [&_img]:!m-0 [&_p]:!m-0">
      <div className="relative min-w-0">{children}</div>
    </div>
  );
}
