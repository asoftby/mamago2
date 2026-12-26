/** Верх шкалы графика: круглое число не меньше значения, половина которого тоже целая. */
export function scaleMax(value: number): number {
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, value))));
  return [2, 4, 6, 8, 10].map((step) => step * unit).find((top) => top >= value)!;
}
