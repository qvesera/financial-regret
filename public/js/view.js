/** DOM builders. textContent only — never innerHTML with user data. */
import { money, symbol, hours, perHour, pricePerHour, CURRENCIES } from "./format.js";
import { estimatePlusSpend } from "./plus.js";
import { TIER_LABEL, coverHue, headline as buildHeadline, sharedVerdict, whatIf, contentPct, lensOf } from "./verdict.js";
import { renderVerdictToy, repaintVerdictToy } from "./arcade.js";
import { CARD_W, CARD_H, exportKinds, kindLabel, rupeeSvg, pixelCapRatio } from "./export.js";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Games per page in the table/grid. Big enough that small libraries never
 *  see a pager, small enough that a filter keystroke re-renders 24 nodes
 *  instead of 892. */
export const PAGE_SIZE = 24;

/** Windowed page numbers: first, last, and the neighbours of the current
 *  page, with "…" where a run is skipped. 38 pages at page 14 reads
 *  [1, "…", 13, 14, 15, "…", 38] — jump targets without a 38-button strip.
 * Seven pages or fewer are all shown outright. */
export function pageWindow(cur, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out = [1];
  const lo = Math.max(2, cur - 1);
  const hi = Math.min(pages - 1, cur + 1);
  if (lo > 2) out.push("…");
  for (let p = lo; p <= hi; p += 1) out.push(p);
  if (hi < pages - 1) out.push("…");
  out.push(pages);
  return out;
}

/** Inline SVG icons. No icon font (the CSP allows no external font host) and
 *  no emoji standing in for a control; stroke:currentColor follows the theme. */
const ICON_PATHS = {
  close: "M6 6l12 12M18 6 6 18",
  dots: "M12 5h.01M12 12h.01M12 19h.01",
  list: "M4 6h16M4 12h16M4 18h16",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  check: "M5 13l4 4L19 7",
  alert: "M12 4 2 20h20L12 4ZM12 10v5M12 18h.01",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3 2",
};

function icon(name, size = 16) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", ICON_PATHS[name] || ICON_PATHS.dots);
  svg.appendChild(path);
  return svg;
}

/** Which lens judged this row, for display — null until the library holds
 *  enough lengths to compare against. That is deliberate: in a rate-only
 *  library (and every test fixture) badges and markers stay exactly as bare
 *  as they have always been, and the marker only appears once the ambiguity
 *  it disambiguates actually exists. */
function lensFor(contentBench, game) {
  if (!contentBench || (contentBench.samples || 0) < 3) return null;
  return lensOf(game, contentBench);
}

/** Verdict pill. Colour comes from the tier class, never an inline style, so
 *  the light theme can override every one of them in CSS. When a content
 *  benchmark exists, a graded badge also names the axis that judged it —
 *  "Regret · content" and "Regret · ₹/h" are not the same claim. */
function tierBadge(tier, lens) {
  const t = tier || "nodata";
  const b = document.createElement("span");
  b.className = `badge badge-${t}`;
  b.setAttribute("data-tier", t);
  const graded = t === "worth" || t === "fair" || t === "regret";
  const suffix = lens && graded
    ? (lens === "content" ? " · content" : " · ₹/h")
    : "";
  b.textContent = (TIER_LABEL[t] || t) + suffix;
  return b;
}

/** Plain-language explanation of what a tier actually means — the drawer is
 *  where the maths gets said out loud. The content lens explains itself in
 *  content words; the rate lens keeps the quartile wording it always had. */
function tierNote(tier, lens) {
  if (lens === "content") {
    if (tier === "worth") return "Finished — at or above your library's top quartile of content consumed.";
    if (tier === "fair") return "More than a quarter of a typical game played — in line with how you usually finish.";
    if (tier === "regret") return "Less of it consumed than your library's first quartile — a length you barely touched.";
  }
  if (tier === "notsold") return "The store no longer sells it, so there is no price to read — and there never will be.";
  if (tier === "app") return "Not a store title at all — a streaming app in your library, so no price exists to miss.";
  if (tier === "worth") return "Cheaper per hour than your library's first quartile.";
  if (tier === "fair") return "In line with what you usually pay per hour.";
  if (tier === "regret") return "Above your library's median cost per hour.";
  if (tier === "untouched") return "Bought but never really played.";
  if (tier === "free") return "Cost nothing — no spend to weigh, so no bargain and no regret.";
  if (tier === "unknown") return "Not enough priced games yet to place this one.";
  return "No price recorded, so there is nothing to judge.";
}

/** What the price line says when there is no price. Three different facts
 *  used to wear the same dash, and only one of them is a failure: the store
 *  stopped selling it, it was never a store title, or we simply could not
 *  find out. A Plus catalogue title says so even when it is unpriced --
 *  "included" is the answer a subscriber is actually reading for. */
/** The visitor's own PlayStation Plus total: an amount, the currency they
 *  typed it in (kept, so the number never changes meaning when the display
 *  currency does) and the year it started. Nothing derives from it. */
function paidPlusFigure() {
  try {
    const amount = Number(localStorage.getItem("ps_plus_amount"));
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return {
      amount,
      currency: localStorage.getItem("ps_plus_currency") || "ZAR",
      since: localStorage.getItem("ps_plus_since") || "",
    };
  } catch {
    return null;
  }
}

function priceText(game, price, currency) {
  if (typeof price === "number") return money(price, currency);
  if (game && game.notSold) return "Unlisted";
  if (game && game.conceptId == null && game.platform === "PlayStation") return "App";
  if (game && game.plusIncluded) return "PS Plus";
  return "—";
}

/** What the keys card says, read from what /api/config reported. Pure, so
 *  the builder and the updater that runs later cannot drift into two
 *  different stories about the same instance: the card builds before the
 *  config lands, then repaints from this same function. */
function keysCopy(server) {
  const shared = (name) => Boolean(
    server && !server.requireUserKeys && server.keys && server.keys[name]);
  const pricing = shared("itad");
  return {
    tag: pricing ? "optional" : "needed for pricing",
    blurb: pricing
      ? "Bring your own keys to use your own rate-limit quota instead of the "
        + "shared server key. Stored only in this browser and sent only with "
        + "your own requests."
      : "This server has no shared IsThereAnyDeal key, so prices will not "
        + "load until you save your own below. Stored only in this browser "
        + "and sent only with your own requests.",
    steamHint: shared("steam")
      ? "only if the shared Steam key is rate-limited"
      : "this server has no shared Steam key — needed to read Steam playtime",
  };
}

/** Explanations for every number on the dashboard.
 *
 *  Written from computeRegret() and comparators() rather than from the labels
 *  on screen: several labels are deliberately terse ("of known value", "on
 *  record") and two of them are looser than the maths. Keyed by element id so a
 *  tip cannot exist without its copy — infoTip() returns nothing otherwise. */
const METRIC_TIPS = {
  // Attached to the .micro label, not to #hero-spend: that element's
  // textContent is pinned by tests and must stay a bare figure.
  "hero-spend": "Your whole library repriced at today's cheapest price for each "
    + "game — what buying it all again would cost right now. It is not what you "
    + "paid: no connected store reports purchase history. Games with no price "
    + "found count as zero, so a library of unpriced titles reads low.",
  "hero-line": "The percentage is how much of your library you've actually "
    + "touched. 'Worst buy' is your least-consumed game where a typical length "
    + "is known, otherwise the most expensive hour: highest price per hour "
    + "among games with at least an hour of play.",
  "kpi-plus": "What your library would cost if PlayStation Plus did not cover "
    + "it — the sum of today's prices for the owned titles the store lists as "
    + "included. A snapshot of Sony's catalogue, not of your subscription: it "
    + "moves when the catalogue does, and it is deliberately NOT subtracted "
    + "from Re-buy cost, because verdicts compare PlayStation and Steam rows "
    + "on one basis.",
  "kpi-paid": "Your own figure: what you have actually paid for PlayStation "
    + "Plus since the year you entered. When you have not entered one, the "
    + "card shows an estimate instead — and it is an upper bound, labelled "
    + "“at most”: it assumes you have subscribed since your account's first "
    + "played title, billed monthly at today's Essential 1-month price for "
    + "every month of it. Annual plans cost less and Sony's prices were lower "
    + "for most of that period, so the real figure sits below this, never "
    + "above; PS3/Vita-era play is invisible to the scan, which is the one "
    + "thing that pushes it the other way for an older account. Nothing here "
    + "is calculated from either number — both sit beside the library's "
    + "numbers rather than mixed into them, because they are sunk costs and "
    + "every other figure is a replacement cost.",
  "kpi-high": "The same library priced at each game's all-time high. Where "
    + "there is no price history, today's price stands in rather than leaving a gap.",
  "kpi-low": "The same library priced at each game's all-time low — the "
    + "cheapest these games have ever been. Falls back to today's price when "
    + "history is missing.",
  "kpi-backlog": "Today's cheapest price of the games you own but have played "
    + "for under an hour. Only games with known playtime count, so unknown-hours "
    + "titles are left out.",
  "kpi-regret": "Backlog value ÷ the value of games whose playtime you know — "
    + "the share of your known money sitting in games you have barely touched. "
    + "Games with unknown playtime are excluded from both halves.",
  "kpi-vph": "The price of everything you've actually played, divided by your "
    + "recorded hours across those games. A game you've never opened adds "
    + "neither cost nor time.",
  "kpi-hours": "Every hour the connected stores have recorded, summed. Titles "
    + "with unknown playtime add nothing — they are never counted as zero-played.",
  "kpi-dlc": "What the add-ons and expansions you own would cost at today's "
    + "cheapest price. Kept out of the other figures on purpose: DLC has no "
    + "playtime of its own (you play it inside its base game), so counting it "
    + "would make unopened base games look like the problem.",
  "rank-worst": "The games you got least out of, on whichever axis judged "
    + "them: least of a typical length consumed where you have entered one "
    + "(playtime ÷ length, lowest first), most expensive hour where you have "
    + "not (price ÷ hours, highest first). Every row shows its own number. "
    + "Only games with an hour or more of play qualify: a ten-minute session "
    + "proves nothing.",
  "rank-best": "The mirror list: most of a typical length consumed first "
    + "where you have entered one, then cheapest per hour — the most play for "
    + "the least money. Games need an hour or more of play to qualify.",
  "rank-untouched": "Unopened games ranked by what they cost, dearest first — "
    + "the biggest purchases sitting idle. Per-hour maths cannot rank them "
    + "(there are hardly any hours), so the price does. Titles whose store "
    + "never reports playtime count as untouched here too, exactly as the "
    + "verdict facet counts them.",
};

/** Two-letter placeholder for a cover that has no art (yet). */
function coverInitials(name) {
  const parts = String(name || "?").split(/[\s:]+/).filter(Boolean);
  const first = (parts[0] || "?")[0];
  const second = parts[1] ? parts[1][0] : (parts[0] || "?")[1] || "";
  return (first + second).toUpperCase();
}


const PLATFORMS = [
  {
    key: "steam",
    name: "Steam",
    platform: "Steam",
    blurb: "Playtime and current replacement price. Best data of the four.",
    cta: "Connect Steam",
    steps: [
      "Click Connect — you'll approve access on steamcommunity.com, then land right back here.",
      "We pull your playtime and price every game at today's cheapest price.",
    ],
  },
  {
    key: "gog",
    name: "GOG",
    platform: "GOG",
    blurb: "Owned games via one-click sign-in.",
    cta: "Connect GOG",
    steps: [
      "Click Connect and sign in on GOG's own page.",
      "Copy the full URL of the page you land on (embed.gog.com/…).",
      "Paste it below — we never see your password.",
    ],
  },
  {
    key: "epic",
    name: "Epic Games",
    platform: "Epic",
    blurb: "Owned games. Epic allows no custom redirect, so it takes one extra step.",
    cta: "Connect Epic",
    steps: [
      "Click Connect and sign in on Epic's own page.",
      "Copy the full JSON of the page you land on.",
      "Paste it below — the code is inside.",
    ],
  },
  {
    key: "amazon",
    name: "Amazon Luna",
    platform: "Amazon",
    blurb: "Owned Amazon Games titles from your Prime/Luna library.",
    cta: "Connect Amazon Luna",
    steps: [
      "Click Connect and sign in on Amazon's own page.",
      "Copy the full URL you land on (amazon.com/…).",
      "Paste it below. Amazon exposes no playtime, so these games are priced but left out of per-hour ratios.",
    ],
  },
  // Scaffolded, not linkable: shown so the roadmap is visible and the gap is
  // explained, but renderSources skips them and onboarding offers no button.
  {
    key: "xbox",
    name: "Xbox",
    platform: "Xbox",
    planned: true,
    tag: "not planned",
    blurb: "Owned games via Microsoft's API — unsupported today.",
    why: "Xbox has no open library API. Reading one means registering an "
      + "application with Microsoft first — an Azure app registration and a "
      + "client ID — which no visitor can do from a browser, and even "
      + "Microsoft's own API reports last-played rather than hours played, "
      + "too little for the per-hour verdicts.",
  },
  {
    key: "psn",
    name: "PlayStation",
    platform: "PlayStation",
    blurb: "Played titles, with real playtime. Sony has no official library API, so this reads what your profile already shows publicly — no sign-in, no password, no token. Prices come from the PlayStation Store itself, so no key is needed either.",
    cta: "Connect PlayStation",
    steps: [
      "Type your PSN online ID below — the name on your profile, not an email address and not an account id.",
      "Nothing is handed over: the server looks up that public profile and reads the playtime it already shows anyone.",
      "If no titles come back, set “Who can see your gaming history” to Anyone (PS5: Settings → Users and Accounts → Privacy → Gaming | Media), then scan again.",
    ],
  },
];


/** Store glyphs as single-path filled SVGs, inlined from simple-icons (CC0).
 *  A stroke icon can't draw a brand mark, so these render filled with
 *  currentColor and inherit whatever colour their context is wearing. */
const BRAND_PATHS = {
  steam: "M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z",
  gog: "M7.15 15.24H4.36a.4.4 0 0 0-.4.4v2c0 .21.18.4.4.4h2.8v1.32h-3.5c-.56 0-1.02-.46-1.02-1.03v-3.39c0-.56.46-1.02 1.03-1.02h3.48v1.32zM8.16 11.54c0 .58-.47 1.05-1.05 1.05H2.63v-1.35h3.78a.4.4 0 0 0 .4-.4V6.39a.4.4 0 0 0-.4-.4H4.39a.4.4 0 0 0-.41.4v2.02c0 .23.18.4.4.4H6v1.35H3.68c-.58 0-1.05-.46-1.05-1.04V5.68c0-.57.47-1.04 1.05-1.04H7.1c.58 0 1.05.47 1.05 1.04v5.86zM21.36 19.36h-1.32v-4.12h-.93a.4.4 0 0 0-.4.4v3.72h-1.33v-4.12h-.93a.4.4 0 0 0-.4.4v3.72h-1.33v-4.42c0-.56.46-1.02 1.03-1.02h5.61v5.44zM21.37 11.54c0 .58-.47 1.05-1.05 1.05h-4.48v-1.35h3.78a.4.4 0 0 0 .4-.4V6.39a.4.4 0 0 0-.4-.4h-2.03a.4.4 0 0 0-.4.4v2.02c0 .23.18.4.4.4h1.62v1.35H16.9c-.58 0-1.05-.46-1.05-1.04V5.68c0-.57.47-1.04 1.05-1.04h3.43c.58 0 1.05.47 1.05 1.04v5.86zM13.72 4.64h-3.44c-.58 0-1.04.47-1.04 1.04v3.44c0 .58.46 1.04 1.04 1.04h3.44c.57 0 1.04-.46 1.04-1.04V5.68c0-.57-.47-1.04-1.04-1.04m-.3 1.75v2.02a.4.4 0 0 1-.4.4h-2.03a.4.4 0 0 1-.4-.4V6.4c0-.22.17-.4.4-.4H13c.23 0 .4.18.4.4zM12.63 13.92H9.24c-.57 0-1.03.46-1.03 1.02v3.39c0 .57.46 1.03 1.03 1.03h3.39c.57 0 1.03-.46 1.03-1.03v-3.39c0-.56-.46-1.02-1.03-1.02m-.3 1.72v2a.4.4 0 0 1-.4.4v-.01H9.94a.4.4 0 0 1-.4-.4v-1.99c0-.22.18-.4.4-.4h2c.22 0 .4.18.4.4zM23.49 1.1a1.74 1.74 0 0 0-1.24-.52H1.75A1.74 1.74 0 0 0 0 2.33v19.34a1.74 1.74 0 0 0 1.75 1.75h20.5A1.74 1.74 0 0 0 24 21.67V2.33c0-.48-.2-.92-.51-1.24m0 20.58a1.23 1.23 0 0 1-1.24 1.24H1.75A1.23 1.23 0 0 1 .5 21.67V2.33a1.23 1.23 0 0 1 1.24-1.24h20.5a1.24 1.24 0 0 1 1.24 1.24v19.34z",
  epic: "M3.537 0C2.165 0 1.66.506 1.66 1.879V18.44a4.262 4.262 0 00.02.433c.031.3.037.59.316.92.027.033.311.245.311.245.153.075.258.13.43.2l8.335 3.491c.433.199.614.276.928.27h.002c.314.006.495-.071.928-.27l8.335-3.492c.172-.07.277-.124.43-.2 0 0 .284-.211.311-.243.28-.33.285-.621.316-.92a4.261 4.261 0 00.02-.434V1.879c0-1.373-.506-1.88-1.878-1.88zm13.366 3.11h.68c1.138 0 1.688.553 1.688 1.696v1.88h-1.374v-1.8c0-.369-.17-.54-.523-.54h-.235c-.367 0-.537.17-.537.539v5.81c0 .369.17.54.537.54h.262c.353 0 .523-.171.523-.54V8.619h1.373v2.143c0 1.144-.562 1.71-1.7 1.71h-.694c-1.138 0-1.7-.566-1.7-1.71V4.82c0-1.144.562-1.709 1.7-1.709zm-12.186.08h3.114v1.274H6.117v2.603h1.648v1.275H6.117v2.774h1.74v1.275h-3.14zm3.816 0h2.198c1.138 0 1.7.564 1.7 1.708v2.445c0 1.144-.562 1.71-1.7 1.71h-.799v3.338h-1.4zm4.53 0h1.4v9.201h-1.4zm-3.13 1.235v3.392h.575c.354 0 .523-.171.523-.54V4.965c0-.368-.17-.54-.523-.54zm-3.74 10.147a1.708 1.708 0 01.591.108 1.745 1.745 0 01.49.299l-.452.546a1.247 1.247 0 00-.308-.195.91.91 0 00-.363-.068.658.658 0 00-.28.06.703.703 0 00-.224.163.783.783 0 00-.151.243.799.799 0 00-.056.299v.008a.852.852 0 00.056.31.7.7 0 00.157.245.736.736 0 00.238.16.774.774 0 00.303.058.79.79 0 00.445-.116v-.339h-.548v-.565H7.37v1.255a2.019 2.019 0 01-.524.307 1.789 1.789 0 01-.683.123 1.642 1.642 0 01-.602-.107 1.46 1.46 0 01-.478-.3 1.371 1.371 0 01-.318-.455 1.438 1.438 0 01-.115-.58v-.008a1.426 1.426 0 01.113-.57 1.449 1.449 0 01.312-.46 1.418 1.418 0 01.474-.309 1.58 1.58 0 01.598-.111 1.708 1.708 0 01.045 0zm11.963.008a2.006 2.006 0 01.612.094 1.61 1.61 0 01.507.277l-.386.546a1.562 1.562 0 00-.39-.205 1.178 1.178 0 00-.388-.07.347.347 0 00-.208.052.154.154 0 00-.07.127v.008a.158.158 0 00.022.084.198.198 0 00.076.066.831.831 0 00.147.06c.062.02.14.04.236.061a3.389 3.389 0 01.43.122 1.292 1.292 0 01.328.17.678.678 0 01.207.24.739.739 0 01.071.337v.008a.865.865 0 01-.081.382.82.82 0 01-.229.285 1.032 1.032 0 01-.353.18 1.606 1.606 0 01-.46.061 2.16 2.16 0 01-.71-.116 1.718 1.718 0 01-.593-.346l.43-.514c.277.223.578.335.9.335a.457.457 0 00.236-.05.157.157 0 00.082-.142v-.008a.15.15 0 00-.02-.077.204.204 0 00-.073-.066.753.753 0 00-.143-.062 2.45 2.45 0 00-.233-.062 5.036 5.036 0 01-.413-.113 1.26 1.26 0 01-.331-.16.72.72 0 01-.222-.243.73.73 0 01-.082-.36v-.008a.863.863 0 01.074-.359.794.794 0 01.214-.283 1.007 1.007 0 01.34-.185 1.423 1.423 0 01.448-.066 2.006 2.006 0 01.025 0zm-9.358.025h.742l1.183 2.81h-.825l-.203-.499H8.623l-.198.498h-.81zm2.197.02h.814l.663 1.08.663-1.08h.814v2.79h-.766v-1.602l-.711 1.091h-.016l-.707-1.083v1.593h-.754zm3.469 0h2.235v.658h-1.473v.422h1.334v.61h-1.334v.442h1.493v.658h-2.255zm-5.3.897l-.315.793h.624zm-1.145 5.19h8.014l-4.09 1.348z",
  amazon: "M21.757 15.4031a4.5796 4.5796 0 0 0-.8157-.3675h-.0038c-.0431-.015-.0863-.0244-.1294-.0375-.5081-.1556-2.4-.8494-3.4782-2.8126v.002l-1.9256-3.334c-.81-1.4212-.6732-3.6844-.585-4.5413a4.519 4.519 0 0 0 .0393-.3244.2659.2659 0 0 0 .0038-.0206h-.0019c.0056-.077.0113-.152.0113-.2307-.002-1.9388-1.5732-3.512-3.512-3.512s-3.512 1.5732-3.512 3.512c0 .0769.0075.1538.0113.2307h-.0038s.0019.0168.0056.045c.0075.09.0188.1762.032.2643.09.8363.2455 3.1876-.6057 4.624h.0018l-2.7582 4.7757v-.0037l-.0318.0581-.2588.45c-.0206.0375-.0356.0769-.0562.1144-.285.4931-.72 1.2057-1.1982 1.8507-.3994.54-1.0238 1.0725-1.637 1.4325l.0076.002c-.0563.028-.1144.0524-.1688.0862a2.3952 2.3952 0 0 0-.8625.8737c-.6694 1.1588-.2719 2.642.8869 3.3114.6056.3506 1.2975.4012 1.9182.2119l-.0038.0056c1.0688-.3732 2.237-.7014 2.8351-.8382 1.0032-.2288 2.4882-.285 3.332-.2963h.96c4.2845.0412 6.4558 1.8582 6.4558 1.8582l.0038-.0038c.1744.1387.3544.27.5531.3844 2.1451 1.2394 4.8902.5043 6.1277-1.6426 1.245-2.145.51-4.8901-1.637-6.1277zm-5.0308 2.267c-.4482.7743-1.0857 1.1568-2.1432 1.2375-1.0575.0806-1.2863.1425-3.2232.1425-1.937 0-2.2295-.06-3.2232-.1425-.992-.0825-1.695-.4632-2.1432-1.2376-.4482-.7744-.4107-1.6594 0-2.475.4106-.8157.6731-1.4457 1.4363-2.7676.7631-1.322 1.0669-1.8226 1.785-2.8145.72-.9919 1.2488-1.2375 2.1432-1.2375.8944 0 1.4644.3319 2.1432 1.2375.6788.9057.8719 1.2563 1.7138 2.7151s1.0556 1.952 1.5075 2.867c.4557.915.45 1.7006.0038 2.475z",
  xbox: "M4.102 21.033C6.211 22.881 8.977 24 12 24c3.026 0 5.789-1.119 7.902-2.967 1.877-1.912-4.316-8.709-7.902-11.417-3.582 2.708-9.779 9.505-7.898 11.417zm11.16-14.406c2.5 2.961 7.484 10.313 6.076 12.912C23.002 17.48 24 14.861 24 12.004c0-3.34-1.365-6.362-3.57-8.536 0 0-.027-.022-.082-.042-.063-.022-.152-.045-.281-.045-.592 0-1.985.434-4.805 3.246zM3.654 3.426c-.057.02-.082.041-.086.042C1.365 5.642 0 8.664 0 12.004c0 2.854.998 5.473 2.661 7.533-1.401-2.605 3.579-9.951 6.08-12.91-2.82-2.813-4.216-3.245-4.806-3.245-.131 0-.223.021-.281.046v-.002zM12 3.551S9.055 1.828 6.755 1.746c-.903-.033-1.454.295-1.521.339C7.379.646 9.659 0 11.984 0H12c2.334 0 4.605.646 6.766 2.085-.068-.046-.615-.372-1.52-.339C14.946 1.828 12 3.545 12 3.545v.006z",
  psn: "M8.984 2.596v17.547l3.915 1.261V6.688c0-.69.304-1.151.794-.991.636.18.76.814.76 1.505v5.875c2.441 1.193 4.362-.002 4.362-3.152 0-3.237-1.126-4.675-4.438-5.827-1.307-.448-3.728-1.186-5.39-1.502zm4.656 16.241l6.296-2.275c.715-.258.826-.625.246-.818-.586-.192-1.637-.139-2.357.123l-4.205 1.5V14.98l.24-.085s1.201-.42 2.913-.615c1.696-.18 3.785.03 5.437.661 1.848.601 2.04 1.472 1.576 2.072-.465.6-1.622 1.036-1.622 1.036l-8.544 3.107V18.86zM1.807 18.6c-1.9-.545-2.214-1.668-1.352-2.32.801-.586 2.16-1.052 2.16-1.052l5.615-2.013v2.313L4.205 17c-.705.271-.825.632-.239.826.586.195 1.637.15 2.343-.12L8.247 17v2.074c-.12.03-.256.044-.39.073-1.939.331-3.996.196-6.038-.479z",
};

/** Display name ("Epic", "GOG", "Amazon") → PLATFORMS key, or null. */
const BRAND_KEY = new Map(PLATFORMS.map((p) => [p.platform.toLowerCase(), p.key]));

/** Store names for the narrow columns.
 *
 *  `game.platform` stays "PlayStation" everywhere in state — it is the row key
 *  that filtering, dupe detection, counts and the pie all group by — but the
 *  table's platform column is narrower than a nine-letter name and printed it
 *  as "PlayStati…" beside a glyph that already says which store this is. So the
 *  data keeps the full name and only the printed label abbreviates it: the
 *  value that reaches state, the filter and the aria-label never changes.
 */
const PLATFORM_SHORT = { PlayStation: "PS" };

/** Printed label for one store in a narrow column; every other store is
 *  returned untouched. */
const platformLabel = (platform) => PLATFORM_SHORT[platform] || platform;

function brandIcon(platform, size = 14) {
  const key = BRAND_KEY.get(String(platform || "").toLowerCase()) || platform;
  const d = BRAND_PATHS[key];
  if (!d) return null;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", d);
  svg.appendChild(path);
  return svg;
}

/** The store's brand colour — `var(--brand-<key>)`, one token per store keyed
 *  like BRAND_PATHS, so the same store wears the same colour in every chart
 *  and in every render (the palette index it replaces followed value rank and
 *  reshuffled whenever the ranking did). Unknown stores fall back to muted
 *  grey: an unresolved var in an SVG fill would paint black. */
const brandColor = (platform) => {
  const key = BRAND_KEY.get(String(platform || "").toLowerCase())
    || String(platform || "").toLowerCase();
  return BRAND_PATHS[key] ? `var(--brand-${key})` : "var(--muted)";
};

/** SVG arc path for a pie slice spanning angles a0→a1 (radians, -π/2 = top). */
function pieSlice(cx, cy, r, a0, a1) {
  const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
}

export const view = {
  /** Active display currency (ISO 4217); synced from state in render(). */
  currency: "INR",

  /** Titles held on another store, refreshed in updateReady(). Default exists
   *  so the row and card builders can read it before the first ready render. */
  dupes: new Map(),

  el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  },

  /** Hover/focus/tap explanation for one metric.
   *
   *  A real button rather than a title attribute: it is reachable by keyboard,
   *  announced through aria-describedby, and — crucially — carries its own
   *  data-action so closestAction() stops here. Without that, clicking the chip
   *  inside a ranked row would walk up to data-action="open" and open the drawer.
   *
   *  Returns null when METRIC_TIPS has no copy for the key: a chip with nothing
   *  to say is worse than no chip, and the test asserts every key has copy. */
  infoTip(key, name) {
    const text = METRIC_TIPS[key];
    if (!text) return null;
    const chip = this.el("button", "info");
    chip.type = "button";
    chip.dataset.action = "info";
    chip.setAttribute("aria-label", `About ${name}`);
    const tip = this.el("span", "tip", text);
    tip.id = `tip-${key}`;
    tip.setAttribute("role", "tooltip");
    chip.setAttribute("aria-describedby", tip.id);
    chip.appendChild(this.el("span", "info-mark", "i"));
    chip.appendChild(tip);
    return chip;
  },

  /** Alias kept for callers that used view.view(). */
  view(tag, cls, text) {
    return this.el(tag, cls, text);
  },

  /** Build the static frame once. `root` is #app. */
  shell(root) {
    const main = this.el("main", "app");
    main.id = "main";        // skip-link target and post-drawer focus restorer
    main.tabIndex = -1;

    const topbar = this.el("header", "topbar");

    // Brand: the wordmark doubles as the pitch — a rupee sign stands in for
    // the r of "regret", so the name says what the app does before the
    // tagline has to. It is also the way home: clicking it returns to the
    // landing page (store links + API keys) from wherever you are.
    const brand = this.el("div", "brand");
    const brandText = this.el("div", "brand-text");
    const wordmark = this.el("h1");
    const homeBtn = this.el("button", "brand-home");
    homeBtn.type = "button";
    homeBtn.dataset.action = "home";
    homeBtn.setAttribute("aria-label", "Back to the landing page");
    // The hand-made rupee mark, the same vector as the shared heading and the
    // exported cards — sized to the letters' measured cap height.
    const mark = this.el("span", "brand-mark");
    mark.innerHTML = rupeeSvg();
    pixelCapRatio().then((cap) => {
      const svg = mark.querySelector(".rupee-glyph");
      if (svg) svg.style.height = `${cap}em`;
    });
    homeBtn.appendChild(mark);
    homeBtn.appendChild(this.el("span", null, "EGRET"));
    wordmark.appendChild(homeBtn);
    brandText.appendChild(wordmark);
    brand.appendChild(brandText);

    // Right cluster: which stores are connected, then the two global
    // controls. API keys used to be reachable from two different buttons
    // with two different names ("Keys" and "keys"); there is now one.
    const right = this.el("div", "topbar-right");
    const sources = this.el("div", "sources");
    const actions = this.el("div", "topbar-actions");

    const scanBtn = this.el("button", "button primary", "Scan library");
    scanBtn.dataset.action = "scan";
    const keysBtn = this.el("button", "button ghost", "API keys");
    keysBtn.type = "button";
    keysBtn.dataset.action = "show-keys";
    const forgetBtn = this.el("button", "button danger-solid", "Forget my data");
    forgetBtn.type = "button";
    forgetBtn.dataset.action = "confirm-forget";
    forgetBtn.setAttribute("aria-label", "Forget my data");
    // The Wrapped-style share deck. Ready-phase only, like Scan: there is
    // nothing to share until a library exists.
    const exportBtn = this.el("button", "button ghost", "Share");
    exportBtn.type = "button";
    exportBtn.dataset.action = "share";
    actions.appendChild(scanBtn);
    actions.appendChild(keysBtn);
    actions.appendChild(exportBtn);
    actions.appendChild(forgetBtn);

    right.appendChild(sources);
    // One currency picker for the whole app, living in the header: the
    // landing page and the dashboard filter bar used to carry their own
    // copies, and a currency in the chrome is reachable from every screen —
    // before anything is linked, and after a geo default lands. Its value is
    // repainted in render(), because the shell outlives the phase rebuilds.
    const currencySelect = this.buildCurrencySelect(null);
    currencySelect.classList.add("header-currency");
    currencySelect.setAttribute("aria-label", "Display currency");
    currencySelect.title =
      "prices are re-fetched from IsThereAnyDeal in this currency's store region";
    right.appendChild(currencySelect);
    right.appendChild(actions);
    topbar.appendChild(brand);
    topbar.appendChild(right);

    const phaseEl = this.el("div", "phase");

    // Confirmation for the only destructive action here: it takes every
    // credential, library, price and manual figure out of this browser, so it
    // asks first. Deliberately no X — the two answers are the buttons.
    const forgetModal = this.el("div", "forget-modal");
    forgetModal.hidden = true;
    forgetModal.setAttribute("role", "dialog");
    forgetModal.setAttribute("aria-modal", "true");
    forgetModal.setAttribute("aria-labelledby", "forget-title");
    const forgetCard = this.el("div", "forget-card");
    const forgetTitle = this.el("h3", null, "Forget my data?");
    forgetTitle.id = "forget-title";
    forgetCard.appendChild(forgetTitle);
    forgetCard.appendChild(this.el("p", null,
      "This deletes everything this browser holds about your libraries: linked "
      + "accounts, scanned games, prices, cover art and any price or playtime "
      + "you entered yourself. It cannot be undone. Nothing is sent anywhere — "
      + "it is all local to this browser."));
    const forgetActions = this.el("div", "forget-actions");
    const doForget = this.el("button", "button danger-solid", "Forget my data");
    doForget.type = "button";
    doForget.dataset.action = "do-forget";
    const cancelForget = this.el("button", "button ghost", "Cancel");
    cancelForget.type = "button";
    cancelForget.dataset.action = "cancel-forget";
    forgetActions.appendChild(doForget);
    forgetActions.appendChild(cancelForget);
    forgetCard.appendChild(forgetActions);
    forgetModal.appendChild(forgetCard);

    const drawer = this.el("aside", "drawer hidden");
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-modal", "true");
    drawer.setAttribute("aria-labelledby", "drawer-title");
    const drawerHeader = this.el("div", "drawer-header");
    const drawerTitle = this.el("h3", null, "Game details");
    drawerTitle.id = "drawer-title";
    drawerHeader.appendChild(drawerTitle);
    const closeDrawerBtn = this.el("button", "button ghost icon");
    closeDrawerBtn.id = "drawer-close";
    closeDrawerBtn.type = "button";
    closeDrawerBtn.dataset.action = "close-drawer";
    closeDrawerBtn.setAttribute("aria-label", "Close");
    closeDrawerBtn.appendChild(icon("close", 16));
    drawerHeader.appendChild(closeDrawerBtn);
    const drawerBody = this.el("div", "drawer-body");
    drawer.appendChild(drawerHeader);
    drawer.appendChild(drawerBody);

    const footer = this.el("footer", "disclaimer");
    footer.appendChild(this.el("p", null, "Prices are today's cheapest price (IsThereAnyDeal) in your selected currency — a replacement-cost estimate, not what you actually paid. Games with unknown playtime are excluded from every ratio, never counted as zero."));
    footer.appendChild(this.el("p", null, "GOG and Epic use the unofficial credentials baked into their own launchers. Tokens stay in this browser's localStorage and are never logged or stored server-side."));
    // A provider credit, wherever one is required by the data shown. None is
    // owed today, but the line stays live and hidden rather than deleted, so a
    // future provider that demands attribution appears without another change.
    const attribution = this.el("p", "disclaimer-attribution");
    attribution.hidden = true;
    footer.appendChild(attribution);
    // Why PlayStation pricing is empty, when that is knowable. Without it the
    // three different reasons -- this currency has no store, the store did not
    // answer, the store carries no such title -- all look identical: a blank
    // column, and a user hunting for a bug that is really a setting.
    const psnNote = this.el("p", "disclaimer-psn-note");
    psnNote.hidden = true;
    footer.appendChild(psnNote);
    // Shown only while the visitor's own prices are in use: without it the
    // "not what you actually paid" line above reads as a lie.
    const basisNote = this.el("p", "disclaimer-basis");
    basisNote.hidden = true;
    footer.appendChild(basisNote);
    // A spent shared key is the one pricing failure the visitor can fix
    // themselves, so this line carries the way out as well as the news. Hidden
    // until a scan actually reports a limit.
    const limitNote = this.el("p", "disclaimer-limit-note");
    limitNote.hidden = true;
    const limitText = this.el("span");
    limitNote.appendChild(limitText);
    const limitBtn = this.el("button", "button small ghost", "Use your own key");
    limitBtn.type = "button";
    limitBtn.dataset.action = "show-keys";
    limitNote.appendChild(limitBtn);
    footer.appendChild(limitNote);

    // Attribution: who built this and where to find it. Both links come from the
    // repo's own remote, so they are never guessed.
    const links = this.el("p", "disclaimer-links");
    links.appendChild(this.el("span", null, "Built by "));
    const profile = this.el("a", null, "qvesera");
    profile.href = "https://github.com/qvesera";
    profile.target = "_blank";
    profile.rel = "noopener noreferrer";
    links.appendChild(profile);
    links.appendChild(this.el("span", null, " and "));
    const contrib = this.el("a", null, "void-a11y");
    contrib.href = "https://github.com/void-a11y";
    contrib.target = "_blank";
    contrib.rel = "noopener noreferrer";
    links.appendChild(contrib);
    links.appendChild(this.el("span", null, " · "));
    const repo = this.el("a", null, "Source on GitHub ↗");
    repo.href = "https://github.com/qvesera/financial-regret";
    repo.target = "_blank";
    repo.rel = "noopener noreferrer";
    links.appendChild(repo);
    footer.appendChild(links);

    // Also down here, out from behind a menu: the way out of the app sits where
    // someone who has read this far will look for it.
    const footerForget = this.el("button", "button small ghost footer-forget",
      "Forget my data");
    footerForget.type = "button";
    footerForget.dataset.action = "confirm-forget";
    footer.appendChild(footerForget);

    // A statement of solidarity, kept as its own line so it stands apart from
    // the fine print above it.
    footer.appendChild(this.el("p", "disclaimer-stand", "This project stands with Palestine. Free Palestine."));

    main.appendChild(topbar);
    main.appendChild(phaseEl);
    main.appendChild(footer);
    main.appendChild(forgetModal);
    main.appendChild(drawer);
    root.appendChild(main);

    Object.assign(this, { main, topbar, sources, currencySelect, scanBtn, keysBtn, exportBtn, forgetBtn, forgetModal, phaseEl, drawer, drawerTitle, drawerBody, footer, footerForget, attribution, psnNote, basisNote, limitNote, limitText });
    this._builtPhase = null;
    return this;
  },


  /** Show a provider credit, when a pricing source owes one, or hide the line
   *  entirely when none is owed (which is what every source answers today). */
  setPricingAttribution(text) {
    if (!this.attribution) return;
    this.attribution.textContent = text || "";
    this.attribution.hidden = !text;
  },

  /** Explain why PlayStation prices are missing, or hide the line entirely. */
  setPsnPricingNote(text) {
    if (!this.psnNote) return;
    this.psnNote.textContent = text || "";
    this.psnNote.hidden = !text;
  },

  /** Say the shared pricing key is rate-limited -- or hide it once a scan
   *  prices normally again, so the warning never outlives its cause. The
   *  button beside it is built once in shell(), so only the words are set. */
  setLimitNote(text) {
    if (!this.limitNote || !this.limitText) return;
    this.limitText.textContent = text ? `${text} ` : "";
    this.limitNote.hidden = !text;
  },

  /** The box for one manual field, parked by renderDrawer so the delegated
   *  save handler can read it back — the drawer is rebuilt on every render,
   *  so nothing may be captured at click time. */
  editInput(field) {
    return (this.editInputs || {})[field] || null;
  },

  /** Show a rejected figure beside the boxes, or clear it. */
  setEditError(text) {
    if (!this.editError) return;
    this.editError.textContent = text || "";
    this.editError.hidden = !text;
  },

  /** The footer's "not what you actually paid" line is a half-truth once the
   *  visitor has entered prices of their own — so say so, and only while any
   *  edit is actually applied to a row that still exists. */
  setBasisNote(count) {
    if (!this.basisNote) return;
    this.basisNote.textContent = count
      ? `Your own prices are used for ${count} ${count === 1 ? "title" : "titles"} and `
        + "count as what you paid — every other title is today's cheapest price."
      : "";
    this.basisNote.hidden = !count;
  },

  /** Show or dismiss the forget-my-data confirmation. Built once in shell();
   *  it has no X because the two buttons are the only answers worth giving. */
  showForgetModal(show) {
    if (!this.forgetModal) return;
    this.forgetModal.hidden = !show;
  },

  /** The chip a row or card wears when the same title is owned on another
   *  store. It reads "DUP", not the store's name: the platform is already its
   *  own column in the list and its own corner label on every card, so naming
   *  it here would state the obvious twice. The tooltip and the drawer are
   *  where the detail lives — the chip's job is the claim, not the evidence. */
  dupeChip(others) {
    const names = [...new Set(others.map((o) => o.platform))];
    const chip = this.el("span", "dupe-chip", "DUP");
    const claim = `Also owned on ${names.join(", ")}`;
    chip.title = claim;
    chip.setAttribute("aria-label", claim);
    return chip;
  },

  plusBadge() {
    const badge = this.el("span", "ps-plus-chip card-plus-chip");
    badge.title = "PS Plus";
    badge.setAttribute("aria-label", "PS Plus");
    const img = this.el("img", "ps-plus-logo");
    img.src = "/ps+.png";
    img.alt = "PS Plus";
    badge.appendChild(img);
    return badge;
  },

  /** Compact per-platform strip in the topbar (ready/loading phases). */
  renderSources(state) {
    const box = this.sources;
    box.textContent = "";
    for (const p of PLATFORMS) {
      if (p.planned) continue;   // roadmap only — no account to show
      const linked = Boolean(state.accounts[p.key]);
      const chip = this.el("span", `source${linked ? " linked" : ""}`);

      const mark = brandIcon(p.key, 14);
      if (mark) { mark.classList.add("source-mark"); chip.appendChild(mark); }
      else chip.appendChild(this.el("span", "dot"));
      chip.appendChild(this.el("span", "source-name", p.name));

      if (linked) {
        const n = state.counts ? state.counts[p.platform] : null;
        chip.appendChild(this.el("span", "source-count", n == null ? "—" : String(n)));
      }

      // Plain words on the button: it used to read "link"/"unlink", which
      // said nothing about what would actually happen.
      const btn = this.el("button", "source-action", linked ? "Forget" : "Link");
      btn.dataset.action = linked ? "unlink" : "link";
      btn.dataset.platform = p.key;
      // The display name rides along so unlink can take that store's rows out:
      // rows are keyed by "Steam"/"PlayStation", not by the key.
      btn.dataset.name = p.platform;
      btn.setAttribute("aria-label", `${linked ? "Forget" : "Link"} ${p.name}`);
      chip.appendChild(btn);

      box.appendChild(chip);
    }
  },

  /** One bring-your-own-API-key row: visible label + masked input + Save.
   *  The label used to live only in the placeholder, which left the input
   *  unlabelled for screen readers and vanished the moment you typed. */
  /** The one number this app cannot read from any store: what the visitor has
   *  paid for PlayStation Plus. Two fields and a Save, filed beside the keys
   *  because that is where everything the visitor supplies already lives. */
  figureField() {
    const field = this.el("div", "figure-field");
    const lab = this.el("label", "key-label", "PS Plus spend");
    lab.htmlFor = "ps-plus-amount";
    field.appendChild(lab);
    const row = this.el("div", "key-row");

    const amount = this.el("input", null);
    amount.type = "number";
    amount.min = "0";
    amount.step = "1";
    amount.id = "ps-plus-amount";
    amount.dataset.action = "figure-input";
    amount.placeholder = localStorage.getItem("ps_plus_amount") || "Total paid";
    amount.setAttribute("aria-label", "Total paid for PlayStation Plus");

    const since = this.el("input", null);
    since.type = "number";
    since.min = "1990";
    since.max = "2100";
    since.id = "ps-plus-since";
    since.dataset.action = "figure-input";
    since.placeholder = localStorage.getItem("ps_plus_since") || "Since year";
    since.setAttribute("aria-label", "Year the spending started");

    const btn = this.el("button", "button small ghost", "Save");
    btn.dataset.action = "save-figure";
    row.appendChild(amount);
    row.appendChild(since);
    row.appendChild(btn);
    field.appendChild(row);
    field.appendChild(this.el("p", "key-hint",
      "Your figure — what you actually paid. It is shown beside the "
      + "library's numbers, never added to them."));
    return field;
  },

  keyField(kind, label, hint, href) {
    const field = this.el("div", "key-field");
    const lab = this.el("label", "key-label", label);
    lab.htmlFor = `${kind}-key`;
    field.appendChild(lab);
    const row = this.el("div", "key-row");
    const input = this.el("input", null);
    input.type = "password";
    input.autocomplete = "off";
    const saved = localStorage.getItem(`${kind}_api_key`);
    input.placeholder = saved ? "Saved — type to replace" : "";
    input.id = `${kind}-key`;
    input.dataset.action = "key-input";
    input.dataset.kind = kind;
    const btn = this.el("button", "button small ghost", "Save");
    btn.dataset.action = "save-key";
    btn.dataset.kind = kind;
    row.appendChild(input);
    row.appendChild(btn);
    field.appendChild(row);
    field.appendChild(this.el("p", "key-hint", hint));
    // The field is useless without the door: link to the page that issues the
    // key, or every visitor has to go hunting with this form left open.
    if (href) {
      const link = this.el("a", "key-link", "Get a key ↗");
      link.href = href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      field.appendChild(link);
    }
    return field;
  },

  /** Repaint the keys card from config that landed after the build. */
  updateKeysCard(state) {
    const bits = this.keysCardBits;
    if (!bits) return;
    const copy = keysCopy(state.server);
    bits.tag.textContent = copy.tag;
    bits.blurb.textContent = copy.blurb;
    bits.steamHint.textContent = copy.steamHint;
  },

  /** Display-currency picker (reused in the dashboard toolbar and keys card). */
  buildCurrencySelect(currency) {
    const sel = this.el("select", "sort currency-select");
    sel.dataset.action = "currency";
    CURRENCIES.forEach((code) => {
      const o = this.el("option", null, `${symbol(code)} ${code}`);
      o.value = code;
      sel.appendChild(o);
    });
    sel.value = currency || "INR";
    return sel;
  },

  /** Platform filter (options are repopulated from the data in updateReady). */
  buildPlatformSelect() {
    const sel = this.el("select", "sort platform-select");
    sel.dataset.action = "platform";
    return sel;
  },

  /** Collapsed paste fallback used by GOG, Epic, Amazon and PlayStation.
   *  No link parameter any more: only PlayStation ever carried one, and the
   *  page it pointed at (Sony's NPSSO endpoint) must not be reachable from
   *  this app's UI. PlayStation's field holds a public online ID instead —
   *  and it passes `withButton = false`, because there is nothing to "link":
   *  its own Connect button submits whatever is typed, so a second small
   *  button below the field would only ask the same question twice. */
  pasteBlock(kind, label, placeholder, withButton = true) {
    const d = this.el("details", "paste");
    d.id = `${kind}-paste`;
    d.open = true;   // the steps say "paste it below" — below must be visible
    d.appendChild(this.el("summary", null, label));
    const input = this.el("input", null);
    input.type = "text";
    input.placeholder = placeholder;
    input.id = `${kind}-code`;
    input.dataset.action = "code-input";
    input.dataset.kind = kind;
    let btn = null;
    if (withButton) {
      btn = this.el("button", "button small", "Link");
      btn.dataset.action = `submit-${kind}`;
    }
    const err = this.el("p", "form-error", "");
    err.id = `${kind}-error`;
    err.hidden = true;
    d.appendChild(input);
    // Only popup platforms get the fallback; PSN's field is an online ID, not a
    // redirect, so there is no sign-in URL to fall back to.
    const fb = kind === "psn" ? null : this.el("div", "auth-fallback");
    if (fb) {
      fb.id = `${kind}-auth-fallback`;
      fb.hidden = true;
      const fbMsg = this.el("p", "auth-fallback-msg", "");
      const fbInput = this.el("input", "auth-fallback-url");
      fbInput.type = "text";
      fbInput.readOnly = true;
      fbInput.id = `${kind}-auth-url`;
      fbInput.dataset.action = "auth-url";
      fbInput.spellcheck = false;
      fbInput.setAttribute("aria-label", "Sign-in URL — copy it and open it in a new tab");
      const fbCopy = this.el("button", "button small", "Copy");
      fbCopy.type = "button";
      fbCopy.dataset.action = "copy-auth-url";
      fbCopy.dataset.kind = kind;
      fbCopy.dataset.platform = kind;
      const fbNote = this.el("p", "auth-fallback-note",
        "Open this link in a new tab, sign in, then copy the URL or JSON you land on and paste it below.");
      fb.appendChild(fbMsg);
      fb.appendChild(fbInput);
      fb.appendChild(fbCopy);
      fb.appendChild(fbNote);
      d.appendChild(fb);
    }
    if (btn) d.appendChild(btn);
    d.appendChild(err);
    return d;
  },

  /** First-run screen: hero + one card per store + trust note. */
  renderOnboarding(state) {
    const wrap = this.el("section", "onboarding");
    wrap.appendChild(this.el("h1", "hero-title", "What is your library actually worth?"));
    wrap.appendChild(this.el("p", "hero-sub",
      "Link a store. We price every game you own at today's cheapest price and show what each hour of play has cost you — including the ones you never opened."));
    // After forget(): one line that says it worked. The deletion itself leaves
    // no other trace on the page the visitor lands on.
    if (state.forgot) {
      wrap.appendChild(this.el("p", "forget-done",
        "Everything this browser was holding about your libraries has been "
        + "deleted — accounts, games, prices and anything you entered yourself. "
        + "Link a store to start again."));
    }

    // The pitch, playable before the ask: run the real verdict engine on a
    // sample library so the judgement is felt rather than described. Sits above
    // the store cards because it is the reason to scroll to them.
    wrap.appendChild(renderVerdictToy());

    const cards = this.el("div", "platform-cards");
    for (const p of PLATFORMS) {
      const card = this.el("article", `platform-card${p.key === "steam" ? " featured" : ""}${p.planned ? " planned" : ""}`);
      card.dataset.platform = p.key;

      const head = this.el("div", "pc-head");
      const pmark = this.el("span", `pc-mark ${p.key}`);
      const plogo = brandIcon(p.key, 20);
      if (plogo) pmark.appendChild(plogo);
      else pmark.appendChild(this.el("span", "dot"));
      head.appendChild(pmark);
      head.appendChild(this.el("h2", null, p.name));
      if (p.key === "steam") head.appendChild(this.el("span", "pc-tag", "best data"));
      if (p.planned) head.appendChild(this.el("span", "pc-tag", p.tag || "coming soon"));
      card.appendChild(head);
      card.appendChild(this.el("p", "pc-blurb", p.blurb));

      if (p.planned) {
        // Say what actually blocks it — not a vague "coming soon". No button:
        // there is nothing behind one to press. Xbox overrides the tag with
        // the blunter truth: not planned, because no open API exists.
        card.appendChild(this.el("p", "pc-planned", p.why));
        cards.appendChild(card);
        continue;
      }

      // What actually happens, in order. The old cards jumped straight to a
      // button and a collapsed <details> telling you to "paste it below" with
      // nothing below it.
      const steps = this.el("ol", "pc-steps");
      for (const s of p.steps) steps.appendChild(this.el("li", null, s));
      card.appendChild(steps);

      const linked = Boolean(state.accounts && state.accounts[p.key]);
      if (linked) card.appendChild(this.el("p", "pc-status linked", "✓ Linked"));

      const cta = this.el("button", "button primary", linked ? "Relink" : p.cta);
      cta.dataset.action = "link";
      cta.dataset.platform = p.key;
      card.appendChild(cta);

      if (p.key === "gog") {
        card.appendChild(this.pasteBlock("gog", "Paste the URL you landed on",
          "https://embed.gog.com/on_login_success?origin=client&code=…"));
      }
      if (p.key === "epic") {
        card.appendChild(this.pasteBlock("epic", "Paste the JSON page", "authorizationCode or the whole JSON blob"));
      }
      if (p.key === "amazon") {
        card.appendChild(this.pasteBlock("amazon", "Paste the URL you landed on",
          "https://www.amazon.com/?openid.oa2.authorization_code=…"));
      }
      if (p.key === "psn") {
        card.appendChild(this.pasteBlock("psn", "Your PSN online ID",
          "your Online ID — e. SomePlayer_91", false));
      }
      cards.appendChild(card);
    }
    wrap.appendChild(cards);

    // Bring-your-own-API-keys card: each user can supply their own
    // IsThereAnyDeal / Steam keys so they use their own rate-limit quota
    // instead of the shared server key (matters when self-hosted for a group).
    // Deliberately out of the store grid — it is not a store. Whether the keys
    // themselves are optional belongs to the instance, and the tag below
    // reports what this one actually said.
    const keysCard = this.el("article", "platform-card api-keys");
    // Repainted by updateKeysCard once /api/config answers: the page builds
    // before that reply arrives.
    const copy = keysCopy(state.server);
    const kh = this.el("div", "pc-head");
    kh.appendChild(this.el("span", "dot keys"));
    kh.appendChild(this.el("h2", null, "Your API keys"));
    const tag = this.el("span", "pc-tag", copy.tag);
    kh.appendChild(tag);
    keysCard.appendChild(kh);
    const blurb = this.el("p", "pc-blurb", copy.blurb);
    keysCard.appendChild(blurb);
    // Shown only when a Connect click was refused for want of a key (the gate
    // in app.js reveals it); saving a key rebuilds this card and it goes quiet.
    const lockNote = this.el("p", "keys-lock",
      "No store connects without at least one key — save one below first.");
    lockNote.id = "keys-lock";
    lockNote.hidden = true;
    keysCard.appendChild(lockNote);
    // Two labelled groups, not three: prices, playtime and PSN prices are all
    // functional keys. Filing Steam under "optional extras" claimed the store
    // could be read without one, which only holds while the server shares its
    // own — the hint says which world this instance is in. Only cover art is
    // genuinely optional.
    // Three key fields — prices, playtime and cover art — plus one figure that
    // is not a key at all (PS Plus spend). The card's own heading says what the
    // keys are; the old KEYS/DISPLAY column split left with the currency picker,
    // which now lives in the header on every screen.
    const fields = this.el("div", "api-keys-fields");

    fields.appendChild(this.keyField("itad", "IsThereAnyDeal API key",
      "the one that matters — every price on the dashboard comes from it",
      "https://isthereanydeal.com/apps/"));
    const steamField = this.keyField("steam", "Steam Web API key", copy.steamHint,
      "https://steamcommunity.com/dev/apikey");
    fields.appendChild(steamField);
    // No PlatPrices field: PlayStation now prices itself off Sony's public
    // storefront (psn_prices.py), so there is no credential to paste, no quota
    // to share and no third party to ask. Three fields remain.
    fields.appendChild(this.keyField("sgdb", "SteamGridDB API key",
      "cover art in the grid view — cosmetic, no number depends on it",
      "https://steamgriddb.com/profile/preferences/api"));

    keysCard.appendChild(fields);
    // The one figure that is not a key gets its own group: the grid above keeps
    // the contract its heading — and its tests — promise: three key fields,
    // each saying where its key is issued.
    const figures = this.el("div", "figure-group");
    figures.appendChild(this.figureField());
    keysCard.appendChild(figures);
    // Live refs: /api/config arrives after this build and repaints in place.
    // A rebuild instead would discard whatever the visitor is halfway through
    // typing into the paste fields on this page.
    this.keysCardBits = {
      tag,
      blurb,
      steamHint: steamField.querySelector(".key-hint"),
    };
    wrap.appendChild(keysCard);

    // The back button and the trust note are the screen's footer; stacked
    // bare under the dashed card they read as if they belonged to it.
    const trust = "Tokens stay in this browser's localStorage. Only game IDs are sent to this server for pricing — nothing about you is stored.";
    if (Object.values(state.accounts || {}).some(Boolean)) {
      const foot = this.el("div", "onboarding-footer");
      const back = this.el("button", "button ghost", "← Back to dashboard");
      back.dataset.action = "back";
      foot.appendChild(back);
      foot.appendChild(this.el("p", "trust-note", trust));
      wrap.appendChild(foot);
    } else {
      wrap.appendChild(this.el("p", "trust-note", trust));
    }
    return wrap;
  },

  /** One pager strip: prev, windowed page numbers, range read-out, next.
   *  Built twice — above and below the results — because at 38 pages the
   *  bottom strip is a long way from the top. Only the top copy carries
   *  role="status": two live regions announcing the same move is noise. */
  buildPager(announce) {
    const nav = this.el("nav", "pager hidden");
    nav.setAttribute("aria-label", "Library pages");
    const prev = this.el("button", "button ghost small", "← Prev");
    prev.type = "button";
    prev.dataset.action = "page-prev";
    const numbers = this.el("div", "page-numbers");
    const status = this.el("span", "pager-status");
    if (announce) status.setAttribute("role", "status");
    const next = this.el("button", "button ghost small", "Next →");
    next.type = "button";
    next.dataset.action = "page-next";
    nav.appendChild(prev);
    nav.appendChild(numbers);
    nav.appendChild(status);
    nav.appendChild(next);
    return { nav, prev, next, status, numbers };
  },

  /** Results frame: KPI row, table + sidebar. */
  buildReady() {
    const wrap = this.el("section", "ready");

    // ---- hero: the one loud moment on the page ----
    // The stats live INSIDE this card: as a separate row below, the card
    // hugged its text and left a dead band between it and the KPIs — and the
    // three chips that used to sit under the figure repeated three of those
    // same stats verbatim.
    const hero = this.el("section", "hero");
    hero.id = "hero";
    const micro = this.el("p", "micro", "Re-buy cost");
    // The chip goes on the label: #hero-spend's textContent is asserted by
    // tests, and a bare figure should stay a bare figure anyway.
    micro.appendChild(this.infoTip("hero-spend", "Re-buy cost"));
    hero.appendChild(micro);
    const figure = this.el("p", "hero-figure", "—");
    figure.id = "hero-spend";
    hero.appendChild(figure);
    const line = this.el("p", "hero-line");
    line.id = "hero-line";
    // The sentence lives in its own span, because updateHero rewrites it on
    // every render and a textContent write on the paragraph would take the
    // chip with it — the same wipe that once deleted the ₹/hour chip. The chip
    // rides inline at the end of the sentence; as a sibling of the paragraph
    // it fell onto its own row and hung there like a stray character.
    const lineText = this.el("span", null, "");
    line.appendChild(lineText);
    line.appendChild(this.infoTip("hero-line", "the headline"));
    hero.appendChild(line);

    const kpi = this.el("div", "kpi-grid");
    let ringSvg = null;
    let regretCard = null;
    let dlcCard = null;
    let plusCard = null;
    let paidCard = null;
    [
      ["kpi-high", "Highest ever value", "all-time high"],
      ["kpi-low", "Lowest ever value", "all-time low"],
      ["kpi-backlog", "Backlog value", "unplayed (<1 hr)"],
      ["kpi-regret", "Regret score", "of known value"],
      ["kpi-vph", "₹ / hour", "played games only"],
      ["kpi-hours", "Total hours", "on record"],
      ["kpi-dlc", "Add-on value", "DLC, not counted above"],
      ["kpi-plus", "Plus-covered value", "playable on PS Plus today"],
      ["kpi-paid", "PS Plus paid", "your figure"],
    ].forEach(([id, label, sub]) => {
      const card = this.el("article", "kpi-card");
      const lab = this.el("p", "kpi-label",
        id === "kpi-vph" ? `${symbol(this.currency)} / hour` : label);
      lab.id = `${id}-label`;
      card.appendChild(lab);
      const subEl = this.el("p", "kpi-sub", sub);
      subEl.id = `${id}-sub`;
      // The "since" year lives in its own span: rewriting the sub with
      // textContent would take the explanation chip with it — the exact bug
      // the ₹/hour label's note in this file already warns about.
      if (id === "kpi-paid") subEl.appendChild(this.el("span", "since-year", ""));
      // The chip rides on the sub-line rather than inside the label, because
      // updateKpis rewrites the ₹/hour label with textContent — which destroys
      // every child node. A chip inside the label would vanish after the first
      // render, and the test stub's eager id map would have hidden that: the
      // detached tip stays findable by id while being gone from the page.
      subEl.appendChild(this.infoTip(id, label));
      card.appendChild(subEl);
      const v = this.el("p", "kpi-value", "—");
      v.id = id;
      if (id === "kpi-regret") {
        // The gauge and its number share this one card — the sidebar used to
        // show the same figure again as a separate ring card.
        ringSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        ringSvg.setAttribute("class", "kpi-ring");
        ringSvg.setAttribute("viewBox", "0 0 80 80");
        const gauge = this.el("div", "kpi-gauge");
        gauge.appendChild(ringSvg);
        gauge.appendChild(v);
        card.appendChild(gauge);
        // Pulled out of the row: regret gets a panel of its own, with the
        // distribution it is read against and the what-if toy beside it.
        regretCard = card;
      } else {
        card.appendChild(v);
        // The add-on card is captured by reference so renderKpis can show/hide
        // it without a DOM walk (the test stub has no .closest()).
        if (id === "kpi-dlc") dlcCard = card;
        if (id === "kpi-plus") plusCard = card;
        if (id === "kpi-paid") {
          paidCard = card;
          // A second muted line under the figure: the assumption, when there
          // is one to explain. Hidden by default, so a visitor who entered
          // their own total sees one figure and no footnote.
          const note = this.el("p", "kpi-sub", "");
          note.id = "kpi-paid-note";
          note.hidden = true;
          card.appendChild(note);
        }
        kpi.appendChild(card);
      }
    });
    hero.appendChild(kpi);

    // A second Share button parked at the bottom-right of the hero section,
    // beside the total-hours / PS Plus paid cards where the eye lands after the
    // headline. Base `.button` (filled accent) so it pops on the surface card.
    this.heroShareBtn = this.el("button", "button hero-share", "Share");
    this.heroShareBtn.type = "button";
    this.heroShareBtn.dataset.action = "share";
    hero.appendChild(this.heroShareBtn);
    this.dlcCard = dlcCard;
    this.plusCard = plusCard;
    this.paidCard = paidCard;

    const summary = this.el("div", "dash-grid");
    summary.appendChild(hero);

    const regretPanel = this.el("section", "chart-card regret-card");
    if (regretCard) regretPanel.appendChild(regretCard);
    const dist = this.el("div");
    dist.id = "dist";
    regretPanel.appendChild(dist);
    regretPanel.appendChild(this.buildSim());
    summary.appendChild(regretPanel);

    // `kpi` is the scope renderKpis queries: it must reach #kpi-regret now
    // that the regret card has moved out of the row.
    wrap.appendChild(summary);
    this.heroBits = { figure, line, lineText };
    this.distBox = dist;

    // ---- ranked lists: what can rank depends on the verdict facet ----
    const insights = this.el("div", "insights");
    // The worst list's title is not fixed: it says "Most per hour" while only
    // rates have judged anything, and "Left on the table" the moment content
    // does. updateInsights() rewrites it whenever the lens changes.
    const worstCard = this.rankCard(kindLabel("worst"), "worst");
    const bestCard = this.rankCard(kindLabel("best"), "best");
    const untouchedCard = this.rankCard(kindLabel("untouched"), "untouched");
    insights.appendChild(worstCard.card);
    insights.appendChild(bestCard.card);
    insights.appendChild(untouchedCard.card);
    wrap.appendChild(insights);
    this.insightsBox = insights;
    this.rankLists = { worst: worstCard.list, best: bestCard.list, untouched: untouchedCard.list };
    this.rankCards = { worst: worstCard.card, best: bestCard.card, untouched: untouchedCard.card };
    this.rankLabels = { worst: worstCard.label, best: bestCard.label, untouched: untouchedCard.label };


    const bodyEl = this.el("div", "dashboard-body");
    const panel = this.el("section", "panel");

    const filterBar = this.el("div", "filter-bar");
    // Two deliberate rows. One wrapped flex row put a lone "Currency" select
    // beside the view switch at mid widths and let the search box swallow all
    // the slack; splitting primary from secondary gives each a stable home.
    const filterMain = this.el("div", "filter-main");
    const filterSub = this.el("div", "filter-sub");
    // Tabs carry their counts and one clearer name: "No data" here means the
    // playtime is unknown, which used to collide head-on with the verdict
    // facet of the same name (that one is now "Unpriced").
    const TAB_LABEL = { All: "All", Unplayed: "Unplayed", Played: "Played", "No data": "Unknown hours" };
    const tabs = [];
    for (const f of ["All", "Unplayed", "Played", "No data"]) {
      const b = this.el("button", `tab${f === "All" ? " active" : ""}`);
      b.type = "button";
      b.dataset.action = "filter";
      b.dataset.filter = f;
      b.setAttribute("aria-pressed", String(f === "All"));
      b.appendChild(this.el("span", "tab-label", TAB_LABEL[f]));
      b.appendChild(this.el("span", "tab-count", "0"));
      tabs.push(b);
      filterMain.appendChild(b);
    }
    const search = this.el("input", "search");
    search.type = "search";
    search.placeholder = "Search games…";
    search.setAttribute("aria-label", "Search games");
    search.dataset.action = "search";
    const sort = this.el("select", "sort");
    sort.dataset.action = "sort";
    [["price-desc", "Price: high → low"], ["price-asc", "Price: low → high"],
      ["name-asc", "Name: A → Z"], ["hours-desc", "Hours: most → least"]]
      .forEach(([value, label]) => {
        const o = this.el("option", null, label);
        o.value = value;
        sort.appendChild(o);
      });
    filterMain.appendChild(search);
    // Every select gets a visible mini-label — bare selects read as random
    // words ("price ↓", "All platforms") rather than as choices.
    const control = (labelText, el) => {
      const c = this.el("label", "control");
      c.appendChild(this.el("span", "control-label", labelText));
      c.appendChild(el);
      return c;
    };
    filterSub.appendChild(control("Sort", sort));
    const platformSelect = this.buildPlatformSelect();
    filterSub.appendChild(control("Store", platformSelect));
    // Console is a PlayStation-only facet (PS4 vs PS5 vs the rest), so it is
    // built here but only *shown* once a PlayStation account is linked and the
    // store filter can still surface those rows -- see render(). For every
    // other library it would be a choice between nothing.
    const consoleSelect = this.el("select", "sort console-select");
    consoleSelect.dataset.action = "psconsole";
    consoleSelect.setAttribute("aria-label", "Console");
    const consoleControl = control("Console", consoleSelect);
    consoleControl.hidden = true;          // hidden until render() proves a reason
    filterSub.appendChild(consoleControl);
    const excludePlusBtn = this.el("button", "exclude-plus-btn", "Exclude PS Plus");
    excludePlusBtn.type = "button";
    excludePlusBtn.dataset.action = "exclude-plus";
    excludePlusBtn.setAttribute("aria-pressed", "false");
    excludePlusBtn.title = "Exclude PS Plus games from library totals";
    excludePlusBtn.hidden = true;
    filterSub.appendChild(excludePlusBtn);
    // No currency control here: it lives in the header now, once for every
    // screen. Two pickers for one value was two things to keep in sync.
    const viewToggle = this.el("div", "view-toggle");
    [["list", "List"], ["grid", "Grid"]].forEach(([mode, label]) => {
      const b = this.el("button", `view-btn${mode === "list" ? " active" : ""}`, label);
      b.dataset.action = "view";
      b.dataset.view = mode;
      viewToggle.appendChild(b);
    });
    filterMain.appendChild(viewToggle);

    const count = this.el("span", "result-count", "");
    count.id = "result-count";
    count.setAttribute("role", "status");
    filterSub.appendChild(count);
    filterBar.appendChild(filterMain);
    filterBar.appendChild(filterSub);
    panel.appendChild(filterBar);

    // Verdict facets: one toggle per tier, counts recomputed from the whole
    // library so a filter never shrinks its own options out from under you.
    const facetRow = this.el("div", "facet-row");
    facetRow.appendChild(this.el("span", "facet-label", "Verdict"));
    const tierFacets = this.el("div", "tier-facets");
    for (const t of ["All", "regret", "untouched", "fair", "worth", "free",
      "notsold", "app", "nodata", "unknown"]) {
      const b = this.el("button", "tier-facet");
      b.type = "button";
      b.dataset.action = "tier";
      b.dataset.tier = t;
      b.setAttribute("aria-pressed", String(t === "All"));
      b.appendChild(this.el("span", `tier-dot tier-dot-${t}`));
      b.appendChild(this.el("span", "tier-name", t === "All" ? "All verdicts" : (TIER_LABEL[t] || t)));
      b.appendChild(this.el("span", "tier-count", "0"));
      tierFacets.appendChild(b);
    }
    facetRow.appendChild(tierFacets);
    panel.appendChild(facetRow);

    // Scan stepper — filled in only while a scan is running.
    const stepper = this.el("ol", "scan-steps hidden");
    stepper.id = "scan-steps";
    panel.appendChild(stepper);
    this.tierFacets = tierFacets;
    this.stepper = stepper;
    this.resultCount = count;


    // Pagination: one page of rows at a time — 892 <tr>/<article> nodes made
    // every filter keystroke re-render the whole library. A second copy goes
    // at the bottom, so a long list never strands you at either end.
    const topPager = this.buildPager(true);
    panel.appendChild(topPager.nav);

    const tableWrap = this.el("div", "table-wrap");
    const table = this.el("table");
    const thead = this.el("thead");
    const hrow = this.el("tr");
    // Columns 2–4 (price, hours, rate) are numeric: they get .num so CSS can
    // right-align them on tabular figures and the digits stack.
    const headerCells = ["Game", "Platform", "Price", "Hours", `${symbol(this.currency)} / hour`, "Verdict"]
      .map((h, i) => { const th = this.el("th", i >= 2 && i <= 4 ? "num" : null, h); hrow.appendChild(th); return th; });
    thead.appendChild(hrow);
    table.appendChild(thead);
    const tbody = this.el("tbody");
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    panel.appendChild(tableWrap);

    const gridWrap = this.el("div", "grid-wrap");
    gridWrap.hidden = true;
    panel.appendChild(gridWrap);

    // Pagination, bottom copy (see topPager above the results).
    const bottomPager = this.buildPager(false);
    panel.appendChild(bottomPager.nav);

    const empty = this.el("div", "empty-state");
    const emptyMsg = this.el("p", null,
      "Nothing scanned yet — hit “Scan library” to pull your games and today's prices.");
    const emptyBtn = this.el("button", "button small", "Scan library");
    emptyBtn.type = "button";
    emptyBtn.dataset.action = "scan";
    empty.appendChild(emptyMsg);
    empty.appendChild(emptyBtn);
    panel.appendChild(empty);
    this.emptyMsg = emptyMsg;
    this.emptyBtn = emptyBtn;

    const coverage = this.el("p", "coverage");
    coverage.setAttribute("role", "status");   // scan progress is announced
    panel.appendChild(coverage);

    const sidebar = this.el("aside", "sidebar");
    const platCard = this.el("div", "chart-card");
    platCard.appendChild(this.el("h3", null, "Value by platform"));
    const platformList = this.el("div", "platform-list");
    platCard.appendChild(platformList);
    sidebar.appendChild(platCard);
    // The same picture cut the other way: how the library divides by verdict —
    // a two-slide carousel (games by verdict / value by verdict) over one shared
    // tier vocabulary, both cut from state.verdicts so chart, chips and table
    // can never disagree. The head holds the title and the slide dots; the
    // title text follows whichever slide is showing (renderVerdicts).
    const verdictCard = this.el("div", "chart-card");
    const verdictHead = this.el("div", "chart-head");
    const verdictTitle = this.el("h3", null, "Games by verdict");
    const verdictDots = this.el("div", "carousel-dots");
    verdictDots.setAttribute("role", "group");
    verdictDots.setAttribute("aria-label", "Verdict chart slide");
    for (const [key, label] of [["games", "Games by verdict"], ["value", "Value by verdict"]]) {
      const dot = this.el("button", "carousel-dot");
      dot.type = "button";
      dot.dataset.action = "verdict-slide";
      dot.dataset.slide = key;
      dot.setAttribute("aria-label", label);
      dot.setAttribute("aria-pressed", String(key === "games"));
      verdictDots.appendChild(dot);
    }
    verdictHead.appendChild(verdictTitle);
    verdictHead.appendChild(verdictDots);
    verdictCard.appendChild(verdictHead);
    const verdictList = this.el("div", "verdict-list");
    verdictCard.appendChild(verdictList);
    sidebar.appendChild(verdictCard);

    bodyEl.appendChild(panel);
    bodyEl.appendChild(sidebar);
    wrap.appendChild(bodyEl);

    // `kpi` is the scope renderKpis queries: it must reach #kpi-regret now
    // that the regret card has moved out of the row.
    return { wrap, kpi: wrap, tabs, tbody, tableWrap, gridWrap, viewToggle, empty, coverage, ringSvg, platformList, verdictList, verdictTitle, verdictDots, filterBar, search, sort, platformSelect, consoleSelect, excludePlusBtn, headerCells,
      pagers: [topPager, bottomPager], panel };

  },

  /** Called on every state change. Rebuilds the phase only when it changes. */
  render(state) {
    this.currency = state.currency || "INR";
    // The header's currency picker is the one control that outlives the
    // phase rebuilds, so it is repainted here rather than in each phase —
    // this is how a geo-detected default reaches a page already built.
    if (this.currencySelect) this.currencySelect.value = this.currency;
    this.renderSources(state);
    // Shared-card links are a landing of their own: the visitor came for one
    // picture, so none of the app chrome (or its buttons) comes along.
    const showChrome = state.phase === "ready" || state.phase === "loading";
    const shareable = state.phase === "ready" && Boolean(state.games && state.games.length);
    this.sources.hidden = !showChrome;
    this.scanBtn.hidden = !showChrome;
    if (this.exportBtn) this.exportBtn.hidden = !shareable;
    if (this.heroShareBtn) this.heroShareBtn.hidden = !shareable;
    // On onboarding the keys card is already on screen — a second shortcut
    // to it in the header would just be noise. Forget is hidden too: there is
    // nothing to forget before anything is linked.
    if (this.keysBtn) this.keysBtn.hidden = !showChrome;
    if (this.forgetBtn) this.forgetBtn.hidden = !showChrome;
    if (this.footerForget) this.footerForget.hidden = !showChrome;

    // A config that lands after the landing page was built repaints the keys
    // card in place here — the onboarding branch below is one-shot by design
    // (a rebuild would discard half-typed paste fields).
    this.updateKeysCard(state);

    if (state.phase === "shared") {
      if (this._builtPhase !== "shared") {
        this.phaseEl.textContent = "";
        this.phaseEl.appendChild(this.renderShared(state));
        this._builtPhase = "shared";
      }
      return;
    }

    if (state.phase === "onboarding") {
      if (this._builtPhase !== "onboarding") {
        this.phaseEl.textContent = "";
        this.phaseEl.appendChild(this.renderOnboarding(state));
        this._builtPhase = "onboarding";
      }
      // One-shot build, so a currency that lands after it (the geo default
      // from /api/config) repaints the toy in place — a rebuild would discard
      // half-typed paste fields and pull the slider out from under a thumb.
      repaintVerdictToy(state.currency);
      return;
    }

    if (this._builtPhase !== "ready") {
      this.phaseEl.textContent = "";
      const r = this.buildReady();
      Object.assign(this, {
        kpi: r.kpi, tabs: r.tabs, tbody: r.tbody, tableWrap: r.tableWrap,
        gridWrap: r.gridWrap, viewToggle: r.viewToggle,
        emptyState: r.empty, coverage: r.coverage, ringSvg: r.ringSvg,
        platformList: r.platformList, verdictList: r.verdictList,
        verdictTitle: r.verdictTitle, verdictDots: r.verdictDots,
        filterBar: r.filterBar, search: r.search, sort: r.sort,
        platformSelect: r.platformSelect, consoleSelect: r.consoleSelect,
        excludePlusBtn: r.excludePlusBtn,
        headerCells: r.headerCells,
        pagers: r.pagers, panel: r.panel,
      });
      this.phaseEl.appendChild(r.wrap);
      this._builtPhase = "ready";
    }
    this.highlightShareButtons(shareable);
    this.updateReady(state);
  },

  /** Show/hide both Share buttons once a library exists: `share-ready`
   *  (filled accent) whenever shareable, hidden otherwise. No animation. */
  highlightShareButtons(shareable) {
    for (const btn of [this.heroShareBtn, this.exportBtn].filter(Boolean)) {
      btn.hidden = !shareable;
      if (shareable) btn.classList.add("share-ready");
      else btn.classList.remove("share-ready");
    }
  },

  /** No-op kept for the share action caller: there is no pulse to stop any
   *  more. `share-ready` stays on while the library exists. */
  clearShareHighlight() {},

  updateReady(state) {
    const { rows, scanning, metrics } = state;
    // Which titles are held on another store — read once per render so the row
    // and card builders take it from here instead of each growing an argument.
    this.dupes = state.dupes || new Map();
    // The content benchmark rides the same way: badges and markers read the
    // lens from here rather than threading a fourth argument through every
    // row builder.
    this.contentBench = state.contentBench || null;
    // Prices with the visitor's own figures layered in: the table, the pies and
    // the cards must show the same numbers the metrics were computed from.
    const prices = state.pricesEff || state.prices;
    this.renderKpis(this.kpi, metrics, state);
    this.renderRegretRing(this.ringSvg, metrics.regretScore);
    const platformGames = state.excludePlus
      ? (state.games || []).filter((g) => !g.plusIncluded)
      : (state.games || []);
    this.renderPlatforms(this.platformList, platformGames, prices, state.platform);
    this.renderVerdicts(this.verdictList, state);
    this.updateHero(state);
    if (this.distBox) this.renderDistribution(state);
    this.updateSim(state);
    this.updateInsights(state);
    const gridMode = state.viewMode === "grid";
    // One page at a time. The pager is a rendering-cost decision as much as a
    // layout one: 892 table rows or cards rebuilt on every keystroke is what
    // made filtering a big library feel heavy.
    const page = Math.max(1, state.page || 1);
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    const cur = Math.min(page, pages);          // clamp after a filter shrinks the set
    const start = (cur - 1) * PAGE_SIZE;
    const pageRows = rows.slice(start, start + PAGE_SIZE);
    if (gridMode) this.renderGrid(this.gridWrap, pageRows, prices, scanning, state.verdicts);
    else this.renderTable(this.tbody, pageRows, prices, scanning, state.verdicts);
    if (this.pagers) {
      const many = rows.length > PAGE_SIZE;      // one page? no pager clutter
      for (const p of this.pagers) {
        p.nav.classList.toggle("hidden", !many);
        p.prev.disabled = cur <= 1;
        p.next.disabled = cur >= pages;
        p.status.textContent = many
          ? `Showing ${start + 1}–${Math.min(start + PAGE_SIZE, rows.length)} of ${rows.length} · page ${cur} of ${pages}`
          : "";
        // Direct jump targets: first, last, and the current page's
        // neighbours — never one button per page (38 of them is a wall).
        p.numbers.textContent = "";
        if (!many) continue;
        for (const item of pageWindow(cur, pages)) {
          if (item === "…") {
            p.numbers.appendChild(this.el("span", "page-gap", "…"));
            continue;
          }
          const b = this.el("button", `page-num${item === cur ? " active" : ""}`, String(item));
          b.type = "button";
          b.dataset.action = "page-go";
          b.dataset.page = String(item);
          if (item === cur) b.setAttribute("aria-current", "page");
          p.numbers.appendChild(b);
        }
      }
    }


    const nothing = !scanning && rows.length === 0;
    this.tableWrap.hidden = gridMode || nothing;
    if (this.gridWrap) this.gridWrap.hidden = !gridMode || nothing;
    if (this.viewToggle) {
      for (const b of this.viewToggle.children) {
        b.classList.toggle("active", b.dataset.view === (state.viewMode || "list"));
      }
    }
    this.emptyState.hidden = scanning || rows.length > 0;
    // Two very different "nothing here" states: an empty library needs a
    // scan, a filtered-out library needs its filters cleared.
    if (this.emptyMsg && this.emptyBtn) {
      const filteredOut = !scanning && rows.length === 0 && (state.games || []).length > 0;
      this.emptyMsg.textContent = filteredOut
        ? "No games match these filters."
        : "Nothing scanned yet — hit “Scan library” to pull your games and today's prices.";
      this.emptyBtn.textContent = filteredOut ? "Clear filters" : "Scan library";
      this.emptyBtn.dataset.action = filteredOut ? "clear-filters" : "scan";
    }
    this.coverage.textContent = state.coverageText;
    this.phaseEl.classList.toggle("is-scanning", Boolean(scanning));
    this.phaseEl.setAttribute("aria-busy", scanning ? "true" : "false");

    if (this.tabs) {
      for (const b of this.tabs) {
        const on = b.dataset.filter === state.filter;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
        const c = b.querySelector(".tab-count");
        if (c) c.textContent = String((state.tabCounts || {})[b.dataset.filter] ?? 0);
      }
    }
    if (this.sort) this.sort.value = state.sort;
    if (this.headerCells && this.headerCells[4]) this.headerCells[4].textContent = `${symbol(this.currency)} / hour`;
    if (this.platformSelect) {
      const plats = [...new Set((state.games || []).map((g) => g.platform))].sort();
      const sig = plats.join("\u0000");
      if (this.platformSelect.dataset.sig !== sig) {
        this.platformSelect.textContent = "";
        for (const value of ["All", ...plats]) {
          const opt = this.el("option", null,
            value === "All" ? "All platforms" : platformLabel(value));
          opt.value = value;   // the filter still matches on the full name
          this.platformSelect.appendChild(opt);
        }
        this.platformSelect.dataset.sig = sig;
      }
      this.platformSelect.value = state.platform || "All";
    }
    if (this.consoleSelect) {
      const psRows = (state.games || []).filter((x) => x.platform === "PlayStation");
      const known = [...new Set(psRows.map((x) => x.console).filter(Boolean))].sort();
      const unknown = psRows.some((x) => !x.console);
      // Shown only when PlayStation is linked -- PS4 vs PS5 is a distinction
      // Sony's scan can make and nothing else in the library has -- and only
      // while the store filter can still reach those rows.
      const show = Boolean((state.accounts || {}).psn)
        && known.length > 0
        && (state.platform === "All" || state.platform === "PlayStation");
      const holder = this.consoleSelect.parentElement;
      if (holder) holder.hidden = !show;
      this.consoleSelect.hidden = !show;
      if (show) {
        const values = [...known, ...(unknown ? ["Other"] : [])];
        const sig = values.join(" ");
        if (this.consoleSelect.dataset.sig !== sig) {
          this.consoleSelect.textContent = "";
          for (const value of ["All", ...values]) {
            const label = value === "All" ? "All consoles"
              : value === "Other" ? "Other PS" : value;
            const opt = this.el("option", null, label);
            opt.value = value;
            this.consoleSelect.appendChild(opt);
          }
          this.consoleSelect.dataset.sig = sig;
        }
        this.consoleSelect.value = state.psConsole || "All";
      }
    }

    if (this.excludePlusBtn) {
      const hasPlus = Boolean((state.accounts || {}).psn)
        && ((state.games || []).some((g) => g.plusIncluded)
          || Object.keys(state.plusIncluded || {}).length > 0);
      this.excludePlusBtn.hidden = !hasPlus;
      this.excludePlusBtn.setAttribute("aria-pressed", String(Boolean(state.excludePlus)));
    }

    this.updateTierFacets(state);
    this.updateCount(state);
    this.renderStepper(state);
  },

  // ---------- hero / distribution / what-if ----------

  updateHero(state) {
    if (!this.heroBits) return;
    const m = state.metrics || {};
    const cur = this.currency;
    this.heroBits.figure.textContent = money(m.libraryValue ?? 0, cur);
    const worst = state.comparators && state.comparators.worst[0];
    // Trailing non-breaking space: the info chip is an atomic inline-flex box,
    // so browsers allow a line break right before it. Once the sentence fills
    // the measure, that break orphaned the chip alone onto the next line. The
    // nbsp glues it to the last word so it always rides at the sentence's end.
    const games = state.games || [];
    // "Played" is what the tabs mean by played: at least an hour on record.
    // knownCount is "playtime is known", and on a Steam, GOG, Epic or PlayStation
    // library that is every game — unplayed rows carry 0, not null — so passing
    // it here reported 100% of a library full of untouched rows.
    const played = games.filter((g) => g.hours != null && g.hours >= 1).length;
    this.heroBits.lineText.textContent = buildHeadline({
      total: games.length,
      played,
      worstName: worst ? worst.name : null,
      worstRate: worst ? money(worst.rate, cur) : null,
      // A content-graded worst buy is not a rate: describe it in its own
      // units rather than inventing a rupee figure for it.
      worstNote: worst && worst.lens === "content" && worst.expectedHours
        ? `${Math.round(worst.contentPct * 100)}% of ${hours(worst.expectedHours)}`
        : null,
    }) + "\u00A0";
  },

  /** Box plot of cost-per-hour: p25→p75 box, median tick, p90 whisker and a
   *  dot for the worst buy. Four shapes, so it costs O(1) at any library size
   *  — a scatter would not, and would say nothing the quartiles don't. */
  renderDistribution(state) {
    const box = this.distBox;
    if (!box) return;
    box.textContent = "";
    // The content panel leads when the library can support one — the fairer
    // lens first. Below three known lengths nothing here changes: the rate
    // panel is the whole chart, exactly as it has always been.
    const cb = state.contentBench;
    if (cb && cb.samples >= 3) this.distContentPanel(box, state, cb);
    const b = state.bench;
    if (!b || b.p25 == null) {
      box.appendChild(this.el("p", "dist-note", "Price a few more games to draw a benchmark."));
      return;
    }
    const cur = this.currency;
    const W = 300, H = 40, pad = 14;
    const top = Math.max(b.p90 || b.p75, b.p75) * 1.08 || 1;
    const x = (v) => pad + (Math.min(v, top) / top) * (W - pad * 2);

    // A visible title, because this chart used to arrive nameless: only the
    // aria-label said what it was, so a sighted reader guessed "slider".
    box.appendChild(this.el("p", "dist-title", "Cost per hour across your library"));

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("class", "dist-plot");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label",
      `Cost per hour across ${b.samples} priced games: p25 ${money(b.p25, cur)}, ` +
      `median ${money(b.p50, cur)}, p75 ${money(b.p75, cur)}.`);
    const mk = (tag, attrs) => {
      const n = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      return n;
    };
    svg.appendChild(mk("line", { class: "dist-axis", x1: pad, y1: 26, x2: W - pad, y2: 26 }));
    // No rx: the rounded capsule was half of why this read as a slider.
    const iqr = mk("rect", {
      class: "dist-box", x: x(b.p25), y: 12,
      width: Math.max(2, x(b.p75) - x(b.p25)), height: 14,
    });
    svg.appendChild(iqr);
    const med = mk("line", { class: "dist-median", x1: x(b.p50), y1: 8, x2: x(b.p50), y2: 30 });
    svg.appendChild(med);
    const p90 = b.p90 ?? b.p75;
    const whisk = mk("line", { class: "dist-whisk", x1: x(p90), y1: 16, x2: x(p90), y2: 22 });
    svg.appendChild(whisk);
    const worst = state.comparators && state.comparators.worst[0];
    let marker = null;
    if (worst && Number.isFinite(worst.rate)) {
      marker = mk("circle", { class: "dist-marker", cx: x(worst.rate), cy: 19, r: 4 });
      svg.appendChild(marker);
    }
    box.appendChild(svg);

    // Axis ends named: the scale read as a progress track because nothing on
    // it said which quantity grew to the right.
    const ends = this.el("div", "dist-ends");
    // The axis origin is "symbol + 0" by design (no decimals), so it needs the
    // same ISO-code spacing perHour uses: a multi-letter code (ZAR) must not
    // jam against the 0 — "ZAR 0", not "ZAR0".
    const cur0 = symbol(cur);
    const axisMin = `${cur0}${/^[A-Za-z]{2,}$/.test(cur0) ? " " : ""}0`;
    ends.appendChild(this.el("span", null, axisMin));
    ends.appendChild(this.el("span", null, `p90 ${money(p90, cur)}`));
    box.appendChild(ends);

    const summary = this.el("p", "dist-summary",
      `p25 ${money(b.p25, cur)} · median ${money(b.p50, cur)} · p75 ${money(b.p75, cur)}`);
    // No "worst:" suffix here — the hero headline and the hall of shame both
    // name that game already; this line is about the shape of the spread.
    box.appendChild(summary);

    // In-flow by design, after two floating panels each failed in a different
    // layer (an event that skips SVG children; a later single-class rule
    // re-anchoring the box). Text that already sits on the page cannot be
    // off-screen, clipped, or cascaded over. It opens with the instruction,
    // because hover-only explanations are undiscoverable without one.
    const hint = "Hover the box, the white line, the tick or the red dot"
      + " to see what each one means.";
    const out = this.el("p", "dist-say", hint);
    box.appendChild(out);

    // Copy is built once from this render's data; a listener only swaps text
    // and a class, so none of them holds live state across renders.
    const say = {
      box: `Middle half of your library: ${money(b.p25, cur)} to ${money(b.p75, cur)}`
        + " per hour, p25 to p75. Verdicts grade off this spread — Worth it at or"
        + " under p25, Fair up to the median, Regret past it.",
      median: `Median: ${money(b.p50, cur)} per hour. Half your priced, played`
        + " games cost less than this; anything dearer reads Regret.",
      p90: `p90: ${money(p90, cur)} per hour — where the priciest 10% of your games begin.`,
      worst: worst
        ? `Worst buy: ${worst.name} at ${money(worst.rate, cur)} per hour — the most expensive hour in your library.`
        : "",
    };
    for (const [node, key] of [[iqr, "box"], [med, "median"], [whisk, "p90"], [marker, "worst"]]) {
      if (!node) continue;
      node.setAttribute("data-stat", key);
      // mouseover/mouseout rather than pointerenter/pointerleave: the derived
      // enter/leave pair has a history of not firing on children of an <svg>
      // while the CSS :hover highlight — the identical hit test — works, which
      // is exactly how this first shipped: it lit up and said nothing. Shapes
      // are leaf nodes, so the usual relatedTarget guard would buy nothing.
      node.addEventListener("mouseover", () => {
        out.textContent = say[key];
        out.classList.add("on");
      });
      node.addEventListener("mouseout", () => {
        out.textContent = hint;
        out.classList.remove("on");
      });
    }
  },

  /** The content twin of the rate panel below: quartiles of how much of their
   *  typical lengths your library has consumed, drawn with the same four
   *  shapes. Its axis points the other way — higher is better — so the copy
   *  says so instead of borrowing the rate panel's wording, and a degenerate
   *  spread (everyone at the same point) is named as fixed marks rather than
   *  pretending quartiles mean something they do not. */
  distContentPanel(box, state, cb) {
    const pct = (v) => `${Math.round(v * 100)}%`;
    const W = 300, H = 40, pad = 14;
    const top = Math.max(cb.p90 || cb.p75, cb.p75) * 1.08 || 1;
    const x = (v) => pad + (Math.min(v, top) / top) * (W - pad * 2);

    box.appendChild(this.el("p", "dist-title", "Content consumed across your library"));

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("class", "dist-plot");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label",
      `Content consumed across ${cb.samples} played games with a known length: `
      + `p25 ${pct(cb.p25)}, median ${pct(cb.p50)}, p75 ${pct(cb.p75)}.`);
    const mk = (tag, attrs) => {
      const n = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      return n;
    };
    svg.appendChild(mk("line", { class: "dist-axis", x1: pad, y1: 26, x2: W - pad, y2: 26 }));
    const iqr = mk("rect", {
      class: "dist-box", x: x(cb.p25), y: 12,
      width: Math.max(2, x(cb.p75) - x(cb.p25)), height: 14,
    });
    svg.appendChild(iqr);
    const med = mk("line", { class: "dist-median", x1: x(cb.p50), y1: 8, x2: x(cb.p50), y2: 30 });
    svg.appendChild(med);
    const p90 = cb.p90 ?? cb.p75;
    const whisk = mk("line", { class: "dist-whisk", x1: x(p90), y1: 16, x2: x(p90), y2: 22 });
    svg.appendChild(whisk);
    const worst = state.comparators && state.comparators.worst[0];
    let marker = null;
    if (worst && worst.lens === "content" && worst.contentPct != null) {
      marker = mk("circle", { class: "dist-marker", cx: x(worst.contentPct), cy: 19, r: 4 });
      svg.appendChild(marker);
    }
    box.appendChild(svg);

    const ends = this.el("div", "dist-ends");
    ends.appendChild(this.el("span", null, "0%"));
    ends.appendChild(this.el("span", null, `p90 ${pct(p90)}`));
    box.appendChild(ends);

    box.appendChild(this.el("p", "dist-summary",
      `p25 ${pct(cb.p25)} · median ${pct(cb.p50)} · p75 ${pct(cb.p75)} · higher is better`));

    // The same instruction line as the rate panel: hover-only explanations are
    // undiscoverable without one, and one sentence serves both charts.
    const hint = "Hover the box, the white line, the tick or the red dot"
      + " to see what each one means.";
    const out = this.el("p", "dist-say", hint);
    box.appendChild(out);

    const say = {
      box: cb.degenerate
        ? `Nearly every game sits at the same point (${pct(cb.p25)} to ${pct(cb.p75)}), `
          + "so verdicts use fixed marks: Worth it at 90% or more, Fair at 50% or more, Regret below."
        : `Middle half of your library: ${pct(cb.p25)} to ${pct(cb.p75)} of a typical game `
          + "consumed. Verdicts grade off this spread — Worth it at or above p75, "
          + "Fair down to p25, Regret below.",
      median: `Median: ${pct(cb.p50)} of a typical game consumed. Half your finished `
        + "play is at or above this.",
      p90: `p90: ${pct(p90)} — where the most-consumed 10% of your games begin.`,
      worst: worst && worst.lens === "content"
        ? `Least consumed: ${worst.name} at ${pct(worst.contentPct)}`
          + (worst.expectedHours ? ` of its ${hours(worst.expectedHours)} length.` : ".")
        : "",
    };
    // Paired nodes rather than class sniffing: the rate panel's shapes and its
    // tests both work off this exact pairing, and data-stat is how a test (and
    // a reader inspecting the chart) knows which dot is which.
    for (const [node, key] of [[iqr, "box"], [med, "median"], [whisk, "p90"], [marker, "worst"]]) {
      if (!node) continue;
      node.setAttribute("data-stat", key);
      node.addEventListener("mouseover", () => {
        out.textContent = say[key];
        out.classList.add("on");
      });
      node.addEventListener("mouseout", () => {
        out.textContent = hint;
        out.classList.remove("on");
      });
    }
  },

  /** Built once so dragging the slider never rebuilds (and blurs) the input. */
  buildSim() {
    const sim = this.el("div", "sim");
    sim.appendChild(this.el("p", "micro", "What if…"));

    const sel = this.el("select", "sim-select");
    sel.dataset.action = "sim-target";
    sel.setAttribute("aria-label", "Game to replay");

    const range = this.el("input", "sim-range");
    range.type = "range";
    range.min = "1";
    range.max = "60";
    range.step = "1";
    range.value = "10";
    range.dataset.action = "sim";
    range.setAttribute("aria-label", "Hours played");
    range.setAttribute("aria-valuetext", "10 hours");

    const out = this.el("p", "sim-out", "");
    out.id = "sim-out";

    sim.appendChild(sel);
    sim.appendChild(range);
    sim.appendChild(out);
    this.simSelect = sel;
    this.simRange = range;
    this.simOut = out;
    return sim;
  },

  /** Refresh the what-if controls. The <select> keeps its value across
   *  renders (only its options are refreshed) and the range is left alone
   *  while it is being dragged, so focus never moves out of the thumb. */
  updateSim(state) {
    const sel = this.simSelect;
    if (!sel || !this.simRange) return;
    const targets = (state.comparators && state.comparators.worst) || [];
    const sig = targets.map((t) => t.id).join(" ");
    if (sel.dataset.sig !== sig) {
      sel.textContent = "";
      for (const t of targets) {
        const o = this.el("option", null, t.name);
        o.value = t.id;
        sel.appendChild(o);
      }
      sel.dataset.sig = sig;
    }
    if (!targets.length) { this.simOut.textContent = ""; return; }
    const id = targets.some((t) => t.id === state.simTarget) ? state.simTarget : targets[0].id;
    sel.value = id;
    const wanted = String(state.simHours || 10);
    if (this.simRange.value !== wanted) this.simRange.value = wanted;
    this.simRange.setAttribute("aria-valuetext", `${this.simRange.value} hours`);

    const game = (state.games || []).find((g) => g.id === id);
    if (!game) { this.simOut.textContent = ""; return; }
    const r = whatIf(game, state.bench, this.simRange.value, state.contentBench);
    if (r.lens === "content") {
      // The content replay speaks in consumption, not rupees per hour: the
      // slider drags the numerator of "played ÷ length", which is exactly the
      // story a short game needs ("play it to 8 h and you've finished it").
      const nowPct = r.nowContentPct == null ? null : Math.round(r.nowContentPct * 100);
      const thenPct = r.contentPct == null ? null : Math.round(r.contentPct * 100);
      this.simOut.textContent = thenPct == null || nowPct == null
        ? `${nowPct == null ? "—" : nowPct}% today — drag to see what it would consume.`
        : `${nowPct}% today → ${thenPct}% at ${this.simRange.value} h · ${TIER_LABEL[r.tier]}`
          + (r.changed ? ` (was ${TIER_LABEL[r.nowTier]})` : " (unchanged)");
      return;
    }
    const now = r.nowRate == null ? "∞/h" : perHour(r.nowRate, this.currency);
    const then = r.rate == null ? "∞/h" : perHour(r.rate, this.currency);
    this.simOut.textContent = r.rate == null
      ? `${now} today — drag to see a rate.`
      : `${now} today → ${then} at ${this.simRange.value} h · ${TIER_LABEL[r.tier]}` +
        (r.changed ? ` (was ${TIER_LABEL[r.nowTier]})` : " (unchanged)");
  },

  /** Shell for one ranked list; the rows are refilled on every update. The
   *  title lives in its own span so an update can swap the words without
   *  wiping the info tip beside them. */
  rankCard(title, kind) {
    const card = this.el("section", "chart-card rank-card");
    const head = this.el("h3", null);
    const label = this.el("span", null, title);
    head.appendChild(label);
    head.appendChild(this.infoTip(`rank-${kind}`, title));
    card.appendChild(head);
    const list = this.el("ol", `rank rank-${kind}`);
    card.appendChild(list);
    return { card, list, label };
  },

  updateInsights(state) {
    if (!this.rankLists) return;
    const cur = this.currency;
    // These three lists are claims about the library, so they are gated on the
    // library's own composition — never on the facet, the play filter or the
    // search box. A filter says what to browse; it does not decide whether the
    // library contains a bad buy. (They used to read the filtered rows here,
    // which let a search for one title empty "Hall of shame".)
    const lib = (state.games || []).filter((r) => r.kind !== "dlc");
    // No store reports playtime at all — Amazon pins hours to null by design,
    // and Epic's playtime endpoint can fail mid-scan. The two rate lists could
    // never fill, so their cards leave the page rather than promising forever
    // that something "qualifies yet". Untouched is exempt: it ranks by price.
    const noHoursAnywhere = lib.length > 0 && lib.every((r) => r.hours == null);
    // Every game free: nothing was paid, so Hall of shame has nothing to shame
    // — hiding the card beats an empty one that implies a bad buy exists
    // somewhere. Best value keeps speaking: for free rows its value is hours.
    const allFree = lib.length > 0 && lib.every((r) => r.price === 0);
    // The untouched list needs an unopened game with a price to show; without
    // one it would promise spend the library never made.
    const noIdle = !lib.some((r) => (r.hours == null || r.hours < 1) && r.price != null && r.price > 0);
    for (const kind of ["worst", "best", "untouched"]) {
      // The worst title follows the axis that filled its list — "Left on the
      // table" once content rows lead, "Most per hour" while only rates do.
      if (kind === "worst" && this.rankLabels) {
        this.rankLabels.worst.textContent = kindLabel("worst",
          state.comparators && state.comparators.worstLens);
      }
      const card = this.rankCards && this.rankCards[kind];
      if (card) {
        card.hidden = kind === "worst"
          ? noHoursAnywhere || allFree
          : kind === "best"
            ? noHoursAnywhere
            : noIdle || allFree;
      }
      const list = this.rankLists[kind];
      if (!list) continue;
      list.textContent = "";
      if (kind !== "untouched" && noHoursAnywhere) continue;
      const items = (state.comparators && state.comparators[kind]) || [];
      if (!items.length) {
        // Nothing in the library qualifies for this list. Each kind names what
        // *it* needs: the rate lists need an hour of play (or, in an all-free
        // library, free play), the untouched list needs a price.
        const empty = kind === "untouched"
          ? "No unopened games with a price."
          : allFree
            ? "No free game here has been played for an hour yet."
            : "No game has both an hour of play and a price yet.";
        list.appendChild(this.el("li", "rank-empty", empty));
        continue;
      }
      for (const item of items) {
        const li = this.el("li", "rank-item");
        li.dataset.action = "open";
        li.dataset.id = item.id;
        li.tabIndex = 0;
        li.setAttribute("role", "button");
        li.appendChild(this.el("span", "rank-name", item.name));
        // Untouched has no rate to show — the purchase price takes the rate
        // slot, because price is what the list is ranked by. It has no
        // playtime to show either: "0.0 h" or "—" beside an unopened game
        // only invites the reader to wonder which opening it means.
        // A content-graded row shows its own axis: a percentage, with the
        // length it is a percentage of — never a rupee rate it was not judged on.
        const content = kind !== "untouched" && item.lens === "content";
        li.appendChild(this.el("span", "rank-rate",
          kind === "untouched" ? money(item.price, cur)
            : content ? `${Math.round(item.contentPct * 100)}%`
              : perHour(item.rate, cur)));
        if (kind !== "untouched") {
          li.appendChild(this.el("span", "rank-hours",
            content && item.expectedHours
              ? `of ${hours(item.expectedHours)}`
              : hours(item.hours)));
        }
        list.appendChild(li);
      }
    }
    // With every card gone (the Unpriced facet can hold nothing any list
    // ranks) the row's margin would sit above nothing — take the whole box
    // off the page rather than leave a gap where it used to be.
    if (this.insightsBox) {
      this.insightsBox.hidden = ["worst", "best", "untouched"]
        .every((k) => !this.rankCards[k] || this.rankCards[k].hidden);
    }
  },

  /** A card someone else shared: their snapshot, full size, and the way to
   *  make your own. Built once — the canvas is painted by app.js, because
   *  the painter is async (it waits for the arcade font). */
  renderShared(state) {
    const spec = state.sharedSpec || {};
    const wrap = this.el("section", "shared-card");
    // Built as spans, not one string: the pixel face has no ₹, and the
    // hand-made glyph is a vector that has to be sized to the letters
    // beside it rather than typed.
    const head = this.el("h1", "hero-title");
    const mark = this.el("span", "brand-mark");
    // The hand-made rupee mark — the same vector the exported cards draw.
    mark.innerHTML = rupeeSvg();
    // Sized to the letters' measured cap height, not a guessed em ratio:
    // guessing once produced a glyph half the size of its neighbours. Width
    // follows the glyph's own aspect from CSS.
    pixelCapRatio().then((cap) => {
      const svg = mark.querySelector(".rupee-glyph");
      if (svg) svg.style.height = `${cap}em`;
    });
    head.appendChild(mark);
    head.appendChild(this.el("span", null, "egret, shared"));
    wrap.appendChild(head);
    const who = spec.who || spec.src || "Someone";
    wrap.appendChild(this.el("p", "shared-note",
      `${who} made this card`
      + `${spec.at ? ` on ${new Date(spec.at).toISOString().slice(0, 10)}` : ""}.`));
    // The verdict: banded by the regret score the card carries. Links minted
    // before the score rode the spec still read it off the printed stat; with
    // neither, the Unknown set says so instead of guessing.
    const statScore = (spec.stats || []).find((s) => s.label === "REGRET SCORE");
    const printed = statScore && /^[\d.]+ ?%$/.test(String(statScore.value).trim())
      ? parseFloat(statScore.value) / 100 : null;
    wrap.appendChild(this.el("p", "shared-verdict",
      sharedVerdict(typeof spec.regret === "number" ? spec.regret : printed)));
    // The invitation comes before the card, not after it: a shared link is
    // watched on a phone, where the old order buried the way in under a 4:5
    // canvas. Top line is why, button is the act, bottom line is how.
    wrap.appendChild(this.el("p", "shared-invite",
      "Your library, up next."));
    const cta = this.el("button", "button primary", "Judge my library");
    cta.type = "button";
    cta.dataset.action = "make-own";
    wrap.appendChild(cta);
    const cv = this.el("canvas");
    cv.id = "shared-canvas";
    cv.width = CARD_W;
    cv.height = CARD_H;
    cv.setAttribute("aria-label", spec.title || "shared card");
    wrap.appendChild(cv);
    wrap.appendChild(this.el("p", "shared-note",
      "Link a store and your library gets the same treatment."));
    return wrap;
  },

  /** The share drawer: a nudge, the kind chips, a live preview, and three
   *  ways to get the card into the world. */
  renderExporter(state) {
    if (this.drawerTitle) this.drawerTitle.textContent = "Share your card";
    const body = this.drawerBody;
    body.textContent = "";
    body.appendChild(this.el("p", "export-prompt",
      "Make a card from your library and send it to someone — download the "
      + "PNG, share the image directly, or copy a link that opens this exact "
      + "card for anyone. The link holds only this card — no account, no "
      + "library, nothing about you. The short link shown is fetched from "
      + "is.gd, which does receive the card to shorten it; if they refuse, "
      + "you get the plain link instead. Opening either one reveals nothing "
      + "to us — the card renders from the link itself, in their browser."));
    const chips = this.el("div", "export-chips");
    const active = state.exportKind || "wrapped";
    for (const kind of exportKinds(state)) {
      const b = this.el("button", "tab", kindLabel(kind,
        state.comparators && state.comparators.worstLens));
      b.type = "button";
      b.dataset.action = "export-kind";
      b.dataset.kind = kind;
      if (kind === active) b.classList.add("active");
      chips.appendChild(b);
    }
    body.appendChild(chips);
    const cv = this.el("canvas", "export-preview");
    cv.id = "export-canvas";
    cv.width = CARD_W;
    cv.height = CARD_H;
    body.appendChild(cv);
    // The link is shown, not only copied: a desktop with a blocked clipboard
    // should still see what will be sent. Filled by repaintExportPreview on
    // open and on every kind change, so it always matches the preview.
    body.appendChild(this.el("p", "export-link"));
    // Filled by repaintExportPreview with a nudge that matches the card's
    // band — pride for a clean shelf, shame for a museum — so the drawer and
    // the shared page never disagree about what they are looking at.
    body.appendChild(this.el("p", "export-caption"));
    const acts = this.el("div", "export-actions");
    [["export-download", "Download PNG"], ["export-share", "Share…"], ["export-copy", "Copy link"]]
      .forEach(([action, label]) => {
        const b = this.el("button", "button ghost", label);
        b.type = "button";
        b.dataset.action = action;
        acts.appendChild(b);
      });
    body.appendChild(acts);
    body.appendChild(this.el("p", "export-status"));
  },

  exportStatus(text) {
    const box = this.drawerBody && this.drawerBody.querySelector(".export-status");
    if (box) box.textContent = text;
  },

  updateTierFacets(state) {
    if (!this.tierFacets) return;
    const v = state.verdicts || new Map();
    const counts = new Map();
    for (const g of state.games || []) {
      const t = v.get(g.id) || "nodata";
      counts.set(t, (counts.get(t) || 0) + 1);
    }
    for (const b of this.tierFacets.children) {
      const t = b.dataset.tier;
      const n = t === "All" ? (state.games || []).length : (counts.get(t) || 0);
      const countEl = b.querySelector(".tier-count");
      if (countEl) countEl.textContent = String(n);
      b.hidden = t !== "All" && n === 0;          // no dead facets, no rebuild
      b.setAttribute("aria-pressed", String((state.tier || "All") === t));
    }
  },

  updateCount(state) {
    if (!this.resultCount) return;
    const rows = state.rows || [];
    const priced = rows.reduce((sum, g) => sum + (typeof g.price === "number" ? g.price : 0), 0);
    this.resultCount.textContent =
      `${rows.length} of ${(state.games || []).length} games · ${money(priced, this.currency)}`;
  },

  /** One row per source, filled only while a scan runs. A single progressbar
   *  announces the whole list so a screen reader hears one status, not five. */
  renderStepper(state) {
    const box = this.stepper;
    if (!box) return;
    const steps = state.scanSteps || [];
    box.textContent = "";
    box.classList.toggle("hidden", !steps.length);
    if (!steps.length) return;
    box.setAttribute("role", "progressbar");
    box.setAttribute("aria-valuemin", "0");
    box.setAttribute("aria-valuemax", String(steps.length));
    box.setAttribute("aria-valuenow", String(steps.filter((x) => x.status !== "pending").length));
    box.setAttribute("aria-label", "Scan progress");
    for (const step of steps) {
      const li = this.el("li", `scan-step is-${step.status}`);
      li.appendChild(step.status === "done" ? icon("check", 16)
        : step.status === "failed" ? icon("alert", 16) : icon("clock", 16));
      li.appendChild(this.el("span", "scan-source", step.label));
      li.appendChild(this.el("span", "scan-state", step.status));
      box.appendChild(li);
    }
  },




  renderError(err) {
    const box = this.el("div", "error-box");
    box.appendChild(this.el("strong", null, "Something went wrong."));
    box.appendChild(this.el("p", null, String(err && err.message ? err.message : err)));
    return box;
  },


  renderKpis(container, metrics, state) {
    if (!container) return;
    const cur = this.currency;
    const fmt = (id, val) => {
      const el = container.querySelector(`#${id}`);
      if (el) el.textContent = val;
    };
    fmt("kpi-high", money(metrics.highestEver ?? 0, cur));
    fmt("kpi-low", money(metrics.lowestEver ?? 0, cur));
    fmt("kpi-backlog", money(metrics.backlogValue, cur));
    fmt("kpi-regret", metrics.regretScore == null ? "—" : `${(metrics.regretScore * 100).toFixed(1)} %`);
    fmt("kpi-vph", metrics.valuePerHour == null ? "—" : perHour(metrics.valuePerHour, cur));
    fmt("kpi-hours", hours(metrics.totalHours ?? 0));
    // The coverage figure is the library's; the paid figure is the visitor's.
    // Both show a dash until they exist, and neither feeds the other.
    fmt("kpi-plus", metrics.plusCovered ? money(metrics.plusCovered, cur) : "—");
    const paid = paidPlusFigure();
    // Without their own figure the card shows an assumption instead -- an upper
    // bound, never a claim: months since the account's first played title,
    // billed monthly at today's Essential price. Their total always wins,
    // because it is a fact and this is not. The price is only quoted in the
    // currency it was fetched in: a display-currency switch would put two
    // currencies in one sentence, so the line hides until the new currency's
    // own price lands rather than mislabeling what it has.
    const plan = state && state.plusPrice && state.plusPrice.currency === cur
      ? state.plusPrice : null;
    const firstPlayed = (state && state.firstPlayed) || null;
    const estimate = paid || !plan ? null : estimatePlusSpend({
      firstPlayed, monthlyPrice: plan.price,
    });
    fmt("kpi-paid", paid
      ? money(paid.amount, paid.currency)
      : (estimate ? `≈ ${money(estimate.total, cur)}` : "—"));
    const since = container.querySelector("#kpi-paid-sub .since-year");
    if (since) since.textContent = paid && paid.since ? ` · since ${paid.since}` : "";
    // The assumption, spelled out under the figure it produced: how many
    // months, counted from what, and what today's price for that plan is.
    // Hidden when there is nothing to explain -- a dash needs no footnote.
    const note = container.querySelector("#kpi-paid-note");
    if (note) {
      if (estimate && firstPlayed) {
        const price = plan.promo && plan.was
          ? `${money(plan.price, cur)} today (usually ${money(plan.was, cur)})`
          : `${money(plan.price, cur)} today`;
        note.textContent = `at most · ${estimate.months} months since `
          + `${String(firstPlayed).slice(0, 4)} · ${plan.label} ${price}`;
        note.hidden = false;
      } else {
        note.textContent = "";
        note.hidden = true;
      }
    }
    // Add-on spend is its own line (see computeRegret); the card only shows
    // when the library actually owns DLC, so a game-only shelf stays a clean
    // five-tile grid instead of a zeroed sixth.
    if (this.dlcCard) {
      this.dlcCard.hidden = !metrics.dlcCount;
      fmt("kpi-dlc", money(metrics.dlcValue ?? 0, cur));
    }
    // Both PlayStation figures are facts about a PlayStation account: with no
    // link there is no library for them to describe and no input on the keys
    // card to fill either, so they are not shown at all rather than sitting
    // there as two dashes.
    const psLinked = Boolean(state && state.accounts && state.accounts.psn);
    if (this.plusCard) this.plusCard.hidden = !psLinked;
    if (this.paidCard) this.paidCard.hidden = !psLinked;
    const vlab = container.querySelector("#kpi-vph-label");
    if (vlab) vlab.textContent = `${symbol(cur)} / hour`;
  },

  renderTable(tbody, rows, prices, skeleton = false, verdicts = null) {
    if (!tbody) return;
    tbody.textContent = "";

    if (skeleton) {
      for (let i = 0; i < 6; i += 1) {
        const tr = this.el("tr", "skeleton-row");
        for (let c = 0; c < 6; c += 1) {
          const td = this.el("td");
          td.appendChild(this.el("span", "skeleton"));
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      return;
    }

    for (const game of rows) {
      const price = prices[game.id];
      const verdict = verdicts ? verdicts.get(game.id) : null;
      const tr = this.el("tr", "game-row");
      tr.dataset.action = "open";
      tr.dataset.id = game.id;
      tr.tabIndex = 0;   // rows are focusable so Enter can open them too
      // Same rule as the grid cards: the class means the Untouched verdict, not
      // a raw playtime threshold, so both views can never disagree.
      if (verdict === "untouched") tr.classList.add("unplayed");

      const rate = pricePerHour(price, game.hours);
      const cells = [
        game.name,
        game.platform,
        typeof price === "number" ? money(price, this.currency) : "—",
        game.hours == null ? "unknown" : hours(game.hours),
        rate == null ? "—" : perHour(rate, this.currency),
      ];
      cells.forEach((text, i) => {
        if (i !== 1) {
          // Price, hours and rate (2–4) are numeric: .num right-aligns them on
          // tabular figures so the digits stack down the column.
          const cls = i === 0 ? "cell-name" : (i >= 2 && i <= 4 ? "num" : null);
          if (i === 0) {
            // Wrapped in a flex box so the chips sit at the cell's right edge
            // instead of trailing wherever the title happened to end — the text
            // leads and shrinks, the markers hold the line.
            const td = this.el("td", cls);
            const inner = this.el("div", "cell-name-in");
            inner.appendChild(this.el("span", null, text));
            // Add-on rows carry a small chip so DLC is legible in the list.
            if (game.kind === "dlc") inner.appendChild(this.el("span", "dlc-chip", "DLC"));
            if (game.kind === "demo") inner.appendChild(this.el("span", "demo-chip", "DEMO"));
            // And one when the title is owned on another store, so buying a game
            // twice shows in the list instead of only behind a click.
            if (this.dupes.get(game.id)) inner.appendChild(this.dupeChip(this.dupes.get(game.id)));
            // And one for a figure the visitor typed over the store's own, so a
            // price that differs from IsThereAnyDeal is visibly theirs.
            if (game.edited) inner.appendChild(this.el("span", "edited-chip", "Edited"));
            td.appendChild(inner);
            tr.appendChild(td);
            return;
          }
          const td = this.el("td", cls, text);
          tr.appendChild(td);
          return;
        }
        // Platform cell: the store's mark, then its name — the eye finds the
        // column by glyph long before it reads the word. The label is the
        // narrow-column abbreviation (PlayStation → PS); the glyph still takes
        // the full name so the brand lookup keeps working.
        const td = this.el("td", "cell-platform");
        const pmark = brandIcon(text, 13);
        if (pmark) { pmark.classList.add("platform-mark"); td.appendChild(pmark); }
        td.appendChild(this.el("span", null, platformLabel(text) || ""));
        tr.appendChild(td);
      });
      // Verdict is the last column: the money columns keep their positions.
      const vcell = this.el("td", "verdict-cell");
      vcell.appendChild(tierBadge(verdict, lensFor(this.contentBench, game)));
      tr.appendChild(vcell);
      tbody.appendChild(tr);
    }
  },

  /** Grid of cover cards — the alternative to the table. */
  renderGrid(wrap, rows, prices, skeleton = false, verdicts = null) {
    if (!wrap) return;
    wrap.textContent = "";
    if (skeleton) {
      for (let i = 0; i < 8; i += 1) wrap.appendChild(this.el("div", "game-card is-skeleton"));
      return;
    }
    const hasKey = typeof localStorage !== "undefined" && !!localStorage.getItem("sgdb_api_key");
    for (const game of rows) {
      const price = prices[game.id];
      const verdict = verdicts ? verdicts.get(game.id) : null;
      const card = this.el("article", "game-card");
      card.dataset.action = "open";
      card.dataset.id = game.id;
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", `${game.name}, ${game.platform || "unknown platform"}`);

      const art = this.el("div", "cover");
      // Deterministic per-id hue: the same game always wears the same colour,
      // so the grid stays recognisable while art loads (or forever, without a
      // key) instead of showing an empty grey box.
      const hue = coverHue(game.id);
      art.style.background =
        `linear-gradient(160deg, hsl(${hue} 42% 24%), hsl(${(hue + 45) % 360} 42% 13%))`;
      const init = this.el("span", "cover-fallback", coverInitials(game.name));
      init.setAttribute("aria-hidden", "true");
      art.appendChild(init);

      const img = this.el("img", "cover-img");
      img.alt = "";
      img.decoding = "async";
      img.dataset.coverId = game.id;
      // The card fades the art in on load; without this listener the image
      // downloads fine and then sits at opacity 0 forever.
      img.addEventListener("load", () => img.classList.add("is-loaded"));
      // A 404 from the cover host falls back to the gradient, not a broken icon.
      img.addEventListener("error", () => { img.style.opacity = "0"; });
      art.appendChild(img);

      // The retail band (PS4/PS5) from public/*-band.png. It is only ever
      // revealed by app.js once the store named a console for this title, so
      // a Steam cover or a Sony title with no stated platform wears none.
      const psBand = this.el("span", "ps-band");
      psBand.setAttribute("aria-hidden", "true");  // decorative: the platform
      art.appendChild(psBand);                      // is printed under the card

      const badge = tierBadge(verdict, lensFor(this.contentBench, game));
      badge.classList.add("card-badge");
      art.appendChild(badge);

      if (game.hours != null && game.hours >= 1) {
        art.appendChild(this.el("span", "card-hours", hours(game.hours)));
      }
      if (game.kind === "demo") {
        art.appendChild(this.el("span", "demo-chip card-demo-chip", "DEMO"));
      }
      if (game.plusIncluded) {
        art.appendChild(this.plusBadge());
      }
      // The ear: a title owned on another store wears its marker at the cover's
      // top-right, mirroring the verdict badge at top-left. The platform is
      // already printed on the card, so the marker claims the fact rather than
      // naming a store — and it never trails the title, which broke alignment
      // wherever a name happened to end.
      if (this.dupes.get(game.id)) {
        const ear = this.dupeChip(this.dupes.get(game.id));
        ear.classList.add("dup-ear");
        art.appendChild(ear);
      }
      card.appendChild(art);

      const meta = this.el("div", "card-meta");
      const titleRow = this.el("p", "card-title", game.name);
      // Same add-on chip as the list, so a cover card reads as DLC too.
      if (game.kind === "dlc") titleRow.appendChild(this.el("span", "dlc-chip", "DLC"));
      // And for a figure of the visitor's own: the card shows the number, so it
      // has to show whose number it is.
      if (game.edited) titleRow.appendChild(this.el("span", "edited-chip", "Edited"));
      meta.appendChild(titleRow);
      // The band reads today's price against its own history, so it sits
      // directly under the name — above the row it explains.
      const band = this.priceBand(game, price);
      if (band) meta.appendChild(band);
      // Bottom line: amount on the left, store on the right — money first,
      // provenance after.
      const sub = this.el("p", "card-sub");
      sub.appendChild(this.el("span", "card-price",
        priceText(game, price, this.currency)));
      const store = this.el("span", "card-store");
      const cmark = brandIcon(game.platform, 12);
      if (cmark) { cmark.classList.add("card-mark"); store.appendChild(cmark); }
      // Same narrow-column rule as the table: abbreviated label, full name
      // still what the glyph looks up and what the aria-label announces.
      store.appendChild(this.el("span", null, platformLabel(game.platform) || "—"));
      sub.appendChild(store);
      meta.appendChild(sub);
      card.appendChild(meta);

      // Badge and brightness now agree: every Untouched card dims, whether its
      // playtime is known and under an hour or not reported at all — dimming on
      // the raw hours check only caught known-playtime games, so two identical
      // Untouched badges rendered at different opacity and read as a lighting
      // discrepancy rather than a state.
      if (verdict === "untouched") card.classList.add("unplayed");
      wrap.appendChild(card);
    }
  },

  /** Track showing where today's price sits between the all-time low and high.
   *  Decorative here — the drawer repeats the same fact as text. */
  priceBand(game, price) {
    const high = game.high, low = game.low;
    if (typeof price !== "number" || typeof high !== "number" || typeof low !== "number") return null;
    if (!(high > low)) return null;
    const pct = Math.max(0, Math.min(100, ((price - low) / (high - low)) * 100));
    const band = this.el("div", "price-band");
    band.setAttribute("aria-hidden", "true");
    const track = this.el("span", "band-track");
    const fill = this.el("span", "band-fill");
    fill.style.width = `${pct}%`;
    const marker = this.el("span", "band-marker");
    marker.style.left = `${pct}%`;
    track.appendChild(fill);
    track.appendChild(marker);
    band.appendChild(track);
    return band;
  },

  renderDrawer(drawerBody, game, price, state) {
    // The drawer is shared with the exporter; restore the game title.
    if (this.drawerTitle) this.drawerTitle.textContent = "Game details";
    if (!drawerBody) return;
    drawerBody.textContent = "";
    const cur = (state && state.currency) || this.currency;
    const verdicts = state && state.verdicts;
    const tier = verdicts ? verdicts.get(game.id) : null;

    // Cover + title together at the top: the same layered fallback the grid
    // cards use (gradient + initials), with the art stamped in when known.
    const head = this.el("div", "drawer-head");
    const art = this.el("div", "cover drawer-cover");
    const hue = coverHue(game.id);
    art.style.background =
      `linear-gradient(160deg, hsl(${hue} 42% 24%), hsl(${(hue + 45) % 360} 42% 13%))`;
    const init = this.el("span", "cover-fallback", coverInitials(game.name));
    init.setAttribute("aria-hidden", "true");
    art.appendChild(init);
    const img = this.el("img", "cover-img");
    img.alt = "";
    img.decoding = "async";
    img.dataset.coverId = game.id;
    img.addEventListener("load", () => img.classList.add("is-loaded"));
    img.addEventListener("error", () => { img.style.opacity = "0"; });
    art.appendChild(img);
    const psBand = this.el("span", "ps-band");
    psBand.setAttribute("aria-hidden", "true");
    art.appendChild(psBand);
    if (game.kind === "demo") {
      art.appendChild(this.el("span", "demo-chip card-demo-chip", "DEMO"));
    }
    if (game.plusIncluded) {
      art.appendChild(this.plusBadge());
    }
    head.appendChild(art);

    const titles = this.el("div", "drawer-titles");
    const drawerTitle = this.el("h3", "drawer-game-title", game.name);
    if (game.kind === "demo") drawerTitle.appendChild(this.el("span", "demo-chip", "DEMO"));
    titles.appendChild(drawerTitle);
    titles.appendChild(this.el("p", "muted", game.platform));
    head.appendChild(titles);
    drawerBody.appendChild(head);

    // Verdict first: it is the answer to the question the drawer exists for.
    const verdictRow = this.el("div", "drawer-row verdict-row");
    verdictRow.appendChild(this.el("span", null, "Verdict"));
    const drawerLens = lensFor(state && state.contentBench, game);
    verdictRow.appendChild(tierBadge(tier, drawerLens));
    drawerBody.appendChild(verdictRow);

    const priceRow = this.el("div", "drawer-row");
    priceRow.appendChild(this.el("span", null, "Current price"));
    priceRow.appendChild(this.el("strong", null, priceText(game, price, cur)));
    drawerBody.appendChild(priceRow);

    const hoursRow = this.el("div", "drawer-row");
    hoursRow.appendChild(this.el("span", null, "Playtime"));
    hoursRow.appendChild(this.el("strong", null, game.hours == null ? "unknown" : hours(game.hours)));
    drawerBody.appendChild(hoursRow);

    // Content consumed — only when a typical length exists. It annotates the
    // row here; the verdict lens it will feed is Phase 2, so nothing about the
    // badge or the ranking changes yet.
    if (game.expectedHours != null) {
      const contentRow = this.el("div", "drawer-row");
      contentRow.appendChild(this.el("span", null, "Content"));
      const pct = contentPct(game);
      contentRow.appendChild(this.el("strong", null,
        pct == null
          ? `${hours(game.expectedHours)} expected · not played`
          : `${Math.round(pct * 100)}% of ${hours(game.expectedHours)}`));
      drawerBody.appendChild(contentRow);
    }

    // What the visitor says they paid, and how long they played. Placeholders
    // rather than values, so an empty box always reads as "no override" and
    // Reset is the only thing that can bring the store's figure back. Buttons
    // rather than autosave: this drawer is rebuilt on every render, and an
    // unsaved box would be wiped mid-typing.
    const edit = (state.edits || {})[game.id] || {};
    const apiPrice = game.apiPrice !== undefined ? game.apiPrice : price;
    const apiHours = game.apiHours !== undefined ? game.apiHours : game.hours;
    const editRow = (labelText, key, raw, fmt) => {
      const row = this.el("div", "drawer-row edit-row");
      row.appendChild(this.el("span", null, labelText));
      const box = this.el("div", "edit-box");
      const input = this.el("input", "edit-input");
      input.type = "number";
      input.min = "0";
      input.step = key === "price" ? "0.01" : "0.5";
      input.value = "";
      input.placeholder = raw == null ? "—" : fmt(raw);
      input.setAttribute("aria-label", labelText);
      input.dataset.action = `edit-${key}`;
      box.appendChild(input);
      for (const [action, label] of [["save-edit", "Save"], ["reset-edit", "Reset"]]) {
        const b = this.el("button", action === "save-edit" ? "button small" : "button small ghost", label);
        b.type = "button";
        b.dataset.action = action;
        b.dataset.id = game.id;
        b.dataset.field = key;
        box.appendChild(b);
      }
      row.appendChild(box);
      drawerBody.appendChild(row);
      return input;
    };
    this.editInputs = {
      price: editRow("Your price", "price", apiPrice, (v) => money(v, cur)),
      hours: editRow("Playtime", "hours", apiHours, (v) => hours(v)),
      length: editRow("Typical length", "length", game.expectedHours, (v) => hours(v)),
    };
    this.editId = game.id;
    // The reference the Reset button restores, and — when a price was entered
    // in another currency — that currency's name, because there is no FX here
    // to move the number and quietly relabelling it would be a lie.
    drawerBody.appendChild(this.el("p", "muted edit-ref",
      `API: ${apiPrice == null ? "—" : money(apiPrice, cur)} · `
      + `${apiHours == null ? "unknown" : hours(apiHours)}`));
    if (edit.price !== undefined) {
      drawerBody.appendChild(this.el("p", "edit-note",
        `Your price: ${money(edit.price, cur)}`
        + (edit.currency && edit.currency !== cur ? ` (set in ${edit.currency})` : "")));
    }
    if (edit.hours !== undefined) {
      drawerBody.appendChild(this.el("p", "edit-note", `Your playtime: ${hours(edit.hours)}`));
    }
    if (edit.length !== undefined) {
      drawerBody.appendChild(this.el("p", "edit-note",
        `Your typical length: ${hours(edit.length)}`));
    }
    const editError = this.el("p", "edit-error");
    editError.hidden = true;
    drawerBody.appendChild(editError);
    this.editError = editError;
    drawerBody.appendChild(this.el("p", "muted edit-note",
      "These move the quartiles every verdict is read against, so your other "
      + "games may be re-graded."));

    // Held on another store too: the drawer is where the detail belongs — each
    // other copy's store, its price today and its own playtime, next to this
    // one's. The whole row is absent when the title is owned once.
    const others = state && state.dupes ? state.dupes.get(game.id) : null;
    if (others && others.length) {
      const dupeRow = this.el("div", "drawer-row");
      dupeRow.appendChild(this.el("span", null, "Also owned on"));
      dupeRow.appendChild(this.el("strong", null, others.map((o) => {
        const otherPrice = state.pricesEff ? state.pricesEff[o.id] : (state.prices ? state.prices[o.id] : null);
        const otherHours = o.hours == null ? "unknown" : hours(o.hours);
        return `${o.platform} · ${typeof otherPrice === "number" ? money(otherPrice, cur) : "—"} · ${otherHours}`;
      }).join("  /  ")));
      drawerBody.appendChild(dupeRow);
    }

    const vphRow = this.el("div", "drawer-row");
    vphRow.appendChild(this.el("span", null, `${symbol(cur)} / hour`));
    vphRow.appendChild(this.el("strong", null,
      perHour(pricePerHour(price, game.hours), cur)));
    drawerBody.appendChild(vphRow);

    // Where today's price sits between the all-time low and high — as words,
    // because a bar you can only see on hover is not information.
    if (typeof price === "number" && typeof game.high === "number" && typeof game.low === "number"
        && game.high > game.low) {
      const band = this.el("div", "drawer-row");
      band.appendChild(this.el("span", null, "All-time range"));
      band.appendChild(this.el("strong", null,
        `${money(game.low, cur)} – ${money(game.high, cur)}`));
      drawerBody.appendChild(band);

      const gap = game.high - price;
      const pos = this.el("div", "drawer-row");
      pos.appendChild(this.el("span", null, "Position"));
      pos.appendChild(this.el("strong", null, gap >= 0
        ? `${money(gap, cur)} below its all-time high`
        : `${money(-gap, cur)} above its all-time high`));
      drawerBody.appendChild(pos);
    }

    drawerBody.appendChild(this.el("p", "muted drawer-note",
      tierNote(tier, drawerLens)));
  },


  renderRegretRing(svg, score) {
    if (!svg) return;
    svg.textContent = "";
    const cx = 40, cy = 40, r = 30;
    const circumference = 2 * Math.PI * r;
    const pct = score == null ? 0 : Math.min(1, Math.max(0, score));

    const bg = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    bg.setAttribute("cx", cx); bg.setAttribute("cy", cy); bg.setAttribute("r", r);
    bg.setAttribute("fill", "none"); bg.setAttribute("stroke", "var(--border)"); bg.setAttribute("stroke-width", "8");
    svg.appendChild(bg);

    const ring = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    ring.setAttribute("cx", cx); ring.setAttribute("cy", cy); ring.setAttribute("r", r);
    ring.setAttribute("fill", "none"); ring.setAttribute("stroke", "var(--accent)");
    ring.setAttribute("stroke-width", "8");
    ring.setAttribute("stroke-dasharray", String(circumference));
    ring.setAttribute("stroke-dashoffset", String(circumference * (1 - pct)));
    ring.setAttribute("stroke-linecap", "round");
    ring.setAttribute("transform", "rotate(-90 40 40)");
    svg.appendChild(ring);
    // No centre label: the precise score sits right beside the gauge in the
    // KPI card, so repeating a rounded version here would be the duplicate
    // we just removed.
  },

  renderPlatforms(listEl, games, prices, active) {
    if (!listEl) return;
    listEl.textContent = "";
    const byPlatform = {};
    for (const g of games) {
      const p = byPlatform[g.platform] || { value: 0, count: 0 };
      const price = prices[g.id];
      if (typeof price === "number") { p.value += price; p.count += 1; }
      byPlatform[g.platform] = p;
    }
    const entries = Object.entries(byPlatform).sort((a, b) => b[1].value - a[1].value);
    if (entries.length === 0) {
      listEl.appendChild(this.el("p", "muted", "No priced games yet."));
      return;
    }
    const total = entries.reduce((s, [, p]) => s + p.value, 0);

    // Pie: one slice per platform, painted with the store's brand colour
    // (brandColor) — keyed by the store, not by its rank in this render.
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "platform-pie");
    svg.setAttribute("viewBox", "0 0 80 80");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Value by platform");
    const cx = 40, cy = 40, r = 36;
    let a0 = -Math.PI / 2;   // start at 12 o'clock
    entries.forEach(([platform, data]) => {
      const frac = total ? data.value / total : 0;
      const a1 = a0 + frac * 2 * Math.PI;
      const fill = brandColor(platform);
      const pct = total ? Math.round((data.value / total) * 100) : 0;
      let slice = null;
      if (frac >= 0.9999) {                       // single platform = full circle
        slice = document.createElementNS(NS, "circle");
        slice.setAttribute("cx", cx); slice.setAttribute("cy", cy); slice.setAttribute("r", r);
        slice.setAttribute("fill", fill);
      } else if (frac > 0) {
        slice = document.createElementNS(NS, "path");
        slice.setAttribute("d", pieSlice(cx, cy, r, a0, a1));
        slice.setAttribute("fill", fill);
        slice.setAttribute("stroke", "var(--surface)");   // separate slices
        slice.setAttribute("stroke-width", "1");
      }
      if (slice) {
        const title = document.createElementNS(NS, "title");   // native hover tooltip
        title.textContent = `${platform} — ${money(data.value, this.currency)} (${pct}%)`;
        slice.appendChild(title);
        slice.dataset.action = "filter-platform";             // click to filter the table
        slice.dataset.platform = platform;
        if (platform === active) slice.classList.add("is-active");
        svg.appendChild(slice);
      }
      a0 = a1;
    });
    listEl.appendChild(svg);

    // Legend: colour swatch, platform, value.
    const legend = this.el("div", "platform-legend");
    entries.forEach(([platform, data]) => {
      const row = this.el("div", "platform-row");
      row.dataset.action = "filter-platform";
      row.dataset.platform = platform;
      if (platform === active) row.classList.add("is-active");
      const swatch = this.el("span", "platform-swatch");
      swatch.style.background = brandColor(platform);
      row.appendChild(swatch);
      const lmark = brandIcon(platform, 13);
      if (lmark) { lmark.classList.add("platform-mark"); row.appendChild(lmark); }
      row.appendChild(this.el("span", "platform-name", platform));
      row.appendChild(this.el("span", "platform-value", money(data.value, this.currency)));
      legend.appendChild(row);
    });
    listEl.appendChild(legend);
  },

  /** The verdict card is a two-slide carousel: games (a count per verdict) and
   *  value (today's price summed per verdict) — both cut from state.verdicts,
   *  the map the facet chips count, so chart, chips and table always tell one
   *  story. The track node survives renders: its transform is the slide on
   *  screen, and only a stable node can animate. Add-ons carry no verdict, and
   *  free/unpriced rows sum to nothing on the value slide — they stay listed at
   *  ₹0 rather than silently vanishing. */
  renderVerdicts(listEl, state) {
    if (!listEl) return;
    const verdicts = state.verdicts;
    const onValue = state.verdictSlide === "value";
    if (this.verdictTitle) this.verdictTitle.textContent = onValue ? "Value by verdict" : "Games by verdict";
    const dots = this.verdictDots ? this.verdictDots.querySelectorAll(".carousel-dot") : [];
    for (const d of dots) {
      const on = (d.dataset.slide === "value") === onValue;
      if (on) d.classList.add("active"); else d.classList.remove("active");
      d.setAttribute("aria-pressed", String(on));
    }

    // Whole-library vocabulary in the facet chips' order; unknown trails — it
    // only appears when the library is too small to form a benchmark.
    const counts = {};
    for (const t of verdicts ? verdicts.values() : []) counts[t] = (counts[t] || 0) + 1;
    const order = ["regret", "untouched", "fair", "worth", "free", "nodata", "unknown"];
    const tiers = order.filter((t) => counts[t]);
    if (tiers.length === 0) {
      listEl.textContent = "";
      listEl.appendChild(this.el("p", "muted", "No games yet."));
      return;
    }

    // Value buckets: today's price per game by its verdict — whole library
    // (state.games, never the filtered rows) and the same price source the
    // platform pie sums, so the two cards agree about what a library is worth.
    const sums = {};
    for (const t of tiers) sums[t] = 0;
    for (const g of state.games || []) {
      if (state.excludePlus && g.plusIncluded) continue;
      const t = verdicts ? verdicts.get(g.id) : null;
      const p = (state.pricesEff || state.prices || {})[g.id];
      if (t in sums && typeof p === "number") sums[t] += p;
    }
    const gamesTotal = tiers.reduce((s, t) => s + counts[t], 0);
    const valueTotal = tiers.reduce((s, t) => s + sums[t], 0);

    const fill = (host, mode) => {
      host.textContent = "";
      const isValue = mode === "value";
      const vals = isValue ? sums : counts;
      const total = isValue ? valueTotal : gamesTotal;
      if (isValue && total === 0) {          // all free / all unpriced: no pie to draw
        host.appendChild(this.el("p", "muted", "No priced games yet."));
        return;
      }
      const colorFor = (t) => `var(--tier-${t})`;
      const games = (n) => `${n} ${n === 1 ? "game" : "games"}`;
      const NS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("class", "verdict-pie");
      svg.setAttribute("viewBox", "0 0 80 80");
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", isValue ? "Value by verdict" : "Games by verdict");
      const cx = 40, cy = 40, r = 36;
      let a0 = -Math.PI / 2;   // start at 12 o'clock
      for (const tier of tiers) {
        const frac = total ? vals[tier] / total : 0;
        const a1 = a0 + frac * 2 * Math.PI;
        const pct = total ? Math.round((vals[tier] / total) * 100) : 0;
        let slice = null;
        if (frac >= 0.9999) {                       // one tier = full circle
          slice = document.createElementNS(NS, "circle");
          slice.setAttribute("cx", cx); slice.setAttribute("cy", cy); slice.setAttribute("r", r);
          slice.setAttribute("fill", colorFor(tier));
        } else if (frac > 0) {
          slice = document.createElementNS(NS, "path");
          slice.setAttribute("d", pieSlice(cx, cy, r, a0, a1));
          slice.setAttribute("fill", colorFor(tier));
          slice.setAttribute("stroke", "var(--surface)");   // separate slices
          slice.setAttribute("stroke-width", "1");
        }
        if (slice) {
          const title = document.createElementNS(NS, "title");   // native hover tooltip
          title.textContent = isValue
            ? `${TIER_LABEL[tier] || tier} — ${money(vals[tier], this.currency)} (${pct}%)`
            : `${TIER_LABEL[tier] || tier} — ${games(vals[tier])} (${pct}%)`;
          slice.appendChild(title);
          slice.dataset.action = "tier";             // same filter as the facet chip
          slice.dataset.tier = tier;
          if (tier === state.tier && state.tier !== "All") slice.classList.add("is-active");
          svg.appendChild(slice);
        }
        a0 = a1;
      }
      host.appendChild(svg);

      const legend = this.el("div", "verdict-legend");
      for (const tier of tiers) {
        const row = this.el("div", "verdict-row");
        row.dataset.action = "tier";
        row.dataset.tier = tier;
        if (tier === state.tier && state.tier !== "All") row.classList.add("is-active");
        const swatch = this.el("span", "verdict-swatch");
        swatch.style.background = colorFor(tier);
        row.appendChild(swatch);
        row.appendChild(this.el("span", "verdict-name", TIER_LABEL[tier] || tier));
        row.appendChild(this.el("span", "verdict-count",
          isValue ? money(vals[tier], this.currency) : games(vals[tier])));
        legend.appendChild(row);
      }
      host.appendChild(legend);
    };

    let track = listEl.querySelector(".carousel-track");
    if (!track) {
      listEl.textContent = "";
      track = this.el("div", "carousel-track");
      track.appendChild(this.el("div", "carousel-slide"));
      track.appendChild(this.el("div", "carousel-slide"));
      listEl.appendChild(track);
    }
    const slides = track.querySelectorAll(".carousel-slide");
    fill(slides[0], "games");
    fill(slides[1], "value");
    track.style.transform = onValue ? "translateX(-50%)" : "translateX(0)";
  },
};

