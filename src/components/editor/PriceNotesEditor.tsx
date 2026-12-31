"use client";

import "@/styles/price-notes.css";
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { Node, mergeAttributes } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import {
  Asterisk,
  Bold,
  Heading,
  Info,
  Link2,
  List,
  Redo,
  Table as TableIcon,
  Undo,
} from "@/components/icons/solar";
import { cn } from "@/lib/utils";
import {
  PRICE_NOTES_FINE_PRINT_CLASS,
  PRICE_NOTES_INFO_CLASS,
  sanitizePriceNotesHtml,
} from "@/lib/richtext/priceNotesHtml";

/** Абзац «Мелкий текст»: серая сноска (пометки со звёздочкой, условия). */
const FinePrint = Node.create({
  name: "finePrint",
  group: "block",
  content: "inline*",
  defining: true,
  parseHTML() {
    return [{ tag: `p.${PRICE_NOTES_FINE_PRINT_CLASS}`, priority: 60 }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["p", mergeAttributes(HTMLAttributes, { class: PRICE_NOTES_FINE_PRINT_CLASS }), 0];
  },
});

/** Блок «Информация»: обёртка над абзацами/списками с лёгким фоном и ⓘ. */
const InfoBlock = Node.create({
  name: "infoBlock",
  group: "block",
  content: "(paragraph|finePrint|bulletList|orderedList|heading)+",
  defining: true,
  parseHTML() {
    return [{ tag: `div.${PRICE_NOTES_INFO_CLASS}` }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { class: PRICE_NOTES_INFO_CLASS }), 0];
  },
});

interface PriceNotesEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  disabled?: boolean;
  minHeight?: number;
  id?: string;
}

const EMPTY_STATE = {
  heading: false,
  bold: false,
  bulletList: false,
  link: false,
  finePrint: false,
  infoBlock: false,
  inTable: false,
  canUndo: false,
  canRedo: false,
};

function ToolbarButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-muted-foreground transition-colors",
        "hover:bg-foreground/6 hover:text-foreground disabled:opacity-30",
        active && "bg-foreground/10 text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function TableActionButton({
  label,
  onClick,
  disabled,
  tone = "default",
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "default" | "danger";
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "h-7 shrink-0 rounded-full border px-2.5 text-xs transition-colors disabled:opacity-30",
        tone === "danger"
          ? "border-red-200 text-red-600 hover:bg-red-50"
          : "border-border/70 text-foreground hover:bg-foreground/6",
      )}
    >
      {label}
    </button>
  );
}

function toggleLink(editor: Editor) {
  if (editor.isActive("link")) {
    editor.chain().focus().unsetLink().run();
    return;
  }
  const previousUrl = editor.getAttributes("link").href as string | undefined;
  const nextUrl = window.prompt("Введите ссылку", previousUrl ?? "https://");
  if (nextUrl == null) return;
  const normalizedUrl = nextUrl.trim();
  if (!normalizedUrl) {
    editor.chain().focus().unsetLink().run();
    return;
  }
  editor.chain().focus().extendMarkRange("link").setLink({ href: normalizedUrl }).run();
}

/**
 * Notes-style редактор стоимости: текст + немного структуры. Оформление задаёт
 * сайт (price-notes.css), у автора нет цветов, размеров и шрифтов. Вставка
 * чужого текста чистится схемой редактора и тем же allowlist, что и на сервере.
 */
export function PriceNotesEditor({
  value,
  onChange,
  placeholder = "Например: цены по дням, что входит в билет, скидки",
  disabled = false,
  minHeight = 160,
  id,
}: PriceNotesEditorProps) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [3] },
        code: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        link: { autolink: true, openOnClick: false, defaultProtocol: "https" },
      }),
      FinePrint,
      InfoBlock,
      TableKit.configure({ table: { resizable: false } }),
      Placeholder.configure({ placeholder }),
    ],
    content: value,
    editable: !disabled,
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        "aria-label": "Подробнее о стоимости",
        class: "min-h-[var(--price-notes-min-height)] px-4 py-3",
      },
      // Чужое оформление (цвета, шрифты, стили Word/сайтов) не проходит.
      transformPastedHTML: (html) => sanitizePriceNotesHtml(html),
    },
    onUpdate: ({ editor: current }) => onChange(current.getHTML()),
  });

  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [value, editor]);

  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [disabled, editor]);

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current) return EMPTY_STATE;
      return {
        heading: current.isActive("heading", { level: 3 }),
        bold: current.isActive("bold"),
        bulletList: current.isActive("bulletList"),
        link: current.isActive("link"),
        finePrint: current.isActive("finePrint"),
        infoBlock: current.isActive("infoBlock"),
        inTable: current.isActive("table"),
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
      };
    },
  }) ?? EMPTY_STATE;

  if (!editor) return null;

  const off = disabled;

  return (
    <div
      className={cn(
        "min-w-0 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm transition-colors",
        "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <div className="flex items-center gap-0.5 overflow-x-auto border-b bg-muted/20 px-2 py-1.5">
        <ToolbarButton
          label="Заголовок"
          active={state.heading}
          disabled={off}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          <Heading className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Жирный"
          active={state.bold}
          disabled={off}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Список"
          active={state.bulletList}
          disabled={off}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label={state.link ? "Убрать ссылку" : "Ссылка"}
          active={state.link}
          disabled={off}
          onClick={() => toggleLink(editor)}
        >
          <Link2 className="h-4 w-4" />
        </ToolbarButton>

        <div className="mx-1 h-5 w-px shrink-0 bg-border" />

        <ToolbarButton
          label="Таблица"
          active={state.inTable}
          disabled={off || state.inTable}
          onClick={() =>
            editor.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: false }).run()
          }
        >
          <TableIcon className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Мелкий текст"
          active={state.finePrint}
          disabled={off}
          onClick={() =>
            editor.isActive("finePrint")
              ? editor.chain().focus().setParagraph().run()
              : editor.chain().focus().setNode("finePrint").run()
          }
        >
          <Asterisk className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Блок «Информация»"
          active={state.infoBlock}
          disabled={off}
          onClick={() =>
            editor.isActive("infoBlock")
              ? editor.chain().focus().lift("infoBlock").run()
              : editor.chain().focus().wrapIn("infoBlock").run()
          }
        >
          <Info className="h-4 w-4" />
        </ToolbarButton>

        <div className="mx-1 h-5 w-px shrink-0 bg-border" />

        <ToolbarButton
          label="Отменить"
          disabled={off || !state.canUndo}
          onClick={() => editor.chain().focus().undo().run()}
        >
          <Undo className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Повторить"
          disabled={off || !state.canRedo}
          onClick={() => editor.chain().focus().redo().run()}
        >
          <Redo className="h-4 w-4" />
        </ToolbarButton>
      </div>

      {state.inTable && !off ? (
        <div
          className="flex flex-wrap items-center gap-1.5 border-b bg-muted/10 px-3 py-1.5"
          aria-label="Действия с таблицей"
        >
          <TableActionButton label="+ строка" onClick={() => editor.chain().focus().addRowAfter().run()} />
          <TableActionButton label="+ колонка" onClick={() => editor.chain().focus().addColumnAfter().run()} />
          <TableActionButton label="− строка" onClick={() => editor.chain().focus().deleteRow().run()} />
          <TableActionButton label="− колонка" onClick={() => editor.chain().focus().deleteColumn().run()} />
          <TableActionButton
            label="Удалить таблицу"
            tone="danger"
            onClick={() => editor.chain().focus().deleteTable().run()}
          />
        </div>
      ) : null}

      <div
        className="price-notes"
        style={{ "--price-notes-min-height": `${minHeight}px` } as CSSProperties}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
