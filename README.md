# yawr
Yet Another Webpage Renderer, with a little help of Claude Code

Servizio che restituisce lo screenshot di una pagina web. Gira su Cloudflare Workers e usa Browser Run, senza chiavi né servizi esterni. Fotografa solo i domini elencati nella variabile d'ambiente `ALLOWED_DOMAINS`.

## Uso

```
https://yawr.<sottodominio>.workers.dev/?url=<https_url>&width=700&height=900&format=png
```

| Parametro | Significato |
|---|---|
| `url` | pagina da fotografare, `https://`. Se contiene `&`, va codificato |
| `width`, `height` | da 100 a 3000, predefiniti 1280 × 800 |
| `format` | `png` (predefinito) o `jpg` |

Senza `url` mostra lo stato e i domini autorizzati.

| Codice | Significato |
|---|---|
| 400 | parametro mancante o non valido |
| 403 | dominio non in whitelist |
| 429 | limite gratuito raggiunto |
| 502 | pagina non caricata entro 30 secondi o errore del browser |

Limiti del piano gratuito: 10 minuti di browser al giorno, uno screenshot ogni 10 secondi.

## Pubblicazione su Cloudflare Workers

1. Dashboard Cloudflare → **Workers & Pages** → **Create application** → **GitHub** → repo `yawr`.
2. Nome del progetto `yawr`, ramo `main`, comando di build vuoto, comando di deploy `npx wrangler deploy`.
3. **Save and Deploy**. Da qui in poi ogni push su `main` pubblica.
4. Worker `yawr` → **Settings** → **Variables and Secrets** → **Add**: tipo *Text*, nome `ALLOWED_DOMAINS`, valore `dominio1.it,dominio2.it` → **Deploy**.

Per cambiare la whitelist si ripete il punto 4. Non togliere `"keep_vars": true` da `wrangler.jsonc`: senza, ogni pubblicazione cancella le variabili della dashboard.

## File

| File | Contenuto |
|---|---|
| `worker.ts`, `wrangler.jsonc` | servizio e configurazione per Cloudflare Workers |
| `worker.test.mjs` | test: `node --test` (Node 22.18 o successivo) |
| `server.js` | versione precedente (microlink.io) per Deno Deploy, da eliminare a migrazione conclusa |

## Licenza

GPL-3.0-or-later, vedi `LICENSE`.
