"use strict";

const DAY_MS = 24 * 60 * 60 * 1000;
const START_BALANCE = 10000;
const RISK_PER_TRADE = 0.005;
const MAX_DAILY_LOSS = 0.02;
const MAX_NOTIONAL = 0.25;
const STOP_PCT = 0.01;
const TARGET_PCT = 0.02;
const FEE_RATE = 0.00075;
const MAX_OPEN = 3;
const COOLDOWN_MS = 15 * 60 * 1000;

function createPaperEngine() {
  const state = {
    enabled: false,
    initialBalance: START_BALANCE,
    balance: START_BALANCE,
    positions: [],
    closedTrades: [],
    lastOpened: {},
    day: new Date().toISOString().slice(0, 10),
    dailyRealised: 0,
    startedAt: null,
    updatedAt: new Date().toISOString()
  };

  function rollDay(now) {
    const day = now.toISOString().slice(0, 10);
    if (day !== state.day) {
      state.day = day;
      state.dailyRealised = 0;
    }
  }

  function equity() {
    return state.balance + state.positions.reduce((sum, p) => sum + p.unrealised, 0);
  }

  function closePosition(position, price, reason, now) {
    const direction = position.side === "BUY" ? 1 : -1;
    const gross = (price - position.entryPrice) * position.quantity * direction;
    const exitFee = price * position.quantity * FEE_RATE;
    const net = gross - exitFee - position.fees;
    state.balance += gross - exitFee;
    state.dailyRealised += net;
    position.status = "CLOSED";
    position.exitPrice = price;
    position.exitAt = now.toISOString();
    position.exitReason = reason;
    position.grossPnl = gross;
    position.fees += exitFee;
    position.netPnl = net;
    position.unrealised = 0;
    state.closedTrades.unshift(position);
    state.positions = state.positions.filter(p => p.id !== position.id);
    if (state.closedTrades.length > 200) state.closedTrades.length = 200;
  }

  function process(markets, now = new Date()) {
    rollDay(now);
    const bySymbol = new Map();
    for (const market of markets || []) {
      const symbol = String(market.symbol || "").toUpperCase();
      const price = Number(market.price);
      if (symbol && Number.isFinite(price) && price > 0) bySymbol.set(symbol, { ...market, symbol, price });
    }

    for (const position of [...state.positions]) {
      const market = bySymbol.get(position.symbol);
      if (!market) continue;
      const price = market.price;
      position.markPrice = price;
      position.unrealised = (price - position.entryPrice) * position.quantity * (position.side === "BUY" ? 1 : -1);
      if (position.side === "BUY" && price <= position.stopPrice) closePosition(position, position.stopPrice, "STOP_LOSS", now);
      else if (position.side === "BUY" && price >= position.targetPrice) closePosition(position, position.targetPrice, "TAKE_PROFIT", now);
      else if (position.side === "SELL" && price >= position.stopPrice) closePosition(position, position.stopPrice, "STOP_LOSS", now);
      else if (position.side === "SELL" && price <= position.targetPrice) closePosition(position, position.targetPrice, "TAKE_PROFIT", now);
    }

    if (state.enabled) {
      const currentEquity = equity();
      const dailyFloor = -state.initialBalance * MAX_DAILY_LOSS;
      const dailyLimitHit = state.dailyRealised <= dailyFloor;
      if (!dailyLimitHit && state.positions.length < MAX_OPEN) {
        for (const market of bySymbol.values()) {
          if (state.positions.length >= MAX_OPEN) break;
          const side = market.team?.final_signal;
          if (side !== "BUY" && side !== "SELL") continue;
          if (state.positions.some(p => p.symbol === market.symbol)) continue;
          const last = state.lastOpened[market.symbol] || 0;
          if (now.getTime() - last < COOLDOWN_MS) continue;
          const riskCash = Math.max(0, currentEquity) * RISK_PER_TRADE;
          const stopDistance = market.price * STOP_PCT;
          const riskSizedQty = riskCash / stopDistance;
          const notionalCapQty = Math.max(0, currentEquity) * MAX_NOTIONAL / (market.price * (1 + MAX_NOTIONAL * FEE_RATE));
          const quantity = Math.min(riskSizedQty, notionalCapQty);
          if (!Number.isFinite(quantity) || quantity <= 0) continue;
          const entryFee = market.price * quantity * FEE_RATE;
          const long = side === "BUY";
          const position = {
            id: "paper-" + now.getTime().toString(36) + "-" + market.symbol.replace(/[^A-Z0-9]/g, ""),
            symbol: market.symbol,
            side,
            quantity,
            notional: market.price * quantity,
            entryPrice: market.price,
            markPrice: market.price,
            stopPrice: market.price * (long ? 1 - STOP_PCT : 1 + STOP_PCT),
            targetPrice: market.price * (long ? 1 + TARGET_PCT : 1 - TARGET_PCT),
            riskBudget: riskCash,
            fees: entryFee,
            unrealised: 0,
            openedAt: now.toISOString(),
            status: "OPEN",
            source: market.source || "Market scanner"
          };
          state.balance -= entryFee;
          state.positions.push(position);
          state.lastOpened[market.symbol] = now.getTime();
        }
      }
    }
    state.updatedAt = now.toISOString();
    return snapshot();
  }

  function snapshot() {
    const openPnl = state.positions.reduce((sum, p) => sum + p.unrealised, 0);
    const wins = state.closedTrades.filter(t => t.netPnl > 0).length;
    const losses = state.closedTrades.filter(t => t.netPnl <= 0).length;
    return {
      enabled: state.enabled,
      mode: "SIMULATED_PAPER_ONLY",
      brokerConnected: false,
      executionEnabled: false,
      initialBalance: state.initialBalance,
      balance: Number(state.balance.toFixed(2)),
      equity: Number(equity().toFixed(2)),
      openPnl: Number(openPnl.toFixed(2)),
      dailyRealised: Number(state.dailyRealised.toFixed(2)),
      dailyLossLimit: Number((state.initialBalance * MAX_DAILY_LOSS).toFixed(2)),
      riskPerTradePct: RISK_PER_TRADE * 100,
      maxNotionalPct: MAX_NOTIONAL * 100,
      stopLossPct: STOP_PCT * 100,
      takeProfitPct: TARGET_PCT * 100,
      maxOpenPositions: MAX_OPEN,
      openPositions: state.positions.map(p => ({ ...p, unrealised: Number(p.unrealised.toFixed(2)) })),
      recentClosedTrades: state.closedTrades.slice(0, 20),
      closedCount: state.closedTrades.length,
      wins,
      losses,
      startedAt: state.startedAt,
      updatedAt: state.updatedAt,
      persistence: "IN_MEMORY_RESETS_ON_SERVICE_RESTART"
    };
  }

  function start() {
    state.enabled = true;
    state.startedAt = new Date().toISOString();
    return snapshot();
  }
  function stop() {
    state.enabled = false;
    return snapshot();
  }
  return { process, snapshot, start, stop };
}

module.exports = { createPaperEngine };
