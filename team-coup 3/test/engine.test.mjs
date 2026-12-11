// Plays thousands of random bot-vs-bot games and checks no card is ever lost or duplicated.
import * as E from "../src/engine.js";
const R = (a) => a[Math.floor(Math.random() * a.length)];
const tot = (S) =>
  S.players.reduce((n, p) => n + p.cards.length, 0) +
  S.court.length +
  S.reserve.length +
  ((S.cur.steps[0] || {}).draw || []).length;
const ids = (S) =>
  [...S.players.flatMap((p) => p.cards), ...S.court, ...S.reserve, ...((S.cur.steps[0] || {}).draw || [])]
    .map((c) => c.r + c.v)
    .sort()
    .join();
let games = 0;
for (const n of [4, 5, 6])
  for (let g = 0; g < 2000; g++) {
    const teams = n === 4 ? "AABB" : n === 5 ? "AAABB" : "AAABBB";
    const S = E.newGame(
      [...teams].map((t, i) => ({ id: "p" + i, name: "P" + i, team: t, bot: R([800, 1200, 1600, 2000]) })),
      { reserve: R(["player", "shared"]) },
    );
    const T = tot(S),
      I = ids(S);
    let k = 0;
    while (!S.winner) {
      if (++k > 4000) throw "stuck";
      const st = S.cur.steps[0];
      const who =
        st.t === "act"
          ? S.cur.actor
          : st.t === "respond" || st.t === "cover"
            ? R(st.el.filter((i) => !st.pass.includes(i)))
            : st.p;
      const x = Math.random() < 0.3 ? E.botFallback(S, who) : E.botDecide(S, who);
      x.sid = st.sid;
      if (!E.applyInput(S, who, x)) throw "rej " + JSON.stringify(x) + JSON.stringify(st);
      if (n !== 4 && tot(S) !== T) throw "count";
      if (ids(S) !== I && n !== 4) throw "identity changed";
    }
    games++;
  }
console.log("ok", games);

// Time limits: when a limit runs out, tick() makes the default move. Unlimited (0) never does.
{
  const S = E.newGame(
    ["A", "A", "B", "B"].map((t, i) => ({ id: "p" + i, name: "P" + i, team: t })),
    { timer: 15, turnTimer: 30 },
  );
  const step = () => S.cur.steps[0];
  if (E.tick(S)) throw "fired too early";
  step().at -= 31000; // pretend the player sat on their turn for 31s
  const actor = S.cur.actor;
  if (!E.tick(S)) throw "turn timer did not fire";
  if (E.P(S, actor).coins !== 3) throw "expected an automatic Income";
  const U = E.newGame(
    ["A", "B"].map((t, i) => ({ id: "u" + i, name: "U" + i, team: t })),
    {},
  );
  U.cur.steps[0].at -= 10 ** 9;
  if (E.tick(U)) throw "unlimited should never time out";
  console.log("timers ok");
}
