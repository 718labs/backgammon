// Backgammon engine — pure, immutable, DOM-free. AI-ready: legalMoves + applyMove.
// Points are indexes 0..23 (point numbers 1..24). Signed counts: + White, - Black.
// White moves toward lower indexes, home board 0..5, bears off past 0.
// Black moves toward higher indexes, home board 18..23, bears off past 23.

export const WHITE = "white";
export const BLACK = "black";
export const opponent = (p) => (p === WHITE ? BLACK : WHITE);
const sign = (p) => (p === WHITE ? 1 : -1);

export function newGame() {
  const points = new Array(24).fill(0);
  // White: 2 on 24, 5 on 13, 3 on 8, 5 on 6
  points[23] = 2; points[12] = 5; points[7] = 3; points[5] = 5;
  // Black: 2 on 1, 5 on 12, 3 on 17, 5 on 19
  points[0] = -2; points[11] = -5; points[16] = -3; points[18] = -5;
  return {
    points,
    bar: { white: 0, black: 0 },
    off: { white: 0, black: 0 },
    turn: WHITE,
    dice: [],        // remaining dice to play this turn
    rolled: null,    // [d1, d2] as rolled, for display
    phase: "roll",   // roll | move | over
    winner: null,
    winType: null,   // single | gammon | backgammon
    moveCount: 0,
  };
}

export function clone(state) {
  return {
    ...state,
    points: state.points.slice(),
    bar: { ...state.bar },
    off: { ...state.off },
    dice: state.dice.slice(),
    rolled: state.rolled ? state.rolled.slice() : null,
  };
}

export function rollDice(state, d1, d2) {
  if (state.phase !== "roll") return state;
  const s = clone(state);
  s.rolled = [d1, d2];
  s.dice = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
  s.phase = "move";
  return s;
}

function countAt(state, player, idx) {
  const v = state.points[idx];
  return sign(player) * v > 0 ? Math.abs(v) : 0;
}
function opponentCountAt(state, player, idx) {
  const v = state.points[idx];
  return sign(player) * v < 0 ? Math.abs(v) : 0;
}
export function allHome(state, player) {
  if (state.bar[player] > 0) return false;
  const [lo, hi] = player === WHITE ? [6, 23] : [0, 17];
  for (let i = lo; i <= hi; i++) if (countAt(state, player, i) > 0) return false;
  return true;
}

// Raw moves for one die, ignoring the use-both-dice rule.
function movesForDie(state, player, die) {
  const moves = [];
  const dir = player === WHITE ? -1 : 1;
  const tryLand = (from, to) => {
    if (to === "off") { moves.push({ from, to, die, hit: false }); return; }
    const opp = opponentCountAt(state, player, to);
    if (opp >= 2) return; // blocked
    moves.push({ from, to, die, hit: opp === 1 });
  };
  if (state.bar[player] > 0) {
    const to = player === WHITE ? 24 - die : die - 1;
    tryLand("bar", to);
    return moves;
  }
  const bearing = allHome(state, player);
  for (let i = 0; i < 24; i++) {
    if (countAt(state, player, i) === 0) continue;
    const to = i + dir * die;
    if (to >= 0 && to < 24) { tryLand(i, to); continue; }
    // Bear off attempt
    if (!bearing) continue;
    const dist = player === WHITE ? i + 1 : 24 - i; // pips to bear off
    if (die === dist) { tryLand(i, "off"); continue; }
    if (die > dist) {
      // Allowed only if no checker on a higher point in home board
      let higher = false;
      const range = player === WHITE ? [i + 1, 5] : [18, i - 1];
      for (let j = range[0]; j <= range[1]; j++) if (countAt(state, player, j) > 0) higher = true;
      if (!higher) tryLand(i, "off");
    }
  }
  return moves;
}

function applyRaw(state, move) {
  const s = clone(state);
  const player = s.turn;
  const sg = sign(player);
  if (move.from === "bar") s.bar[player] -= 1;
  else s.points[move.from] -= sg;
  if (move.to === "off") {
    s.off[player] += 1;
  } else {
    if (move.hit) {
      s.points[move.to] = 0;
      s.bar[opponent(player)] += 1;
    }
    s.points[move.to] += sg;
  }
  const di = s.dice.indexOf(move.die);
  if (di >= 0) s.dice.splice(di, 1);
  s.moveCount += 1;
  return s;
}

// All maximal move sequences (for the use-both-dice / higher-die rules).
function maximalSequences(state) {
  const results = [];
  const dfs = (s, seq) => {
    if (s.dice.length === 0 || s.off[s.turn] >= 15) { results.push(seq); return; }
    const dice = [...new Set(s.dice)];
    let any = false;
    for (const die of dice) {
      for (const m of movesForDie(s, s.turn, die)) {
        any = true;
        dfs(applyRaw(s, m), [...seq, m]);
      }
    }
    if (!any) results.push(seq);
  };
  dfs(state, []);
  const maxLen = Math.max(0, ...results.map((r) => r.length));
  let best = results.filter((r) => r.length === maxLen);
  // If only one die can be played (non-doubles), must play the higher.
  if (maxLen === 1 && state.dice.length === 2 && state.dice[0] !== state.dice[1]) {
    const higher = Math.max(...state.dice);
    const withHigher = best.filter((r) => r[0].die === higher);
    if (withHigher.length) best = withHigher;
  }
  return best;
}

// Legal first moves honoring bar entry, blocking, hits, bear-off, and
// the use-both-dice / higher-die rules.
export function legalMoves(state) {
  if (state.phase !== "move" || state.dice.length === 0) return [];
  const seen = new Set();
  const out = [];
  for (const seq of maximalSequences(state)) {
    if (!seq.length) continue;
    const m = seq[0];
    const key = `${m.from}>${m.to}:${m.die}`;
    if (!seen.has(key)) { seen.add(key); out.push(m); }
  }
  return out;
}

export function applyMove(state, move) {
  const legal = legalMoves(state);
  const match = legal.find((m) => m.from === move.from && m.to === move.to && m.die === move.die);
  if (!match) return null;
  let s = applyRaw(state, match);
  if (s.off[s.turn] >= 15) {
    const loser = opponent(s.turn);
    s.winner = s.turn;
    s.phase = "over";
    s.dice = [];
    if (s.off[loser] > 0) s.winType = "single";
    else {
      const winnerHome = s.turn === WHITE ? [0, 5] : [18, 23];
      let inHome = s.bar[loser] > 0;
      for (let i = winnerHome[0]; i <= winnerHome[1] && !inHome; i++) {
        if (countAt(s, loser, i) > 0) inHome = true;
      }
      s.winType = inHome ? "backgammon" : "gammon";
    }
    return s;
  }
  if (s.dice.length === 0) s = endTurn(s);
  return s;
}

export function endTurn(state) {
  const s = clone(state);
  s.turn = opponent(s.turn);
  s.dice = [];
  s.rolled = null;
  s.phase = "roll";
  return s;
}

// True when the player to move cannot play any remaining die.
export function isStuck(state) {
  return state.phase === "move" && state.dice.length > 0 && legalMoves(state).length === 0;
}

export function pipCount(state, player) {
  let pips = state.bar[player] * 25;
  for (let i = 0; i < 24; i++) {
    const c = countAt(state, player, i);
    pips += c * (player === WHITE ? i + 1 : 24 - i);
  }
  return pips;
}

export function checkerTotal(state, player) {
  let n = state.bar[player] + state.off[player];
  for (let i = 0; i < 24; i++) n += countAt(state, player, i);
  return n;
}

export function serialize(state) {
  return JSON.stringify(state);
}
export function deserialize(json) {
  try {
    const s = JSON.parse(json);
    if (!Array.isArray(s.points) || s.points.length !== 24) return null;
    if (!s.bar || !s.off || ![WHITE, BLACK].includes(s.turn)) return null;
    if (checkerTotal(s, WHITE) !== 15 || checkerTotal(s, BLACK) !== 15) return null;
    return s;
  } catch { return null; }
}
