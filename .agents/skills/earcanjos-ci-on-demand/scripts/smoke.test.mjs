// node --test: the smoke check (earcanjos-ci-on-demand).
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { check, normalize, table } from "./smoke.mjs";

function serve(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler).listen(0, "127.0.0.1", () => {
      resolve({ base: `http://127.0.0.1:${server.address().port}`, close: () => server.close() });
    });
  });
}

const fast = { attempts: 2, delayMs: 10, timeoutMs: 500 };

test("normalize: strings and objects, drops entries without a url", () => {
  assert.deepEqual(normalize(["https://a", { url: "https://b", contains: "x" }, {}]), [
    { url: "https://a" },
    { url: "https://b", contains: "x" },
  ]);
});

test("check: ok on 200 and after a redirect, fails on 500 and missing text", async () => {
  const s = await serve((req, res) => {
    if (req.url === "/go") return res.writeHead(302, { location: "/" }).end();
    if (req.url === "/boom") return res.writeHead(500).end();
    res.end("<title>Inquerito</title>");
  });
  try {
    assert.equal((await check({ url: `${s.base}/` }, fast)).ok, true);
    assert.equal((await check({ url: `${s.base}/go`, contains: "Inquerito" }, fast)).ok, true);
    const boom = await check({ url: `${s.base}/boom` }, fast);
    assert.deepEqual([boom.ok, boom.detail, boom.attempts], [false, "HTTP 500", 2]);
    assert.match((await check({ url: `${s.base}/`, contains: "nope" }, fast)).detail, /not found/);
  } finally {
    s.close();
  }
});

test("check: retries until the site answers", async () => {
  let calls = 0;
  const s = await serve((req, res) => res.writeHead(++calls < 2 ? 503 : 200).end());
  try {
    const r = await check({ url: s.base }, fast);
    assert.deepEqual([r.ok, r.attempts], [true, 2]);
  } finally {
    s.close();
  }
});

test("check: a refused connection fails without throwing", async () => {
  const r = await check({ url: "http://127.0.0.1:9" }, { ...fast, attempts: 1 });
  assert.equal(r.ok, false);
});

test("table: one row per URL", () => {
  assert.match(table([{ ok: false, url: "u", detail: "HTTP 500", attempts: 3 }]), /\| FAIL \| u \| HTTP 500 \| 3 \|/);
});
