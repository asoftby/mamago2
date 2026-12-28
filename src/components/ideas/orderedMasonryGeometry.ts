/** Height of a masonry tile expressed as CSS Grid row tracks (legacy helper, kept for callers). */
export function getOrderedMasonryRowSpan(heightPx: number, rowPx: number, gapPx: number): number {
  if (!Number.isFinite(heightPx) || !Number.isFinite(rowPx) || !Number.isFinite(gapPx) || rowPx <= 0 || gapPx < 0) {
    return 1;
  }
  return Math.max(1, Math.ceil((Math.max(0, heightPx) + gapPx) / (rowPx + gapPx)));
}

// ─── Shortest-column masonry ────────────────────────────────────────────────

export type MasonryColumnsConfig = { columns: number; gap: number };

/** <640px — 2 columns (20px), 640–1024 — 3 (24px), >1024 — 4 (32px). */
export function masonryColumnsForWidth(viewportWidth: number): MasonryColumnsConfig {
  if (viewportWidth > 1024) return { columns: 4, gap: 32 };
  if (viewportWidth >= 640) return { columns: 3, gap: 24 };
  return { columns: 2, gap: 20 };
}

/** SSR has no viewport: the first portion is laid out for the mobile config. */
export const SSR_MASONRY_CONFIG: MasonryColumnsConfig = { columns: 2, gap: 20 };

/** Text block estimate (category + 2-line title + meta) until it is measured. */
export const MASONRY_TEXT_ESTIMATE_PX = 84;
export const MASONRY_DEFAULT_RATIO = 5 / 4;

export type MasonryItemInput = {
  key: string;
  /** height / width of the media box (poster frame). */
  ratio: number;
  /** Measured text block height (full item height minus media box); undefined = not measured yet. */
  textHeight?: number;
};

export type MasonryLayout = {
  columns: number;
  /** item key → column index */
  assignment: Map<string, number>;
  /** keys per column in feed order */
  columnKeys: string[][];
  /** all keys in feed order */
  order: string[];
};

/** Columns this close in height count as level: the next card goes to the leftmost of them. */
export const MASONRY_LEVEL_PX = 24;

function itemHeight(item: MasonryItemInput, columnWidth: number): number {
  const ratio = Number.isFinite(item.ratio) && item.ratio > 0 ? item.ratio : MASONRY_DEFAULT_RATIO;
  const text = item.textHeight != null && Number.isFinite(item.textHeight) && item.textHeight >= 0
    ? item.textHeight
    : MASONRY_TEXT_ESTIMATE_PX;
  return columnWidth * ratio + text;
}

/**
 * Greedy "shortest column" placement in feed order.
 *
 * - Deterministic: same items + widths + measured text heights → same layout.
 * - Stable: `previous` is reused only for the same column count and the same
 *   feed with cards appended (or not all loaded yet), so load-more never moves
 *   shown cards. A changed feed is laid out afresh — reused columns left holes.
 * - Level columns (within MASONRY_LEVEL_PX) go to the leftmost one.
 */
export function layoutMasonry(
  items: MasonryItemInput[],
  config: { columns: number; gap: number; columnWidth: number },
  previous?: MasonryLayout | null,
): MasonryLayout {
  const columns = Math.max(1, Math.floor(config.columns));
  const heights = new Array<number>(columns).fill(0);
  const counts = new Array<number>(columns).fill(0);
  const columnKeys: string[][] = Array.from({ length: columns }, () => []);
  const assignment = new Map<string, number>();
  const order = items.map((item) => item.key);
  const sameFeed = previous?.columns === columns
    && previous.order.slice(0, order.length).every((key, index) => key === order[index]);
  const keep = sameFeed ? previous!.assignment : null;

  for (const item of items) {
    let column = keep?.get(item.key);
    if (column === undefined || column >= columns) {
      const level = Math.min(...heights) + MASONRY_LEVEL_PX;
      column = heights.findIndex((height) => height <= level);
    }
    heights[column]! += (counts[column]! > 0 ? config.gap : 0) + itemHeight(item, config.columnWidth);
    counts[column]! += 1;
    columnKeys[column]!.push(item.key);
    assignment.set(item.key, column);
  }

  return { columns, assignment, columnKeys, order };
}

export function masonryColumnWidth(containerWidth: number, config: MasonryColumnsConfig): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return 160;
  return Math.max(1, (containerWidth - config.gap * (config.columns - 1)) / config.columns);
}
