/*
 * yawr — test senza rete, con un browser simulato. Esecuzione: node --test (Node 22.18 o successivo)
 * Copyright (C) 2026 Pietro Giannini
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.ts";

const png = () => new Response("IMG", { headers: { "content-type": "image/png" } });

function prepara(risposta = png, domini = "Mappe.esempio.it, altro.it") {
  const chiamate = [];
  const env = {
    ALLOWED_DOMAINS: domini,
    BROWSER: { quickAction: async (a, o) => { chiamate.push([a, o]); return risposta(); } },
  };
  return { chiamate, get: (q, o) => worker.fetch(new Request("https://y/" + q, o), env) };
}

test("screenshot con le opzioni richieste", async () => {
  const { chiamate, get } = prepara();
  const r = await get("?width=700&height=900&url=https://mappe.esempio.it/print.html?file=https://dati.it/20261229.json%26fase=tomorrow");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/png");
  assert.equal(await r.text(), "IMG");
  const [azione, o] = chiamate[0];
  assert.equal(azione, "screenshot");
  // forma usata da yabv: url non codificato, con "&" interno scritto %26
  assert.equal(o.url, "https://mappe.esempio.it/print.html?file=https://dati.it/20261229.json&fase=tomorrow");
  assert.deepEqual(o.viewport, { width: 700, height: 900, deviceScaleFactor: 1 });
  assert.equal(o.screenshotOptions.type, "png");
});

test("jpg e dimensioni predefinite", async () => {
  const { chiamate, get } = prepara();
  assert.equal((await get("?format=JPG&url=https://altro.it/")).headers.get("content-type"), "image/jpeg");
  assert.equal(chiamate[0][1].screenshotOptions.type, "jpeg");
  assert.deepEqual(chiamate[0][1].viewport, { width: 1280, height: 800, deviceScaleFactor: 1 });
});

test("richieste rifiutate senza usare il browser", async () => {
  const { chiamate, get } = prepara();
  const casi = {
    "?url=https://cattivo.it/": 403, "?url=https://mappe.esempio.it.cattivo.it/": 403,
    "?url=https://altro.it@cattivo.it/": 403, "?url=http://altro.it/": 400, "?url=boh": 400,
    "?url=https://altro.it/&width=50": 400, "?url=https://altro.it/&height=9999": 400,
    "?url=https://altro.it/&width=12.5": 400, "?url=https://altro.it/&format=gif": 400, "favicon.ico": 404,
  };
  for (const [q, stato] of Object.entries(casi)) assert.equal((await get(q)).status, stato, q);
  assert.equal((await get("?url=https://altro.it/", { method: "POST" })).status, 405);
  assert.equal((await prepara(png, undefined).get("?url=https://cattivo.it/")).status, 403);
  assert.equal(chiamate.length, 0);
});

test("whitelist assente: tutto rifiutato", async () => {
  const env = { BROWSER: { quickAction: () => assert.fail("non deve essere chiamato") } };
  assert.equal((await worker.fetch(new Request("https://y/?url=https://altro.it/"), env)).status, 403);
});

test("stato del servizio", async () => {
  assert.deepEqual((await (await prepara().get("")).json()).allowed_domains, ["altro.it", "mappe.esempio.it"]);
});

test("limite raggiunto ed errori del browser", async () => {
  const u = "?url=https://altro.it/";
  const r = await prepara(() => new Response("{}", { status: 429, headers: { "retry-after": "7" } })).get(u);
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("retry-after"), "7");
  assert.equal((await prepara(() => new Response("{}", { status: 500 })).get(u)).status, 502);
  assert.equal((await prepara(() => Response.json({})).get(u)).status, 502);
  assert.equal((await prepara(() => { throw new Error("x"); }).get(u)).status, 502);
});
