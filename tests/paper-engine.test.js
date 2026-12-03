const test = require("node:test");
const assert = require("node:assert/strict");
const { createPaperEngine } = require("../paper-engine");

test("paper engine stays disabled until explicitly started and never enables execution", () => {
  const engine = createPaperEngine();
  assert.equal(engine.snapshot().enabled, false);
  assert.equal(engine.snapshot().executionEnabled, false);
  engine.start();
  assert.equal(engine.snapshot().enabled, true);
  assert.equal(engine.snapshot().brokerConnected, false);
  assert.equal(engine.snapshot().executionEnabled, false);
});

test("opens a bounded simulated position from a confirmed scanner signal", () => {
  const engine = createPaperEngine();
  engine.start();
  const state = engine.process([{ symbol: "BTC/USDT", price: 100000, team: { final_signal: "BUY" } }], new Date("2026-12-03T10:00:00Z"));
  assert.equal(state.openPositions.length, 1);
  assert.equal(state.openPositions[0].side, "BUY");
  assert.ok(state.openPositions[0].notional <= state.equity * 0.25);
  assert.equal(state.openPositions[0].stopPrice, 99000);
  assert.equal(state.openPositions[0].targetPrice, 102000);
  assert.equal(state.executionEnabled, false);
});

test("closes a paper position at its stop and records fees", () => {
  const engine = createPaperEngine();
  engine.start();
  engine.process([{ symbol: "ETH/USDT", price: 2000, team: { final_signal: "BUY" } }], new Date("2026-12-03T10:00:00Z"));
  const state = engine.process([{ symbol: "ETH/USDT", price: 1970, team: { final_signal: "WAIT" } }], new Date("2026-12-03T10:01:00Z"));
  assert.equal(state.openPositions.length, 0);
  assert.equal(state.closedCount, 1);
  assert.equal(state.recentClosedTrades[0].exitReason, "STOP_LOSS");
  assert.ok(state.recentClosedTrades[0].fees > 0);
});

test("stop disables new paper entries but keeps positions tracked", () => {
  const engine = createPaperEngine();
  engine.start();
  engine.process([{ symbol: "SOL/USDT", price: 100, team: { final_signal: "BUY" } }], new Date("2026-12-03T10:00:00Z"));
  engine.stop();
  const state = engine.process([{ symbol: "BTC/USDT", price: 50000, team: { final_signal: "BUY" } }], new Date("2026-12-03T10:01:00Z"));
  assert.equal(state.enabled, false);
  assert.equal(state.openPositions.length, 1);
  assert.equal(state.openPositions[0].symbol, "SOL/USDT");
});
