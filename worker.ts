/**
 * yawr — Yet Another Webpage Renderer, per Cloudflare Workers.
 * Restituisce lo screenshot di una pagina web, prodotto con Cloudflare Browser Run.
 *
 * Copyright (C) 2026 Pietro Giannini
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * GET /?url=<https_url>&width=1280&height=800&format=png|jpg
 * GET /   stato del servizio e domini autorizzati
 *
 * Si fotografano solo pagine https:// il cui dominio è nella whitelist (variabile
 * d'ambiente ALLOWED_DOMAINS, domini separati da virgola): senza, chiunque conosca
 * l'indirizzo potrebbe consumare la quota gratuita. La whitelist riguarda la pagina
 * richiesta, non le risorse che essa carica.
 */

interface Env {
  ALLOWED_DOMAINS?: string;
  BROWSER: {
    quickAction(azione: "screenshot", opzioni: Record<string, unknown>): Promise<Response>;
  };
}

const PREDEFINITI = { width: 1280, height: 800 };
const LIMITI: [number, number] = [100, 3000];
const ATTESA_MS = 30_000; // tempo massimo per il caricamento della pagina

/** "a.it, B.it" -> Set { "a.it", "b.it" }. Stessa funzione di yacp (proxy.ts). */
export function leggiWhitelist(valore: string | undefined): Set<string> {
  return new Set(
    (valore ?? "").split(",").map((d) => d.trim().toLowerCase()).filter(Boolean),
  );
}

function json(corpo: unknown, stato = 200, intestazioni: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(corpo, null, 2), {
    status: stato,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...intestazioni,
    },
  });
}

const errore = (messaggio: string, stato: number, intestazioni?: Record<string, string>) =>
  json({ error: messaggio }, stato, intestazioni);

/** Valore predefinito se il parametro manca, null se non è un intero nei limiti. */
function intero(valore: string | null, predefinito: number): number | null {
  if (!valore) return predefinito;
  const n = Number(valore);
  return Number.isInteger(n) && n >= LIMITI[0] && n <= LIMITI[1] ? n : null;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method !== "GET") return errore("Metodo non consentito, usare GET.", 405);

    const { pathname, searchParams } = new URL(req.url);
    if (pathname !== "/") return errore("Non trovato.", 404);

    const whitelist = leggiWhitelist(env.ALLOWED_DOMAINS);

    const parametro = searchParams.get("url");
    if (!parametro) {
      return json({
        status: "ok",
        service: "Webpage Renderer",
        endpoint: "/?url=<https_url>&width=1280&height=800&format=png|jpg",
        allowed_domains: [...whitelist].sort(),
        note: "To add domains: set the ALLOWED_DOMAINS environment variable.",
      });
    }

    let pagina: URL;
    try {
      pagina = new URL(parametro);
    } catch {
      return errore("Parametro 'url' non valido.", 400);
    }
    if (pagina.protocol !== "https:") return errore("Il parametro 'url' deve usare https.", 400);
    if (!whitelist.has(pagina.hostname.toLowerCase())) {
      return errore(
        `Il dominio '${pagina.hostname}' non è autorizzato: va aggiunto alla variabile ALLOWED_DOMAINS.`,
        403,
      );
    }

    const width = intero(searchParams.get("width"), PREDEFINITI.width);
    const height = intero(searchParams.get("height"), PREDEFINITI.height);
    if (width === null || height === null) {
      return errore(`'width' e 'height' devono essere interi tra ${LIMITI[0]} e ${LIMITI[1]}.`, 400);
    }

    const formato = (searchParams.get("format") || "png").toLowerCase();
    if (formato !== "png" && formato !== "jpg") {
      return errore("Parametro 'format' deve essere 'png' o 'jpg'.", 400);
    }

    let immagine: Response;
    try {
      immagine = await env.BROWSER.quickAction("screenshot", {
        url: pagina.toString(),
        viewport: { width, height, deviceScaleFactor: 1 },
        screenshotOptions: { type: formato === "jpg" ? "jpeg" : "png" },
        // si scatta quando la rete è ferma: le mappe si disegnano dopo il caricamento
        gotoOptions: { waitUntil: "networkidle0", timeout: ATTESA_MS },
      });
    } catch (e) {
      console.error("Browser Run:", e);
      return errore("Errore durante la generazione dello screenshot.", 502);
    }

    if (immagine.status === 429) {
      console.warn("Browser Run: limite raggiunto", (await immagine.text()).slice(0, 300));
      return errore(
        "Limite gratuito raggiunto: uno screenshot ogni 10 secondi, 10 minuti di browser al giorno.",
        429,
        { "Retry-After": immagine.headers.get("Retry-After") ?? "10" },
      );
    }
    if (!immagine.ok || !(immagine.headers.get("Content-Type") ?? "").startsWith("image/")) {
      console.error("Browser Run:", immagine.status, (await immagine.text()).slice(0, 300));
      return errore("Impossibile generare lo screenshot per l'URL richiesto.", 502);
    }

    return new Response(immagine.body, {
      headers: {
        "Content-Type": formato === "jpg" ? "image/jpeg" : "image/png",
        "Cache-Control": "public, max-age=3600",
      },
    });
  },
};
