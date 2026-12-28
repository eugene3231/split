# Receipt Scanning

`src/features/receipt-scanner/` owns scanning end to end: the model call, the response schema, and scan orchestration. The model is called straight from the browser, so there is no backend to hold a key — the user supplies one, and it reaches `sessionStorage` at most, never `localStorage`.

- **Structured output over prompting.** The prompt stays deliberately minimal; the response schema constrains the model to the exact JSON shape. When extraction is wrong, tighten the schema before reaching for prose.
- **One Zod schema, two jobs.** It is converted to JSON Schema for the request, then used again to validate what comes back. Keep most fields nullable so the model returns `null` rather than hallucinating a value.
- **Normalize after parsing.** Charge detection (`enabled`, `amount`, `percent`, `confidence`, `source`) is derived once the response is parsed: `enabled` is inferred true when `amount` or `percent` is non-zero, whatever the model returned.
- **Send a smaller photo.** `shrinkPhoto` turns a photo over 3072 px into a JPEG of at most that size, because Google scales a larger one down to it anyway. It works once per file, in a worker, starting when the photo is picked. A PDF, a small photo, a very narrow slip, a file the browser cannot decode, or a result that is no smaller goes up as picked. The JPEG carries no camera data, so the photo's location stays on the phone. The page previews the same small photo (`useReceiptPreview`): opening the full one as well takes more memory than an old phone may have.
- **Name an untyped file by its extension.** Some phones pick a HEIC photo with no type. `scanMimeType` labels it, so Gemini is not told it is a JPEG.
- **Stop a scan nobody waits for.** `useReceiptImport` aborts the request as soon as its photo is no longer on its receipt, however that came about, and a late reply is dropped. A new way to change a receipt needs no code for this.
- **Limit silence, not time.** `api/postToGemini.ts` ends a request when no byte has moved either way for three minutes, the wait Google's own web SDK uses. A slow upload that still moves is never cut, and time that the phone spends asleep does not count.
- **Tests never hit the network.** Mock the API module at its boundary.
