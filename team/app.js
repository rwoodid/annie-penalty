"use strict";
const API_BASE = "https://huuhvadkavsxkqtdvups.supabase.co/functions/v1/matchday";
const SESSION_KEY = "ms-session";
const REMEMBER_KEY = "ms-remember";
let RECIPIENT = "the team";
/* Matchday Selector - the page's behaviour.
   Plain JavaScript, no libraries. Read it from top to bottom:
     1. settings and the formations
     2. the "state" (everything the manager has chosen) and saving it
     3. small helper functions
     4. drawing the Squad tab
     5. drawing the Team tab
     6. the Send button
     7. start-up
*/
"use strict";

// ---------------------------------------------------------------------------
// 1. Settings and formations
// ---------------------------------------------------------------------------

const STORAGE_KEY = "matchday-selector-state-v1";
const GROUP_ORDER = ["Goalkeepers", "Defenders", "Midfielders", "Forwards"];
const MAX_XI = 11;
const MAX_SUBS = 7;
const MAX_SQUAD = MAX_XI + MAX_SUBS;   // 18: 11 starters and up to 7 subs

// Each formation is a list of rows, from the goalkeeper up the pitch.
//   y     = how far down the pitch the row sits (0 = top, 100 = bottom)
//   group = which kind of player usually plays there (used by "Auto-fill")
//   slots = [short code, full name], left to right
const FORMATIONS = {
  "4-4-2": [
    { y: 88, group: "Goalkeepers", slots: [["GK", "Goalkeeper"]] },
    { y: 69, group: "Defenders", slots: [["LB", "Left back"], ["LCB", "Left centre-back"], ["RCB", "Right centre-back"], ["RB", "Right back"]] },
    { y: 44, group: "Midfielders", slots: [["LM", "Left midfield"], ["LCM", "Left centre midfield"], ["RCM", "Right centre midfield"], ["RM", "Right midfield"]] },
    { y: 17, group: "Forwards", slots: [["LS", "Left striker"], ["RS", "Right striker"]] },
  ],
  "4-3-3": [
    { y: 88, group: "Goalkeepers", slots: [["GK", "Goalkeeper"]] },
    { y: 69, group: "Defenders", slots: [["LB", "Left back"], ["LCB", "Left centre-back"], ["RCB", "Right centre-back"], ["RB", "Right back"]] },
    { y: 46, group: "Midfielders", slots: [["LCM", "Left centre midfield"], ["CM", "Centre midfield"], ["RCM", "Right centre midfield"]] },
    { y: 17, group: "Forwards", slots: [["LW", "Left wing"], ["ST", "Striker"], ["RW", "Right wing"]] },
  ],
  "4-2-3-1": [
    { y: 88, group: "Goalkeepers", slots: [["GK", "Goalkeeper"]] },
    { y: 70, group: "Defenders", slots: [["LB", "Left back"], ["LCB", "Left centre-back"], ["RCB", "Right centre-back"], ["RB", "Right back"]] },
    { y: 53, group: "Midfielders", slots: [["LDM", "Left defensive midfield"], ["RDM", "Right defensive midfield"]] },
    { y: 34, group: "Midfielders", slots: [["LAM", "Left attacking midfield"], ["CAM", "Centre attacking midfield"], ["RAM", "Right attacking midfield"]] },
    { y: 14, group: "Forwards", slots: [["ST", "Striker"]] },
  ],
  "3-5-2": [
    { y: 88, group: "Goalkeepers", slots: [["GK", "Goalkeeper"]] },
    { y: 70, group: "Defenders", slots: [["LCB", "Left centre-back"], ["CB", "Centre-back"], ["RCB", "Right centre-back"]] },
    { y: 46, group: "Midfielders", slots: [["LWB", "Left wing-back"], ["LCM", "Left centre midfield"], ["CM", "Centre midfield"], ["RCM", "Right centre midfield"], ["RWB", "Right wing-back"]] },
    { y: 17, group: "Forwards", slots: [["LS", "Left striker"], ["RS", "Right striker"]] },
  ],
  // Wing-backs sit as wide as in 3-5-2 (spread 70). The two 10s (LAM, RAM) sit
  // inside the two centre midfielders, so the four of them make a box.
  "3-4-2-1": [
    { y: 88, group: "Goalkeepers", slots: [["GK", "Goalkeeper"]] },
    { y: 72, group: "Defenders", slots: [["LCB", "Left centre-back"], ["CB", "Centre-back"], ["RCB", "Right centre-back"]] },
    { y: 50, group: "Midfielders", spread: 70, slots: [
      ["LWB", "Left wing-back", ["Defenders", "Midfielders"]],
      ["LCM", "Left centre midfield", ["Midfielders"]],
      ["RCM", "Right centre midfield", ["Midfielders"]],
      ["RWB", "Right wing-back", ["Defenders", "Midfielders"]],
    ]},
    { y: 30, group: "Midfielders", spread: 18, slots: [
      ["LAM", "Left attacking midfield", ["Midfielders", "Forwards"]],
      ["RAM", "Right attacking midfield", ["Midfielders", "Forwards"]],
    ]},
    { y: 12, group: "Forwards", slots: [["ST", "Striker", ["Forwards"]]] },
  ],
};

// How wide (in % of the pitch) a row of 1, 2, 3, 4 or 5 players spreads.
const ROW_SPREAD = { 1: 0, 2: 36, 3: 60, 4: 72, 5: 70 };

// Turn a formation into a flat list of 11 slots with x/y positions.
function buildSlots(formationName) {
  const slots = [];
  for (const row of FORMATIONS[formationName]) {
    const n = row.slots.length;
    const spread = row.spread !== undefined ? row.spread : ROW_SPREAD[n];
    row.slots.forEach(([code, label, prefs], i) => {
      const x = n === 1 ? 50 : 50 - spread / 2 + (spread / (n - 1)) * i;
      slots.push({ code, label, x, y: row.y, group: row.group, prefs: prefs || [row.group] });
    });
  }
  return slots;
}

// ---------------------------------------------------------------------------
// 2. State: everything the manager has chosen. It is saved in the browser
//    (localStorage) so a refresh does not lose anything.
// ---------------------------------------------------------------------------

let data = null;              // squad, fixtures and kits from the server
let state = {
  fixtureKey: "",             // which fixture is chosen
  kitOutfield: "outfield-1st",
  kitGk: "gk-1st",
  formation: "4-3-3",
  // players["9"] = { role: "xi" | "sub" | "unavailable", reason: "..." }
  // A player who is not in this list is simply "out".
  players: {},
  // slotNumbers[0..10] = shirt number in each pitch slot (or null)
  slotNumbers: new Array(11).fill(null),
  // setPieces[slideId][role] = shirt number or null. null (not yet loaded) = take the last match's picks.
  setPieces: null,
};
let activeSlot = null;        // the pitch slot the manager has just tapped

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* private mode etc. */ }
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && typeof saved === "object") state = Object.assign(state, saved);
  } catch (e) { /* ignore a broken save */ }

  // Tidy up anything that no longer exists (a player removed from the squad,
  // a kit or fixture that has gone, a slot list of the wrong length).
  const numbers = new Set(data.squad.map(p => String(p.number)));
  for (const n of Object.keys(state.players)) if (!numbers.has(n)) delete state.players[n];
  if (!FORMATIONS[state.formation]) state.formation = "4-3-3";
  if (!Array.isArray(state.slotNumbers) || state.slotNumbers.length !== 11) state.slotNumbers = new Array(11).fill(null);
  if (!data.kits.some(k => k.id === state.kitOutfield)) state.kitOutfield = firstKit("outfield");
  if (!data.kits.some(k => k.id === state.kitGk)) state.kitGk = firstKit("goalkeeper");
  if (!data.fixtures.some(f => fixtureKey(f) === state.fixtureKey)) state.fixtureKey = "";
  syncSlotsWithXI();
  spInitState();
}

function firstKit(group) {
  const k = data.kits.find(k => k.group === group);
  return k ? k.id : "";
}

// ---------------------------------------------------------------------------
// 3. Small helpers
// ---------------------------------------------------------------------------

const $ = (selector) => document.querySelector(selector);

// Make an element:  el("div", { class: "card" }, child1, child2 ...)
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (value !== false && value !== null && value !== undefined) node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

function fixtureKey(f) { return `${f.date}|${f.opponent}`; }
function currentFixture() { return data.fixtures.find(f => fixtureKey(f) === state.fixtureKey) || null; }
function playerByNumber(n) { return data.squad.find(p => p.number === n) || null; }
function roleOf(n) { const p = state.players[String(n)]; return p ? p.role : "out"; }
function numbersWithRole(role) {
  return data.squad.filter(p => roleOf(p.number) === role).map(p => p.number);
}

// UK-style date: "Sun 6 Dec 2026" (from 2026-12-06). Pass withYear: false for "Sun 6 Dec".
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function ukDate(iso, withYear = true) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (isNaN(date)) return iso;
  const short = `${DAYS[date.getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
  return withYear ? `${short} ${y}` : short;
}

// "FA Women's National League Southern Premier" -> "League", "FA Women's National League Cup" -> "Cup".
function shortCompetition(name) {
  const n = (name || "").trim();
  if (/cup/i.test(n)) return "Cup";
  if (/trophy/i.test(n)) return "Trophy";
  if (/friendly/i.test(n)) return "Friendly";
  if (/league/i.test(n)) return "League";
  return n;
}

// Kick-off may be a 24-hour time or the text "TBC".
function kickOffText(value) {
  return /^tbc$/i.test((value || "").trim()) ? "TBC" : value;
}

function fixtureLabel(f) {
  return `${ukDate(f.date, false)} \u00B7 ${f.opponent} (${f.home_away}) \u00B7 ${kickOffText(f.kick_off)} \u00B7 ${shortCompetition(f.competition)}`;
}

let toastTimer = null;
function toast(message) {
  const box = $("#toast");
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 3500);
}

// A headshot, or the player's initials if there is no photo.
// className lets the pitch and the cards use different sizes.
function headshot(player, imgClass = "") {
  const initials = (player.first_name[0] || "") + (player.surname[0] || "");
  const fallback = () => el("span", { class: "initials" }, initials.toUpperCase());
  if (!player.photo) return fallback();
  const img = el("img", { class: imgClass, src: player.photo, alt: player.name, loading: "lazy" });
  img.addEventListener("error", () => img.replaceWith(fallback()));   // photo missing -> initials
  return img;
}

// If somebody leaves the XI, take them off the pitch.
function syncSlotsWithXI() {
  const xi = new Set(numbersWithRole("xi"));
  state.slotNumbers = state.slotNumbers.map(n => (n !== null && xi.has(n) ? n : null));
}

// ---------------------------------------------------------------------------
// 4. The Squad tab
// ---------------------------------------------------------------------------

function renderFixtureSelect() {
  const select = $("#fixture-select");
  select.replaceChildren(el("option", { value: "" }, data.fixtures.length ? "Choose a fixture\u2026" : "No fixtures yet (edit data/fixtures.json)"));
  const sorted = [...data.fixtures].sort((a, b) => (a.date + a.kick_off).localeCompare(b.date + b.kick_off));
  for (const f of sorted) {
    select.append(el("option", { value: fixtureKey(f), selected: fixtureKey(f) === state.fixtureKey }, fixtureLabel(f)));
  }
  select.value = state.fixtureKey;
}

function renderKits() {
  for (const [boxId, group, stateKey] of [["#kit-outfield", "outfield", "kitOutfield"], ["#kit-gk", "goalkeeper", "kitGk"]]) {
    const box = $(boxId);
    box.replaceChildren();
    for (const kit of data.kits.filter(k => k.group === group)) {
      box.append(el("button", {
        type: "button", class: "kit" + (state[stateKey] === kit.id ? " selected" : ""),
        "aria-pressed": state[stateKey] === kit.id, title: kit.label,
        onclick: () => { state[stateKey] = kit.id; saveState(); renderKits(); },
      }, el("img", { src: kit.icon, alt: "" }), el("span", {}, kit.label)));
    }
  }
}

function renderSquad() {
  const container = $("#squad-groups");
  container.replaceChildren();
  const groups = [...GROUP_ORDER];
  for (const p of data.squad) if (!groups.includes(p.position_group)) groups.push(p.position_group);   // any new group name still shows
  for (const group of groups) {
    const players = data.squad.filter(p => p.position_group === group);   // already sorted by number
    if (!players.length) continue;
    container.append(el("div", { class: "group" },
      el("div", { class: "group-label" }, group),
      el("div", { class: "group-cards" }, players.map(playerCard))));
  }
  updateCounts();
}

function playerCard(p) {
  const role = roleOf(p.number);
  const entry = state.players[String(p.number)];

  const card = el("div", {
    class: "card " + role, role: "button", tabindex: "0", "data-number": p.number,
    "aria-label": `${p.name}, number ${p.number}, ${role === "out" ? "not in squad" : role}`,
    onclick: () => clickCard(p.number),
    onkeydown: (e) => { if (e.target === card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); clickCard(p.number); } },
  });

  const photo = el("div", { class: "photo" },
    headshot(p),
    el("span", { class: "badge-number" }, p.number),
    p.captain && el("span", { class: "badge-captain", title: "Captain" }, "C"),
    role !== "out" && el("span", { class: "pill " + role }, role === "xi" ? "XI" : role === "sub" ? "SUB" : "UNAVAILABLE"));

  const names = el("div", { class: "names" },
    el("div", { class: "first" }, p.first_name), el("div", { class: "last" }, p.surname));

  // Buttons stop the click reaching the card (which would toggle in/out).
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const buttons = el("div", { class: "card-buttons" },
    (role === "xi" || role === "sub") && el("button", { type: "button", class: "mini", onclick: stop(() => swapRole(p.number)) }, role === "xi" ? "To sub" : "To XI"),
    el("button", { type: "button", class: "mini", onclick: stop(() => toggleUnavailable(p.number)) }, role === "unavailable" ? "Available" : "Unavailable"));

  const reason = role === "unavailable" && el("div", { class: "reason", onclick: (e) => e.stopPropagation() },
    el("input", {
      type: "text", maxlength: "120", placeholder: "Reason (e.g. injured)", "aria-label": `Reason ${p.name} is unavailable`,
      value: entry.reason || "",
      oninput: (e) => { entry.reason = e.target.value; saveState(); },   // no redraw, so typing is not interrupted
    }));

  card.append(el("div", { class: "face" }, photo, names), buttons);
  if (reason) card.append(reason);
  return card;
}

// Click on a card: in the squad <-> out.
function squadSize() {
  return numbersWithRole("xi").length + numbersWithRole("sub").length;
}

function clickCard(number) {
  const key = String(number);
  if (roleOf(number) === "out") {
    // First 11 go in the starting XI, later ones are subs, up to 18 in all.
    if (squadSize() >= MAX_SQUAD) {
      return toast("Squad full: 18 max (11 + 7 subs)");
    }
    const asXi = numbersWithRole("xi").length < MAX_XI;
    if (!asXi && numbersWithRole("sub").length >= MAX_SUBS) {
      return toast("Squad full: 18 max (11 + 7 subs)");
    }
    state.players[key] = { role: asXi ? "xi" : "sub", reason: "" };
  } else {
    delete state.players[key];            // out (this also clears "unavailable")
  }
  afterSquadChange();
}

function swapRole(number) {
  const entry = state.players[String(number)];
  if (entry.role === "sub") {
    if (numbersWithRole("xi").length >= MAX_XI) return toast("The starting XI is full (11). Make someone a sub first.");
    entry.role = "xi";
  } else {
    if (numbersWithRole("sub").length >= MAX_SUBS) return toast("The subs are full (7).");
    entry.role = "sub";
  }
  afterSquadChange();
}

function toggleUnavailable(number) {
  const key = String(number);
  if (roleOf(number) === "unavailable") delete state.players[key];
  else state.players[key] = { role: "unavailable", reason: "" };
  afterSquadChange();
}

function afterSquadChange() {
  syncSlotsWithXI();
  saveState();
  renderSquad();
  if (!$("#panel-team").hidden) renderTeam();
  if (!$("#panel-sp").hidden) renderSetPieces();
}

function updateCounts() {
  const xi = numbersWithRole("xi").length;
  const subs = numbersWithRole("sub").length;
  const out = numbersWithRole("unavailable").length;
  const xiBox = $("#count-xi");
  xiBox.textContent = `XI ${xi}/11`;
  xiBox.className = "count " + (xi === 11 ? "good" : "bad");
  $("#count-subs").textContent = `Subs ${subs}/${MAX_SUBS}`;
  $("#count-out").textContent = `Unavailable ${out}`;
  spUpdateCount();
}

// ---------------------------------------------------------------------------
// 5. The Team tab
// ---------------------------------------------------------------------------

// On a phone the picker sits below the pitch, so scroll to it after a slot is tapped.
function scrollSidePanelIntoView() {
  const onSp = data && data.set_pieces && $("#panel-sp") && !$("#panel-sp").hidden;
  const picking = onSp ? spRole !== null : activeSlot !== null;
  const panel = $(onSp ? "#sp-side-panel" : "#side-panel");
  if (!picking || !panel) return;
  // Two frames later, so the picker has been drawn. Only scroll if it sits
  // below the visible area (on a phone the picker is under the pitch).
  const go = () => {
    const still = onSp ? spRole !== null : activeSlot !== null;
    if (!still) return;
    const rect = panel.getBoundingClientRect();
    if (rect.top > window.innerHeight * 0.45 || rect.bottom > window.innerHeight - 40) {
      window.scrollTo(0, Math.max(0, rect.top + window.scrollY - 8));
    }
  };
  requestAnimationFrame(() => requestAnimationFrame(go));
}


function renderTeam() {
  syncSlotsWithXI();
  const teamLayout = document.querySelector(".team-layout");
  if (teamLayout) teamLayout.classList.toggle("picking", activeSlot !== null);

  // Formation buttons
  const fbox = $("#formation-buttons");
  fbox.replaceChildren(...data.formations.map(name => el("button", {
    type: "button", class: name === state.formation ? "selected" : "", "aria-pressed": name === state.formation,
    onclick: () => changeFormation(name),
  }, name)));

  // Pitch slots (the SVG lines are already in the page, so only remove old slots)
  const pitch = $("#pitch");
  pitch.querySelectorAll(".slot").forEach(s => s.remove());
  buildSlots(state.formation).forEach((slot, i) => {
    const player = state.slotNumbers[i] !== null ? playerByNumber(state.slotNumbers[i]) : null;
    const button = el("button", {
      type: "button", class: "slot" + (player ? " filled" : "") + (activeSlot === i ? " active" : ""),
      style: `left:${slot.x}%; top:${slot.y}%`,
      "aria-label": `${slot.label}: ${player ? player.name : "empty"}`,
      onclick: () => { activeSlot = activeSlot === i ? null : i; renderTeam(); scrollSidePanelIntoView(); },
    },
      el("div", { class: "slot-circle" },
        player ? headshot(player, "face-img") : "+",
        player && el("span", { class: "badge-number" }, player.number)),
      el("div", { class: "slot-name" }, player ? player.surname : ""),
      el("div", { class: "slot-label" }, slot.code));
    pitch.append(button);
  });

  renderSidePanel();
  updateCounts();
}

function changeFormation(name) {
  // The 11 players keep their order (goalkeeper first, then defenders, midfield, attack),
  // so changing formation shuffles them along sensibly rather than emptying the pitch.
  state.formation = name;
  activeSlot = null;
  saveState();
  renderTeam();
}

function renderSidePanel() {
  const panel = $("#side-panel");
  const slots = buildSlots(state.formation);
  const xi = numbersWithRole("xi").map(playerByNumber);
  panel.replaceChildren();

  if (!xi.length) {
    panel.append(el("h3", {}, "No starting XI yet"),
      el("p", {}, "Go to the Squad tab and click players in. The first 11 become the starting XI, then come back here to place them."));
    return;
  }

  if (activeSlot === null) {
    const placed = state.slotNumbers.filter(n => n !== null).length;
    panel.append(el("h3", {}, `Starting XI \u00B7 ${placed}/${xi.length} placed`),
      el("p", {}, "Tap a position on the pitch, then choose a player here."),
      el("div", { class: "pick-list" }, xi.map(p => {
        const at = state.slotNumbers.indexOf(p.number);
        return pickRow(p, at >= 0 ? `Playing ${slots[at].code}` : "Not placed yet", false, () => {
          // Tapping a player first: put them in the next empty slot.
          const empty = state.slotNumbers.indexOf(null);
          if (at >= 0) { activeSlot = at; renderTeam(); scrollSidePanelIntoView(); }
          else if (empty >= 0) { state.slotNumbers[empty] = p.number; saveState(); renderTeam(); }
          else toast("Every slot is full. Tap a slot to swap a player.");
        });
      })));
    return;
  }

  const slot = slots[activeSlot];
  const here = state.slotNumbers[activeSlot];
  panel.append(el("h3", {}, `Choose: ${slot.label} (${slot.code})`),
    el("div", { class: "pick-list" }, xi.map(p => {
      const at = state.slotNumbers.indexOf(p.number);
      const note = at === activeSlot ? "In this slot" : at >= 0 ? `Now at ${slots[at].code} (will swap)` : "Not placed yet";
      return pickRow(p, note, p.number === here, () => assign(activeSlot, p.number));
    })),
    el("button", { type: "button", class: "btn btn-ghost", onclick: () => { state.slotNumbers[activeSlot] = null; activeSlot = null; saveState(); renderTeam(); } }, "Clear this slot"),
    " ",
    el("button", { type: "button", class: "btn btn-ghost", onclick: () => { activeSlot = null; renderTeam(); } }, "Cancel"));
}

function pickRow(p, note, current, onclick, extra = {}) {
  return el("button", { type: "button", class: "pick" + (current ? " current" : ""), "data-number": p.number, onclick },
    el("span", { class: "mini-photo" }, headshot(p)),
    extra.badge ? el("span", { class: "role-badge" }, extra.badge) : null,
    el("span", {}, el("b", {}, extra.title || `${p.number} ${p.surname}`), el("small", {}, note)));
}

// Put a player in a slot. If they were already in another slot, the two swap.
function assign(slotIndex, number) {
  const from = state.slotNumbers.indexOf(number);
  const displaced = state.slotNumbers[slotIndex];
  if (from >= 0) state.slotNumbers[from] = displaced;   // may be null
  state.slotNumbers[slotIndex] = number;
  activeSlot = null;
  saveState();
  renderTeam();
}

// Fill empty slots by preferred position group, then anyone left fills the gaps.
// First preferences are used first (so centre-backs take defenders before the
// wing-backs do, and the two 10s only take a forward if no midfielder is left).
function autoFill() {
  const slots = buildSlots(state.formation);
  const free = numbersWithRole("xi").filter(n => !state.slotNumbers.includes(n)).map(playerByNumber);
  const take = (i, groups) => {
    if (state.slotNumbers[i] !== null) return;
    const idx = free.findIndex(p => groups.includes(p.position_group));
    if (idx >= 0) state.slotNumbers[i] = free.splice(idx, 1)[0].number;
  };
  const maxPref = Math.max(0, ...slots.map(s => (s.prefs || [s.group]).length));
  for (let p = 0; p < maxPref; p++) {
    slots.forEach((slot, i) => {
      const prefs = slot.prefs || [slot.group];
      if (prefs[p]) take(i, [prefs[p]]);
    });
  }
  slots.forEach((slot, i) => {
    if (state.slotNumbers[i] === null && free.length) state.slotNumbers[i] = free.shift().number;
  });
  activeSlot = null;
  saveState();
  renderTeam();
}

// ---------------------------------------------------------------------------
// 5b. The Set pieces tab
//     Four slides (Sweden corner, defending corners, wide free kicks, the wall).
//     The roles and where they sit come from the slide templates (via the server).
//     Pick a role, then pick a player from THIS WEEK'S squad. Anyone who holds a
//     role but is not in the squad (or is unavailable) is flagged in red and
//     blocks the send until someone else is chosen.
// ---------------------------------------------------------------------------

const PITCH = { penX: [16.7, 83.3], penD: 39.6, sixX: [33.6, 66.4], sixD: 16.7, goalX: [41.1, 58.9], goalD: 2.2,
                spotY: 28.0, arcR: 12.5, aspectY: 0.72 };        // same stylised half pitch as the slides

let spSlideId = "sweden-corner";   // slide on show
let spRole = null;                 // role just tapped (same idea as activeSlot on the Team tab)

const spSlide = (id) => data.set_pieces.slides.find(s => s.id === id);
const spRoleLabel = (role) => ({ taker: "Taker", stay_back: "Stay back" }[role] || role);
const spBadge = (role) => ({ taker: "TK", stay_back: "SB" }[role] || role);
const spValid = (n) => n !== null && n !== undefined && (roleOf(n) === "xi" || roleOf(n) === "sub");

// The nickname used on the slides (a player can have a different wording on one slide).
function spNick(slideId, number) {
  const n = data.set_pieces.nicknames;
  const p = playerByNumber(number);
  return (n.per_slide[slideId] || {})[number] || n.default[number] || (p ? p.first_name : String(number));
}

function spPicksFromLast() {
  const picks = {};
  const known = new Set(data.squad.map(p => p.number));
  for (const sl of data.set_pieces.slides) {
    picks[sl.id] = {};
    const used = new Set();
    for (const r of sl.slots) {
      let n = (data.set_pieces.last.picks[sl.id] || {})[r.role];
      if (!known.has(n) || used.has(n)) n = null;        // unknown or repeated on this slide
      if (n !== null) used.add(n);
      picks[sl.id][r.role] = n;
    }
  }
  return picks;
}

function spInitState() {
  if (!data.set_pieces) { state.setPieces = null; return; }
  if (!state.setPieces || typeof state.setPieces !== "object") {
    state.setPieces = spPicksFromLast();                 // first open: start from the last match
    return;
  }
  // Keep what the manager has chosen, but make sure every slide and role exists.
  const known = new Set(data.squad.map(p => p.number));
  for (const sl of data.set_pieces.slides) {
    const mine = state.setPieces[sl.id] || {};
    state.setPieces[sl.id] = {};
    for (const r of sl.slots) state.setPieces[sl.id][r.role] = known.has(mine[r.role]) ? mine[r.role] : null;
  }
  for (const id of Object.keys(state.setPieces)) if (!spSlide(id)) delete state.setPieces[id];
}

// Which role (if any) does this player hold on this slide?
function spRoleHeldBy(slideId, number) {
  const picks = state.setPieces[slideId] || {};
  return Object.keys(picks).find(r => picks[r] === number) || null;
}

function spFlagged() {                 // roles holding someone who is not in this week's squad / is unavailable
  const out = [];
  if (!state.setPieces) return out;
  for (const sl of data.set_pieces.slides)
    for (const r of sl.slots) {
      const n = state.setPieces[sl.id][r.role];
      if (n !== null && !spValid(n)) out.push({ slide: sl.id, role: r.role, number: n });
    }
  return out;
}

function spCounts() {
  let filled = 0, total = 0;
  for (const sl of data.set_pieces.slides)
    for (const r of sl.slots) { total++; if (state.setPieces[sl.id][r.role] !== null) filled++; }
  return { filled, total, empty: total - filled, needs: spFlagged().length };
}

function spUpdateCount() {
  const pill = $("#count-sp");
  if (!pill) return;
  if (!data || !data.set_pieces || !state.setPieces) { pill.hidden = true; return; }
  const c = spCounts();
  pill.hidden = false;
  pill.textContent = c.needs ? `Set pieces: ${c.needs} need a player` : `Set pieces ${c.filled}/${c.total}`;
  pill.className = "count " + (c.needs ? "bad" : c.empty ? "bad" : "good");
  pill.style.color = c.needs ? "#fff" : "";
  pill.style.background = c.needs ? "var(--red-dark)" : "";
}

function spPayload() {
  const out = {};
  for (const sl of data.set_pieces.slides) {
    out[sl.id] = {};
    for (const r of sl.slots) {
      const n = state.setPieces[sl.id][r.role];
      out[sl.id][r.role] = n === null ? null : { no: n, name: spNick(sl.id, n) };
    }
  }
  return out;
}

function spSave() { saveState(); renderSetPieces(); }

// ----- drawing -----
// The slide's view, with a margin so circles and names at the very edge are not cut off.
function spView(sl) {
  const px = sl.slots.map(r => r.x);
  const width = sl.view.x[1] - sl.view.x[0];
  if (Math.max(...px) - Math.min(...px) < 0.4 * width) {
    // A tight cluster (the wall): zoom in on the players so they are big enough to tap.
    const sy = sl.slots.map(r => r.y);
    const y0 = Math.min(...sy) - 12, y1 = Math.max(...sy) + 12;
    const w = Math.max(Math.max(...px) - Math.min(...px) + 18, (y1 - y0) * PITCH.aspectY * 2.6);
    const cx = (Math.max(...px) + Math.min(...px)) / 2;
    return { x: [cx - w / 2, cx + w / 2], y: [y0, y1] };
  }
  return { x: [sl.view.x[0] - 3, sl.view.x[1] + 3], y: [sl.view.y[0] - 5.5, sl.view.y[1] + 5.5] };
}

function pitchSvg(view) {
  const [x0, x1] = view.x, [y0, y1] = view.y;
  const W = x1 - x0, H = (y1 - y0) * PITCH.aspectY;
  const X = (x) => x - x0, Y = (y) => (y - y0) * PITCH.aspectY;
  const L = 'fill="none" stroke="rgba(255,255,255,.5)" stroke-width="2"';
  let svg = `<svg class="sp-lines" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">`;
  for (let k = Math.floor(y0 / 5); k * 5 < y1; k++)
    svg += `<rect x="0" y="${Y(k * 5)}" width="${W}" height="${5 * PITCH.aspectY + 0.05}" fill="${k % 2 ? "#1D4A31" : "#1A4430"}"/>`;
  svg += `<path d="M0 0H${W}V${H}H0Z M${X(0)} ${Y(0)}V${Y(100)}H${X(100)}V${Y(0)}Z" fill="rgba(0,0,0,.22)" fill-rule="evenodd"/>`;
  svg += `<rect x="${X(0)}" y="${Y(0)}" width="${100}" height="${Y(100) - Y(0)}" ${L}/>`;
  svg += `<rect x="${X(PITCH.penX[0])}" y="${Y(0)}" width="${PITCH.penX[1] - PITCH.penX[0]}" height="${Y(PITCH.penD) - Y(0)}" ${L}/>`;
  svg += `<rect x="${X(PITCH.sixX[0])}" y="${Y(0)}" width="${PITCH.sixX[1] - PITCH.sixX[0]}" height="${Y(PITCH.sixD) - Y(0)}" ${L}/>`;
  svg += `<rect x="${X(PITCH.goalX[0])}" y="${Y(-PITCH.goalD)}" width="${PITCH.goalX[1] - PITCH.goalX[0]}" height="${Y(0) - Y(-PITCH.goalD)}" fill="rgba(255,255,255,.12)" stroke="rgba(255,255,255,.75)" stroke-width="2"/>`;
  const sy = Y(PITCH.spotY), r = PITCH.arcR, dy = Y(PITCH.penD) - sy;
  svg += `<circle cx="${X(50)}" cy="${sy}" r="0.6" fill="rgba(255,255,255,.6)"/>`;
  if (r > dy) { const dx = Math.sqrt(r * r - dy * dy);
    svg += `<path d="M ${X(50) - dx} ${Y(PITCH.penD)} A ${r} ${r} 0 0 0 ${X(50) + dx} ${Y(PITCH.penD)}" ${L}/>`; }
  if (y1 >= 95) svg += `<path d="M ${X(50) - r} ${Y(100)} A ${r} ${r} 0 0 1 ${X(50) + r} ${Y(100)}" ${L}/>`;
  return svg + "</svg>";
}

function renderSetPieces() {
  const root = $("#sp-scroll");
  if (!data.set_pieces || !state.setPieces) {
    $("#sp-banner").replaceChildren();
    $("#sp-tabs").replaceChildren();
    root.replaceChildren(el("p", { class: "hint" }, "The set-piece templates could not be read, so this tab is not available."));
    $("#sp-side-panel").replaceChildren();
    return;
  }
  const sl = spSlide(spSlideId);
  $("#sp-layout").classList.toggle("picking", spRole !== null);

  renderSpBanner();

  // Slide picker (four buttons with how many roles are filled)
  $("#sp-tabs").replaceChildren(...data.set_pieces.slides.map(s => {
    const picks = state.setPieces[s.id];
    const filled = s.slots.filter(r => picks[r.role] !== null).length;
    const needs = s.slots.some(r => picks[r.role] !== null && !spValid(picks[r.role]));
    return el("button", {
      type: "button", class: (s.id === spSlideId ? "selected " : "") + (needs ? "needs" : ""), "data-slide": s.id,
      "aria-pressed": s.id === spSlideId,
      onclick: () => { spSlideId = s.id; spRole = null; renderSetPieces(); },
    }, s.title, el("span", { class: "sp-n" }, `${filled}/${s.slots.length}`));
  }));

  // The diagram
  const view = spView(sl);
  const [x0, x1] = view.x, [y0, y1] = view.y;
  const ratio = (x1 - x0) / ((y1 - y0) * PITCH.aspectY);
  const pitch = el("div", { class: "sp-pitch", id: "sp-pitch" });
  pitch.style.aspectRatio = ratio.toFixed(3);
  pitch.innerHTML = pitchSvg(view);
  const pos = (x, y) => `left:${((x - x0) / (x1 - x0) * 100).toFixed(2)}%; top:${((y - y0) / (y1 - y0) * 100).toFixed(2)}%`;
  for (const f of sl.fixed.filter(f => f.x > x0 && f.x < x1 && f.y > y0 && f.y < y1)) pitch.append(el("div", { class: "sp-fixed" + (f.kind === "opp-gk" ? " opp" : ""), style: pos(f.x, f.y), title: f.kind === "gk" ? "Goalkeeper (fixed)" : "Opposition goalkeeper" }, "GK"));

  for (const r of sl.slots) {
    const n = state.setPieces[sl.id][r.role];
    const player = n !== null ? playerByNumber(n) : null;
    const needs = n !== null && !spValid(n);
    pitch.append(el("button", {
      type: "button", "data-role": r.role,
      class: "slot sp-slot" + (n !== null ? " filled" : "") + (needs ? " needs" : "") + (spRole === r.role ? " active" : ""),
      style: pos(r.x, r.y),
      "aria-label": `${sl.title} ${r.label}: ${n === null ? "empty" : spNick(sl.id, n)}${needs ? ", needs a player" : ""}`,
      title: r.hint ? `${r.label}: ${r.hint}` : r.label,
      onclick: () => spPickRole(r.role),
    },
      el("div", { class: "slot-circle" }, player ? headshot(player, "face-img") : r.label.length <= 2 ? r.label : spBadge(r.role),
        el("span", { class: "badge-number" }, spBadge(r.role))),
      el("div", { class: "slot-name" }, n !== null ? spNick(sl.id, n) : ""),
      needs && el("div", { class: "needs-tag" }, "Needs a player")));
  }
  root.replaceChildren(pitch);
  spFitPitch(pitch, ratio);
  renderSpSide();
  updateCounts();
  requestAnimationFrame(() => { spFitPitch(pitch, ratio); spFitSlots(); });
}

// Fit the pitch into the space above the bottom bar (desktop) or to the viewport width (phone).
function spFitPitch(pitch, ratio) {
  if (!pitch) return;
  const phone = window.matchMedia("(max-width: 900px)").matches;
  const layout = $("#sp-layout");
  const bar = document.querySelector(".bottombar");
  if (phone || !layout || !bar) {
    if (layout) layout.style.height = "";
    pitch.style.width = "100%";
    pitch.style.height = "";
    pitch.style.maxWidth = "100%";
    return;
  }
  const top = layout.getBoundingClientRect().top;
  const avail = Math.max(220, Math.floor(bar.getBoundingClientRect().top - 12 - top));
  layout.style.height = avail + "px";
  const wrap = $("#sp-wrap") || $("#sp-scroll") || pitch.parentElement;
  const maxW = wrap.getBoundingClientRect().width;
  const maxH = avail;
  let w = maxW, h = w / ratio;
  if (maxH > 0 && h > maxH) { h = maxH; w = h * ratio; }
  pitch.style.width = Math.max(0, Math.floor(w)) + "px";
  pitch.style.height = Math.max(0, Math.floor(h)) + "px";
  pitch.style.maxWidth = "100%";
}

// Make the player circles as big as the closest pair of slots allows, then put each name
// above or below its player, wherever it does not run into another player or name.
function spFitSlots() {
  const pitch = $("#sp-pitch");
  if (!pitch || !data || !data.set_pieces || !pitch.clientWidth) return;
  const sl = spSlide(spSlideId);
  const view = spView(sl);
  const W = pitch.clientWidth, H = pitch.clientHeight;
  const sx = W / (view.x[1] - view.x[0]);
  let min = Infinity;
  for (let i = 0; i < sl.slots.length; i++)
    for (let j = i + 1; j < sl.slots.length; j++)
      min = Math.min(min, Math.hypot((sl.slots[i].x - sl.slots[j].x) * sx, (sl.slots[i].y - sl.slots[j].y) * sx * PITCH.aspectY));
  const tiny = window.innerWidth < 500;
  const size = Math.max(tiny ? 18 : 24, Math.min(tiny ? 26 : 48, min * (tiny ? 0.82 : 0.92)));
  pitch.style.setProperty("--sp-size", size.toFixed(0) + "px");

  const R = size / 2;
  const px = (x) => (x - view.x[0]) / (view.x[1] - view.x[0]) * W;
  const py = (y) => (y - view.y[0]) / (view.y[1] - view.y[0]) * H;
  const circles = [...sl.slots.map(r => ({ x: px(r.x), y: py(r.y) })), ...sl.fixed.map(f => ({ x: px(f.x), y: py(f.y) }))];
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const placed = [];
  const order = [...sl.slots].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const r of order) {
    const node = pitch.querySelector(`.sp-slot[data-role="${r.role}"]`);
    if (!node) continue;
    const label = node.querySelector(".slot-name");
    const w = (label.scrollWidth || 40) + 6, cx = px(r.x), cy = py(r.y);
    const tag = node.querySelector(".needs-tag") ? 16 : 0;
    const below = { x: cx - w / 2, y: cy + R, w, h: 15 + tag };
    const above = { x: cx - w / 2, y: cy - R - 15, w, h: 15 };
    const clear = (box) => box.x >= -2 && box.y >= -2 && box.x + box.w <= W + 2 && box.y + box.h <= H + 2 && !circles.some(c => (c.x !== cx || c.y !== py(r.y)) && hit(box, { x: c.x - R, y: c.y - R, w: 2 * R, h: 2 * R })) && !placed.some(p => hit(box, p));
    const right = { x: cx + R + 2, y: cy - 8, w, h: 15 };
    const left = { x: cx - R - 2 - w, y: cy - 8, w, h: 15 };
    const prefs = (tiny || min < 36)
      ? [["side-r", right], ["side-l", left], ["above", above], ["", below]]
      : [["", below], ["above", above], ["side-r", right], ["side-l", left]];
    const choice = prefs.find(([, box]) => clear(box)) || ["", below];
    node.classList.remove("above", "side-r", "side-l");
    if (choice[0]) node.classList.add(choice[0]);
    placed.push(choice[1]);
  }
}

// ----- the red banner for anyone who is no longer in the squad -----
function renderSpBanner() {
  const box = $("#sp-banner");
  const flagged = spFlagged();
  box.replaceChildren();
  if (!flagged.length) return;
  const byPlayer = {};
  flagged.forEach(f => { (byPlayer[f.number] = byPlayer[f.number] || []).push(f); });
  const entries = Object.entries(byPlayer);
  const bits = [];
  if (entries.length > 3) {
    const names = entries.map(([num, list]) => spNick(list[0].slide, Number(num))).join(", ");
    bits.push(el("span", {}, `\u26A0 ${entries.length} players with set-piece roles are not in this week's squad (${names}): ${flagged.length} roles. `));
  } else {
    for (const [num, list] of entries) {
      const n = Number(num);
      const why = roleOf(n) === "unavailable" ? "is unavailable" : "is not in this week's squad";
      bits.push(el("span", {}, `\u26A0 ${spNick(list[0].slide, n)} (#${n}) ${why}: ${list.length} role${list.length === 1 ? "" : "s"}. `));
    }
  }
  box.append(el("div", { class: "error" }, ...bits,
    el("span", {}, "Tap a red role, then pick a player from the list. Send is blocked until these are filled.")));
}

// Compact slide / role notes sit under the slide buttons, not in the side panel.
function renderSpNote() {
  const box = $("#sp-note");
  if (!box) return;
  const sl = spSlide(spSlideId);
  const role = sl.slots.find(r => r.role === spRole);
  const bits = [sl.subtitle, sl.note, role && role.hint].filter(Boolean);
  box.hidden = !bits.length;
  box.replaceChildren(bits.length ? el("p", {}, bits.join(" ")) : null);
}

// ----- the side panel: the same squad list as the Team tab (XI, then subs) -----
function renderSpSide() {
  const panel = $("#sp-side-panel");
  const sl = spSlide(spSlideId);
  const picks = state.setPieces[sl.id];
  panel.replaceChildren();
  renderSpNote();

  const xi = numbersWithRole("xi").map(playerByNumber);
  const subs = numbersWithRole("sub").map(playerByNumber);
  const squad = [...xi, ...subs];
  if (!squad.length) {
    panel.append(el("h3", {}, "No squad yet"),
      el("p", {}, "Go to the Squad tab and click players in, then come back here to place them."));
    return;
  }

  const heldOf = (n) => spRoleHeldBy(sl.id, n);
  const noteFor = (p) => {
    const held = heldOf(p.number);
    const sub = roleOf(p.number) === "sub" ? " \u00B7 SUB" : "";
    if (spRole === null) return (held ? `On ${spRoleLabel(held)}` : "Not placed yet") + sub;
    if (held === spRole) return "In this role" + sub;
    if (held) return `Now on ${spRoleLabel(held)} (will swap)` + sub;
    return "Not placed yet" + sub;
  };
  const row = (p) => pickRow(
    p, noteFor(p), spRole !== null && picks[spRole] === p.number,
    () => spClickPlayer(p.number),
    { title: `${p.number} ${spNick(sl.id, p.number)}`, badge: heldOf(p.number) ? spBadge(heldOf(p.number)) : null }
  );

  if (spRole === null) {
    const filled = sl.slots.filter(r => picks[r.role] !== null).length;
    panel.append(
      el("h3", {}, `${sl.title} \u00B7 ${filled}/${sl.slots.length} placed`),
      el("p", {}, "Tap a role on the pitch, then choose a player here."),
      el("div", { class: "pick-list" }, squad.map(row)));
    return;
  }

  const r = sl.slots.find(x => x.role === spRole);
  const current = picks[r.role];
  const needs = current !== null && !spValid(current);
  const code = spBadge(r.role);
  panel.append(
    el("h3", {}, `Choose: ${r.label}${code !== r.label ? " (" + code + ")" : ""}`),
    needs && el("div", { class: "error" }, `Currently #${current} ${spNick(sl.id, current)} \u2013 not in this week's squad. Pick someone else.`),
    el("div", { class: "pick-list" }, squad.map(row)),
    el("button", { type: "button", class: "btn btn-ghost", onclick: () => { picks[r.role] = null; spRole = null; spSave(); } }, "Clear this role"), " ",
    el("button", { type: "button", class: "btn btn-ghost", onclick: () => { spRole = null; renderSetPieces(); } }, "Cancel"));
}

function spPickRole(role) {
  spRole = spRole === role ? null : role;
  renderSetPieces();
  scrollSidePanelIntoView();
}

// Tap a player in the list: same rules as the Team tab.
function spClickPlayer(number) {
  const sl = spSlide(spSlideId);
  const held = spRoleHeldBy(sl.id, number);
  if (spRole === null) {
    if (held) { spRole = held; renderSetPieces(); scrollSidePanelIntoView(); }
    else {
      const empty = sl.slots.find(r => state.setPieces[sl.id][r.role] === null);
      if (empty) spAssign(empty.role, number);
      else toast("Every role is filled. Tap a role to swap a player.");
    }
    return;
  }
  spAssign(spRole, number);
}

// Put a player in a role. If they already hold another role on this slide, the two swap
// (the same as placing a player who is already on the pitch on the Team tab).
// A holder who is not in this week's squad is not swapped onto the other role: that role is cleared.
function spAssign(role, number) {
  const picks = state.setPieces[spSlideId];
  const held = spRoleHeldBy(spSlideId, number);
  const displaced = picks[role];
  if (held !== null && held !== role) picks[held] = spValid(displaced) ? displaced : null;
  picks[role] = number;
  spRole = null;
  spSave();
}

// ----- go back to the last match's picks -----
async function spResetToLast() {
  if (!window.confirm("Reset all four set pieces to the picks from the last match? Your changes on this tab will be lost.")) return;
  try {
    const response = await apiFetch("data");
    if (response.ok) data.set_pieces = (await response.json()).set_pieces || data.set_pieces;   // the very latest saved picks
  } catch (e) { /* use what we already have */ }
  state.setPieces = spPicksFromLast();
  spRole = null;
  spSave();
  const last = data.set_pieces.last;
  toast(last.source === "last"
    ? `Restored the picks from the last match${last.fixture && last.fixture.opponent ? " (" + last.fixture.opponent + ")" : ""}.`
    : "Restored the starting picks.");
}

// ---------------------------------------------------------------------------
// 6. The Send button
// ---------------------------------------------------------------------------

function kitById(id) { return data.kits.find(k => k.id === id); }

// Build the JSON that goes to the server.
function buildPayload() {
  const slots = buildSlots(state.formation);
  const person = (n) => { const p = playerByNumber(n); return { number: p.number, name: p.name }; };
  const f = currentFixture();
  const outfield = kitById(state.kitOutfield);
  const gk = kitById(state.kitGk);
  const kit = {};
  if (outfield) { kit.outfield = outfield.choice; if (outfield.socks) kit.outfield_socks = outfield.socks; }
  if (gk) kit.gk = gk.choice;

  return {
    action: "selection",
    fixture: f && { opponent: f.opponent, home_away: f.home_away, date: f.date, kick_off: f.kick_off, competition: f.competition },
    kit,                                      // the same shape the squad-graphics template uses
    formation: state.formation,
    positions: slots.map((s, i) => {
      const n = state.slotNumbers[i];
      return { slot: s.code, label: s.label, number: n, name: n !== null ? playerByNumber(n).name : null };
    }),
    starting_xi: numbersWithRole("xi").map(person),
    subs: numbersWithRole("sub").map(person),
    unavailable: numbersWithRole("unavailable").map(n => ({ ...person(n), reason: (state.players[String(n)].reason || "").trim() })),
    squad: [...numbersWithRole("xi"), ...numbersWithRole("sub")].sort((a, b) => a - b)
      .map(n => ({ ...person(n), position_group: playerByNumber(n).position_group, role: roleOf(n) === "xi" ? "starting_xi" : "sub" })),
    ...(data.set_pieces ? { set_pieces: spPayload() } : {}),
    sent_at: new Date().toISOString(),
  };
}

// One id per time the summary is opened. Retries reuse it, so the server can
// recognise a repeat and never send the same selection twice.
let sendId = null;
let sending = false;

function newSendId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

function openSummary() {
  sendId = newSendId();
  const payload = buildPayload();
  const problems = [];     // stop the send
  const warnings = [];     // allowed, but worth a look

  if (!payload.fixture) problems.push("Choose a fixture on the Squad tab first.");
  const xiCount = payload.starting_xi.length;
  if (xiCount !== 11) warnings.push(`The starting XI has ${xiCount} players, not 11.`);
  const empty = payload.positions.filter(p => p.number === null).length;
  if (empty) warnings.push(`${empty} of the 11 pitch positions ${empty === 1 ? "is" : "are"} empty (Team tab).`);
  // Fewer than 7 subs is fine: just show the count. Do not warn about it.
  // Set pieces: a role holding someone who is not in this week's squad blocks the send;
  // an empty role only warns.
  if (data.set_pieces) {
    const flagged = spFlagged();
    if (flagged.length) {
      problems.push("Set pieces need a player (tap the red roles on the Set pieces tab): " +
        flagged.map(f => `${spSlide(f.slide).title} ${spRoleLabel(f.role)} (${spNick(f.slide, f.number)} #${f.number})`).join(", ") + ".");
    }
    const c = spCounts();
    if (c.empty) warnings.push(`${c.empty} set-piece role${c.empty === 1 ? " is" : "s are"} empty (Set pieces tab).`);
  }

  const summary = $("#summary");
  summary.replaceChildren();
  problems.forEach(t => summary.append(el("div", { class: "error" }, t)));
  warnings.forEach(t => summary.append(el("div", { class: "warning" }, "\u26A0 " + t)));

  const f = payload.fixture;
  const list = (items, fmt) => items.length ? el("ul", {}, items.map(i => el("li", {}, fmt(i)))) : el("p", {}, "None");
  const oLabel = kitById(state.kitOutfield), gLabel = kitById(state.kitGk);
  summary.append(
    el("h4", {}, "Fixture"),
    el("p", {}, f ? `${ukDate(f.date)} \u00B7 ${f.opponent} (${f.home_away === "H" ? "home" : "away"}) \u00B7 ${kickOffText(f.kick_off) === "TBC" ? "kick-off TBC" : f.kick_off} \u00B7 ${f.competition}` : "Not chosen"),
    el("h4", {}, "Kit"),
    el("p", {}, `${oLabel ? oLabel.label : "-"} \u00B7 ${gLabel ? gLabel.label : "-"}`),
    el("h4", {}, `Formation ${payload.formation}`),
    el("p", {}, payload.positions.map(p => `${p.slot}: ${p.number !== null ? p.number + " " + p.name : "empty"}`).join("  \u00B7  ")),
    el("h4", {}, `Starting XI (${xiCount})`), list(payload.starting_xi, p => `${p.number} ${p.name}`),
    el("h4", {}, `Subs (${payload.subs.length}/7)`), list(payload.subs, p => `${p.number} ${p.name}`),
    el("h4", {}, `Unavailable (${payload.unavailable.length})`), list(payload.unavailable, p => `${p.number} ${p.name} \u2013 ${p.reason || "no reason given"}`));
  if (payload.set_pieces) {
    summary.append(el("h4", {}, "Set pieces"));
    summary.append(el("ul", {}, data.set_pieces.slides.map(sl => el("li", {},
      el("b", {}, sl.title + ": "),
      sl.slots.map(r => `${spRoleLabel(r.role)} ${(payload.set_pieces[sl.id][r.role] || { name: "\u2014" }).name}`).join(" \u00B7 ")))));
  }

  $("#send-result").textContent = "";
  $("#send-result").className = "dialog-result";
  const confirm = $("#confirm-send");
  confirm.disabled = problems.length > 0;
  confirm.textContent = warnings.length ? "Send anyway" : sendLabel();
  confirm.dataset.label = confirm.textContent;
  $("#overlay").hidden = false;
  confirm.focus();
}

// Wait helper
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// One try at POSTing, with a time limit so it can never hang forever.
async function postOnce(body, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await apiFetch("send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: controller.signal,
    });
    let reply = null;
    try { reply = await response.json(); } catch (e) { /* not JSON */ }
    return { response, reply };
  } finally {
    clearTimeout(timer);
  }
}

// Send, retrying when the connection itself fails (no answer at all). That happens when the
// computer running the server has been asleep and is only just waking up: the first
// connection attempts get dropped ("Load failed" in Safari). Every retry carries the same
// send_id, so the server ignores a repeat of something it already has.
// An answer from the server (even an error) is final: we never retry those.
async function confirmSend() {
  if (sending) return;
  sending = true;
  const confirm = $("#confirm-send");
  const result = $("#send-result");
  const delays = window.MATCHDAY_RETRY_DELAYS || [1500, 3000, 6000, 10000];   // pauses between tries
  const timeoutMs = window.MATCHDAY_ATTEMPT_TIMEOUT_MS || 15000;
  const tries = delays.length + 1;

  confirm.disabled = true;
  confirm.textContent = "Sending\u2026";
  result.className = "dialog-result";
  result.textContent = "Sending\u2026";

  const payload = buildPayload();
  payload.send_id = sendId;
  const body = JSON.stringify(payload);       // built once, so every retry is identical

  let lastError = "no answer from the server";
  let outcome = null;                         // "ok" or "fail"
  let message = "";
  try {
    for (let attempt = 1; attempt <= tries; attempt++) {
      try {
        const { response, reply } = await postOnce(body, timeoutMs);
        if (response.ok && reply && reply.ok) { outcome = "ok"; message = reply.message; break; }
        // The server answered with an error: show it, do not retry.
        if (response.status === 401) { clearSession(); showPin("Your session ended. Enter the PIN again, then press Send again. Your picks are kept."); }
        outcome = "fail";
        message = (reply && reply.error) || `The server answered HTTP ${response.status}`;
        break;
      } catch (err) {
        // Network failure or timeout. Safari says "Load failed".
        lastError = err.name === "AbortError" ? "timed out" : err.message;
        if (attempt < tries) {
          result.textContent = `Connection hiccup (${lastError}). The server may be waking up. Trying again\u2026 (${attempt + 1} of ${tries})`;
          await sleep(delays[attempt - 1]);
        }
      }
    }
  } finally {
    sending = false;       // whatever happens, never stay stuck on "Sending"
  }

  if (outcome === "ok") {
    result.className = "dialog-result ok";
    result.textContent = "\u2713 " + message;
    confirm.textContent = "Sent \u2713";               // stays disabled: it has been sent
    if ($("#overlay").hidden) toast("\u2713 " + message);
    return;
  }
  result.className = "dialog-result fail";
  result.textContent = outcome === "fail"
    ? "Could not send: " + message
    : `Could not send after ${tries} tries: ${lastError}. Nothing was lost - your choices are saved on this page. Press Try again, or check the connection.`;
  confirm.disabled = false;
  confirm.textContent = "Try again";
  if ($("#overlay").hidden) toast("Could not send: " + (message || lastError));
}

// ---------------------------------------------------------------------------
// 7. Start-up
// ---------------------------------------------------------------------------

function showTab(name) {
  for (const tab of ["squad", "team", "sp"]) {
    $("#panel-" + tab).hidden = tab !== name;
    $("#tab-" + tab).classList.toggle("active", tab === name);
    $("#tab-" + tab).setAttribute("aria-selected", tab === name);
  }
  activeSlot = null;
  spRole = null;
  if (name === "team") renderTeam();
  else if (name === "sp") renderSetPieces();
  else renderSquad();
}

async function startApp() {
  try {
    const response = await apiFetch("data");
    if (!response.ok) throw new Error("HTTP " + response.status);
    data = await response.json();
  } catch (err) {
    if (err && err.name === "NeedPin") return;       // the PIN screen is already showing
    document.querySelector("main").prepend(el("div", { class: "error" }, "Could not load the squad data: " + err.message));
    return;
  }
  RECIPIENT = data.recipient || "the team";
  $("#send-btn").textContent = "Send to " + RECIPIENT + "\u2026";
  $("#dialog-title").textContent = "Send to " + RECIPIENT + "?";
  $("#season").textContent = data.season;
  loadState();

  $("#fixture-select").addEventListener("change", (e) => { state.fixtureKey = e.target.value; saveState(); });
  document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => showTab(t.dataset.tab)));
  $("#autofill").addEventListener("click", autoFill);
  $("#clear-slots").addEventListener("click", () => { state.slotNumbers = new Array(11).fill(null); activeSlot = null; saveState(); renderTeam(); });
  $("#send-btn").addEventListener("click", openSummary);
  $("#cancel-send").addEventListener("click", () => { $("#overlay").hidden = true; });
  $("#confirm-send").addEventListener("click", confirmSend);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#overlay").hidden = true; });

  $("#sp-reset").addEventListener("click", spResetToLast);
  window.addEventListener("resize", () => {
    const pitch = $("#sp-pitch");
    if (!pitch || !data || !data.set_pieces) return;
    const view = spView(spSlide(spSlideId));
    spFitPitch(pitch, (view.x[1] - view.x[0]) / ((view.y[1] - view.y[0]) * PITCH.aspectY));
    spFitSlots();
  });

  renderFixtureSelect();
  renderKits();
  renderSquad();
}


// ---------------------------------------------------------------------------
// 8. PIN, session and talking to the server
// ---------------------------------------------------------------------------
// This page holds no squad data. After the PIN is accepted the server gives a signed
// session token; every request carries it. Without it the server returns nothing.
function sendLabel() { return "Send to " + RECIPIENT; }

function getSession() {
  try {
    const s = sessionStorage.getItem(SESSION_KEY);
    if (s) return s;
  } catch (e) { /* storage blocked */ }
  try {
    const r = JSON.parse(localStorage.getItem(REMEMBER_KEY) || "null");
    if (r && r.token && r.exp * 1000 > Date.now()) return r.token;
    localStorage.removeItem(REMEMBER_KEY);
  } catch (e) { /* ignore */ }
  return null;
}
function clearSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  try { localStorage.removeItem(REMEMBER_KEY); } catch (e) { /* ignore */ }
}
function storeSession(token, exp, remember) {
  try { sessionStorage.setItem(SESSION_KEY, token); } catch (e) { /* ignore */ }
  if (remember) { try { localStorage.setItem(REMEMBER_KEY, JSON.stringify({ token, exp })); } catch (e) { /* ignore */ } }
}

// fetch() to the server with the session token. A 401 clears the session and shows the PIN screen.
async function apiFetch(route, init) {
  const opts = Object.assign({ cache: "no-store" }, init || {});
  opts.headers = Object.assign({}, opts.headers || {}, { "X-Matchday-Token": getSession() || "" });
  const response = await fetch(API_BASE + "/" + route, opts);
  if (response.status === 401 && route === "data") {
    clearSession();
    showPin("Please enter the PIN.");
    const err = new Error("PIN needed"); err.name = "NeedPin"; throw err;
  }
  return response;
}

function showPin(message) {
  document.body.classList.add("locked");
  $("#pin-screen").hidden = false;
  $("#pin-msg").className = "pin-msg" + (message && !/wrong|too many|could not/i.test(message) ? " note" : "");
  $("#pin-msg").textContent = message || "";
  $("#pin-input").value = "";
  setTimeout(() => { try { $("#pin-input").focus(); } catch (e) { /* ignore */ } }, 50);
}

let appStarted = false;
async function unlocked() {
  $("#pin-screen").hidden = true;
  document.body.classList.remove("locked");
  if (!appStarted) { appStarted = true; await startApp(); if (!data) appStarted = false; }
}

async function submitPin(event) {
  event.preventDefault();
  const button = $("#pin-go");
  const pin = $("#pin-input").value.trim();
  if (!pin) return;
  button.disabled = true;
  $("#pin-msg").className = "pin-msg note";
  $("#pin-msg").textContent = "Checking\u2026";
  try {
    const response = await fetch(API_BASE + "/auth", {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
      body: JSON.stringify({ pin, remember: $("#pin-remember").checked }),
    });
    let reply = null;
    try { reply = await response.json(); } catch (e) { /* not JSON */ }
    if (response.ok && reply && reply.ok) {
      storeSession(reply.token, reply.expires_at, $("#pin-remember").checked);
      $("#pin-input").value = "";
      await unlocked();
      return;
    }
    $("#pin-msg").className = "pin-msg";
    $("#pin-msg").textContent = (reply && reply.error) || "Could not check the PIN (HTTP " + response.status + ").";
    $("#pin-input").value = "";
  } catch (err) {
    $("#pin-msg").className = "pin-msg";
    $("#pin-msg").textContent = "Could not reach the server. Check the connection and try again.";
  } finally {
    button.disabled = false;
  }
}

async function start() {
  $("#pin-form").addEventListener("submit", submitPin);
  $("#lock-btn").addEventListener("click", () => { clearSession(); location.reload(); });
  if (getSession()) await unlocked();       // a saved session: skip the PIN screen (the server still checks it)
  else showPin("");
}

start();

