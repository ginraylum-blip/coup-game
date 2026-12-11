// Networking, rendering and the regular (non-pixel) animations.
/* ---------- helpers ---------- */
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s == null ? "" : s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const store = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch (e) {}
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch (e) {}
  },
};
const rid = (n) =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(n)),
    (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36],
  ).join("");
let myId = store.get("tc_id"),
  myTok = store.get("tc_tok");
if (!myId || !myTok) {
  myId = "p" + rid(10);
  myTok = rid(32);
  store.set("tc_id", myId);
  store.set("tc_tok", myTok);
}
let myName = store.get("tc_name") || "";
let ws = null,
  code = null,
  room = null,
  game = null,
  skew = 0,
  sentStep = null,
  sentAt = 0,
  shownStep = null,
  pickedAction = null,
  exchangePicks = [],
  lastEv = null,
  gameKey = null,
  retry = 0;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const P = (S, id) => S && S.players.find((p) => p.id === id);
const isOut = (p) => !p.cards.some((c) => !c.dead);
const faces = () => !!(room && room.settings && room.settings.faces);
const amHost = () => !!(room && room.hostId === myId);
const isBot = (id) => !!(room && room.bots && room.bots[id]);
const online = (id) => isBot(id) || !!(room && room.members[id] && room.members[id].online);
const nameOf = (id) => {
  const p = P(game, id);
  return p
    ? p.name
    : isBot(id)
      ? room.bots[id].name
      : (room && room.members[id] && room.members[id].name) || "Someone";
};
const now = () => Date.now() + skew;
function cardHTML(c, o = {}) {
  const r = c && c.r;
  const fc = r && o.faces !== false && faces() && c.v != null;
  const cls = [
    "card",
    o.sz || "",
    c && c.dead ? "dead" : "",
    o.sel ? "sel" : "",
    o.clk ? "clk" : "",
    fc ? "face" : "",
  ].join(" ");
  const at = o.clk ? ` data-a="${o.clk}" data-i="${o.i}" role="button" tabindex="0"` : "";
  if (!r) return `<div class="${cls} back"${at}><span class="seal">C</span></div>`;
  const R = ROLES[r];
  if (!R) return "";
  const art = fc
    ? `<svg viewBox="0 0 64 64" aria-hidden="true">${portrait(r, c.v)}</svg>`
    : `<svg viewBox="0 0 64 64" aria-hidden="true">${ICON[r]}</svg>`;
  return `<div class="${cls}" style="--c:${R.c}"${at}><span class="nm">${r}</span>${art}${fc ? `<span class="who">${FACES[r].names[c.v % 3]}</span>` : ""}<span class="ab">${R.a}</span></div>`;
}
function toast(m) {
  const t = $("#toast");
  t.textContent = m;
  t.classList.remove("hide");
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.add("hide"), 3800);
}

/* ---------- networking ---------- */
function connect(c) {
  if (ws) {
    try {
      ws.onclose = null;
      ws.close();
    } catch (e) {}
  }
  code = c;
  store.set("tc_room", c);
  try {
    history.replaceState(null, "", "#" + c);
  } catch (e) {}
  const sock = new WebSocket(
    (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/api/room/" + c + "/ws",
  );
  ws = sock;
  sock.onopen = () => {
    retry = 0;
    sock.send(JSON.stringify({ t: "hello", id: myId, token: myTok, name: myName }));
  };
  sock.onmessage = (e) => {
    let m;
    try {
      m = JSON.parse(e.data);
    } catch (x) {
      return;
    }
    if (m.t === "state") {
      skew = m.now - Date.now();
      room = m.room;
      game = m.game;
      render();
    } else if (m.t === "you") {
      myId = m.id;
      store.set("tc_id", myId);
    } else if (m.t === "error") {
      toast(m.m);
      if (m.code === "taken") {
        myId = "p" + rid(10);
        myTok = rid(32);
        store.set("tc_id", myId);
        store.set("tc_tok", myTok);
        connect(c);
      }
    } else if (m.t === "kicked") {
      toast("The host removed you from the room.");
      leave();
    } else if (m.t === "gone") {
      toast("That room has closed.");
      leave();
    }
  };
  sock.onclose = (ev) => {
    if (ws !== sock || code !== c) return;
    if (ev.code === 1000 && ev.reason === "gone") return leave();
    retry++;
    $("#topinfo").textContent = `Room ${c} · reconnecting…`;
    if (retry > 8 && !room) {
      toast("Could not reach that room.");
      return leave();
    }
    setTimeout(
      () => {
        if (ws === sock && code === c) connect(c);
      },
      Math.min(5000, 600 * retry),
    );
  };
  render();
}
const send = (m) => {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(m));
    return true;
  }
  toast("Reconnecting… try again in a second.");
  return false;
};
function input(x) {
  const st = curStep(game);
  if (!st) return;
  x.sid = st.sid;
  if (send({ t: "input", x })) {
    sentStep = st.sid;
    sentAt = Date.now();
    pickedAction = null;
    render();
  }
}
async function create() {
  if (!needName()) return;
  $("#homeMsg").textContent = "Creating a room…";
  try {
    const r = await fetch("/api/create", { method: "POST" });
    if (!r.ok) throw new Error(await r.text());
    const j = await r.json();
    $("#homeMsg").textContent = "";
    connect(j.code);
  } catch (e) {
    $("#homeMsg").textContent = "Could not create a room: " + (e.message || e);
  }
}
async function join() {
  if (!needName()) return;
  const raw = ($("#codeIn").value || "")
    .toUpperCase()
    .replace(/0/g, "O")
    .replace(/1/g, "I")
    .replace(/[^A-Z]/g, "");
  if (raw.length !== 4) {
    $("#homeMsg").textContent = `Room codes are 4 letters (I read "${raw}"). Check the host's screen.`;
    return;
  }
  $("#codeIn").value = raw;
  $("#homeMsg").textContent = "Looking for " + raw + "…";
  const alt = { O: ["Q", "D"], I: ["J", "L"] };
  let tries = [raw];
  for (let k = 0; k < 4; k++) {
    const ch = raw[k];
    if (alt[ch]) tries = tries.flatMap((t) => [t, ...alt[ch].map((a) => t.slice(0, k) + a + t.slice(k + 1))]);
  }
  try {
    for (const c of [...new Set(tries)].slice(0, 16)) {
      const r = await fetch("/api/room/" + c + "/exists");
      if (r.ok && (await r.json()).exists) {
        if (c !== raw) toast("Joined " + c + " (closest match to " + raw + ")");
        $("#homeMsg").textContent = "";
        return connect(c);
      }
    }
  } catch (e) {
    $("#homeMsg").textContent = "Could not reach the server: " + (e.message || e);
    return;
  }
  $("#homeMsg").textContent = `No room called ${raw}. Check the code on the host's screen.`;
}
function needName() {
  myName = ($("#nameIn").value || "").trim().slice(0, 16);
  if (!myName) {
    $("#homeMsg").textContent = "Pick a name first.";
    $("#nameIn").focus();
    return false;
  }
  store.set("tc_name", myName);
  return true;
}
function leave() {
  if (room && room.status === "lobby") send({ t: "leave" });
  const s = ws;
  ws = null;
  code = null;
  room = null;
  game = null;
  if (s) {
    try {
      s.onclose = null;
      s.close();
    } catch (e) {}
  }
  store.del("tc_room");
  try {
    history.replaceState(null, "", location.pathname);
  } catch (e) {}
  render();
}

/* ---------- rendering ---------- */
function render() {
  const scr = !code ? "home" : !room ? "load" : room.status === "lobby" ? "lobby" : "game";
  $("#home").classList.toggle("hide", scr !== "home");
  $("#lobby").classList.toggle("hide", scr !== "lobby" && scr !== "load");
  $("#game").classList.toggle("hide", scr !== "game");
  $("#leave").classList.toggle("hide", !code);
  if (code && innerWidth < 600) $("#topinfo").textContent = code;
  else if (code)
    $("#topinfo").textContent =
      `Room ${code}` + (room && room.hostId ? ` · host: ${nameOf(room.hostId)}` : "");
  else $("#topinfo").textContent = "";
  if (scr === "load") $("#lobby").innerHTML = '<p class="mute">Opening room…</p>';
  if (scr === "lobby") renderLobby();
  if (scr === "game") renderGame();
  renderChat();
}
function renderLobby() {
  const t = room.teams || {},
    ids = Object.keys(t).filter((id) => room.members[id] || isBot(id));
  const host = amHost(),
    st = room.settings || {};
  const col = (k) => {
    const list = ids.filter((id) => t[id] === k);
    return `<div class="team" style="--tm:${TEAM[k].c}"><h3>Team ${TEAM[k].n}</h3>${list.map((id) => `<div class="mem"><span class="dot ${online(id) ? "" : "off"}"></span><span>${esc(nameOf(id))}${id === myId ? " (you)" : ""}${id === room.hostId ? " · host" : ""}${isBot(id) ? ` · <span class="mute">bot ${BOTL[room.bots[id].lvl]} ${room.bots[id].lvl}</span>` : ""}</span>${host && id !== myId ? `<button class="x" data-a="kick" data-id="${esc(id)}">Remove</button>` : ""}</div>`).join("") || '<span class="mute">Nobody yet</span>'}${t[myId] && t[myId] !== k ? `<button data-a="team" data-k="${k}">Join Team ${TEAM[k].n}</button>` : ""}${
      host && ids.length < 6
        ? `<div class="row"><select id="bl${k}" aria-label="Bot skill">${Object.entries(BOTL)
            .map(([v, n]) => `<option value="${v}" ${v === "1200" ? "selected" : ""}>${n} · ${v}</option>`)
            .join("")}</select><button data-a="addbot" data-k="${k}">+ Bot</button></div>`
        : ""
    }</div>`;
  };
  const a = ids.filter((id) => t[id] === "A").length,
    b = ids.length - a,
    n = ids.length;
  let hint = "Waiting for players: Team Coup is for 4 to 6.";
  if (n === 4)
    hint =
      a === b
        ? "2 v 2: everyone starts with 2 cards. 4 cards go to the reserve pile (one replacement each), 3 stay in the court deck."
        : "With 4 players, make it 2 v 2.";
  else if (n === 5)
    hint =
      Math.abs(a - b) === 1
        ? "3 v 2: the team of 2 starts with 3 cards each."
        : "With 5 players, make it 3 v 2.";
  else if (n === 6)
    hint = a === b ? "3 v 3: everyone starts with 2 cards." : "With 6 players, make it 3 v 3.";
  const link = location.origin + location.pathname + "#" + code;
  $("#lobby").innerHTML = `
  <div class="box" style="justify-items:start">
    <span class="mute">Room code</span><div class="code">${esc(code)}</div>
    <div class="row"><button data-a="copy">Copy invite link</button><span class="mute" style="font-size:14px">Anyone with the link can join. No account needed.</span></div>
  </div>
  <div class="teams">${col("A")}${col("B")}</div>
  <p style="margin:0;font-weight:600">${esc(hint)}</p>
  <div class="box"><h3 style="font-size:20px">Table rules</h3>
    <label class="row"><span style="flex:1">Time to challenge or block (then it's allowed)</span><select id="setTimer" ${host ? "" : "disabled"}>${timeOptions(st.timer)}</select></label>
    <label class="row"><span style="flex:1">Time for your turn (then you take Income)</span><select id="setTurn" ${host ? "" : "disabled"}>${timeOptions(st.turnTimer)}</select></label>
    <label class="row"><span style="flex:1">4-player reserve pile</span><select id="setRes" ${host ? "" : "disabled"}><option value="player" ${st.reserve !== "shared" ? "selected" : ""}>One replacement per player</option><option value="shared" ${st.reserve === "shared" ? "selected" : ""}>Anyone draws until the pile runs out</option></select></label>
    <label class="row"><span style="flex:1">Take the hit: when your challenge fails, a teammate can lose a card instead</span><input type="checkbox" id="setCover" style="min-height:24px;width:24px" ${st.cover !== false ? "checked" : ""} ${host ? "" : "disabled"}></label>
    <label class="row"><span style="flex:1">Teammates can see each other's cards</span><input type="checkbox" id="setView" style="min-height:24px;width:24px" ${st.teamView ? "checked" : ""} ${host ? "" : "disabled"}></label>
    <label class="row"><span style="flex:1">Nordic faces: each copy of a character has its own portrait, so cards can be tracked</span><input type="checkbox" id="setFaces" style="min-height:24px;width:24px" ${st.faces ? "checked" : ""} ${host ? "" : "disabled"}></label>
    ${
      st.faces
        ? `<div class="hand" style="gap:6px">${Object.keys(ROLES)
            .flatMap((r) => [0, 1, 2].map((v) => cardHTML({ r, v }, { sz: "mini" })))
            .join("")}</div>`
        : ""
    }
    ${host ? `<div class="row"><button data-a="shuffle">Shuffle teams</button><button class="pri" data-a="start" style="flex:1" ${n >= 2 && n <= 6 ? "" : "disabled"}>Start game</button></div>` : `<p class="mute" style="margin:0">Waiting for ${esc(nameOf(room.hostId))} to start the game…</p>`}</div>`;
}
function timeOptions(cur) {
  return [0, 15, 30, 45, 60, 90, 120]
    .map(
      (v) =>
        `<option value="${v}" ${+(cur || 0) === v ? "selected" : ""}>${v ? v + " seconds" : "Unlimited"}</option>`,
    )
    .join("");
}
// same rule as limitFor() in src/engine.js
function limitFor(S, st) {
  if (!st || !S.set) return 0;
  if (st.t === "respond") return +S.set.timer || 0;
  if (st.t === "act" || st.t === "lose" || st.t === "exchange") return +S.set.turnTimer || 0;
  return 0;
}
function curStep(S) {
  return S && S.cur && S.cur.steps[0];
}
function describe(S, st) {
  if (st.kind === "block") return `${nameOf(st.by)} blocks with ${st.r}`;
  const c = S.cur,
    A = ACT[c.action];
  return `${nameOf(c.actor)} uses ${A.n}${c.target ? " on " + nameOf(c.target) : ""}${A.claim ? " (claims " + A.claim + ")" : ""}`;
}
function statusText(S) {
  if (S.winner) return `Team ${TEAM[S.winner] ? TEAM[S.winner].n : "?"} wins!`;
  const st = curStep(S);
  if (!st) return "";
  if (st.t === "act") return `${nameOf(S.cur.actor)} is choosing an action…`;
  if (st.t === "respond") {
    const w = st.el.filter((id) => !st.pass.includes(id)).map(nameOf);
    return `${describe(S, st)}. Waiting on ${w.join(", ")}.`;
  }
  if (st.t === "lose") return `${nameOf(st.p)} must give up a card…`;
  if (st.t === "cover") return `${nameOf(st.p)}'s challenge failed. Will a teammate take the hit?`;
  if (st.t === "exchange") return `${nameOf(st.p)} is exchanging cards…`;
  return "";
}
function seatHTML(S, p, me) {
  const st = curStep(S),
    isMe = p.id === myId;
  const myAct = me && st && st.t === "act" && S.cur.actor === myId && sentStep !== st.sid;
  const pick = myAct && pickedAction && ACT[pickedAction].tgt && me.team !== p.team && !isOut(p);
  let note = "";
  if (st && st.t === "respond" && st.el.includes(p.id))
    note = st.pass.includes(p.id) ? "allows it" : "deciding…";
  if (st && st.t === "cover" && st.el.includes(p.id))
    note = st.pass.includes(p.id) ? "won't take it" : "take the hit?";
  if (st && (st.t === "lose" || st.t === "exchange") && st.p === p.id)
    note = st.t === "lose" ? "choosing a card to lose…" : "exchanging…";
  if (isOut(p)) note = "out";
  return `<div class="seat ${S.cur && S.cur.actor === p.id ? "turn" : ""} ${S.cur && S.cur.target === p.id ? "tgt" : ""} ${isOut(p) ? "out" : ""} ${pick ? "pick" : ""}" data-pid="${esc(p.id)}" style="--tm:${TEAM[p.team].c}" ${pick ? `data-a="tgt" data-id="${esc(p.id)}" role="button" tabindex="0"` : ""}>
    <div class="nm"><span class="dot ${online(p.id) ? "" : "off"}"></span><span style="overflow:hidden;text-overflow:ellipsis">${esc(p.name)}${isMe ? " (you)" : ""}</span><span class="chip">${p.bot && !p.stand ? "Bot " + p.bot : TEAM[p.team].n}</span></div>
    <div class="co"><span class="coin"></span>${p.coins}</div>
    <div class="cs">${p.cards.map((c) => cardHTML(c, { sz: "mini" })).join("")}</div>
    <div class="st">${esc(note)}</div>
    ${p.stand ? '<div class="st">a bot is covering</div>' : ""}
    ${amHost() && !isMe && !p.bot && !online(p.id) && !isOut(p) && !S.winner ? `<button class="x" data-a="standin" data-id="${esc(p.id)}">Let a bot play</button>` : ""}</div>`;
}
function renderGame() {
  const S = game;
  if (!S) return;
  if (gameKey !== S.started) {
    gameKey = S.started;
    lastEv = null;
  }
  const st = curStep(S);
  if (st && st.sid !== shownStep) {
    shownStep = st.sid;
    pickedAction = null;
    exchangePicks = [];
    sentStep = null;
  }
  if (sentStep && Date.now() - sentAt > 8000) sentStep = null;
  const me = P(S, myId),
    myTeam = me ? me.team : "A";
  const top = S.players.filter((p) => p.team !== myTeam),
    bot = S.players.filter((p) => p.team === myTeam);
  $("#tbl").innerHTML = `<div class="seats">${top.map((p) => seatHTML(S, p, me)).join("")}</div>
   <div class="mid"><div class="pile" id="bank"><span class="coin" style="width:28px;height:28px"></span>Treasury</div>
   <div class="pile" id="deck">${cardHTML(null, { sz: "mini" })}Court deck · ${S.court}</div>
   ${S.four ? `<div class="pile" id="res">${cardHTML(null, { sz: "mini" })}Reserve · ${S.reserve}</div>` : ""}
   <div class="now">${esc(statusText(S))}</div></div>
   <div class="seats">${bot.map((p) => seatHTML(S, p, me)).join("")}</div>`;
  const dock = $("#dock");
  dock.innerHTML = dockHTML(S, st, me);
  // controls that need you right now: make them stick to the bottom on phones, and buzz where supported
  const needsMe = !!dock.querySelector("[data-a=act],[data-a=pass],[data-a=lose],[data-a=ex],[data-a=cover]");
  if (needsMe && !dock.classList.contains("mine") && navigator.vibrate) navigator.vibrate(30);
  dock.classList.toggle("mine", needsMe);
  $("#log").innerHTML = S.log
    .slice()
    .reverse()
    .map((e) => `<li>${esc(e.t)}</li>`)
    .join("");
  queueAnims(S);
}
function claimsHTML() {
  if (!amHost() || !room.claims) return "";
  return Object.entries(room.claims)
    .map(
      ([who, c]) =>
        `<div class="claim"><span>${esc(c.name)} wants to take over ${esc(nameOf(c.seat))}'s seat.</span><button class="pri" data-a="claimok" data-id="${esc(who)}">Allow</button><button data-a="claimno" data-id="${esc(who)}">No</button></div>`,
    )
    .join("");
}
function dockHTML(S, st, me) {
  const bar = !S.winner && limitFor(S, st) ? '<div class="tbar"><i id="tb"></i></div>' : "";
  return claimsHTML() + bar + dockBody(S, st, me);
}
function dockBody(S, st, me) {
  if (S.winner)
    return `<div class="prompt">Team ${esc(TEAM[S.winner] ? TEAM[S.winner].n : "?")} wins! ${me ? (me.team === S.winner ? "Nicely schemed." : "Better luck next time.") : ""}</div>
    ${amHost() ? `<div class="btns"><button class="pri" data-a="start">Rematch, same teams</button><button data-a="lobby">Back to lobby</button></div>` : '<p class="mute" style="margin:0">Waiting for the host to start the next game.</p>'}`;
  if (!me) {
    const claim = S.players.filter((p) => (!p.bot || p.stand) && !online(p.id));
    return `<div class="prompt">You're watching this game.</div>${claim.length ? `<p class="mute" style="margin:0">Were you playing and got disconnected? Ask the host to put you back in as:</p><div class="btns">${claim.map((p) => `<button data-a="claim" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join("")}</div>` : ""}`;
  }
  const hand = (clk) =>
    `<div class="hand">${me.cards.map((c, i) => (c.dead ? cardHTML(c, { sz: "big" }) : cardHTML(c, { sz: "big", clk: clk ? "lose" : "", i }))).join("")}</div>`;
  const yourCards = `<div class="mute" style="font-size:13px;text-align:center">Your cards · <span class="coin"></span> ${me.coins}</div>`;
  if (isOut(me)) return `<div class="prompt">You're out. Cheer on Team ${TEAM[me.team].n}.</div>${hand()}`;
  const sent = st && sentStep === st.sid;
  let top = "";
  if (st && st.t === "act" && S.cur.actor === myId && !sent) {
    const must = me.coins >= 10;
    top = `<div class="prompt">Your turn. ${must ? "You have 10+ coins, so you must Coup." : pickedAction ? "Pick a target on the other team." : "Choose an action."}</div>
    <div class="acts">${Object.entries(ACT)
      .map(([k, a]) => {
        const dis = (a.cost || 0) > me.coins || (must && k !== "coup");
        return `<button class="actb ${pickedAction === k ? "on" : ""}" data-a="act" data-k="${k}" ${dis ? "disabled" : ""}><b>${a.n}</b><small>${a.d}</small>${a.claim ? `<i style="--c:${ROLES[a.claim].c}">${a.claim}</i>` : ""}</button>`;
      })
      .join("")}</div>
    ${
      pickedAction
        ? `<div class="btns">${S.players
            .filter((p) => p.team !== me.team && !isOut(p))
            .map(
              (p) =>
                `<button class="bad" data-a="tgt" data-id="${esc(p.id)}">${esc(ACT[pickedAction].n)} ${esc(p.name)}</button>`,
            )
            .join("")}<button data-a="unsel">Cancel</button></div>`
        : ""
    }`;
  } else if (st && st.t === "respond" && st.el.includes(myId) && !st.pass.includes(myId) && !sent) {
    const canB = st.blk && (st.bt === "any" || st.bt === myId);
    top = `<div class="prompt">${esc(describe(S, st))}.</div>
    <div class="btns">${st.ch ? `<button class="bad" data-a="challenge">Challenge: I don't believe the ${esc(st.r)}</button>` : ""}
    ${canB ? st.blk.map((r) => `<button class="blk" style="--c:${ROLES[r].c}" data-a="block" data-k="${r}">Block as ${r}</button>`).join("") : ""}
    <button data-a="pass">Allow</button></div>`;
  } else if (st && st.t === "cover" && st.el.includes(myId) && !st.pass.includes(myId) && !sent) {
    top = `<div class="prompt">${esc(nameOf(st.p))}'s challenge failed. Take the hit and lose one of your cards instead?</div>
    <div class="btns"><button class="pri" data-a="cover">Take the hit</button><button data-a="pass">Let ${esc(nameOf(st.p))} lose it</button></div>`;
  } else if (st && st.t === "lose" && st.p === myId && !sent) {
    return `<div class="prompt">You lose an influence. Tap the card to reveal and give up.</div>${hand(true)}`;
  } else if (st && st.t === "exchange" && st.p === myId && !sent && Array.isArray(st.draw)) {
    const own = me.cards.filter((c) => !c.dead),
      opts = [...own, ...st.draw];
    return `<div class="prompt">Exchange: keep ${own.length} of these ${opts.length} cards.</div>
    <div class="hand">${opts.map((c, i) => cardHTML(c, { sz: "big", clk: "ex", i, sel: exchangePicks.includes(i) })).join("")}</div>
    <div class="btns"><button class="pri" data-a="exok" ${exchangePicks.length === own.length ? "" : "disabled"}>Keep ${exchangePicks.length}/${own.length}</button></div>`;
  } else {
    top = `<div class="prompt mute" style="font-weight:600">${sent ? "Sent. " : ""}${esc(statusText(S))}</div>`;
  }
  return top + yourCards + hand();
}

/* ---------- animation ---------- */
const fxLayer = $("#fx");
let animQueue = [],
  animating = false;
function queueAnims(S) {
  if (lastEv === null || S.ev < lastEv) {
    lastEv = S.ev;
    return;
  }
  S.log.filter((e) => e.id > lastEv && e.a).forEach((e) => animQueue.push(e.a));
  lastEv = S.ev;
  if (!reduce) runAnims();
  else animQueue = [];
}
function rectOf(k) {
  const el =
    k === "bank"
      ? $("#bank")
      : k === "deck"
        ? $("#deck")
        : k === "res"
          ? $("#res")
          : document.querySelector(`.seat[data-pid="${CSS.escape(k || "")}"]`);
  return el ? el.getBoundingClientRect() : null;
}
function fly(from, to, html, dur, delay) {
  const a = rectOf(from),
    b = rectOf(to);
  if (!a || !b) return;
  const d = document.createElement("div");
  d.className = "fly";
  d.innerHTML = html;
  fxLayer.appendChild(d);
  const x0 = a.left + a.width / 2,
    y0 = a.top + a.height / 2,
    x1 = b.left + b.width / 2,
    y1 = b.top + b.height / 2;
  d.animate(
    [
      { transform: `translate(${x0}px,${y0}px) scale(.5)`, opacity: 0 },
      {
        transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 70}px) scale(1.3)`,
        opacity: 1,
        offset: 0.5,
      },
      { transform: `translate(${x1}px,${y1}px) scale(.8)`, opacity: 0.3 },
    ],
    { duration: dur, delay, easing: "cubic-bezier(.3,.7,.3,1)", fill: "both" },
  ).onfinish = () => d.remove();
}
function stamp(big, sub, color, card) {
  const d = document.createElement("div");
  d.className = "stamp";
  d.style.setProperty("--sc", color || "var(--brass)");
  d.innerHTML = `${card ? cardHTML(card, {}) : ""}<b>${esc(big)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}`;
  fxLayer.appendChild(d);
  setTimeout(() => d.remove(), 1350);
}
function flash(pid, cls) {
  const r = rectOf(pid);
  if (!r) return;
  const d = document.createElement("div");
  d.className = "flash " + cls;
  Object.assign(d.style, {
    left: r.left + "px",
    top: r.top + "px",
    width: r.width + "px",
    height: r.height + "px",
  });
  fxLayer.appendChild(d);
  setTimeout(() => d.remove(), 800);
}
async function runAnims() {
  if (animating) return;
  animating = true;
  while (animQueue.length) {
    const a = animQueue.shift(),
      fast = animQueue.length > 5;
    if (a.v == null && a.p) {
      let h = 0;
      for (const ch of String(a.p)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      a.v = h % 3;
    }
    const sc = pixOn && !fast && animQueue.length < 4 && (a.k === "declare" ? SC[a.act] : SC[a.k]);
    if (sc && !(a.k === "declare" && a.act === "income")) {
      try {
        await sc(a);
      } catch (e) {}
      continue;
    }
    await new Promise((res) => setTimeout(res, play(a, fast)));
  }
  animating = false;
}
function play(a, fast) {
  const back = cardHTML(null, {}),
    coin = '<span class="coin"></span>';
  switch (a.k) {
    case "coins":
      for (let i = 0; i < a.n; i++) fly(a.from, a.to, coin, fast ? 400 : 800, i * 110);
      return fast ? 300 : 700 + a.n * 110;
    case "declare":
      if (fast) return 150;
      stamp(
        ACT[a.act].n,
        `${nameOf(a.p)}${a.to ? " → " + nameOf(a.to) : ""}${a.r ? " · claims " + a.r : ""}`,
        "var(--brass)",
        a.r ? { r: a.r } : null,
      );
      return 1300;
    case "challenge":
      flash(a.to, "shake");
      stamp("Challenge!", `${nameOf(a.p)} calls out ${nameOf(a.to)}`, "var(--bad)");
      return fast ? 400 : 1300;
    case "block":
      stamp("Blocked!", `${nameOf(a.p)} claims ${a.r}`, "#9fd0ff", { r: a.r });
      return fast ? 400 : 1300;
    case "caught":
      flash(a.p, "hit");
      stamp("Bluff!", `${nameOf(a.p)} was lying`, "var(--bad)");
      return fast ? 400 : 1250;
    case "show":
      stamp("Truth!", `${nameOf(a.p)} had the ${a.r}`, "var(--ok)", { r: a.r, v: a.v });
      setTimeout(() => fly(a.p, "deck", back, 700, 0), 700);
      return fast ? 400 : 1500;
    case "reveal":
      flash(a.p, "hit");
      stamp(`${a.r} lost`, nameOf(a.p), "#c9b7cc", { r: a.r, v: a.v });
      return fast ? 400 : 1350;
    case "strike":
      flash(a.to, "hit");
      return 500;
    case "reserve":
      fly("res", a.to, back, 800, 0);
      return 800;
    case "draw":
      fly("deck", a.to, back, 700, 0);
      fly("deck", a.to, back, 700, 150);
      return 850;
    case "return":
      fly(a.p, "deck", back, 700, 0);
      fly(a.p, "deck", back, 700, 150);
      return 850;
    case "out":
      stamp("Eliminated", nameOf(a.p), "#c9b7cc");
      return fast ? 400 : 1300;
    case "cover":
      stamp("Takes the hit!", `${nameOf(a.p)} covers for ${nameOf(a.to)}`, "#ffd36b");
      return fast ? 400 : 1300;
    case "win":
      stamp(
        `Team ${TEAM[a.team] ? TEAM[a.team].n : ""} wins`,
        "The court is yours",
        TEAM[a.team] ? TEAM[a.team].c : "var(--brass)",
      );
      return 1400;
  }
  return 0;
}

// ---------- chat ----------
let chatOpen = false;
let lastChatSeen = null; // newest message id we've shown (null until the first state arrives)
let unread = 0;
function teamColor(id) {
  const t = room && room.teams && room.teams[id];
  return t ? TEAM[t].c : "#c9b7cc";
}
function renderChat() {
  const inRoom = !!(code && room);
  $("#chatBtn").classList.toggle("hide", !inRoom);
  $("#chat").classList.toggle("hide", !inRoom || !chatOpen);
  if (!inRoom) {
    lastChatSeen = null;
    unread = 0;
    return;
  }
  const meP = game && P(game, myId);
  const myBots =
    meP && room.status === "playing"
      ? game.players.filter((p) => p.bot && p.team === meP.team && !isOut(p))
      : [];
  $("#chatIn").placeholder = myBots.length
    ? `Tell ${myBots[0].name}: "challenge", "take the hit", "coup ${(game.players.find((p) => p.team !== meP.team) || {}).name || "Mo"}"…`
    : "Say something…";
  $("#chatTip").classList.toggle("hide", !myBots.length);
  $("#chatBtn").classList.toggle("ping", !!myBots.length && room.status === "playing" && !chatOpen);
  const msgs = room.chat || [];
  const newest = msgs.length ? msgs[msgs.length - 1].id : 0;
  if (lastChatSeen === null) lastChatSeen = newest;
  const fresh = msgs.filter((m) => m.id > lastChatSeen);
  lastChatSeen = Math.max(lastChatSeen, newest);
  if (!chatOpen) unread += fresh.filter((m) => m.from !== myId).length;
  else unread = 0;
  const badge = $("#unread");
  badge.textContent = unread;
  badge.classList.toggle("hide", !unread);
  const list = $("#chatlog");
  const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  list.innerHTML = msgs.length
    ? msgs
        .map((m) => `<li style="--tm:${teamColor(m.from)}"><b>${esc(m.name)}</b>${esc(m.text)}</li>`)
        .join("")
    : '<li class="sys">No messages yet. Trash talk welcome.</li>';
  if (nearBottom || fresh.some((m) => m.from === myId)) list.scrollTop = list.scrollHeight;
  // in a game, pop the message up over the speaker's seat too
  if (room.status === "playing") for (const m of fresh) bubble(m.from, m.text);
}
function bubble(id, text) {
  const seat = document.querySelector(`.seat[data-pid="${CSS.escape(id)}"]`);
  if (!seat) return;
  const r = seat.getBoundingClientRect();
  const b = document.createElement("div");
  b.className = "bubble";
  b.textContent = text.length > 80 ? text.slice(0, 78) + "…" : text;
  b.style.left = r.left + r.width / 2 + "px";
  b.style.top = r.top - 6 + "px";
  fxLayer.appendChild(b);
  setTimeout(() => b.remove(), 4000);
}
function toggleChat() {
  chatOpen = !chatOpen;
  $("#chatBtn").setAttribute("aria-expanded", chatOpen);
  unread = 0;
  renderChat();
  if (chatOpen) {
    const list = $("#chatlog");
    list.scrollTop = list.scrollHeight;
    $("#chatIn").focus();
  }
}
