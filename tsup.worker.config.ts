import { defineConfig } from "tsup";

/**
 * Builds the Operations Center worker plus narrow production operations
 * entrypoints into dist/. Next's `next build` does not compile these — they
 * are separate, plain Node processes shipped in the same image.
 *
 * Third-party deps (prisma client, pg, ...) stay external: the Docker
 * runner image already copies the full (unpruned) node_modules from the
 * builder stage, so requiring them at runtime needs no bundling here.
 */
export default defineConfig({
  entry: {
    "worker/index": "src/worker/index.ts",
    "ops/resync-event-sessions-from-schedule-json":
      "scripts/resync-event-sessions-from-schedule-json.ts",
    "ops/reconcile-abws-published-schedules":
      "scripts/reconcile-abws-published-schedules.ts",
    "ops/legacy-routes-to-articles-cutover":
      "scripts/legacy-routes-to-articles-cutover.ts",
    "ops/legacy-editorial-routes-to-articles-migration":
      "scripts/legacy-editorial-routes-to-articles-migration.ts",
    "ops/legacy-routes-current-to-articles-migration":
      "scripts/legacy-routes-current-to-articles-migration.ts",
    "ops/legacy-routes-current-to-articles-cutover":
      "scripts/legacy-routes-current-to-articles-cutover.ts",
    "ops/inbox-purge-smoke": "scripts/ops/inbox-purge-smoke.ts",
    "ops/identity-retention-disclose": "scripts/privacy/identity-retention-disclose.ts",
    "ops/legacy-routes-article-media-backfill":
      "scripts/legacy-routes-article-media-backfill.ts",
    "ops/family-core-backfill": "scripts/family-core-backfill.ts",
    "ops/seed-day-scenario-mocks": "scripts/ops/seed-day-scenario-mocks.ts",
  },
  format: ["cjs"],
  platform: "node",
  target: "node22",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  splitting: false,
  dts: false,
  skipNodeModulesBundle: true,
  // Next uses server-only to reject imports from the client module graph.
  // These entrypoints run exclusively in plain Node, where the package's
  // default export throws. Consume only this marker inside this bundle;
  // Next.js and all other dependency resolution remain unchanged.
  noExternal: ["server-only"],
  esbuildPlugins: [
    {
      name: "standalone-node-server-only-marker",
      setup(build) {
        build.onResolve({ filter: /^server-only$/ }, () => ({
          path: "server-only",
          namespace: "standalone-node-server-only",
        }));
        build.onLoad({ filter: /.*/, namespace: "standalone-node-server-only" }, () => ({
          contents: "",
          loader: "js",
        }));
      },
    },
  ],
  tsconfig: "tsconfig.json",
});
