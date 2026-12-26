import assert from "node:assert/strict";
import { clearStatisticsCache, fetchStatistics } from "./statisticsCache";

async function main() {
  let calls = 0;
  let status = 200;
  globalThis.fetch = (async () => new Response(JSON.stringify({ n: ++calls }), { status })) as typeof fetch;
  let now = 1_000;
  Date.now = () => now;
  const get = async (url: string, reuse = true) => (await fetchStatistics(url, { reuse })).body;

  assert.deepEqual(await get("/a"), { n: 1 });
  assert.deepEqual(await get("/a"), { n: 1 }, "повтор берётся из памяти");
  assert.deepEqual(await get("/b"), { n: 2 }, "другой период — свой запрос");
  now += 60_001;
  assert.deepEqual(await get("/a"), { n: 3 }, "через минуту запрос повторяется");
  clearStatisticsCache();
  assert.deepEqual(await get("/a"), { n: 4 }, "после очистки запрос повторяется");
  assert.deepEqual(await get("/a", false), { n: 5 }, "админка всегда спрашивает сервер");
  status = 500;
  assert.equal((await fetchStatistics("/c", { reuse: true })).ok, false);
  status = 200;
  assert.deepEqual(await get("/c"), { n: 7 }, "ошибка не запоминается");
  console.log("statisticsCache: OK");
}

void main();
