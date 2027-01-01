# GOG/Epic/Amazon popup failure: fallback when window.open is unavailable

## Problem
- Connect GOG shows `window.open is not a function`.
- Connect Epic (the user's "EPG") does nothing visible.
- Both are popup-based OAuth flows: open the provider's sign-in in a popup, then collect the redirect URL/code by paste because the providers do not allow a custom redirect URI.
- Confirmed with user: EPG means Epic Games. This repo has no EPG integration.

## Root cause
- `public/js/app.js:1004` `linkPlatform()`. GOG at 1024-1031, Epic at 1032-1035, and Amazon at 1036-1043 all call `window.open`.
- In a normal browser tab `window.open` exists. The error means it is not callable in the page's JavaScript context: in-app browser/webview, embedded/sandboxed frame, browser extension/privacy tool replacing/removing it, or a non-browser runtime.
- GOG's call is inside `api.loginGog().then` (`public/js/app.js:1026-1031`), so the throw is caught and shown as the form error (including the raw message).
- Epic's call is synchronous and unguarded (`public/js/app.js:1034`), so the same throw escapes the click handler. There is no UI feedback; only the console shows the error. This explains the two different symptoms.
- Secondary issue: GOG awaits `api.loginGog()` before opening the popup, so the popup is not opened in the click gesture and can be blocked by popup blockers even when popups work.

## Decisions (confirmed with user)
- EPG = Epic Games.
- Fix covers GOG, Epic, and Amazon (same popup pattern).
- When `window.open` is missing, blocked, or throws: keep the app open, show the generated sign-in URL in a copyable field with a Copy button and instructions, and keep the existing paste-the-landing-URL/JSON flow. Do not navigate the same tab automatically.
- Open the GOG popup synchronously in the click handler (make `api.loginGog` a plain function; it has no awaits). Epic is already synchronous. Amazon remains async (PKCE digest) but uses the same guarded helper/fallback.
- Show a friendly message; keep the raw error for the console only. Do not prefill the landing-code input with the sign-in URL.

## Data flow (current)
Click Connect -> `linkPlatform` -> `ensurePasteSurface(kind)` -> build auth URL (state in `sessionStorage`) -> `window.open` popup -> provider sign-in -> redirect to `embed.gog.com/on_login_success?code=...&state=...` or Epic's JSON page with `authorizationCode` -> user pastes into `#kind-code` -> `submitPaste` -> `api.exchange*` -> scan.

## Design
Add one helper, e.g. `openAuthPopup(url, name, kind, message)`:
1. `ensurePasteSurface(kind)`.
2. If `typeof window.open !== "function"`, the call throws, or the result is null/undefined -> `showAuthFallback(kind, url, message)`; return false.
3. Otherwise open the popup and return true.

`showAuthFallback(kind, url, message)`:
- Inside the existing `<details id="kind-paste">`, add/reuse a block containing: the message, a read-only input with the `url`, a Copy button (`navigator.clipboard.writeText` with a manual-select fallback; reuse the clipboard pattern at `public/js/app.js:1410`), and a note: "Open this link in a new tab, sign in, then copy the URL/JSON you land on and paste it below."
- Leave `#kind-code` and its Link button untouched.

Refactor:
- GOG: `const url = api.loginGog(); openAuthPopup(url, "gog-link", "gog", ...)`. Make `api.loginGog` a plain function (remove `async`; it has no awaits).
- Epic: `openAuthPopup(api.loginEpic(), "epic-link", "epic", ...)`.
- Amazon: `api.loginAmazon().then(({ url }) => openAuthPopup(url, "amazon-link", "amazon", ...)).catch(...)`; the helper handles missing/blocked/throw, the catch handles build errors.
- Remove the old duplicate popup-open code and raw error strings.

## Tasks (ordered)
1. Add the fallback block UI and a delegated copy action (view.js or app.js; reuse styling/clipboard pattern). Ensure it works with the dom-stub.
2. Add `openAuthPopup`; refactor the GOG/Epic/Amazon branches; make `api.loginGog` sync.
3. Add/update tests in `tests/js/app.test.mjs`:
   - `window.open` undefined: GOG and Epic clicks open no popup, show fallback, auth URL present, copy button present, no uncaught error; landing-code input intact.
   - `window.open` returns null: same fallback (popup blocked).
   - `window.open` throws: caught, fallback shown.
   - Normal popup: existing GOG/Epic/Amazon popup tests still pass with correct URLs/state; GOG popup opens synchronously (assert `env.opened` immediately after click, before `settle`).
   - Paste flow still works after fallback (keep/seed state, paste a valid landing URL/JSON, exchange, scan) or at least `submitPaste` reaches the exchange.
4. Update the popup-blocked/fallback copy so it explains the manual open/paste steps.

## Validation
- `npm test` (`node --test tests/js/*.test.mjs`).
- Manual in a normal browser: GOG/Epic/Amazon popups still work; paste flows complete.
- Simulate the failure: in DevTools set `window.open = undefined` (or use an in-app browser/sandboxed iframe/embedded preview) and click Connect GOG/Epic/Amazon: fallback shows the sign-in URL + Copy, no uncaught console error; paste the landing URL/JSON still links the account.
- Check the Amazon async gap: if its popup is still blocked by the async PKCE step, the fallback must appear. Consider a follow-up only if the user reports it.

## Risks / notes
- If the runtime cannot open any new tab at all (e.g., a locked webview), the URL/copy fallback is the best the app can do; the UI should say so.
- Clipboard may be unavailable/permission-denied: fall back to selecting the read-only input or showing the URL for manual copy.
- Amazon's popup opens after an async digest; popup blockers may still block it. The fallback covers this; making it fully synchronous would need a sync SHA-256 and is out of scope unless reported.
- OAuth state stays in `sessionStorage`; the fallback does not consume it. The pasted landing URL must carry the same state (existing check at `public/js/app.js:1167-1174`).
- Steam (`window.location.href`) and PSN (typed ID) are out of scope; they do not use `window.open`.
- No backend/data migration: tokens remain `localStorage`, OAuth state `sessionStorage`; deploy as a static JS change.

## Non-goals
- Do not change Epic's OAuth state behavior or the Amazon PKCE flow in this pass.
- Do not auto-open an anchor in the same tab; the chosen fallback is a copyable URL.
