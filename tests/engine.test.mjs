import test from "node:test";
import assert from "node:assert/strict";
import {
  WHITE, BLACK, newGame, rollDice, legalMoves, applyMove, isStuck,
  pipCount, checkerTotal, serialize, deserialize, allHome,
} from "../src/engine.js";

function custom(mutator) {
  const s = newGame();
  s.points = new Array(24).fill(0);
  s.bar = { white: 0, black: 0 };
  s.off = { white: 0, black: 0 };
  mutator(s);
  return s;
}

test("standard setup: 15 each, 167 pips each", () => {
  const s = newGame();
  assert.equal(checkerTotal(s, WHITE), 15);
  assert.equal(checkerTotal(s, BLACK), 15);
  assert.equal(pipCount(s, WHITE), 167);
  assert.equal(pipCount(s, BLACK), 167);
  assert.equal(s.points[23], 2); assert.equal(s.points[5], 5);
  assert.equal(s.points[0], -2); assert.equal(s.points[18], -5);
});

test("opening roll moves and turn passes after both dice", () => {
  let s = rollDice(newGame(), 3, 1);
  const moves = legalMoves(s);
  assert.ok(moves.length > 0);
  // classic 3-1: 8->5 (idx7->4) then 6->5 (idx5->4)
  s = applyMove(s, { from: 7, to: 4, die: 3 });
  assert.ok(s);
  s = applyMove(s, { from: 5, to: 4, die: 1 });
  assert.ok(s);
  assert.equal(s.points[4], 2);
  assert.equal(s.turn, BLACK);
  assert.equal(s.phase, "roll");
});

test("blocked points cannot be landed on", () => {
  const s = custom((g) => {
    g.points[10] = 1; g.off.white = 14;
    g.points[8] = -2; g.off.black = 13;
    g.turn = WHITE;
  });
  const rolled = rollDice(s, 2, 4);
  const moves = legalMoves(rolled);
  assert.ok(!moves.some((m) => m.to === 8));
  assert.ok(moves.some((m) => m.to === 6 && m.die === 4));
});

test("hit sends blot to the bar", () => {
  const s = custom((g) => {
    g.points[10] = 1; g.off.white = 14;
    g.points[7] = -1; g.off.black = 14;
    g.turn = WHITE;
  });
  let rolled = rollDice(s, 3, 3);
  const hit = legalMoves(rolled).find((m) => m.hit);
  assert.ok(hit);
  rolled = applyMove(rolled, hit);
  assert.equal(rolled.bar.black, 1);
  assert.equal(rolled.points[7], 1);
});

test("bar checkers must enter first", () => {
  const s = custom((g) => {
    g.bar.white = 1; g.points[10] = 1; g.off.white = 13;
    g.off.black = 15;
    g.turn = WHITE;
  });
  const rolled = rollDice(s, 2, 5);
  const moves = legalMoves(rolled);
  assert.ok(moves.length > 0);
  assert.ok(moves.every((m) => m.from === "bar"));
  assert.ok(moves.some((m) => m.to === 22 && m.die === 2)); // enter on point 23
  assert.ok(moves.some((m) => m.to === 19 && m.die === 5)); // enter on point 20
});

test("bar entry blocked everywhere means stuck", () => {
  const s = custom((g) => {
    g.bar.white = 1; g.off.white = 14;
    for (let i = 18; i < 24; i++) g.points[i] = -2;
    g.off.black = 3;
    g.turn = WHITE;
  });
  const rolled = rollDice(s, 1, 6);
  assert.equal(legalMoves(rolled).length, 0);
  assert.equal(isStuck(rolled), true);
});

test("doubles give four moves", () => {
  const s = rollDice(newGame(), 6, 6);
  assert.deepEqual(s.dice, [6, 6, 6, 6]);
  let g = s;
  // 24->18 twice is blocked? black has 5 on 19 (idx18); use 13->7 (idx12->6) x2, 8->2 (7->1), 6->off not allowed
  g = applyMove(g, { from: 12, to: 6, die: 6 });
  g = applyMove(g, { from: 12, to: 6, die: 6 });
  assert.ok(g);
  assert.equal(g.dice.length, 2);
  assert.equal(g.turn, WHITE);
});

test("bear off exact and oversize rules", () => {
  const s = custom((g) => {
    g.points[5] = 1; g.points[2] = 1; g.off.white = 13;
    g.off.black = 15;
    g.turn = WHITE;
  });
  assert.equal(allHome(s, WHITE), true);
  const rolled = rollDice(s, 6, 3);
  const moves = legalMoves(rolled);
  // 6 bears off point 6 (idx5) exactly; 3 bears off idx2 exactly.
  assert.ok(moves.some((m) => m.from === 5 && m.to === "off" && m.die === 6));
  // Oversize: roll 6-5, checker on idx2 cannot use 5 while idx5 occupied... 5 from idx5 lands idx0, legal.
  const rolled2 = rollDice(s, 6, 5);
  const moves2 = legalMoves(rolled2);
  assert.ok(!moves2.some((m) => m.from === 2 && m.to === "off"));
  // With only idx2 left, oversize bear-off allowed.
  const s2 = custom((g) => { g.points[2] = 1; g.off.white = 14; g.off.black = 15; g.turn = WHITE; });
  const moves3 = legalMoves(rollDice(s2, 6, 5));
  assert.ok(moves3.some((m) => m.from === 2 && m.to === "off"));
});

test("cannot bear off until all home", () => {
  const s = custom((g) => {
    g.points[2] = 1; g.points[10] = 1; g.off.white = 13;
    g.off.black = 15; g.turn = WHITE;
  });
  const moves = legalMoves(rollDice(s, 3, 1));
  assert.ok(!moves.some((m) => m.to === "off"));
});

test("must use both dice; higher die if only one playable", () => {
  // White checker on idx10, black blocks idx8 (die 2 landing) and idx4.
  // Roll 2-4: 4 -> idx6 then 2 -> idx4 blocked; 2 first blocked. So only 4 playable = higher, fine.
  const s = custom((g) => {
    g.points[10] = 1; g.off.white = 14;
    g.points[8] = -2; g.points[4] = -2; g.off.black = 11;
    g.turn = WHITE;
  });
  const moves = legalMoves(rollDice(s, 2, 4));
  assert.ok(moves.length > 0);
  assert.ok(moves.every((m) => m.die === 4));
  // Reverse: block idx6 so 4 cannot be played first, 2 blocked too -> stuck
  const s2 = custom((g) => {
    g.points[10] = 1; g.off.white = 14;
    g.points[8] = -2; g.points[6] = -2; g.off.black = 11;
    g.turn = WHITE;
  });
  assert.equal(legalMoves(rollDice(s2, 2, 4)).length, 0);
});

test("win, gammon, backgammon detection", () => {
  const mk = (loserSetup) => custom((g) => {
    g.points[0] = 1; g.off.white = 14; g.turn = WHITE;
    loserSetup(g);
  });
  let s = mk((g) => { g.off.black = 14; g.points[20] = -1; });
  s = applyMove(rollDice(s, 1, 2), { from: 0, to: "off", die: 2 });
  assert.equal(s.winner, WHITE); assert.equal(s.winType, "single");

  s = mk((g) => { g.points[20] = -15; });
  s = applyMove(rollDice(s, 1, 2), { from: 0, to: "off", die: 2 });
  assert.equal(s.winType, "gammon");

  s = mk((g) => { g.bar.black = 1; g.points[20] = -14; });
  s = applyMove(rollDice(s, 1, 2), { from: 0, to: "off", die: 2 });
  assert.equal(s.winType, "backgammon");

  s = mk((g) => { g.points[3] = -1; g.points[20] = -14; }); // in white home
  s = applyMove(rollDice(s, 1, 2), { from: 0, to: "off", die: 2 });
  assert.equal(s.winType, "backgammon");
});

test("illegal move rejected; serialize round-trip", () => {
  const s = rollDice(newGame(), 3, 1);
  assert.equal(applyMove(s, { from: 23, to: 0, die: 3 }), null);
  const restored = deserialize(serialize(s));
  assert.deepEqual(restored.points, s.points);
  assert.equal(deserialize("junk"), null);
  assert.equal(deserialize(JSON.stringify({ points: [1], bar: {}, off: {}, turn: WHITE })), null);
});

test("random playouts conserve checkers and finish", () => {
  let seed = 42;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let game = 0; game < 12; game++) {
    let s = newGame();
    let guard = 0;
    while (s.phase !== "over" && guard++ < 4000) {
      if (s.phase === "roll") {
        s = rollDice(s, 1 + Math.floor(rand() * 6), 1 + Math.floor(rand() * 6));
      } else {
        const moves = legalMoves(s);
        if (!moves.length) { s = { ...s, dice: [], rolled: null, phase: "roll", turn: s.turn === WHITE ? BLACK : WHITE }; continue; }
        s = applyMove(s, moves[Math.floor(rand() * moves.length)]);
        assert.ok(s);
      }
      assert.equal(checkerTotal(s, WHITE), 15);
      assert.equal(checkerTotal(s, BLACK), 15);
    }
    assert.equal(s.phase, "over", `game ${game} should finish`);
    assert.ok(s.winner === WHITE || s.winner === BLACK);
  }
});
