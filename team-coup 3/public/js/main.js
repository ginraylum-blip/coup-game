// Click/keyboard handling and startup.
/* ---------- events ---------- */
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-a]");
  if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a === "pix") {
    pixOn = !pixOn;
    store.set("tc_pix", pixOn ? "on" : "off");
    b.textContent = "Pixel " + (pixOn ? "on" : "off");
    return;
  }
  if (a === "chat") return toggleChat();
  if (a === "logtoggle") return b.closest("aside").classList.toggle("open");
  if (a === "create") return create();
  if (a === "join") return join();
  if (a === "leave") return leave();
  if (a === "copy") {
    const txt = location.origin + location.pathname + "#" + code;
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(
      () => toast("Invite link copied"),
      () => toast("Room code: " + code),
    );
    return;
  }
  if (a === "team") return send({ t: "team", team: b.dataset.k });
  if (a === "addbot")
    return send({ t: "addbot", team: b.dataset.k, lvl: +($("#bl" + b.dataset.k).value || 1200) });
  if (a === "kick") return send({ t: "kick", id: b.dataset.id });
  if (a === "shuffle") return send({ t: "shuffle" });
  if (a === "start") return send({ t: "start" });
  if (a === "lobby") return send({ t: "lobby" });
  if (a === "claim") {
    if (send({ t: "claim", target: b.dataset.id })) toast("Asked the host. Hang on.");
    return;
  }
  if (a === "standin") return send({ t: "standin", id: b.dataset.id });
  if (a === "claimok" || a === "claimno") return send({ t: a, id: b.dataset.id });
  if (a === "act") {
    const k = b.dataset.k;
    if (ACT[k].tgt) {
      pickedAction = pickedAction === k ? null : k;
      render();
    } else input({ type: "act", action: k });
    return;
  }
  if (a === "unsel") {
    pickedAction = null;
    render();
    return;
  }
  if (a === "tgt" && pickedAction) return input({ type: "act", action: pickedAction, target: b.dataset.id });
  if (a === "cover") return input({ type: "cover" });
  if (a === "challenge") return input({ type: "challenge" });
  if (a === "pass") return input({ type: "pass" });
  if (a === "block") return input({ type: "block", role: b.dataset.k });
  if (a === "lose") return input({ type: "lose", i: +b.dataset.i });
  if (a === "ex") {
    const i = +b.dataset.i,
      need = P(game, myId).cards.filter((c) => !c.dead).length;
    if (exchangePicks.includes(i)) exchangePicks = exchangePicks.filter((x) => x !== i);
    else if (exchangePicks.length < need) exchangePicks.push(i);
    else exchangePicks = [...exchangePicks.slice(1), i];
    render();
    return;
  }
  if (a === "exok") return input({ type: "exchange", keep: exchangePicks.slice() });
});
document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches("[role=button][data-a]")) {
    e.preventDefault();
    e.target.click();
  }
  if (e.key === "Enter" && e.target.id === "codeIn") join();
});
document.addEventListener("change", (e) => {
  if (!amHost()) return;
  const id = e.target.id;
  if (id === "setTimer") send({ t: "settings", settings: { timer: +e.target.value } });
  else if (id === "setTurn") send({ t: "settings", settings: { turnTimer: +e.target.value } });
  else if (id === "setRes") send({ t: "settings", settings: { reserve: e.target.value } });
  else if (id === "setCover") send({ t: "settings", settings: { cover: e.target.checked } });
  else if (id === "setView") send({ t: "settings", settings: { teamView: e.target.checked } });
  else if (id === "setFaces") send({ t: "settings", settings: { faces: e.target.checked } });
});
setInterval(() => {
  const st = curStep(game),
    tb = $("#tb");
  const limit = game && limitFor(game, st);
  if (tb && limit) tb.style.width = Math.max(0, 1 - (now() - st.at) / (limit * 1000)) * 100 + "%";
}, 250);
setInterval(() => {
  if (room && room.status === "lobby") render();
}, 15000);

/* ---------- boot ---------- */
$("#fan").innerHTML = Object.keys(ROLES)
  .map((r, i) =>
    cardHTML({ r }, {}).replace(
      'style="',
      'style="--r:' + (i - 2) * 9 + "deg;--y:" + Math.abs(i - 2) * 10 + "px;",
    ),
  )
  .join("");
$("#nameIn").value = myName;
$("#pixBtn").textContent = "Pixel " + (pixOn ? "on" : "off");
const h = (location.hash || "").slice(1).toUpperCase();
if (/^[A-Z]{4}$/.test(h)) $("#codeIn").value = h;
$("#homeMsg").textContent = h ? "Enter your name and press Join." : "";
render();
// /?pixdemo plays every pixel scene in a loop (handy when drawing new ones)
if (new URLSearchParams(location.search).has("pixdemo")) {
  game = {
    players: [
      { id: "a", name: "Ana", team: "A", cards: [] },
      { id: "b", name: "Bo", team: "B", cards: [] },
    ],
  };
  room = { bots: {}, members: {}, settings: { faces: true } };
  const demo = [
    ["tax", { p: "a" }],
    ["foreign_aid", { p: "a" }],
    ["steal", { p: "a", to: "b" }],
    ["assassinate", { p: "a", to: "b" }],
    ["coup", { p: "a", to: "b" }],
    ["exchange", { p: "a" }],
    ["block", { p: "b", to: "a", r: "Contessa" }],
    ["block", { p: "b", to: "a", r: "Duke" }],
    ["block", { p: "b", to: "a", r: "Captain" }],
    ["block", { p: "b", to: "a", r: "Ambassador" }],
    ["challenge", { p: "b", to: "a" }],
    ["caught", { p: "a", r: "Duke" }],
    ["show", { p: "a", r: "Captain", v: 1 }],
    ["reveal", { p: "b", r: "Contessa", v: 2 }],
    ["cover", { p: "b", to: "a" }],
    ["win", { team: "A" }],
  ];
  (async () => {
    for (;;)
      for (const [k, a] of demo) {
        window.__scene = k;
        await SC[k](a);
      }
  })();
}
const saved = store.get("tc_room");
if (saved && myName && (!h || h === saved))
  fetch("/api/room/" + saved + "/exists")
    .then((r) => r.json())
    .then((j) => {
      if (j.exists) connect(saved);
      else store.del("tc_room");
    })
    .catch(() => {});

document.getElementById("chatForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("chatIn");
  const text = input.value.trim();
  if (text && send({ t: "chat", text })) input.value = "";
});
