import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

// Заголовок любого окна — один размер из шкалы: t-window.
test("заголовки окон берут размер из одной шкалы", () => {
  for (const primitive of ["../ui/dialog.tsx", "../ui/sheet.tsx", "../ui/alert-dialog.tsx", "../ui/responsive-overlay.tsx"]) {
    assert.match(read(primitive), /t-window/, primitive);
  }
  assert.match(read("./ShareModal.tsx"), /<h2 className="t-window flex min-h-10 items-center pr-12">/);
  assert.match(read("../activity/SaveActivityHeader.tsx"), /<h2 className="t-window/);
  assert.match(read("../activity/sheetUi.tsx"), /HEADING = "t-window/);
});
