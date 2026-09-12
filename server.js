/* ────────── yawr ──────────────────────────────────────────────────────
 *
 * Yet Another Webpage Renderer
 * 
 * Copyright (C) 2026 Pietro Giannini
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 * 
 * ─────────────────────────────────────────────────────────────────────*/


import http from "node:http";

const MICROLINK_ENDPOINT = "https://api.microlink.io/";
const MICROLINK_API_KEY = process.env.MICROLINK_API_KEY; // opzionale, per rate limit più alti

const DEFAULTS = { width: 1280, height: 800 };
const LIMITS = { width: [100, 3000], height: [100, 3000] };

function parseIntParam(value, fallback, [min, max]) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

function sendJsonError(res, status, message) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ error: message }));
}

const server = http.createServer(async (req, res) => {
  if (req.method !== "GET") {
    return sendJsonError(res, 405, "Metodo non consentito, usare GET.");
  }

  const reqUrl = new URL(req.url, `http://${req.headers.host}`);

  // evita di consumare la quota Microlink per la richiesta automatica del favicon
  if (reqUrl.pathname === "/favicon.ico") {
    res.writeHead(204);
    return res.end();
  }

  const params = reqUrl.searchParams;

  const targetUrlRaw = params.get("url");
  if (!targetUrlRaw) {
    return sendJsonError(res, 400, "Parametro 'url' mancante.");
  }

  let targetUrl;
  try {
    targetUrl = new URL(targetUrlRaw);
  } catch {
    return sendJsonError(res, 400, "Parametro 'url' non valido.");
  }
  if (!["http:", "https:"].includes(targetUrl.protocol)) {
    return sendJsonError(res, 400, "Il parametro 'url' deve usare http o https.");
  }

  const width = parseIntParam(params.get("width"), DEFAULTS.width, LIMITS.width);
  if (width === null) {
    return sendJsonError(
      res,
      400,
      `Parametro 'width' non valido (intero tra ${LIMITS.width[0]} e ${LIMITS.width[1]}).`
    );
  }

  const height = parseIntParam(params.get("height"), DEFAULTS.height, LIMITS.height);
  if (height === null) {
    return sendJsonError(
      res,
      400,
      `Parametro 'height' non valido (intero tra ${LIMITS.height[0]} e ${LIMITS.height[1]}).`
    );
  }

  const formatParam = (params.get("format") || "png").toLowerCase();
  if (!["png", "jpg"].includes(formatParam)) {
    return sendJsonError(res, 400, "Parametro 'format' deve essere 'png' o 'jpg'.");
  }
  const microlinkType = formatParam === "jpg" ? "jpeg" : "png";
  const contentType = formatParam === "jpg" ? "image/jpeg" : "image/png";

  const upstream = new URL(MICROLINK_ENDPOINT);
  upstream.searchParams.set("url", targetUrl.toString());
  upstream.searchParams.set("screenshot", "true");
  upstream.searchParams.set("meta", "false");
  upstream.searchParams.set("embed", "screenshot.url");
  upstream.searchParams.set("screenshot.type", microlinkType);
  upstream.searchParams.set("viewport.width", String(width));
  upstream.searchParams.set("viewport.height", String(height));
  upstream.searchParams.set("viewport.deviceScaleFactor", "1");
  if (MICROLINK_API_KEY) {
    upstream.searchParams.set("apiKey", MICROLINK_API_KEY);
  }

  try {
    const upstreamRes = await fetch(upstream.toString());
    const upstreamContentType = upstreamRes.headers.get("content-type") || "";

    if (!upstreamRes.ok || !upstreamContentType.startsWith("image/")) {
      let detail = "";
      try {
        detail = await upstreamRes.text();
      } catch {
        // ignora
      }
      console.error("Errore dal servizio di screenshot:", upstreamRes.status, detail);
      return sendJsonError(res, 502, "Impossibile generare lo screenshot per l'URL richiesto.");
    }

    const buffer = Buffer.from(await upstreamRes.arrayBuffer());
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": buffer.length,
      "Cache-Control": "public, max-age=3600",
    });
    res.end(buffer);
  } catch (err) {
    console.error(err);
    sendJsonError(res, 502, "Errore durante il recupero dello screenshot.");
  }
});

const port = process.env.PORT || 8000;
server.listen(port, () => {
  console.log(`In ascolto sulla porta ${port}`);
});
