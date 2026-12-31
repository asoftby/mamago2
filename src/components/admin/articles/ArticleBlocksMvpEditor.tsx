"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronUp, Images, Plus, Trash2 } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CALLOUT_VARIANT_CONFIG } from "@/components/article/blocks/ArticleCalloutBlock";
import { Label } from "@/components/ui/label";
import { ArticleBlockRichEditor } from "@/components/admin/articles/ArticleBlockRichEditor";
import { ChoiceSelect } from "@/components/ui/card-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DEFAULT_ARTICLE_PLACE_SECTIONS,
  type ArticleBlockMvp,
  type ArticleCalloutVariant,
  type ArticlePlaceSections,
  type ArticleSubject,
  newArticleSubject,
  newBlock,
} from "@/lib/publications/articleMvp";
import { parseArticleEmbed } from "@/lib/article/articleEmbedSanitize";
import { ArticleEmbedBlock } from "@/components/article/blocks/ArticleEmbedBlock";
import { ArticleEditorCoverField } from "@/components/admin/articles/ArticleEditorCoverField";
import { ActivityCardEntityPicker } from "@/components/admin/articles/ActivityCardEntityPicker";
import { ArticleEditorGalleryField } from "@/components/admin/articles/ArticleEditorGalleryField";
import type { useArticleMediaSource } from "@/components/admin/articles/useArticleMediaSource";
import { cn } from "@/lib/utils";
import { ArticleContactsBlockEditor, ArticleInfoBlockEditor, ArticleOpeningHoursBlockEditor, ArticlePriceBlockEditor } from "./ArticleStructuredInfoBlockEditors";
import { ArticleDynamicAfishaEditor } from "./ArticleDynamicAfishaEditor";
import { ArticleStructuredBlockSubjectEditor } from "./ArticleStructuredBlockSubjectEditor";
import { convertImageBlockToGallery, mergeImageBlocksIntoGallery } from "./ArticleBlocksMvpEditorHelpers";

const BLOCK_LABEL: Record<ArticleBlockMvp["type"], string> = {
  intro: "Вступление",
  text: "Текст",
  quote: "Цитата",
  callout: "Акцент",
  heading: "Заголовок",
  image: "Изображение",
  gallery: "Галерея",
  activityCard: "Карточка",
  dynamicAfisha: "Динамическая афиша",
  embed: "Вставка",
  contacts: "Контакты",
  price: "Стоимость",
  openingHours: "Режим работы",
  info: "Контакты и цены",
};

const PICKER_ITEMS: { type: ArticleBlockMvp["type"]; label: string; introOnly?: boolean }[] = [
  { type: "intro", label: "Вступление", introOnly: true },
  { type: "text", label: "Текст" },
  { type: "heading", label: "Заголовок" },
  { type: "quote", label: "Цитата" },
  { type: "callout", label: "Акцент" },
  { type: "image", label: "Изображение" },
  { type: "gallery", label: "Галерея" },
  { type: "activityCard", label: "Карточка" },
  { type: "dynamicAfisha", label: "Динамическая афиша" },
  { type: "embed", label: "Вставка" },
  { type: "info", label: "Контакты и цены" },
];

const PLACE_SECTION_LABELS: Array<[keyof ArticlePlaceSections, string]> = [
  ["image", "Фото"],
  ["description", "Описание"],
  ["address", "Адрес"],
  ["contacts", "Контакты"],
  ["openingHours", "Режим работы"],
  ["price", "Стоимость"],
  ["cta", "Кнопка перехода"],
];

function isStructuredInfoBlock(
  block: ArticleBlockMvp,
): block is Extract<ArticleBlockMvp, { type: "contacts" | "price" | "openingHours" | "info" }> {
  return block.type === "contacts" || block.type === "price" || block.type === "openingHours" || block.type === "info";
}

function BlockTypePicker({
  hasIntro,
  onPick,
  triggerClassName,
  size = "sm",
  variant = "outline",
  children,
}: {
  hasIntro: boolean;
  onPick: (type: ArticleBlockMvp["type"]) => void;
  triggerClassName?: string;
  size?: "sm" | "default";
  variant?: "outline" | "ghost" | "secondary";
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const items = useMemo(
    () => PICKER_ITEMS.filter((item) => !(item.introOnly && hasIntro)),
    [hasIntro],
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {children ?? (
          <Button type="button" variant={variant} size={size} className={cn("min-h-11 gap-1.5 font-normal sm:min-h-0", triggerClassName)}>
            <Plus className="h-4 w-4 shrink-0" />
            Добавить блок
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-[min(100vw-2rem,16rem)] p-1" align="center" sideOffset={6}>
        <div className="flex flex-col gap-0.5">
          {items.map((item) => (
            <button
              key={item.type}
              type="button"
              className="min-h-11 rounded-md px-3 py-2.5 text-left text-sm text-foreground transition-colors hover:bg-muted"
              onClick={() => {
                onPick(item.type);
                setOpen(false);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function EmbedBlockEditor({
  embedHtml,
  caption,
  onChangeEmbedHtml,
  onChangeCaption,
}: {
  embedHtml: string;
  caption: string;
  onChangeEmbedHtml: (v: string) => void;
  onChangeCaption: (v: string) => void;
}) {
  const resolved = useMemo(() => parseArticleEmbed(embedHtml), [embedHtml]);
  const result = !embedHtml.trim()
    ? "YouTube и Instagram показываются прямо в статье."
    : !resolved
      ? "Это не похоже на ссылку."
      : resolved.provider === "youtube"
        ? "Видео YouTube"
        : resolved.provider === "instagram"
          ? "Публикация Instagram"
          : "Будет обычная ссылка «Открыть материал».";
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="embed-code">Ссылка</Label>
        <Input id="embed-code" inputMode="url" placeholder="youtube.com/… или instagram.com/…" value={embedHtml} onChange={(e) => onChangeEmbedHtml(e.target.value)} />
        <p className={embedHtml.trim() && !resolved ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{result}</p>
      </div>
      {resolved && resolved.provider !== "external" ? <ArticleEmbedBlock value={embedHtml} compact /> : null}
      <div className="space-y-1">
        <Label htmlFor="embed-caption">Подпись</Label>
        <Input id="embed-caption" placeholder="Необязательно" value={caption} onChange={(e) => onChangeCaption(e.target.value)} />
      </div>
    </div>
  );
}

function CalloutBlockEditor({
  variant,
  title,
  text,
  onChangeVariant,
  onChangeTitle,
  onChangeText,
}: {
  variant: ArticleCalloutVariant;
  title?: string;
  text: string;
  onChangeVariant: (v: ArticleCalloutVariant) => void;
  onChangeTitle: (v: string) => void;
  onChangeText: (v: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Тип акцента" className="flex flex-col gap-2">
        {Object.entries(CALLOUT_VARIANT_CONFIG).map(([key, { Icon, label, classes, iconClasses }]) => (
          <button
            key={key}
            type="button"
            onClick={() => onChangeVariant(key as ArticleCalloutVariant)}
            aria-pressed={variant === key}
            className={cn(
              "flex h-12 w-full cursor-pointer touch-manipulation items-center gap-3 rounded-2xl border-2 px-4 outline-none focus-visible:ring-2 focus-visible:ring-brand",
              classes,
              iconClasses,
              variant === key ? "border-current" : "border-transparent",
            )}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden />
            <span className="flex-1 text-left text-[16px] font-semibold text-foreground">{label}</span>
            {variant === key ? <Check className="h-5 w-5 shrink-0" aria-hidden /> : null}
          </button>
        ))}
      </div>
      <div className="space-y-1">
        <Label htmlFor="callout-title">Заголовок</Label>
        <Input id="callout-title" placeholder="Опционально" value={title ?? ""} onChange={(e) => onChangeTitle(e.target.value)} />
      </div>
      <ArticleBlockRichEditor variant="text" value={text} onChange={onChangeText} placeholder="Текст акцента" minHeightClass="min-h-[100px]" />
    </div>
  );
}

export function ArticleBlocksMvpEditor({
  blocks,
  onChange,
  authorUserId,
  articleId,
  articleMediaSource,
  occasions = [],
  citySlug = null,
}: {
  blocks: ArticleBlockMvp[];
  onChange: (next: ArticleBlockMvp[]) => void;
  authorUserId?: string | null;
  articleId?: string | null;
  articleMediaSource?: ReturnType<typeof useArticleMediaSource>;
  /** Поводы для блока «Динамическая афиша». */
  occasions?: ReadonlyArray<{ slug: string; label: string; isActive: boolean }>;
  /** Город публикации — для подсчёта событий в афише. */
  citySlug?: string | null;
}) {
  const hasIntro = useMemo(() => blocks.some((b) => b.type === "intro"), [blocks]);
  const availableSubjects = useMemo(() => {
    const byId = new Map<string, ArticleSubject>();
    for (const block of blocks) {
      if (!isStructuredInfoBlock(block) || !block.subject?.title.trim()) continue;
      if (!byId.has(block.subject.id)) byId.set(block.subject.id, block.subject);
    }
    return [...byId.values()];
  }, [blocks]);

  const insertAt = useCallback(
    (index: number, type: ArticleBlockMvp["type"]) => {
      if (type === "intro" && blocks.some((b) => b.type === "intro")) return;
      const next = [...blocks];
      next.splice(index, 0, newBlock(type));
      onChange(next);
    },
    [blocks, onChange],
  );

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= blocks.length) return;
    const next = [...blocks];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  const updateAt = (i: number, b: ArticleBlockMvp) => {
    const next = [...blocks];
    next[i] = b;
    onChange(next);
  };

  const updateSubjectAt = (i: number, subject: ArticleSubject) => {
    const current = blocks[i];
    if (!current || !isStructuredInfoBlock(current)) return;
    updateAt(i, { ...current, subject });
  };

  const removeAt = (i: number) => onChange(blocks.filter((_, k) => k !== i));

  const makeGalleryAt = (i: number) => {
    const block = blocks[i];
    if (block.type !== "image") return;
    updateAt(i, convertImageBlockToGallery(block));
  };

  const mergeAdjacentImagesAt = (i: number) => {
    const a = blocks[i];
    const b = blocks[i + 1];
    if (a?.type !== "image" || b?.type !== "image") return;
    const next = [...blocks];
    next.splice(i, 2, mergeImageBlocksIntoGallery(a, b));
    onChange(next);
  };

  const subjectEditor = (
    block: Extract<ArticleBlockMvp, { type: "contacts" | "price" | "openingHours" | "info" }>,
    i: number,
  ) => (
    <ArticleStructuredBlockSubjectEditor
      value={block.subject ?? newArticleSubject("", () => `subject_${block.id}`)}
      availableSubjects={availableSubjects}
      onChange={(subject) => updateSubjectAt(i, subject)}
    />
  );

  const renderBlockBody = (block: ArticleBlockMvp, i: number) => (
    <>
      {block.type === "intro" && (
        <ArticleBlockRichEditor key={`${block.id}-intro`} variant="intro" value={block.text} onChange={(html) => updateAt(i, { ...block, text: html })} placeholder="Краткое вступление для превью и начала статьи" minHeightClass="min-h-[120px]" />
      )}
      {block.type === "text" && (
        <ArticleBlockRichEditor key={`${block.id}-text`} variant="text" value={block.text} onChange={(html) => updateAt(i, { ...block, text: html })} placeholder="Текст абзаца" minHeightClass="min-h-[200px]" />
      )}
      {block.type === "quote" && (
        <>
          <ArticleBlockRichEditor
            key={`${block.id}-quote`}
            variant="quote"
            value={block.text}
            onChange={(html) => updateAt(i, { ...block, text: html })}
            placeholder="Текст цитаты"
            minHeightClass="min-h-[120px]"
            onToggleQuote={() => updateAt(i, { id: block.id, type: "text", text: block.text })}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Input placeholder="Автор (опционально)" value={block.attribution ?? ""} onChange={(e) => updateAt(i, { ...block, attribution: e.target.value || undefined })} />
            <Input placeholder="Роль / должность" value={block.authorRole ?? ""} onChange={(e) => updateAt(i, { ...block, authorRole: e.target.value || undefined })} />
          </div>
        </>
      )}
      {block.type === "callout" && (
        <CalloutBlockEditor
          variant={block.variant}
          title={block.title}
          text={block.text}
          onChangeVariant={(v) => updateAt(i, { ...block, variant: v })}
          onChangeTitle={(v) => updateAt(i, { ...block, title: v || undefined })}
          onChangeText={(v) => updateAt(i, { ...block, text: v })}
        />
      )}
      {block.type === "heading" && (
        <div className="space-y-2">
          <div className="space-y-1 max-w-[200px]">
            <Label>Уровень</Label>
            <ChoiceSelect title="Уровень" value={String(block.level)} onChange={(v) => updateAt(i, { ...block, level: Number(v) === 3 ? 3 : 2 })}
                options={[{ value: "2", label: "H2" }, { value: "3", label: "H3" }]} />
          </div>
          <Input placeholder="Текст заголовка" value={block.text} onChange={(e) => updateAt(i, { ...block, text: e.target.value })} />
        </div>
      )}
      {block.type === "image" && (
        <>
          <ArticleEditorCoverField
            showHeading={false}
            value={block.mediaId}
            authorUserId={authorUserId}
            articleId={articleId}
            uploadButtonLabel="Загрузить изображение"
            successUploadMessage="Изображение загружено"
            successPickMessage="Изображение выбрано"
            onChange={(mediaId) => updateAt(i, { ...block, mediaId })}
            articleMediaSource={articleMediaSource}
          />
          <Input placeholder="Alt" value={block.alt ?? ""} onChange={(e) => updateAt(i, { ...block, alt: e.target.value })} />
          <Input placeholder="Подпись" value={block.caption ?? ""} onChange={(e) => updateAt(i, { ...block, caption: e.target.value })} />
          {block.mediaId ? (
            <Button type="button" variant="outline" size="sm" className="gap-1.5 font-normal" onClick={() => makeGalleryAt(i)}>
              <Images className="h-4 w-4 shrink-0" />Сделать галереей
            </Button>
          ) : null}
        </>
      )}
      {block.type === "gallery" && (
        <>
          <ArticleEditorGalleryField showHeading={false} value={block.mediaIds} authorUserId={authorUserId} articleId={articleId} onChange={(ids) => updateAt(i, { ...block, mediaIds: ids })} articleMediaSource={articleMediaSource} />
          <Input placeholder="Подпись к галерее (опционально)" value={block.caption ?? ""} onChange={(e) => updateAt(i, { ...block, caption: e.target.value })} />
        </>
      )}
      {block.type === "activityCard" && (
        <>
          <ActivityCardEntityPicker
            entityType={block.entityType}
            entityId={block.entityId}
            onChange={(t, id) => updateAt(i, {
              ...block,
              entityType: t,
              entityId: id,
              // Настройки разделов есть только у места; при замене места они сохраняются.
              placeSections: t === "PLACE" ? block.placeSections ?? { ...DEFAULT_ARTICLE_PLACE_SECTIONS } : undefined,
            })}
          />
          {block.entityType === "PLACE" && block.entityId ? (
            <details className="rounded-xl border border-border/60 px-4">
              <summary className="flex min-h-12 cursor-pointer items-center text-sm font-medium">Что показывать</summary>
              <div className="grid gap-1 pb-3 sm:grid-cols-2 sm:gap-x-6">
                {PLACE_SECTION_LABELS.map(([key, label]) => {
                  const sections = block.placeSections ?? DEFAULT_ARTICLE_PLACE_SECTIONS;
                  return (
                    <label key={key} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm">
                      <span>{label}</span>
                      <Switch
                        aria-label={label}
                        checked={sections[key]}
                        onCheckedChange={(checked) => updateAt(i, { ...block, placeSections: { ...sections, [key]: checked === true } })}
                      />
                    </label>
                  );
                })}
              </div>
            </details>
          ) : null}
        </>
      )}
      {block.type === "dynamicAfisha" && (
        <ArticleDynamicAfishaEditor
          period={block.period ?? "ALL"}
          occasionSlug={block.occasionSlug}
          occasions={occasions}
          citySlug={citySlug}
          onChange={(next) => updateAt(i, { ...block, ...next })}
        />
      )}
      {block.type === "embed" && (
        <EmbedBlockEditor
          embedHtml={block.embedHtml}
          caption={block.caption ?? ""}
          onChangeEmbedHtml={(embedHtml) => updateAt(i, { ...block, embedHtml })}
          onChangeCaption={(caption) => updateAt(i, { ...block, caption: caption || undefined })}
        />
      )}
      {block.type === "contacts" && (
        <>
          {subjectEditor(block, i)}
          <ArticleContactsBlockEditor value={block.data} onChange={(data) => updateAt(i, { ...block, data })} />
        </>
      )}
      {block.type === "price" && (
        <>
          {subjectEditor(block, i)}
          <ArticlePriceBlockEditor value={block.data} onChange={(data) => updateAt(i, { ...block, data })} />
        </>
      )}
      {block.type === "openingHours" && (
        <>
          {subjectEditor(block, i)}
          <ArticleOpeningHoursBlockEditor value={block.data} onChange={(data) => updateAt(i, { ...block, data })} />
        </>
      )}
      {block.type === "info" && (
        <>
          {subjectEditor(block, i)}
          <ArticleInfoBlockEditor value={block.data} onChange={(data) => updateAt(i, { ...block, data })} />
        </>
      )}
    </>
  );

  return (
    <div className="space-y-1">
      {blocks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-10 text-center">
          <p className="text-sm text-muted-foreground mb-4">Пока нет блоков — добавьте первый.</p>
          <BlockTypePicker hasIntro={hasIntro} onPick={(type) => insertAt(0, type)} size="default" variant="secondary" triggerClassName="mx-auto" />
        </div>
      ) : (
        <>
          {blocks.map((block, i) => (
            <div key={block.id}>
              <Card className={cn("border-border/60 shadow-none transition-colors", block.type === "intro" && "border-primary/25 bg-primary/[0.03]")}>
                <div className="flex min-w-0 flex-row items-center gap-2 border-b border-border/50 py-2 pl-6 pr-2 sm:pr-4">
                  <span className={cn("min-w-0 flex-1 truncate text-sm font-medium tracking-tight", block.type === "intro" ? "text-primary" : "text-muted-foreground")}>
                    {BLOCK_LABEL[block.type]}
                    {block.type === "intro" ? <span className="ml-1.5 hidden font-normal text-muted-foreground sm:inline">· начало статьи</span> : null}
                  </span>
                  <div className="ml-auto flex items-center gap-0.5">
                    <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground sm:h-8 sm:w-8" aria-label="Выше" onClick={() => move(i, -1)} disabled={i === 0}>
                      <ChevronUp className="h-5 w-5 sm:h-4 sm:w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground sm:h-8 sm:w-8" aria-label="Ниже" onClick={() => move(i, 1)} disabled={i === blocks.length - 1}>
                      <ChevronDown className="h-5 w-5 sm:h-4 sm:w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-destructive hover:text-destructive sm:h-8 sm:w-8" aria-label="Удалить" onClick={() => removeAt(i)}>
                      <Trash2 className="h-5 w-5 sm:h-4 sm:w-4" />
                    </Button>
                  </div>
                </div>
                <CardContent className="space-y-3 pt-4 pb-4 text-sm">{renderBlockBody(block, i)}</CardContent>
              </Card>

              {i < blocks.length - 1 ? (
                <div className="relative flex justify-center py-2">
                  <div className="pointer-events-none absolute inset-x-8 top-1/2 border-t border-dashed border-border/80" aria-hidden />
                  <div className="relative flex flex-wrap items-center justify-center gap-1 bg-background px-2">
                    {block.type === "image" && blocks[i + 1]?.type === "image" ? (
                      <Button type="button" variant="ghost" size="sm" className="h-11 gap-1.5 text-xs font-normal text-muted-foreground hover:text-foreground sm:h-8" onClick={() => mergeAdjacentImagesAt(i)}>
                        <Images className="h-3.5 w-3.5 shrink-0" />Объединить в галерею
                      </Button>
                    ) : null}
                    <BlockTypePicker hasIntro={hasIntro} onPick={(type) => insertAt(i + 1, type)} variant="ghost" size="sm" triggerClassName="h-11 text-xs text-muted-foreground hover:text-foreground sm:h-8" />
                  </div>
                </div>
              ) : null}
            </div>
          ))}
        </>
      )}

      {blocks.length > 0 ? (
        <BlockTypePicker hasIntro={hasIntro} onPick={(type) => insertAt(blocks.length, type)}>
          <button
            type="button"
            className="group w-full rounded-xl border-2 border-dashed border-border/80 bg-muted/10 px-4 py-8 text-center transition-colors hover:border-primary/35 hover:bg-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <span className="flex flex-col items-center gap-1">
              <span className="text-sm font-medium text-foreground group-hover:text-primary">+ Добавить блок</span>
              <span className="text-xs text-muted-foreground max-w-sm">Текст, заголовок, цитата, медиа, галерея, вставка или карточка</span>
            </span>
          </button>
        </BlockTypePicker>
      ) : null}
    </div>
  );
}
