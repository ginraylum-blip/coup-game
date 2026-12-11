// Team Coup rules engine + bots. Pure functions over one plain JSON state object,
// so the server can save it as-is and the tests can play thousands of games fast.
//
// The state ("S" everywhere below) looks like:
//   players: [{ id, name, team: "A"|"B", bot: 0|800|1200|1600|2000, coins, ru, cards: [{ r: role, v: face 0-2, dead }] }]
//   court, reserve: [{ r, v }]          the court deck and the 4-player reserve pile
//   cur: { actor, action, target, steps: [...] }
//        steps is a little queue of what happens next this turn. The first step is the
//        one we're waiting on ("act", "respond", "lose", "exchange"); the rest run by
//        themselves ("resolve", "swap", "note"). Every waiting step gets a fresh sid, and
//        a move is only accepted if it quotes the current sid, so stale clicks are ignored.
//   log: [{ id, t: text, a: animation hint }]   what happened, newest last
//   claims: { playerId: { Role: 1 } }           public record of who claimed what (bots read it)
//   winner: "A" | "B" | null
const ROLES = {
  Duke: { c: "#7b3fa0", a: "Tax +3 · blocks Foreign Aid" },
  Assassin: { c: "#4a4150", a: "Pay 3 to assassinate" },
  Captain: { c: "#1f62ad", a: "Steal 2 · blocks stealing" },
  Ambassador: { c: "#2b8a4f", a: "Exchange · blocks stealing" },
  Contessa: { c: "#b3263a", a: "Blocks assassination" },
};
const ACT = {
  income: { n: "Income", d: "+1 coin" },
  foreign_aid: { n: "Foreign Aid", d: "+2 coins", blk: ["Duke"], any: true },
  coup: { n: "Coup", d: "Pay 7 · target loses a card", cost: 7, tgt: true },
  tax: { n: "Tax", d: "+3 coins", claim: "Duke" },
  assassinate: {
    n: "Assassinate",
    d: "Pay 3 · target loses a card",
    cost: 3,
    claim: "Assassin",
    tgt: true,
    blk: ["Contessa"],
  },
  steal: { n: "Steal", d: "Take 2 from target", claim: "Captain", tgt: true, blk: ["Captain", "Ambassador"] },
  exchange: { n: "Exchange", d: "Draw 2, return 2", claim: "Ambassador" },
};
const TEAM = { A: { n: "Sun", c: "#f2b134" }, B: { n: "Moon", c: "#7cc6f0" } };
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const P = (S, id) => S.players.find((p) => p.id === id);
const alive = (p) => p.cards.filter((c) => !c.dead).length;
const isOut = (p) => alive(p) === 0;
const mates = (S, id) => {
  const t = P(S, id).team;
  return S.players.filter((p) => p.team === t && p.id !== id && !isOut(p)).map((p) => p.id);
};
const opps = (S, id) => {
  const t = P(S, id).team;
  return S.players.filter((p) => p.team !== t && !isOut(p)).map((p) => p.id);
};
function log(S, t, a) {
  S.ev++;
  S.log.push({ id: S.ev, t, a: a || null });
  if (S.log.length > 60) S.log.splice(0, S.log.length - 60);
}
function newGame(list, set) {
  const deck = shuffle(Object.keys(ROLES).flatMap((r) => [0, 1, 2].map((v) => ({ r, v }))));
  const A = shuffle(list.filter((m) => m.team === "A")),
    B = shuffle(list.filter((m) => m.team === "B"));
  const small = A.length === B.length ? null : A.length < B.length ? "A" : "B";
  let X = A,
    Y = B;
  if (!small) {
    if (Math.random() < 0.5) {
      X = B;
      Y = A;
    }
  } else if (small === "A") {
    X = B;
    Y = A;
  }
  const seats = [];
  while (X.length || Y.length) {
    if (X.length) seats.push(X.shift());
    if (Y.length) seats.push(Y.shift());
  }
  const players = seats.map((m) => ({
    id: m.id,
    name: m.name,
    team: m.team,
    bot: m.bot || 0,
    coins: 2,
    ru: false,
    cards: deck.splice(0, m.team === small ? 3 : 2).map((c) => ({ r: c.r, v: c.v, dead: false })),
  }));
  const four = list.length === 4 && !small;
  const S = {
    players,
    court: deck,
    reserve: four ? deck.splice(0, 4) : [],
    four,
    set: Object.assign(
      { timer: 0, turnTimer: 0, reserve: "player", teamView: false, cover: true },
      set || {},
    ),
    turn: -1,
    turnNo: 0,
    log: [],
    ev: 0,
    seen: {},
    claims: {},
    sidN: 0,
    cur: null,
    winner: null,
    started: Date.now(),
  };
  log(
    S,
    `New game: Team ${TEAM.A.n} vs Team ${TEAM.B.n}.` +
      (four ? " Reserve pile in play." : "") +
      (small ? ` Team ${TEAM[small].n} gets 3 cards each.` : ""),
    { k: "start" },
  );
  nextTurn(S);
  return S;
}
function stop(S) {
  const st = S.cur.steps[0];
  st.sid = ++S.sidN;
  st.at = Date.now();
}
function checkWin(S) {
  if (S.winner) return true;
  const t = [...new Set(S.players.filter((p) => !isOut(p)).map((p) => p.team))];
  if (t.length <= 1) {
    S.winner = t[0] || "none";
    S.cur = { actor: null, action: null, target: null, steps: [] };
    log(S, `Team ${TEAM[S.winner] ? TEAM[S.winner].n : "nobody"} wins the court!`, {
      k: "win",
      team: S.winner,
    });
    return true;
  }
  return false;
}
function nextTurn(S) {
  if (checkWin(S)) return;
  const n = S.players.length;
  let i = S.turn;
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (!isOut(S.players[i])) break;
  }
  S.turn = i;
  S.turnNo++;
  S.cur = { actor: S.players[i].id, action: null, target: null, steps: [{ t: "act" }] };
  stop(S);
}
function loseCard(S, p, i) {
  const c = p.cards[i];
  c.dead = true;
  log(S, `${p.name} reveals and loses ${c.r}.`, { k: "reveal", p: p.id, r: c.r, v: c.v });
  if (S.four && S.reserve.length && (S.set.reserve === "shared" || !p.ru)) {
    p.ru = true;
    p.cards.push(Object.assign({ dead: false }, S.reserve.shift()));
    log(S, `${p.name} draws a replacement from the reserve pile.`, { k: "reserve", to: p.id });
  } else if (isOut(p)) log(S, `${p.name} is out of the game.`, { k: "out", p: p.id });
}
function swapCard(S, p, r) {
  const i = p.cards.findIndex((c) => !c.dead && c.r === r),
    old = p.cards[i];
  S.court.push({ r: old.r, v: old.v });
  shuffle(S.court);
  p.cards[i] = Object.assign({ dead: false }, S.court.shift());
  if (S.claims && S.claims[p.id]) delete S.claims[p.id][r];
  log(S, `${p.name} really had the ${r}! It goes back in the deck and they draw a new card.`, {
    k: "show",
    p: p.id,
    r,
    v: old.v,
  });
}
function resolve(S) {
  const c = S.cur,
    a = P(S, c.actor),
    t = c.target ? P(S, c.target) : null;
  const gain = (n) => {
    a.coins += n;
    log(S, `${a.name} takes ${n} coin${n > 1 ? "s" : ""} (${ACT[c.action].n}).`, {
      k: "coins",
      from: "bank",
      to: a.id,
      n,
    });
  };
  if (c.action === "income") gain(1);
  else if (c.action === "foreign_aid") gain(2);
  else if (c.action === "tax") gain(3);
  else if (c.action === "steal") {
    if (!t || isOut(t)) return;
    const n = Math.min(2, t.coins);
    t.coins -= n;
    a.coins += n;
    log(S, `${a.name} steals ${n} from ${t.name}.`, { k: "coins", from: t.id, to: a.id, n });
  } else if (c.action === "assassinate" || c.action === "coup") {
    if (!t || isOut(t)) return;
    log(S, c.action === "coup" ? `The coup hits ${t.name}!` : `The assassin strikes ${t.name}!`, {
      k: "strike",
      to: t.id,
    });
    c.steps.unshift({ t: "lose", p: t.id });
  } else if (c.action === "exchange") {
    c.steps.unshift({ t: "exchange", p: a.id, draw: S.court.splice(0, 2) });
    log(S, `${a.name} draws 2 cards from the court deck.`, { k: "draw", to: a.id });
  }
}
function advance(S) {
  for (let g = 0; g < 80; g++) {
    if (checkWin(S)) return;
    const st = S.cur.steps[0];
    if (!st) {
      nextTurn(S);
      return;
    }
    if (st.t === "act") {
      if (!st.sid) stop(S);
      return;
    }
    if (st.t === "lose") {
      const p = P(S, st.p),
        al = p.cards.map((c, i) => (c.dead ? -1 : i)).filter((i) => i >= 0);
      if (!al.length) {
        S.cur.steps.shift();
        continue;
      }
      if (al.length === 1) {
        S.cur.steps.shift();
        loseCard(S, p, al[0]);
        continue;
      }
      if (!st.sid) stop(S);
      return;
    }
    if (st.t === "respond") {
      st.el = st.el.filter((id) => !isOut(P(S, id)));
      if (st.el.every((id) => st.pass.includes(id))) {
        S.cur.steps.shift();
        continue;
      }
      if (!st.sid) stop(S);
      return;
    }
    if (st.t === "cover") {
      st.el = st.el.filter((id) => !isOut(P(S, id)));
      if (st.el.every((id) => st.pass.includes(id))) {
        S.cur.steps.shift();
        continue;
      }
      if (!st.sid) stop(S);
      return;
    }
    if (st.t === "swap") {
      S.cur.steps.shift();
      swapCard(S, P(S, st.p), st.r);
      continue;
    }
    if (st.t === "resolve") {
      S.cur.steps.shift();
      resolve(S);
      continue;
    }
    if (st.t === "note") {
      S.cur.steps.shift();
      log(S, st.m, { k: "blocked" });
      continue;
    }
    if (st.t === "exchange") {
      if (isOut(P(S, st.p))) {
        S.court.push(...st.draw);
        shuffle(S.court);
        S.cur.steps.shift();
        continue;
      }
      if (!st.sid) stop(S);
      return;
    }
    S.cur.steps.shift();
  }
}
function applyInput(S, pid, x) {
  if (!S || S.winner || !S.cur) return false;
  const st = S.cur.steps[0],
    c = S.cur,
    me = P(S, pid);
  if (!st || !me || x.sid !== st.sid) return false;
  if (st.t === "act") {
    if (pid !== c.actor) return false;
    const A = ACT[x.action];
    if (!A) return false;
    if (me.coins >= 10 && x.action !== "coup") return false;
    if ((A.cost || 0) > me.coins) return false;
    let t = null;
    if (A.tgt) {
      t = P(S, x.target);
      if (!t || isOut(t) || t.team === me.team) return false;
    }
    c.action = x.action;
    c.target = t ? t.id : null;
    if (A.claim) claim(S, pid, A.claim);
    log(S, `${me.name}: ${A.n}${t ? " on " + t.name : ""}${A.claim ? " (claims " + A.claim + ")" : ""}`, {
      k: "declare",
      p: me.id,
      act: x.action,
      to: c.target,
      r: A.claim || null,
    });
    if (A.cost) {
      me.coins -= A.cost;
      log(S, `${me.name} pays ${A.cost} coins.`, { k: "coins", from: me.id, to: "bank", n: A.cost });
    }
    c.steps = [];
    if (A.claim || A.blk)
      c.steps.push({
        t: "respond",
        kind: "action",
        by: me.id,
        r: A.claim || null,
        ch: !!A.claim,
        blk: A.blk || null,
        bt: A.any ? "any" : c.target,
        el: opps(S, me.id),
        pass: [],
      });
    c.steps.push({ t: "resolve" });
    advance(S);
    return true;
  }
  if (st.t === "respond") {
    if (!st.el.includes(pid) || st.pass.includes(pid)) return false;
    if (x.type === "pass") {
      st.pass.push(pid);
      advance(S);
      return true;
    }
    if (x.type === "challenge" && st.ch) {
      const cl = P(S, st.by),
        has = cl.cards.some((k) => !k.dead && k.r === st.r);
      log(S, `${me.name} challenges ${cl.name}'s ${st.r}!`, { k: "challenge", p: pid, to: cl.id });
      if (has) {
        c.steps = [{ t: "swap", p: cl.id, r: st.r }];
        if (S.set.cover) c.steps.push({ t: "cover", p: pid, el: mates(S, pid), pass: [] });
        c.steps.push({ t: "lose", p: pid });
        if (st.kind === "action") {
          const A = ACT[c.action];
          if (A.blk && !A.any && c.target)
            c.steps.push({
              t: "respond",
              kind: "action",
              by: cl.id,
              r: null,
              ch: false,
              blk: A.blk,
              bt: c.target,
              el: [c.target],
              pass: [],
            });
          c.steps.push({ t: "resolve" });
        } else c.steps.push({ t: "note", m: `${ACT[c.action].n} is blocked.` });
      } else {
        log(S, `Caught bluffing! ${cl.name} has no ${st.r}.`, { k: "caught", p: cl.id, r: st.r });
        if (S.claims && S.claims[cl.id]) delete S.claims[cl.id][st.r];
        c.steps = [{ t: "lose", p: cl.id }];
        if (st.kind === "action") {
          if (c.action === "assassinate") {
            cl.coins += 3;
            log(S, `${cl.name} gets the 3 coins back.`, { k: "coins", from: "bank", to: cl.id, n: 3 });
          }
        } else c.steps.push({ t: "resolve" });
      }
      advance(S);
      return true;
    }
    if (x.type === "block" && st.blk && st.blk.includes(x.role) && (st.bt === "any" || st.bt === pid)) {
      log(S, `${me.name} blocks with ${x.role}!`, { k: "block", p: pid, r: x.role, to: st.by });
      claim(S, pid, x.role);
      c.steps = [
        { t: "respond", kind: "block", by: pid, r: x.role, ch: true, blk: null, el: opps(S, pid), pass: [] },
        { t: "note", m: `${ACT[c.action].n} is blocked.` },
      ];
      advance(S);
      return true;
    }
    return false;
  }
  if (st.t === "cover") {
    if (!st.el.includes(pid) || st.pass.includes(pid)) return false;
    if (x.type === "pass") {
      st.pass.push(pid);
      advance(S);
      return true;
    }
    if (x.type === "cover") {
      const next = c.steps[1];
      if (!next || next.t !== "lose" || next.p !== st.p) return false;
      next.p = pid;
      log(S, `${me.name} takes the hit for ${P(S, st.p).name}!`, { k: "cover", p: pid, to: st.p });
      c.steps.shift();
      advance(S);
      return true;
    }
    return false;
  }
  if (st.t === "lose") {
    if (pid !== st.p) return false;
    const k = me.cards[x.i];
    if (!k || k.dead) return false;
    c.steps.shift();
    loseCard(S, me, x.i);
    advance(S);
    return true;
  }
  if (st.t === "exchange") {
    if (pid !== st.p || !Array.isArray(x.keep)) return false;
    const own = me.cards.map((k, i) => (k.dead ? null : { r: k.r, v: k.v, i })).filter(Boolean);
    const opts = [...own.map((o) => ({ r: o.r, v: o.v })), ...st.draw];
    const keep = [...new Set(x.keep)].filter((i) => Number.isInteger(i) && i >= 0 && i < opts.length);
    if (keep.length !== own.length) return false;
    own.forEach((o, j) => {
      me.cards[o.i] = Object.assign({ dead: false }, opts[keep[j]]);
    });
    S.court.push(...opts.filter((_, i) => !keep.includes(i)));
    shuffle(S.court);
    c.steps.shift();
    log(S, `${me.name} returns ${opts.length - keep.length} cards to the deck.`, { k: "return", p: me.id });
    advance(S);
    return true;
  }
  return false;
}
// Seconds allowed for the step we're waiting on; 0 means unlimited.
// "timer" covers challenge/block/allow, "turnTimer" covers your own decisions.
function limitFor(S, st) {
  if (!st || !S.set) return 0;
  if (st.t === "respond" || st.t === "cover") return +S.set.timer || 0;
  if (st.t === "act" || st.t === "lose" || st.t === "exchange") return +S.set.turnTimer || 0;
  return 0;
}
// Called when a time limit runs out: makes the safe default move for whoever is stalling.
function tick(S) {
  const st = S && !S.winner && S.cur && S.cur.steps[0];
  const limit = limitFor(S, st);
  if (!limit || Date.now() - st.at < limit * 1000) return false;
  if (st.t === "respond" || st.t === "cover") {
    st.pass = [...st.el];
    log(S, st.t === "cover" ? "Time is up: nobody steps in." : "Time is up: nobody objects.", null);
    advance(S);
    return true;
  }
  const who = st.t === "act" ? S.cur.actor : st.p;
  const x = botFallback(S, who); // income (or a forced coup), first card, or keep current hand
  if (!x) return false;
  x.sid = st.sid;
  log(S, `Time is up for ${P(S, who).name}.`, null);
  return applyInput(S, who, x);
}

function claim(S, pid, r) {
  S.claims = S.claims || {};
  (S.claims[pid] = S.claims[pid] || {})[r] = 1;
}
/* ---------- bots ---------- */
const BOTL = {
  800: { n: "Novice", noise: 2.5, bluff: 0.2, thr: 0, rand: 0.12, count: false, mem: false },
  1200: { n: "Regular", noise: 1.2, bluff: 0.1, thr: 0.12, rand: 0, count: false, mem: false },
  1600: { n: "Shark", noise: 0.6, bluff: 0.12, thr: 0.22, rand: 0, count: true, mem: false },
  2000: { n: "Mastermind", noise: 0.15, bluff: 0.18, thr: 0.25, rand: 0, count: true, mem: true },
};
const VAL = { Duke: 3, Assassin: 3, Captain: 2.6, Contessa: 2.4, Ambassador: 1.6 };
function comb(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}
const clm = (S, id, r) => !!(S.claims && S.claims[id] && S.claims[id][r]);
function botView(S, me, L) {
  const mine = me.cards.filter((c) => !c.dead).map((c) => c.r);
  const dead = S.players.flatMap((p) => p.cards.filter((c) => c.dead).map((c) => c.r));
  const seen = L.count ? [...mine, ...dead] : mine;
  const unseen = (r) => Math.max(0, 3 - seen.filter((x) => x === r).length);
  const N = Math.max(1, 15 - seen.length);
  const pHas = (pid, r) => {
    const k = alive(P(S, pid)),
      u = unseen(r);
    if (!u) return 0;
    let q = 1 - comb(N - u, k) / comb(N, k);
    if (L.mem && clm(S, pid, r)) q += (1 - q) * 0.35;
    return Math.min(1, q);
  };
  return { mine, unseen, pHas, has: (r) => mine.includes(r) };
}
function botDecide(S, pid) {
  const me = P(S, pid),
    L = BOTL[me.bot] || BOTL[1200],
    st = S.cur.steps[0],
    V = botView(S, me, L),
    rnd = Math.random;
  const mc = (r) => clm(S, pid, r);
  const score = (r) => VAL[r] + (L.mem && mc(r) ? 1 : 0) + rnd() * L.noise;
  if (st.t === "lose") {
    const al = me.cards.map((c, i) => (c.dead ? -1 : i)).filter((i) => i >= 0);
    al.sort((a, b) => score(me.cards[a].r) - score(me.cards[b].r));
    return { type: "lose", i: al[0] };
  }
  if (st.t === "exchange") {
    const opts = [...V.mine, ...st.draw.map((c) => c.r)],
      need = V.mine.length,
      pick = [];
    while (pick.length < need) {
      let best = -1,
        bs = -1e9;
      opts.forEach((r, i) => {
        if (pick.includes(i)) return;
        const s = score(r) - (L.count && pick.some((j) => opts[j] === r) ? 1.5 : 0);
        if (s > bs) {
          bs = s;
          best = i;
        }
      });
      pick.push(best);
    }
    return { type: "exchange", keep: pick };
  }
  const foes = S.players.filter((p) => p.team !== me.team && !isOut(p));
  if (st.t === "act") {
    const pickT = (k) => {
      if (!L.count) return foes[Math.floor(rnd() * foes.length)];
      let best = foes[0],
        bs = -1e9;
      for (const p of foes) {
        let s = p.coins * 0.6 + alive(p) * 1.5 + (p.coins >= 7 ? 3 : 0) + rnd() * L.noise;
        if (k !== "steal" && alive(p) === 1) s += 3;
        if (k === "assassinate" && clm(S, p.id, "Contessa")) s -= 4;
        if (k === "steal") {
          s =
            p.coins * 1.5 +
            rnd() * L.noise -
            (p.coins < 1 ? 10 : 0) -
            (L.count && (clm(S, p.id, "Captain") || clm(S, p.id, "Ambassador")) ? 4 : 0);
        }
        if (s > bs) {
          bs = s;
          best = p;
        }
      }
      return best;
    };
    if (me.coins >= 10 || (me.coins >= 7 && (L.count || rnd() < 0.6)))
      return { type: "act", action: "coup", target: pickT("coup").id };
    const opts = [];
    const add = (action, base, r) => {
      let w = 1;
      if (r && !V.has(r)) {
        if (L.count && !V.unseen(r)) return;
        if (rnd() > L.bluff * (L.mem && mc(r) ? 1.6 : 1)) return;
        w = 0.8;
      }
      opts.push({ action, s: base * w + rnd() * L.noise });
    };
    add("income", 1);
    add("foreign_aid", L.mem && foes.some((p) => clm(S, p.id, "Duke")) ? 0.6 : 1.9);
    add("tax", 3.2, "Duke");
    const late = S.turnNo > 60,
      soft = foes.filter((p) => !clm(S, p.id, "Contessa"));
    if (me.coins >= 3)
      add(
        "assassinate",
        (late ? 0.3 : 1) * (soft.length ? (soft.some((p) => alive(p) === 1) ? 4.5 : 3.6) : 1.1),
        "Assassin",
      );
    const rich = foes.filter(
      (p) => p.coins >= 2 && !(L.count && (clm(S, p.id, "Captain") || clm(S, p.id, "Ambassador"))),
    );
    if (foes.some((p) => p.coins >= 1)) add("steal", (late ? 0.3 : 1) * (rich.length ? 2.6 : 1), "Captain");
    add("exchange", Math.min(...V.mine.map((r) => VAL[r])) < 2 ? 2.2 : 1.2, "Ambassador");
    if (S.turnNo > 150) ((opts.length = 0), opts.push({ action: "income", s: 1 }));
    opts.sort((a, b) => b.s - a.s);
    const k = opts[0].action;
    return { type: "act", action: k, target: ACT[k].tgt ? pickT(k).id : null };
  }
  if (st.t === "cover") {
    const friend = P(S, st.p),
      mineLeft = V.mine.length,
      theirs = friend.cards.filter((k) => !k.dead).length;
    if (!L.count) return { type: rnd() < 0.3 && mineLeft > 1 ? "cover" : "pass" };
    // save a teammate on their last card, or even things out when we have more cards than them
    if (mineLeft >= 2 && (theirs === 1 || mineLeft > theirs)) return { type: "cover" };
    return { type: "pass" };
  }
  if (st.t === "respond") {
    const c = S.cur,
      onMe = c.target === pid,
      one = V.mine.length === 1;
    if (st.ch) {
      if (!L.thr) {
        if (rnd() < L.rand) return { type: "challenge" };
      } else {
        const p = V.pHas(st.by, st.r);
        let thr = L.thr + (S.turnNo > 60 ? 0.25 : 0);
        if (one) thr *= 0.45;
        if (st.kind === "action" && c.action === "assassinate" && onMe) thr = one ? 0.6 : thr + 0.1;
        if (st.kind === "action" && c.action === "tax" && P(S, st.by).coins + 3 >= 7) thr += 0.08;
        if (st.kind === "action" && c.action === "steal" && onMe) thr += 0.05;
        if (st.kind === "block" && c.actor === pid) thr += 0.08;
        if (onMe && st.blk && st.blk.some((r) => V.has(r))) thr = Math.min(thr, 0.05);
        if (p < thr) return { type: "challenge" };
      }
    }
    if (st.blk && (st.bt === "any" || st.bt === pid)) {
      const real = st.blk.find((r) => V.has(r));
      if (real && (L.count || rnd() < 0.7)) return { type: "block", role: real };
      let want = 0;
      if (c.action === "assassinate" && onMe) want = one ? (L.count ? 0.85 : 0.4) : L.bluff * 0.8;
      else if (c.action === "steal" && onMe && me.coins >= 2) want = L.bluff;
      else if (c.action === "foreign_aid" && P(S, c.actor).coins >= 5) want = L.bluff * 0.5;
      const r = st.blk
        .filter((x) => !L.count || V.unseen(x) > 0)
        .sort((a, b) => (mc(b) ? 1 : 0) - (mc(a) ? 1 : 0))[0];
      if (r && rnd() < want) return { type: "block", role: r };
    }
    return { type: "pass" };
  }
  return null;
}
function botFallback(S, pid) {
  const st = S.cur.steps[0],
    me = P(S, pid);
  if (st.t === "act") {
    if (me.coins >= 10) {
      const f = S.players.find((p) => p.team !== me.team && !isOut(p));
      return { type: "act", action: "coup", target: f.id };
    }
    return { type: "act", action: "income" };
  }
  if (st.t === "respond" || st.t === "cover") return { type: "pass" };
  if (st.t === "lose") return { type: "lose", i: me.cards.findIndex((c) => !c.dead) };
  if (st.t === "exchange")
    return { type: "exchange", keep: me.cards.filter((c) => !c.dead).map((_, i) => i) };
  return null;
}

export {
  limitFor,
  mates,
  ROLES,
  ACT,
  TEAM,
  BOTL,
  newGame,
  applyInput,
  advance,
  tick,
  botDecide,
  botFallback,
  P,
  isOut,
  alive,
};
