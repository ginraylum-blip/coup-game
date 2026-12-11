// Card data and artwork. Everything here is drawn in code: no image files.

/* ---------- constants (mirrors src/engine.js) ---------- */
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
const BOTL = { 800: "Novice", 1200: "Regular", 1600: "Shark", 2000: "Mastermind" };
const ICON = {
  Duke: '<path d="M10 46 6 18l14 12 12-18 12 18 14-12-4 28z"/><rect x="10" y="49" width="44" height="7" rx="2"/>',
  Assassin:
    '<path d="M32 3l6 33H26z"/><rect x="16" y="36" width="32" height="6" rx="3"/><rect x="29" y="42" width="6" height="12" rx="2"/><circle cx="32" cy="58" r="4"/>',
  Captain:
    '<g fill="none" stroke-width="5" stroke-linecap="round"><circle cx="32" cy="11" r="6"/><path d="M32 17v40M20 27h24M10 38c2 12 10 19 22 19s20-7 22-19"/></g><path d="M3 40l8-9 6 10zM61 40l-8-9-6 10z"/>',
  Ambassador:
    '<path d="M16 8h30a6 6 0 0 1 6 6v38a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6V12a4 4 0 0 1 4-4z"/><g fill="none" stroke="#0007" stroke-width="3" stroke-linecap="round"><path d="M20 20h24M20 29h24M20 38h16"/></g><circle cx="40" cy="48" r="6" fill="#b3263a" stroke="none"/>',
  Contessa:
    '<path d="M5 22c10-8 44-8 54 0-1 16-9 24-18 24-4 0-7-3-9-7-2 4-5 7-9 7-9 0-17-8-18-24z"/><g fill="#0008" stroke="none"><ellipse cx="21" cy="27" rx="7" ry="4"/><ellipse cx="43" cy="27" rx="7" ry="4"/></g><path d="M53 20l6-14" fill="none" stroke-width="3"/>',
};
/* ---------- Nordic faces: 3 distinct portraits per character ---------- */
const FACES = {
  Duke: {
    names: ["Harald", "Ingrid", "Sigurd"],
    cloth: "#4b2063",
    hair: ["#d9b45a", "#7a3b1d", "#ececec"],
    skin: ["#f1c7a3", "#e0a47a", "#a8704a"],
    style: [2, 1, 0],
  },
  Assassin: {
    names: ["Ulf", "Freya", "Vidar"],
    cloth: "#211c26",
    hair: ["#2a2a2a", "#a33a22", "#5a4632"],
    skin: ["#d9a27c", "#f3d1b5", "#8a5a3b"],
    style: [0, 1, 2],
  },
  Captain: {
    names: ["Bjorn", "Astrid", "Leif"],
    cloth: "#173a66",
    hair: ["#8d5a2b", "#e8d08a", "#1c1c1c"],
    skin: ["#efc19c", "#f5d6bd", "#9b6643"],
    style: [2, 1, 0],
  },
  Ambassador: {
    names: ["Eirik", "Solveig", "Torvald"],
    cloth: "#1d5b37",
    hair: ["#c9c9c9", "#4a2b16", "#d7a85a"],
    skin: ["#c98b5e", "#f1c7a3", "#e6b48e"],
    style: [0, 1, 2],
  },
  Contessa: {
    names: ["Sigrid", "Liv", "Ragna"],
    cloth: "#7d1a2a",
    hair: ["#1d1414", "#e5c27a", "#8b2f1c"],
    skin: ["#f3d1b5", "#b67650", "#e9b996"],
    style: [1, 1, 1],
  },
};
const ACC = {
  Duke: '<path d="M21 18l2-9 5 5 4-7 4 7 5-5 2 9z" fill="#f2c94c" stroke="#9a6b12" stroke-width=".8"/><circle cx="32" cy="12" r="1.6" fill="#d23"/>',
  Assassin:
    '<path d="M15 36c0-17 7-25 17-25s17 8 17 25l-5 6c0-13-5-22-12-22s-12 9-12 22z" fill="#17141b"/><path d="M22 34h20v6c-3 3-7 4-10 4s-7-1-10-4z" fill="#8b1e2b"/>',
  Captain:
    '<path d="M12 21c7-6 13-8 20-8s13 2 20 8c-7 2-13 2-20 2s-13 0-20-2z" fill="#0f2742"/><path d="M19 20c3-7 8-10 13-10s10 3 13 10z" fill="#0f2742"/><path d="M12 21c7 2 13 2 20 2s13 0 20-2" fill="none" stroke="#e0ad4c" stroke-width="1.2"/>',
  Ambassador:
    '<rect x="21" y="18.5" width="22" height="2.6" rx="1.2" fill="#e0ad4c"/><path d="M24 46l8 6 8-6" fill="none" stroke="#e0ad4c" stroke-width="1.6"/><circle cx="32" cy="53" r="3.4" fill="#e0ad4c"/>',
  Contessa:
    '<path d="M20 28c4-3 8-3 12 0 4-3 8-3 12 0-1 4-4 6-6 6-3 0-5-2-6-3-1 1-3 3-6 3-2 0-5-2-6-6z" fill="#111"/><circle cx="26" cy="30" r="1" fill="#fff"/><circle cx="38" cy="30" r="1" fill="#fff"/><circle cx="44" cy="19" r="3.2" fill="#e23b52"/><circle cx="44" cy="19" r="1.3" fill="#9e1630"/>',
};
function portrait(r, v) {
  const F = FACES[r];
  v = (v | 0) % 3;
  const skin = F.skin[v],
    hair = F.hair[v],
    st = F.style[v];
  let s = `<rect width="64" height="64" fill="${ROLES[r].c}"/><circle cx="32" cy="26" r="24" fill="#fff1"/>`;
  if (st === 1) s += `<path d="M18 30c0-12 7-18 14-18s14 6 14 18v16h-28z" fill="${hair}"/>`;
  s += `<path d="M6 64c1-14 12-20 26-20s25 6 26 20z" fill="${F.cloth}"/><rect x="28" y="38" width="8" height="8" fill="${skin}"/>`;
  s += `<ellipse cx="32" cy="30" rx="11" ry="12.5" fill="${skin}"/>`;
  s += `<path d="M21 27c0-9 5-13 11-13s11 4 11 13c-3-4-7-6-11-6s-8 2-11 6z" fill="${hair}"/>`;
  if (st === 2)
    s += `<path d="M21.5 31c1 10 5 14 10.5 14s9.5-4 10.5-14c-3 4-6 6-10.5 6s-7.5-2-10.5-6z" fill="${hair}"/>`;
  if (r !== "Contessa")
    s += `<circle cx="27.5" cy="30" r="1.4" fill="#222"/><circle cx="36.5" cy="30" r="1.4" fill="#222"/>`;
  if (st !== 2 && r !== "Assassin")
    s += `<path d="M29 37q3 2 6 0" fill="none" stroke="#7a3b2b" stroke-width="1.3" stroke-linecap="round"/>`;
  return s + ACC[r];
}
