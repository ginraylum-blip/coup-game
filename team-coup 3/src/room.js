// One Durable Object per room code. It owns the room: lobby, settings, the game
// state (with every hidden card), bots and response timers. Clients only ever
// receive a personalised view with other players' hidden cards stripped out.
import { DurableObject } from "cloudflare:workers";
import { BOTL, newGame, applyInput, tick, limitFor, botDecide, botFallback, P, isOut } from "./engine.js";

// Chat orders for your own team's bots, e.g. "viktor challenge", "don't call it", "take the hit", "coup mo".
// Checked in order, so the "don't ..." forms win over the plain ones.
const ORDERS = [
  ["nocover", /\b(don'?t|dont|do not|no)\b.*\b(take|cover|save)\b/],
  ["nochallenge", /\b(don'?t|dont|do not|no|stop|hold)\b.*\b(challenge|call)/],
  ["cover", /\b(take the hit|take it|cover (me|him|her|them)|save (me|him|her|them)|sacrifice)\b/],
  ["challenge", /\b(challenge|call (it|him|her|them|that|the bluff)|bluff(ing)?|liar|lying|cap)\b/],
  ["block", /\bblock\b/],
  ["pass", /\b(allow|pass|let (it|them|him|her) (go|through|slide)|let it|leave it|fine)\b/],
  ["coup", /\bcoup\b/],
  ["assassinate", /\b(assassinate|assassin|kill|stab)\b/],
  ["steal", /\b(steal|rob)\b/],
  ["tax", /\btax\b/],
  ["exchange", /\b(exchange|swap cards)\b/],
  ["foreign_aid", /\b(foreign aid|aid)\b/],
  ["income", /\bincome\b/],
];
const ROLES = ["Duke", "Assassin", "Captain", "Ambassador", "Contessa"];
const BOTNAMES = [
  "Viktor",
  "Margot",
  "Ines",
  "Rook",
  "Odette",
  "Silas",
  "Corvin",
  "Tamsin",
  "Baron Vex",
  "Lady Ash",
];
const IDLE_MS = 24 * 3600 * 1000; // rooms with nobody around are deleted after a day
const MAX_PEOPLE = 24; // players + spectators in one room
const MAX_MSG = 2048; // bytes; real messages are tiny
// strip control chars and invisible / direction-flipping unicode from names and ids
const clean = (s, n) =>
  String(s ?? "")
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "")
    .trim()
    .slice(0, n);

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.r = null;
    this.botT = {};
    this.timerSid = null;
    this.rate = new Map(); // ws -> recent message timestamps
    this.orders = {}; // botId -> { x, at } standing order from a teammate's chat
    ctx.blockConcurrencyWhile(async () => {
      this.r = (await ctx.storage.get("room")) || null;
    });
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/init") {
      if (this.r) return new Response("exists", { status: 409 });
      this.r = {
        code: url.searchParams.get("code"),
        hostId: null,
        status: "lobby",
        created: Date.now(),
        last: Date.now(),
        settings: { timer: 0, turnTimer: 0, reserve: "player", teamView: false, faces: false, cover: true },
        teams: {},
        members: {},
        bots: {},
        lseen: {},
        game: null,
      };
      await this.ctx.storage.put("room", this.r);
      await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
      return new Response("ok");
    }
    if (url.pathname === "/exists") return Response.json({ exists: !!this.r });
    if (req.headers.get("Upgrade") !== "websocket")
      return new Response("Expected a WebSocket", { status: 426 });
    if (!this.r) return new Response("No such room", { status: 404 });
    if (this.sockets().length >= MAX_PEOPLE) return new Response("Room is full", { status: 503 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  /* ---------- connections ---------- */
  sockets() {
    return this.ctx.getWebSockets().filter((w) => w.readyState === 1);
  }
  online(id) {
    return !!this.r.bots[id] || this.sockets().some((w) => (w.deserializeAttachment() || {}).id === id);
  }
  fixHost() {
    const r = this.r;
    if (r.hostId && r.members[r.hostId] && this.online(r.hostId)) return;
    const next = Object.keys(r.members).find((id) => this.online(id));
    if (next) r.hostId = next;
  }

  async webSocketMessage(ws, raw) {
    if (!this.r) {
      try {
        ws.send(JSON.stringify({ t: "gone" }));
        ws.close(1000, "gone");
      } catch {}
      return;
    }
    if (typeof raw !== "string" || raw.length > MAX_MSG) return;
    // flood guard: more than 20 messages in 2 seconds from one socket gets it dropped
    const now = Date.now(),
      hits = (this.rate.get(ws) || []).filter((t) => now - t < 2000);
    hits.push(now);
    this.rate.set(ws, hits);
    if (hits.length > 20) {
      try {
        ws.close(1008, "Too many messages");
      } catch {}
      return;
    }
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const r = this.r;
    r.last = Date.now();
    let id = (ws.deserializeAttachment() || {}).id;

    if (m.t === "hello") {
      const want = clean(m.id, 40),
        tok = clean(m.token, 80),
        name = clean(m.name, 16) || "Player";
      if (!want || !tok) return;
      const mem = r.members[want];
      if (mem && mem.token !== tok) {
        ws.send(JSON.stringify({ t: "error", code: "taken", m: "That player id is in use." }));
        return;
      }
      if (!mem && Object.keys(r.members).length >= MAX_PEOPLE) {
        ws.send(JSON.stringify({ t: "error", m: "This room is full." }));
        return;
      }
      if (!mem) {
        r.members[want] = { name, token: tok, joined: Date.now() };
        if (r.status === "lobby") r.teams[want] = this.smallerTeam();
      } else if (r.status === "lobby") mem.name = name;
      id = want;
      ws.serializeAttachment({ id });
      // back after a bot covered for you? you get your seat back
      const seat = r.game && P(r.game, id);
      if (seat && seat.stand) {
        seat.bot = 0;
        delete seat.stand;
      }
      this.fixHost();
      return this.commit();
    }
    if (!id || !r.members[id]) return;
    const host = r.hostId === id,
      lobby = r.status === "lobby";

    switch (m.t) {
      case "input": {
        if (!r.game || typeof m.x !== "object") return;
        if (applyInput(r.game, id, m.x)) return this.commit();
        return this.send(ws, id); // resync a client whose move was stale
      }
      case "chat": {
        // one public chat for the whole room: both teams and spectators see everything
        const text = clean(m.text, 200);
        const me = r.members[id];
        if (!text || Date.now() - (me.lastChat || 0) < 600) return;
        me.lastChat = Date.now();
        r.chat = r.chat || [];
        r.chatN = (r.chatN || 0) + 1;
        r.chat.push({ id: r.chatN, from: id, name: me.name, text, at: Date.now() });
        if (r.chat.length > 60) r.chat.splice(0, r.chat.length - 60);
        this.botOrders(id, text);
        return this.commit();
      }
      case "team":
        if (lobby && (m.team === "A" || m.team === "B")) {
          r.teams[id] = m.team;
          return this.commit();
        }
        return;
      case "leave":
        if (lobby) {
          delete r.members[id];
          delete r.teams[id];
          ws.serializeAttachment({});
          this.fixHost();
          return this.commit();
        }
        return;
      case "claim": {
        // ask to take over a disconnected player's seat; the host has to approve
        const t = clean(m.target, 40),
          g = r.game,
          p = g && P(g, t);
        if (!p || (p.bot && !p.stand) || this.online(t) || g.players.some((q) => q.id === id)) return;
        r.claims = r.claims || {};
        r.claims[id] = t;
        return this.commit();
      }
    }
    if (!host) return;
    switch (m.t) {
      case "standin": {
        // host lets a bot play for someone who disconnected, so the game doesn't stall
        const t = clean(m.id, 40),
          p = r.game && P(r.game, t);
        if (!p || p.bot || this.online(t) || isOut(p)) return;
        p.bot = 1200;
        p.stand = true;
        this.botT[t] = null;
        return this.commit();
      }
      case "claimok":
      case "claimno": {
        const who = clean(m.id, 40),
          t = r.claims && r.claims[who];
        if (!t) return;
        delete r.claims[who];
        if (m.t === "claimok" && r.game && P(r.game, t) && !this.online(t) && r.members[who]) {
          r.members[t].token = r.members[who].token;
          const seat = P(r.game, t);
          if (seat.stand) {
            seat.bot = 0;
            delete seat.stand;
          }
          delete r.members[who];
          for (const w of this.sockets())
            if ((w.deserializeAttachment() || {}).id === who) {
              w.serializeAttachment({ id: t });
              w.send(JSON.stringify({ t: "you", id: t }));
            }
          this.fixHost();
        }
        return this.commit();
      }
      case "settings": {
        const s = m.settings || {},
          cur = r.settings;
        const TIMES = [0, 15, 30, 45, 60, 90, 120];
        if (TIMES.includes(+s.timer)) cur.timer = +s.timer;
        if (TIMES.includes(+s.turnTimer)) cur.turnTimer = +s.turnTimer;
        if (s.reserve === "player" || s.reserve === "shared") cur.reserve = s.reserve;
        if (typeof s.teamView === "boolean") cur.teamView = s.teamView;
        if (typeof s.cover === "boolean") {
          cur.cover = s.cover;
          if (r.game) r.game.set.cover = s.cover;
        }
        if (typeof s.faces === "boolean") {
          cur.faces = s.faces;
          if (r.game) r.game.set.faces = s.faces;
        }
        return this.commit();
      }
      case "addbot": {
        if (!lobby || !BOTL[m.lvl] || !(m.team === "A" || m.team === "B")) return;
        if (Object.keys(r.teams).length >= 6) return;
        const used = new Set(Object.values(r.bots).map((b) => b.name));
        const bid = "bot_" + crypto.randomUUID().slice(0, 8);
        r.bots[bid] = { name: BOTNAMES.find((n) => !used.has(n)) || "Bot", lvl: +m.lvl };
        r.teams[bid] = m.team;
        return this.commit();
      }
      case "kick": {
        const k = clean(m.id, 40);
        if (k === id || (!lobby && r.game && P(r.game, k))) return; // mid-game you can only remove spectators
        delete r.teams[k];
        delete r.bots[k];
        if (r.members[k]) {
          delete r.members[k];
          for (const w of this.sockets())
            if ((w.deserializeAttachment() || {}).id === k) {
              w.serializeAttachment({});
              w.send(JSON.stringify({ t: "kicked" }));
            }
        }
        return this.commit();
      }
      case "shuffle": {
        if (!lobby) return;
        const ids = Object.keys(r.teams).sort(() => Math.random() - 0.5),
          flip = Math.random() < 0.5;
        ids.forEach((k, i) => (r.teams[k] = (i % 2 === 0) !== flip ? "A" : "B"));
        return this.commit();
      }
      case "start": {
        const list = Object.entries(r.teams)
          .map(([k, team]) =>
            r.bots[k]
              ? { id: k, name: r.bots[k].name, team, bot: r.bots[k].lvl }
              : r.members[k]
                ? { id: k, name: r.members[k].name, team }
                : null,
          )
          .filter(Boolean);
        const a = list.filter((x) => x.team === "A").length,
          b = list.length - a;
        if (!a || !b || Math.abs(a - b) > 1 || list.length > 6)
          return ws.send(
            JSON.stringify({
              t: "error",
              m: "Teams must both have players and differ by at most one (max 6).",
            }),
          );
        r.game = newGame(list, r.settings);
        r.status = "playing";
        this.botT = {};
        r.claims = {};
        return this.commit();
      }
      case "lobby":
        r.status = "lobby";
        r.game = null;
        for (const k of Object.keys(r.members)) if (!r.teams[k]) r.teams[k] = this.smallerTeam();
        return this.commit();
    }
  }
  async webSocketClose(ws) {
    this.rate.delete(ws);
    if (this.r) {
      this.fixHost();
      await this.commit();
    }
  }
  async webSocketError(ws) {
    if (this.r) {
      this.fixHost();
      await this.commit();
    }
  }

  smallerTeam() {
    const v = Object.values(this.r.teams),
      a = v.filter((t) => t === "A").length;
    return a <= v.length - a ? "A" : "B";
  }

  /* ---------- state out ---------- */
  view(id) {
    const r = this.r,
      g = r.game;
    const members = {};
    for (const [k, mm] of Object.entries(r.members)) members[k] = { name: mm.name, online: this.online(k) };
    let game = null;
    if (g) {
      const me = P(g, id);
      const sees = (p) => p.id === id || !!g.winner || (me && g.set.teamView && me.team === p.team);
      game = {
        ...g,
        seen: undefined,
        court: g.court.length,
        reserve: g.reserve.length,
        players: g.players.map((p) => ({
          ...p,
          cards: p.cards.map((c) => (c.dead || sees(p) ? c : { dead: false, hidden: true })),
        })),
        cur: g.cur && {
          ...g.cur,
          steps: g.cur.steps.map((s) =>
            s.t === "exchange" && s.p !== id ? { ...s, draw: (s.draw || []).length } : s,
          ),
        },
      };
    }
    const claims = {};
    if (r.hostId === id)
      for (const [who, t] of Object.entries(r.claims || {}))
        if (r.members[who]) claims[who] = { name: r.members[who].name, seat: t };
    return {
      t: "state",
      now: Date.now(),
      you: id,
      room: {
        code: r.code,
        hostId: r.hostId,
        status: r.status,
        settings: r.settings,
        teams: r.teams,
        bots: r.bots,
        members,
        claims,
        chat: r.chat || [],
      },
      game,
    };
  }
  send(ws, id) {
    try {
      ws.send(JSON.stringify(this.view(id)));
    } catch {}
  }
  broadcast() {
    for (const w of this.sockets()) this.send(w, (w.deserializeAttachment() || {}).id);
  }
  async commit() {
    await this.ctx.storage.put("room", this.r);
    this.broadcast();
    this.pump();
  }

  /* ---------- talking to bots ---------- */
  say(botId, text) {
    const r = this.r,
      b = r.game && P(r.game, botId);
    if (!b) return;
    r.chat = r.chat || [];
    r.chatN = (r.chatN || 0) + 1;
    r.chat.push({ id: r.chatN, from: botId, name: b.name, text, at: Date.now() });
  }
  // A human told their teammate bot(s) what to do. Do it now if it's their move, otherwise remember it.
  botOrders(fromId, text) {
    const g = this.r.game;
    if (!g || g.winner || this.r.status !== "playing") return;
    const me = P(g, fromId);
    if (!me) return; // spectators can't boss bots around
    const low = text.toLowerCase();
    const bots = g.players.filter((p) => p.bot && p.team === me.team && !isOut(p));
    if (!bots.length) return;
    const found = ORDERS.find(([, re]) => re.test(low));
    if (!found) return;
    let kind = found[0];
    const named = bots.filter((b) => low.includes(b.name.toLowerCase()));
    // "I'll challenge" / "I'll take it" means the bots should stay out of it
    if (!named.length && /\b(i'?ll|i will|let me|i got (it|this))\b/.test(low)) {
      if (kind === "challenge") kind = "nochallenge";
      if (kind === "cover") kind = "nocover";
    }
    const foe = g.players.find((p) => p.team !== me.team && !isOut(p) && low.includes(p.name.toLowerCase()));
    const role = ROLES.find((r) => low.includes(r.toLowerCase()));
    const st = g.cur && g.cur.steps[0];
    const waitingOn = (b) =>
      st &&
      ((st.t === "act" && g.cur.actor === b.id) ||
        ((st.t === "respond" || st.t === "cover") && st.el.includes(b.id) && !st.pass.includes(b.id)));
    let who = named.length ? named : bots;
    // only one bot needs to challenge or take the hit; prefer one that can do it right now
    if (!named.length && (kind === "challenge" || kind === "cover" || kind === "block"))
      who = [bots.find(waitingOn) || bots[0]];
    for (const b of who) {
      let x;
      if (kind === "challenge") x = { type: "challenge" };
      else if (kind === "block") {
        const opts = (st && st.blk) || [];
        x = {
          type: "block",
          role:
            (role && opts.includes(role) && role) ||
            b.cards.find((c) => !c.dead && opts.includes(c.r))?.r ||
            opts[0] ||
            role ||
            "Contessa",
        };
      } else if (kind === "cover") x = { type: "cover" };
      else if (kind === "pass" || kind === "nochallenge" || kind === "nocover") x = { type: "pass" };
      else {
        const t = foe || g.players.find((p) => p.team !== b.team && !isOut(p));
        x = { type: "act", action: kind, target: t && t.id };
      }
      this.orders[b.id] = { x, at: Date.now(), kind };
      if (waitingOn(b) && this.followOrder(b.id)) continue;
      this.say(
        b.id,
        kind === "nochallenge" || kind === "nocover"
          ? "Okay, I'll stay out of it."
          : "Got it, when it's my move.",
      );
    }
  }
  // Try the bot's standing order on the current step. Returns true if it was used.
  followOrder(id) {
    const g = this.r.game,
      o = this.orders[id],
      st = g && g.cur && g.cur.steps[0];
    if (!o || !st) return false;
    if (Date.now() - o.at > 60_000) {
      delete this.orders[id];
      return false;
    }
    const x = { ...o.x, sid: st.sid };
    if (!applyInput(g, id, x)) return false;
    delete this.orders[id];
    const lines = {
      challenge: "Calling it!",
      block: "Blocking that.",
      cover: "I've got you.",
      pass: "Letting it go.",
      nochallenge: "Staying quiet.",
      nocover: "Your call.",
    };
    this.say(id, lines[o.kind] || "On it.");
    return true;
  }

  /* ---------- bots and timers ---------- */
  pump() {
    const g = this.r && this.r.game;
    if (!g || g.winner || this.r.status !== "playing") return;
    const st = g.cur && g.cur.steps[0];
    if (!st) return;
    const limit = limitFor(g, st);
    if (limit && this.timerSid !== st.sid) {
      this.timerSid = st.sid;
      const wait = Math.max(0, st.at + limit * 1000 - Date.now()) + 50;
      setTimeout(() => {
        if (this.r.game === g && tick(g)) this.commit();
        else this.timerSid = null;
      }, wait);
    }
    const who =
      st.t === "act"
        ? [g.cur.actor]
        : st.t === "respond" || st.t === "cover"
          ? st.el.filter((x) => !st.pass.includes(x))
          : st.t === "lose" || st.t === "exchange"
            ? [st.p]
            : [];
    for (const id of who) {
      const p = P(g, id);
      if (!p || !p.bot || this.botT[id] === st.sid) continue;
      this.botT[id] = st.sid;
      const humanMate = g.players.some((q) => !q.bot && q.team === p.team && !isOut(q) && this.online(q.id));
      const wait =
        (st.t === "respond" || st.t === "cover" ? 1500 : 1300) +
        Math.random() * 1800 +
        (humanMate ? 3500 : 0);
      setTimeout(() => {
        if (this.r.game !== g) return;
        const s2 = g.cur && g.cur.steps[0];
        if (!s2 || s2.sid !== st.sid) return;
        if (this.followOrder(id)) return this.commit();
        let x = null;
        try {
          x = botDecide(g, id);
        } catch {}
        if (x) {
          x.sid = s2.sid;
          if (applyInput(g, id, x)) return this.commit();
        }
        const f = botFallback(g, id);
        if (f) {
          f.sid = s2.sid;
          if (applyInput(g, id, f)) this.commit();
        }
      }, wait);
    }
    // safety net: if this object gets evicted mid-game, the alarm wakes it to carry on
    this.ctx.storage.setAlarm(Date.now() + 8000);
  }
  async alarm() {
    if (!this.r) return;
    const g = this.r.game;
    if (g && !g.winner && this.r.status === "playing") {
      this.botT = {};
      this.timerSid = null;
      if (tick(g)) return this.commit();
      return this.pump();
    }
    if (Date.now() - this.r.last > IDLE_MS && !this.sockets().length) {
      await this.ctx.storage.deleteAll();
      this.r = null;
      return;
    }
    await this.ctx.storage.setAlarm(this.r.last + IDLE_MS + 1000);
  }
}
