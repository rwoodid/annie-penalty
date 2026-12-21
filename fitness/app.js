// Christmas Fitness Tracker - page logic.
// No login: a player taps her name and this device remembers it (localStorage).
// All saving goes through the "fitness" edge function, which checks every input.

const API_BASE = "https://huuhvadkavsxkqtdvups.supabase.co/functions/v1/fitness";
const ME_KEY = "fitness_me_v1";
const TOTAL = 11;

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------------------------------------------------------------- the squad (Eve's tables) and targets
const PLAYERS = [
  { id: "annie-colston", name: "Annie Colston", number: 9, cap: 769, mas: 106 },
  { id: "isi-meade", name: "Isi Meade", number: 4, cap: 779, mas: 108 },
  { id: "charlie-taylor", name: "Charlie Taylor", number: 6, cap: 799, mas: 111 },
  { id: "katie-sherwood", name: "Katie Sherwood", number: 2, cap: 799, mas: 111 },
  { id: "tianna-russell-cartwright", name: "Tianna Russell-Cartwright", number: 20, cap: 814, mas: 113 },
  { id: "tori-st-clair", name: "Tori St-Clair", number: 7, cap: 814, mas: 113 },
  { id: "libby-waylen", name: "Libby Waylen", number: 15, cap: 833, mas: 116 },
  { id: "karly-norman", name: "Karly Norman", number: 19, cap: 833, mas: 116 },
  { id: "lacy-liggett", name: "Lacy Liggett", number: 13, cap: 838, mas: 116 },
  { id: "sarah-king", name: "Sarah King", number: 17, cap: 853, mas: 118 },
  { id: "taylor-macdonald", name: "Taylor Macdonald", number: 8, cap: 857, mas: 119 },
  { id: "vi-budaieva", name: "Vi Budaieva", number: 30, cap: 868, mas: 120 },
  { id: "izzy-cook", name: "Izzy Cook", number: 10, cap: 896, mas: 124 },
  { id: "sky-bedwell", name: "Sky Bedwell", number: 27, cap: 896, mas: 124 },
  { id: "helena-diaz-butcher", name: "Helena Diaz-Butcher", number: 11, cap: 905, mas: 125 },
  { id: "elise-clayton", name: "Elise Clayton", number: 22, cap: 909, mas: 126 },
];
const playerById = (id) => PLAYERS.find((p) => p.id === id);

// ---------------------------------------------------------------- the plan
const SESSIONS = [
  { id: "w1-accdec", week: 1, type: "speed", kind: "Speed", name: "Acc-Dec Speed", sug: "Suggested: Wed 23 Dec" },
  { id: "w1-fb1", week: 1, type: "gym", kind: "Gym", name: "Full Body 1", sug: "Suggested: Wed 23 Dec" },
  { id: "w1-capacity", week: 1, type: "cond", kind: "Conditioning", name: "Capacity", sug: "Suggested: Thu 24 Dec" },
  { id: "w1-mas", week: 1, type: "cond", kind: "Conditioning", name: "MAS", sug: "Suggested: Sun 27 Dec" },
  { id: "w1-fb2", week: 1, type: "gym", kind: "Gym", name: "Full Body 2", sug: "Suggested: Sun 27 Dec" },
  { id: "w2-capacity", week: 2, type: "cond", kind: "Conditioning", name: "Capacity", sug: "Suggested: Mon 28 Dec" },
  { id: "w2-accdec", week: 2, type: "speed", kind: "Speed", name: "Acc-Dec Speed", sug: "Suggested: Tue 29 Dec" },
  { id: "w2-fb1", week: 2, type: "gym", kind: "Gym", name: "Full Body 1", sug: "Suggested: Tue 29 Dec" },
  { id: "w2-mas", week: 2, type: "cond", kind: "Conditioning", name: "MAS", sug: "Suggested: Wed 30 Dec" },
  { id: "w2-maxspeed", week: 2, type: "speed", kind: "Speed", name: "Max Speed", sug: "Suggested: Thu 31 Dec" },
  { id: "w2-fb2", week: 2, type: "gym", kind: "Gym", name: "Full Body 2", sug: "Suggested: Thu 31 Dec" },
];
const sessionById = (id) => SESSIONS.find((s) => s.id === id);
const WEEKS = { 1: "Week 1 &middot; 21&ndash;27 Dec", 2: "Week 2 &middot; 28 Dec&ndash;3 Jan" };

const WARMUP = `
  <div class="warm">
    <h3>Warm-up first</h3>
    <p class="muted">Complete this prior to any on-feet conditioning or speed session.</p>
    <div class="warm-grid">
      <div><b>1. Raiser (over 10m)</b><ul><li>Jog x2</li><li>Backpedal x2</li><li>Side shuffles</li><li>Forward shuffles</li><li>Forward skips</li></ul></div>
      <div><b>2. Activation/Mobility</b><ul><li>Leg swings (forward &amp; back) &ndash; 10 each leg</li><li>Forward lunge &amp; twist &ndash; 5 each leg</li><li>Hamstring sweeps &ndash; 5 each leg</li><li>SL RDL &ndash; 5 each leg</li><li>Lateral lunge &amp; kick across &ndash; 5 each leg</li></ul></div>
      <div><b>3. Plyometrics</b><ul><li>Lateral hop &amp; stick x4 each side</li><li>Double leg pogos x10</li><li>Skip for height x10m</li><li>A skips x10m</li><li>Scissor bounds x10m</li></ul></div>
      <div><b>4. Mini sprint efforts</b><ul><li>10m @ 80%</li><li>15m @ 80%</li><li>15m @ 90%</li><li>15m @ 100%</li></ul></div>
    </div>
  </div>`;

function gymCards(rows) {
  return rows.map((r) => `
    <div class="ex-card">
      <div class="ex-title">${esc(r[0])}</div>
      <div class="ex-vm"><span class="tag">${esc(r[1])}</span><span class="tag">${esc(r[2])}</span></div>
      ${r[3] && r[3] !== "-" ? `<div>${esc(r[3])}</div>` : ""}
      ${r[4] && r[4] !== "N/A" ? `<div class="alt"><b>Alternative:</b> ${esc(r[4])}</div>` : ""}
    </div>`).join("");
}
const FB1 = [
  ["1A. Leg Press", "3x8", "3-4 RIR", "Pause for a second at the top & bottom of the movement", "Back Squat / DB Goblet Squat (at home)"],
  ["1B. Box Jump", "3x3", "Max", "Land on the box as soft as you can", "Countermovement Jump (as high as possible)"],
  ["2. DB Bench Press", "3x8", "3-4 RIR", "Pause for a second at the top & bottom of movement", "BW Push Ups"],
  ["3. Double leg hamstring curl", "3x6", "3-4 RIR", "3s to straighten leg, 1s to bent leg", "Resisted leg curl (lie on your front and have someone pull your ankle and you need to pull your heel to your bum)"],
  ["4. Cable Row", "3x10", "3-4 RIR", "Pull towards your belly button", "DB One Arm Row"],
];
const FB1_ROB = [
  ["a) Deadbug", "X12", "With Plate or DBs", "-", "BW at home"],
  ["b) Pallof Press with rotation", "x10 ES", "With band or cable", "Press out and rotate round", "Russian twists at home"],
  ["c) Side Plank", "x20s ES", "BW", "Keep hips off the floor", "BW"],
];
const FB2 = [
  ["1. BB RDL", "3x8", "3-4 RIR", "3s down, 1s up", "DB RDL"],
  ["2. Chin Ups", "3x8", "BW or assisted", "Pause for a second at the top & bottom of movement", "Lat Pulldown"],
  ["3. DB Split Squat", "3x6", "3-4 RIR", "Both feet on floor, keep chest up", "BW At Home"],
  ["4A. DB Seated Shoulder Press", "3x10", "3-4 RIR", "Squeeze your elbow to your ear", "BW Piked Push Up (At home)"],
  ["4B. DB Lateral Lunge", "3x6 ES", "3-4 RIR", "Keep chest up and squat to one side", "Copenhagen Plank Dips"],
];
const FB2_ROB = [
  ["a) SL Hamstring Hold", "x20s ES", "Foot elevated on bench", "Pull foot into bench & push hips high", "N/A"],
  ["b) SL Calf Raises", "X12 ES", "3 RIR (DB or Machine)", "2s down, 1s up and hold for 1s at top", "BW"],
];

function detailHtml(s, me) {
  const base = s.id.slice(3);
  if (base === "accdec") return WARMUP + `
    <h3>Acc-Dec Speed</h3>
    <p class="muted">For marking cones, use 1 big step as 1m.</p>
    <p><b>1. Accelerations</b></p><ul><li>Complete 1x effort over 10m</li><li>Complete 1x effort over 20m</li><li>Complete 2x effort over 30m</li></ul>
    <p><b>2. Decelerations</b></p><ul><li>Accelerate out to 5m and stop x2</li><li>Accelerate out to 10m and stop x2</li></ul>
    <p><b>3. Change of Direction</b></p><ul><li>Accelerate out to 10m, stop and accelerate back to start</li><li>Complete 2 max efforts on each leg</li></ul>
    <img class="pitch-img" src="pitch-accdec.png" alt="Pitch diagram for the Acc-Dec speed session">`;
  if (base === "maxspeed") return WARMUP + `
    <h3>Max Speed</h3>
    <p><b>1. High Speed Runs</b></p><ul><li>Complete 4x full pitch lengths</li><li>Each rep in 20s</li><li>Take 40s rest between</li><li>Focus on good running mechanics</li></ul>
    <p><b>2. Max Velocity</b></p><ul><li>Build up speed over first 15m to edge of box</li><li>Hold speed over 30m to other side of 6-yard</li><li>1x @ 80%</li><li>1x @ 90%</li><li>2x @ 100%</li></ul>
    <img class="pitch-img" src="pitch-maxspeed.png" alt="Pitch diagram for the Max Speed session">`;
  if (base === "capacity") return WARMUP + `
    <h3>Capacity</h3>
    <div class="target-box"><div class="t-label">Your target each rep</div><div class="t-val">${me.cap} m</div><div class="t-sub">The distances are a minimum for each rep</div></div>
    <p>Complete 4 rounds of the following:</p>
    <ul><li>4 mins @ 8/10 &ndash; aim for ${me.cap} m</li><li>3 mins active recovery &ndash; walk or light jog</li></ul>
    <p class="muted"><b>If completing off-feet:</b> 4 rounds of 4 mins @ 8/10, 3 mins @ 2/10</p>`;
  if (base === "mas") return WARMUP + `
    <h3>MAS</h3>
    <div class="target-box"><div class="t-label">Your target in each 30s</div><div class="t-val">${me.mas} m</div><div class="t-sub">In 30s, reach this distance (minimum)</div></div>
    <ol><li>Complete 8 reps of 30s on, 30s rest</li><li>Once done 8 reps, take 90s rest</li><li>Repeat 8 reps of 30s on, 30s off</li></ol>
    <p class="muted"><b>If completing off-feet:</b> 2 x 8 of 30s on @ 9/10, 30s rest</p>`;
  if (base === "fb1") return `
    <p class="muted">RIR = Reps in reserve at end of set. ES = each side.</p>
    <div class="warn-note">Always complete the speed session before a gym session.</div>
    ${gymCards(FB1)}
    <h3>Robustness &ndash; 3 rounds</h3>
    ${gymCards(FB1_ROB)}`;
  if (base === "fb2") return `
    <p class="muted">RIR = Reps in reserve at end of set. ES = each side.</p>
    <div class="warn-note">Always complete the speed session before a gym session.</div>
    ${gymCards(FB2)}
    <h3>Robustness &ndash; 3 rounds</h3>
    ${gymCards(FB2_ROB)}`;
  return "";
}

// ---------------------------------------------------------------- state
let state = { today: null, ticks: [], extras: [] };
let me = null;
let week = null;
let openSession = null;
const pending = new Set();

function loadMe() {
  try { const id = localStorage.getItem(ME_KEY); return playerById(id) || null; } catch (e) { return null; }
}
function saveMe(id) { try { if (id) localStorage.setItem(ME_KEY, id); else localStorage.removeItem(ME_KEY); } catch (e) { /* ignore */ } }

async function api(route, body) {
  const opts = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { method: "GET" };
  opts.cache = "no-store";
  const res = await fetch(API_BASE + route, opts);
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || !data || data.ok === false) {
    const err = new Error((data && data.error) || "Could not reach the server. Check your connection and try again.");
    err.status = res.status;
    throw err;
  }
  return data;
}

async function refresh() {
  const data = await api("/state");
  state = { today: data.today, ticks: data.ticks || [], extras: data.extras || [] };
}

let toastTimer = null;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

const fmtDate = (iso) => {
  if (!iso) return "";
  const d = new Date(iso + "T12:00:00Z");
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};
const firstName = (p) => p.name.split(" ")[0];

// ---------------------------------------------------------------- who are you
function photoHtml(p) { return `<img src="photos/${p.id}.webp" alt="" loading="lazy">`; }

function renderPicker() {
  $("#pick-grid").innerHTML = PLAYERS.map((p) => `
    <button class="pcard" type="button" data-id="${p.id}">
      <span class="badge-number">${p.number}</span>
      <div class="photo">${photoHtml(p)}</div>
      <div class="names"><span class="first">${esc(p.name.split(" ")[0])}</span><span class="last">${esc(p.name.split(" ").slice(1).join(" "))}</span></div>
    </button>`).join("");
}
function showPicker() {
  document.body.classList.add("choosing");
  $("#pick-screen").hidden = false;
}
function hidePicker() {
  $("#pick-screen").hidden = true;
  document.body.classList.remove("choosing");
}

// ---------------------------------------------------------------- my plan
function myTicks() { return state.ticks.filter((t) => t.player === me.id); }
function tickFor(sid) { return state.ticks.find((t) => t.player === me.id && t.session === sid); }
function pctOf(done) { return Math.round((done / TOTAL) * 100); }

function currentWeek() {
  if (!state.today) return 1;
  return state.today >= "2026-12-28" ? 2 : 1;
}

function cheerText(done) {
  const left = TOTAL - done;
  const name = esc(firstName(me));
  if (done === 0) return `Let's go, ${name}! Tick off each session as you do it and get in the <b>best possible shape for Fulham away</b>.`;
  if (done === TOTAL) return `<b>100%! Incredible, ${name}.</b> All 11 sessions done. You'll be flying for Fulham away!`;
  if (done >= 9) return `So close, ${name}! Just <b>${left} to go</b> for 100%. Fulham away is coming.`;
  if (done >= 6) return `Over halfway, ${name}! <b>${done} of 11</b> done. Keep building for Fulham away.`;
  return `Great start, ${name}! <b>${done} of 11</b> done. Every session gets you closer to your best for Fulham away.`;
}

function renderPlan() {
  const done = myTicks().length;
  const pct = pctOf(done);
  const ring = $("#ring");
  ring.style.setProperty("--p", String(pct));
  ring.classList.toggle("full", done === TOTAL);
  $("#ring-pct").textContent = pct + "%";
  $("#ring-count").textContent = `${done} of ${TOTAL}`;
  $("#who-name").textContent = me.name;
  $("#who-photo").innerHTML = photoHtml(me);
  $("#cheer").innerHTML = cheerText(done);

  if (week === null) week = currentWeek();
  document.querySelectorAll(".week-btn").forEach((b) => b.classList.toggle("selected", Number(b.dataset.week) === week));

  $("#sessions").innerHTML = SESSIONS.filter((s) => s.week === week).map((s) => {
    const t = tickFor(s.id);
    let sub = esc(s.sug);
    if (s.name === "Capacity") sub = `Your target: <span class="target">${me.cap} m</span> per 4 min rep &middot; ` + sub;
    if (s.name === "MAS") sub = `Your target: <span class="target">${me.mas} m</span> per 30s &middot; ` + sub;
    if (t) sub = `<span class="sess-done-on">&#10003; Done ${esc(fmtDate(t.done_on))}</span>`;
    return `
      <div class="sess type-${s.type} ${t ? "done" : ""}" data-id="${s.id}" role="button" tabindex="0" aria-label="${esc(s.name)}: see the session">
        <div class="sess-type"></div>
        <div class="sess-main">
          <div class="sess-kind">${esc(s.kind)}</div>
          <div class="sess-name">${esc(s.name)}</div>
          <div class="sess-sub">${sub}</div>
        </div>
        <button class="sess-tick" type="button" data-tick="${s.id}" aria-pressed="${t ? "true" : "false"}" aria-label="${t ? "Untick" : "Tick"} ${esc(s.name)}">
          <span class="tick-box">&#10003;</span><small>${t ? "Done" : "Tick"}</small>
        </button>
      </div>`;
  }).join("");
  $("#rtt-note").hidden = week !== 2;
}

async function toggleTick(sid) {
  if (pending.has(sid)) return;
  const was = !!tickFor(sid);
  pending.add(sid);
  // show the change straight away, then confirm with the server
  if (was) state.ticks = state.ticks.filter((t) => !(t.player === me.id && t.session === sid));
  else state.ticks.push({ player: me.id, session: sid, done_on: state.today });
  renderPlan();
  if (openSession === sid) updateDetailTick();
  try {
    await api("/tick", { player: me.id, session: sid, done: !was });
    await refresh();
    const done = myTicks().length;
    if (!was) toast(done === TOTAL ? "100%! All 11 sessions done. Brilliant!" : `Nice one! ${done} of 11 done (${pctOf(done)}%)`);
  } catch (e) {
    toast(e.message);
    try { await refresh(); } catch (_e) { /* keep optimistic view */ }
  } finally {
    pending.delete(sid);
    renderAll();
    if (openSession === sid) updateDetailTick();
  }
}

// ---------------------------------------------------------------- session detail
function openDetail(sid) {
  const s = sessionById(sid);
  if (!s) return;
  openSession = sid;
  $("#detail-week").innerHTML = WEEKS[s.week] + " &middot; " + esc(s.kind);
  $("#detail-title").textContent = s.name;
  $("#detail-body").innerHTML = detailHtml(s, me);
  updateDetailTick();
  $("#detail").hidden = false;
  $(".detail-dialog").scrollTop = 0;
  document.body.style.overflow = "hidden";
}
function updateDetailTick() {
  const t = tickFor(openSession);
  const b = $("#detail-tick");
  b.textContent = t ? "Done \u2713  (tap to untick)" : "Mark as done";
  b.classList.toggle("btn-done", !!t);
  b.classList.toggle("btn-primary", !t);
}
function closeDetail() {
  openSession = null;
  $("#detail").hidden = true;
  document.body.style.overflow = "";
}

// ---------------------------------------------------------------- extra work
const KINDS = ["Run", "Bike", "Gym", "Match", "Class", "Walk", "Swim"];
function myExtras() { return state.extras.filter((e) => e.player === me.id).slice().reverse(); }

function renderExtra() {
  $("#kind-chips").innerHTML = KINDS.map((k) => `<button class="chip" type="button" data-kind="${k}">${k}</button>`).join("");
  const list = myExtras();
  const mins = list.reduce((a, e) => a + e.minutes, 0);
  $("#extra-count").textContent = list.length ? `${list.length} logged \u00b7 ${mins} min` : "";
  $("#extra-list").innerHTML = list.length ? list.map((e) => `
    <div class="extra-item">
      <div class="extra-mins">${e.minutes}<small>min</small></div>
      <div class="extra-info"><div class="extra-kind">${esc(e.kind)}</div><div class="extra-meta">${esc(fmtDate(e.done_on))}${e.note ? " \u00b7 " + esc(e.note) : ""}</div></div>
      <button class="extra-del" type="button" data-del="${e.id}">Delete</button>
    </div>`).join("") : '<p class="empty">No extra work logged yet.</p>';
}

async function saveExtra(ev) {
  ev.preventDefault();
  const msg = $("#extra-msg");
  const kind = $("#extra-kind").value.trim();
  const minutes = Number($("#extra-minutes").value);
  const note = $("#extra-note").value.trim();
  msg.className = "form-msg";
  if (!kind) { msg.className = "form-msg fail"; msg.textContent = "Please say what you did."; return; }
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) { msg.className = "form-msg fail"; msg.textContent = "Minutes must be a whole number from 1 to 600."; return; }
  $("#extra-save").disabled = true;
  try {
    await api("/extra", { player: me.id, kind, minutes, note });
    await refresh();
    $("#extra-kind").value = ""; $("#extra-minutes").value = ""; $("#extra-note").value = "";
    msg.textContent = "Saved! Extra work added.";
    renderAll();
  } catch (e) {
    msg.className = "form-msg fail"; msg.textContent = e.message;
  } finally {
    $("#extra-save").disabled = false;
  }
}

async function deleteExtra(id) {
  if (!confirm("Delete this extra work?")) return;
  try {
    await api("/extra/delete", { player: me.id, id });
    await refresh();
    renderAll();
  } catch (e) { toast(e.message); }
}

// ---------------------------------------------------------------- league table
function standings() {
  const rows = PLAYERS.map((p) => {
    const done = state.ticks.filter((t) => t.player === p.id).length;
    const ex = state.extras.filter((e) => e.player === p.id);
    return { p, done, pct: pctOf(done), extras: ex.length, mins: ex.reduce((a, e) => a + e.minutes, 0) };
  });
  rows.sort((a, b) => b.pct - a.pct || b.extras - a.extras || a.p.name.localeCompare(b.p.name));
  let rank = 0;
  rows.forEach((r, i) => {
    if (i === 0 || r.pct !== rows[i - 1].pct || r.extras !== rows[i - 1].extras) rank = i + 1;
    r.rank = rank;
  });
  return rows;
}

function renderTable() {
  const rows = standings();
  const medal = { 1: "\ud83e\udd47", 2: "\ud83e\udd48", 3: "\ud83e\udd49" };
  const top = rows.filter((r) => r.rank <= 3 && r.done + r.extras > 0);
  const order = [2, 1, 3];
  $("#podium").innerHTML = top.length ? order.map((rk) => {
    const r = top.find((x) => x.rank === rk);
    if (!r) return "";
    return `<div class="pod p${rk}"><div class="pod-rank">${medal[rk]}</div><div class="pod-photo">${photoHtml(r.p)}</div>
      <div class="pod-name">${esc(r.p.name)}</div><div class="pod-pct">${r.pct}%</div></div>`;
  }).join("") : "";
  $("#table").innerHTML = rows.map((r) => `
    <div class="row ${me && r.p.id === me.id ? "me" : ""} ${r.done === TOTAL ? "full" : ""}">
      <div class="row-rank">${r.rank}</div>
      <div class="row-photo">${photoHtml(r.p)}</div>
      <div class="row-main">
        <div class="row-name">${esc(r.p.name)}${me && r.p.id === me.id ? '<span class="you">YOU</span>' : ""}</div>
        <div class="bar"><i style="width:${r.pct}%"></i></div>
        <div class="row-sub">${r.done} of 11 sessions${r.extras ? ` \u00b7 +${r.extras} extra${r.extras === 1 ? "" : "s"} (${r.mins} min)` : ""}</div>
      </div>
      <div class="row-pct">${r.pct}%</div>
    </div>`).join("");
}

// ---------------------------------------------------------------- tabs
function showTab(name) {
  for (const t of ["plan", "extra", "table"]) {
    $("#tab-" + t).classList.toggle("active", t === name);
    $("#panel-" + t).hidden = t !== name;
  }
  window.scrollTo(0, 0);
  if (name === "table" || name === "plan") refresh().then(renderAll).catch(() => {});
}

function renderAll() {
  if (!me) return;
  renderPlan();
  renderExtra();
  renderTable();
}

// ---------------------------------------------------------------- start
async function start() {
  renderPicker();
  $("#pick-grid").addEventListener("click", (e) => {
    const b = e.target.closest(".pcard");
    if (!b) return;
    me = playerById(b.dataset.id);
    saveMe(me.id);
    week = null;
    hidePicker();
    showTab("plan");
    renderAll();
  });
  $("#switch-player").addEventListener("click", () => { saveMe(null); me = null; showPicker(); });
  document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  $("#week-bar").addEventListener("click", (e) => {
    const b = e.target.closest(".week-btn");
    if (!b) return;
    week = Number(b.dataset.week);
    renderPlan();
  });
  $("#sessions").addEventListener("click", (e) => {
    const tick = e.target.closest("[data-tick]");
    if (tick) { toggleTick(tick.dataset.tick); return; }
    const card = e.target.closest(".sess");
    if (card) openDetail(card.dataset.id);
  });
  $("#sessions").addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("sess")) { e.preventDefault(); openDetail(e.target.dataset.id); }
  });
  $("#detail-close").addEventListener("click", closeDetail);
  $("#detail-back").addEventListener("click", closeDetail);
  $("#detail").addEventListener("click", (e) => { if (e.target.id === "detail") closeDetail(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openSession) closeDetail(); });
  $("#detail-tick").addEventListener("click", () => { if (openSession) toggleTick(openSession); });
  $("#extra-form").addEventListener("submit", saveExtra);
  $("#kind-chips").addEventListener("click", (e) => {
    const c = e.target.closest(".chip");
    if (!c) return;
    $("#extra-kind").value = c.dataset.kind;
    document.querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === c));
  });
  $("#extra-list").addEventListener("click", (e) => {
    const d = e.target.closest("[data-del]");
    if (d) deleteExtra(Number(d.dataset.del));
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && me) refresh().then(renderAll).catch(() => {}); });

  me = loadMe();
  if (me) hidePicker(); else showPicker();
  try {
    await refresh();
    $("#pick-msg").textContent = "";
  } catch (e) {
    $("#pick-msg").textContent = "Could not load the latest results. Check your connection.";
  }
  renderAll();
}
start();
