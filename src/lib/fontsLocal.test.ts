import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const fontsSource = readFileSync(join(root, "src/lib/fonts.ts"), "utf8");
const layoutSource = readFileSync(join(root, "src/app/layout.tsx"), "utf8");

for (const [face, weight] of [
  ["Regular", "400"],
  ["Medium", "500"],
  ["SemiBold", "600"],
  ["Bold", "700"],
] as const) {
  const relativePath = `public/fonts/GoogleSans/GoogleSans-${face}.woff2`;
  const absolutePath = join(root, relativePath);

  assert.ok(existsSync(absolutePath), `${relativePath} must exist`);
  assert.ok(statSync(absolutePath).size < 200_000, `${relativePath} must remain a web-sized subset`);
  assert.ok(fontsSource.includes(`GoogleSans-${face}.woff2`), `${face} must be registered`);
  assert.match(
    fontsSource,
    new RegExp(`GoogleSans-${face}\\.woff2"[\\s\\S]*?weight: "${weight}"[\\s\\S]*?style: "normal"`),
    `${face} must be registered as normal ${weight}`,
  );
}

// All four faces are fetched on a first visit, so their sum is what a reader pays (#1409).
const googleSansBytes = ["Regular", "Medium", "SemiBold", "Bold"].reduce(
  (sum, face) => sum + statSync(join(root, `public/fonts/GoogleSans/GoogleSans-${face}.woff2`)).size,
  0,
);
assert.ok(googleSansBytes < 170_000, `Google Sans faces total ${googleSansBytes} bytes`);
assert.ok(fontsSource.includes('variable: "--font-google-sans"'));
assert.ok(!fontsSource.includes('variable: "--font-ntsomic"'));
assert.ok(!fontsSource.includes("SourceSerifPro-"));
for (const [face, weight, style] of [["Regular", "400", "normal"], ["Bold", "700", "normal"], ["Italic", "400", "italic"], ["BoldItalic", "700", "italic"]] as const) {
  const file = `public/fonts/PT_Serif-Web-${face}.woff2`;
  assert.ok(existsSync(join(root, file)), `${file} must exist`);
  assert.ok(fontsSource.includes(`PT_Serif-Web-${face}.woff2`), `${face} must be registered`);
  assert.ok(statSync(join(root, file)).size < 130_000, `${face} must stay within the WOFF2 budget`);
  assert.match(fontsSource, new RegExp(`PT_Serif-Web-${face}\\.woff2"\\s*,\\s*weight: "${weight}"\\s*,\\s*style: "${style}"`));
  assert.ok(existsSync(join(root, `public/fonts/PT_Serif-Web-${face}.ttf`)), "retain original signed source");
}
assert.doesNotMatch(fontsSource, /PT_Serif-Web-.*\.ttf/);
assert.ok(layoutSource.includes('"--font-sans"'));
assert.ok(layoutSource.includes('getBrandFontStack("Google Sans")'));
assert.ok(!layoutSource.includes("--font-ntsomic"));
assert.ok(layoutSource.includes("ptSerif.variable"));
assert.ok(!layoutSource.includes("fonts.googleapis.com"));
assert.ok(!layoutSource.includes("fonts.gstatic.com"));
assert.ok(!existsSync(join(root, "src/lib/fontsRuntime.ts")));
assert.ok(!existsSync(join(root, "src/lib/fontsRuntime.test.ts")));
assert.match(
  readFileSync(join(root, "public/fonts/GoogleSans/OFL.txt"), "utf8"),
  /SIL OPEN FONT LICENSE Version 1\.1/,
);

console.log("Google Sans and PT Serif local delivery contracts: OK");
