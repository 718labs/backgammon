import {
  WHITE, BLACK, newGame, rollDice, legalMoves, applyMove, endTurn,
  isStuck, pipCount, serialize, deserialize,
} from "./engine.js";

const SAVE_KEY = "backgammon-save-v1";
const STATS_KEY = "backgammon-stats-v1";
const PREF_KEY = "backgammon-prefs-v1";
const FACES = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
const THEMES = ["wood", "felt", "dark"];

let state = newGame();
let names = { white: "White", black: "Black" };
let selected = null; // point index | "bar" | null
let undoStack = [];  // snapshots within current turn
let log = [];
let stats = { games: 0, whiteWins: 0, blackWins: 0, gammons: 0, backgammons: 0 };
let prefs = { sound: true, theme: "wood" };
let rolling = false;
let countedWin = false;

const $ = (id) => document.getElementById(id);
const boardEl = $("board");

// ---------- audio ----------
let audioCtx = null;
function beep(freq, dur = 0.08, type = "sine", gain = 0.05) {
  if (!prefs.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + dur);
  } catch {}
}
const snd = {
  dice: () => { beep(300, .05, "square", .03); setTimeout(() => beep(420, .05, "square", .03), 90); },
  move: () => beep(520, .07),
  hit: () => { beep(180, .12, "sawtooth", .05); },
  off: () => { beep(660, .09); setTimeout(() => beep(880, .12), 90); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, .16), i * 120)),
  bad: () => beep(140, .1, "square", .03),
};

// ---------- persistence ----------
function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ state: serialize(state), names, log: log.slice(-40), countedWin }));
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
    localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
  } catch {}
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STATS_KEY) || "null");
    if (s) stats = { ...stats, ...s };
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || "null");
    if (p) prefs = { ...prefs, ...p };
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (raw) {
      const restored = deserialize(raw.state);
      if (restored) {
        state = restored; names = { ...names, ...raw.names };
        log = Array.isArray(raw.log) ? raw.log : [];
        countedWin = !!raw.countedWin;
      }
    }
  } catch {}
}

// ---------- rendering ----------
function checkerEl(color, label = "") {
  const d = document.createElement("div");
  d.className = "checker " + color;
  if (label) d.textContent = label;
  return d;
}
function stackEl(color, count) {
  const stack = document.createElement("div");
  stack.className = "stack";
  const shown = Math.min(count, 5);
  for (let i = 0; i < shown; i++) {
    stack.appendChild(checkerEl(color, i === shown - 1 && count > 5 ? String(count) : ""));
  }
  return stack;
}

function render() {
  document.body.dataset.theme = prefs.theme;
  $("soundBtn").textContent = prefs.sound ? "🔊" : "🔇";
  for (const p of [WHITE, BLACK]) {
    $("card-" + p).classList.toggle("active", state.turn === p && state.phase !== "over");
    if (document.activeElement !== $("name-" + p)) $("name-" + p).value = names[p];
    $("meta-" + p).textContent =
      `${pipCount(state, p)} pips · ${state.off[p]} borne off` +
      (state.bar[p] ? ` · ${state.bar[p]} on bar` : "");
  }

  const moves = legalMoves(state);
  const movable = new Set(moves.map((m) => m.from));
  const dests = selected === null ? [] : moves.filter((m) => m.from === selected);
  const destSet = new Set(dests.map((m) => m.to));

  boardEl.innerHTML = "";
  const topRow = [12, 13, 14, 15, 16, 17, "bar", 18, 19, 20, 21, 22, 23, "off"];
  const bottomRow = [11, 10, 9, 8, 7, 6, null, 5, 4, 3, 2, 1, 0, null];
  const addPoint = (idx, row) => {
    const el = document.createElement("div");
    el.className = `point ${row} ${(idx % 2 === 0) ? "tri-a" : "tri-b"}`;
    el.dataset.point = idx;
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", `Point ${idx + 1}`);
    const tri = document.createElement("div"); tri.className = "tri"; el.appendChild(tri);
    const num = document.createElement("div"); num.className = "num"; num.textContent = idx + 1; el.appendChild(num);
    const v = state.points[idx];
    if (v !== 0) el.appendChild(stackEl(v > 0 ? WHITE : BLACK, Math.abs(v)));
    if (movable.has(idx)) el.classList.add("movable");
    if (selected === idx) el.classList.add("selected");
    if (destSet.has(idx)) el.classList.add("dest");
    el.addEventListener("pointerdown", (e) => { e.preventDefault(); onPoint(idx); });
    boardEl.appendChild(el);
  };
  for (const cell of topRow) {
    if (typeof cell === "number") addPoint(cell, "top");
    else if (cell === "bar") {
      const bar = document.createElement("div");
      bar.className = "bar" + (selected === "bar" ? " selected" : "") + (movable.has("bar") ? " movable" : "");
      bar.setAttribute("role", "button"); bar.setAttribute("aria-label", "Bar");
      const topStack = document.createElement("div"); topStack.className = "bar-stack";
      for (let i = 0; i < Math.min(state.bar.black, 4); i++)
        topStack.appendChild(checkerEl(BLACK, i === 3 && state.bar.black > 4 ? String(state.bar.black) : ""));
      const label = document.createElement("div"); label.className = "bar-label"; label.textContent = "BAR";
      const botStack = document.createElement("div"); botStack.className = "bar-stack";
      for (let i = 0; i < Math.min(state.bar.white, 4); i++)
        botStack.appendChild(checkerEl(WHITE, i === 3 && state.bar.white > 4 ? String(state.bar.white) : ""));
      bar.append(topStack, label, botStack);
      bar.addEventListener("pointerdown", (e) => { e.preventDefault(); onPoint("bar"); });
      boardEl.appendChild(bar);
    } else if (cell === "off") {
      const col = document.createElement("div"); col.className = "off-col";
      for (const p of [BLACK, WHITE]) {
        const tray = document.createElement("div");
        tray.className = "off-tray" + (state.turn === p && destSet.has("off") ? " dest" : "");
        tray.setAttribute("role", "button"); tray.setAttribute("aria-label", `${names[p]} borne off`);
        tray.appendChild(checkerEl(p, String(state.off[p])));
        const t = document.createElement("span"); t.textContent = "off"; tray.appendChild(t);
        tray.addEventListener("pointerdown", (e) => { e.preventDefault(); onPoint("off"); });
        col.appendChild(tray);
      }
      boardEl.appendChild(col);
    }
  }
  for (const cell of bottomRow) {
    if (typeof cell === "number") addPoint(cell, "bottom");
  }

  // Dice
  const diceEl = $("dice"); diceEl.innerHTML = "";
  if (state.rolled) {
    const remaining = state.dice.slice();
    const display = state.rolled[0] === state.rolled[1]
      ? [state.rolled[0], state.rolled[0], state.rolled[0], state.rolled[0]]
      : state.rolled.slice();
    for (const d of display) {
      const el = document.createElement("div");
      el.className = "die" + (rolling ? " rolling" : "");
      const ri = remaining.indexOf(d);
      if (!rolling && ri >= 0) remaining.splice(ri, 1);
      else if (!rolling) el.classList.add("used");
      el.textContent = FACES[d];
      diceEl.appendChild(el);
    }
  }

  // Status + controls
  const turnName = names[state.turn];
  let status = "";
  if (state.phase === "over") status = `${names[state.winner]} wins${state.winType !== "single" ? " a " + state.winType : ""}!`;
  else if (rolling) status = `${turnName} is rolling…`;
  else if (state.phase === "roll") status = `${turnName} to roll.`;
  else if (isStuck(state)) status = `${turnName} has no legal move.`;
  else if (selected !== null) status = `${turnName}: choose a glowing point.`;
  else status = `${turnName}: tap a checker to move (${state.dice.join(", ")} left).`;
  $("status").textContent = status;
  $("rollBtn").disabled = state.phase !== "roll" || rolling;
  $("passBtn").hidden = !isStuck(state) || rolling;
  $("undoBtn").disabled = undoStack.length === 0 || rolling;

  $("statsLine").textContent =
    `Games ${stats.games} · ${names.white} wins ${stats.whiteWins} · ${names.black} wins ${stats.blackWins}` +
    ` · gammons ${stats.gammons} · backgammons ${stats.backgammons}`;
  const logEl = $("log"); logEl.innerHTML = "";
  for (const entry of log.slice(-12)) {
    const li = document.createElement("li"); li.textContent = entry; logEl.appendChild(li);
  }
  logEl.scrollTop = logEl.scrollHeight;
}

// ---------- actions ----------
function fmtPoint(v) { return v === "bar" ? "bar" : v === "off" ? "off" : String(v + 1); }

function onPoint(target) {
  if (rolling || state.phase !== "move") return;
  const moves = legalMoves(state);
  if (selected !== null) {
    const candidates = moves
      .filter((m) => m.from === selected && m.to === target)
      .sort((a, b) => a.die - b.die);
    if (candidates.length) {
      const move = candidates[0];
      undoStack.push(serialize(state));
      const mover = state.turn;
      const next = applyMove(state, move);
      if (!next) { undoStack.pop(); snd.bad(); return; }
      state = next;
      log.push(`${names[mover]}: ${fmtPoint(move.from)} → ${fmtPoint(move.to)} (${move.die})${move.hit ? " hit!" : ""}`);
      selected = null;
      if (move.hit) snd.hit(); else if (move.to === "off") snd.off(); else snd.move();
      if (state.phase === "over") onWin();
      if (state.phase === "roll") undoStack = []; // turn ended
      save(); render();
      return;
    }
  }
  if (moves.some((m) => m.from === target)) {
    selected = selected === target ? null : target;
    beep(700, .04);
  } else {
    selected = null;
  }
  render();
}

function onWin() {
  if (!countedWin) {
    countedWin = true;
    stats.games += 1;
    if (state.winner === WHITE) stats.whiteWins += 1; else stats.blackWins += 1;
    if (state.winType === "gammon") stats.gammons += 1;
    if (state.winType === "backgammon") stats.backgammons += 1;
  }
  snd.win();
  $("winTitle").textContent = `${names[state.winner]} wins!`;
  $("winText").textContent = state.winType === "single"
    ? "All 15 checkers borne off."
    : state.winType === "gammon"
      ? "A gammon — the loser never bore a checker off."
      : "A backgammon — the loser still had a checker on the bar or in the winner's home board.";
  setTimeout(() => { try { $("winDialog").showModal(); } catch {} }, 350);
}

function doRoll() {
  if (state.phase !== "roll" || rolling) return;
  rolling = true; selected = null; undoStack = [];
  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  state = { ...state, rolled: [d1, d2] };
  snd.dice(); render();
  const iv = setInterval(() => {
    state = { ...state, rolled: [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] };
    render();
  }, 90);
  setTimeout(() => {
    clearInterval(iv);
    rolling = false;
    state = rollDice({ ...state, rolled: null, phase: "roll" }, d1, d2);
    log.push(`${names[state.turn]} rolled ${d1}-${d2}${d1 === d2 ? " (doubles, four moves)" : ""}`);
    save(); render();
  }, 520);
}

function newMatch() {
  state = newGame(); selected = null; undoStack = []; log = []; countedWin = false;
  save(); render();
}

$("rollBtn").addEventListener("click", doRoll);
$("passBtn").addEventListener("click", () => {
  if (!isStuck(state)) return;
  log.push(`${names[state.turn]} could not move and passes.`);
  state = endTurn(state); selected = null; undoStack = [];
  save(); render();
});
$("undoBtn").addEventListener("click", () => {
  const prev = undoStack.pop();
  if (!prev) return;
  const restored = deserialize(prev);
  if (restored) { state = restored; selected = null; log.push("Undo."); save(); render(); }
});
$("newBtn").addEventListener("click", newMatch);
$("rematchBtn").addEventListener("click", () => { $("winDialog").close(); newMatch(); });
$("rulesBtn").addEventListener("click", () => $("rulesDialog").showModal());
$("soundBtn").addEventListener("click", () => { prefs.sound = !prefs.sound; save(); render(); });
$("themeBtn").addEventListener("click", () => {
  prefs.theme = THEMES[(THEMES.indexOf(prefs.theme) + 1) % THEMES.length];
  save(); render();
});
for (const p of [WHITE, BLACK]) {
  $("name-" + p).addEventListener("input", (e) => {
    names[p] = e.target.value.trim() || (p === WHITE ? "White" : "Black");
    save(); render();
  });
}
document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  if (e.key === " " || e.key === "Enter") { e.preventDefault(); doRoll(); }
  if (e.key.toLowerCase() === "u") $("undoBtn").click();
});

load();
render();
