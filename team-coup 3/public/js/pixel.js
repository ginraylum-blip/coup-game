// Pixel-art scenes that play for big moments. Turn them off with the header button.
// Visit /?pixdemo to watch every scene in a loop while you work on them.
/* ---------- pixel-art scenes: outlined, shaded sprites on a lavender night garden ---------- */
const PW = 160,
  PH = 90,
  FY = 71,
  SW = 24,
  SH = 36,
  OUT = [27, 16, 34];
let pixOn = store.get("tc_pix") !== "off";
const hex = (h) => {
  const n = parseInt(h.slice(1, 7), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const sh = (h, f) => {
  const [r, g, b] = hex(h),
    k = (x) =>
      Math.max(0, Math.min(255, Math.round(f > 1 ? x + (255 - x) * (f - 1) : x * f)))
        .toString(16)
        .padStart(2, "0");
  return "#" + k(r) + k(g) + k(b);
};
const GOLD = "#f2c14e",
  SKIN0 = "#efc19c";
function post(cv, mode) {
  const c = cv.getContext("2d"),
    W = cv.width,
    H = cv.height,
    im = c.getImageData(0, 0, W, H),
    d = im.data,
    src = new Uint8ClampedArray(d);
  const A = (x, y) => x >= 0 && y >= 0 && x < W && y < H && src[(y * W + x) * 4 + 3] > 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (A(x, y)) {
        let f = 1;
        if (!A(x + 1, y)) f = 0.7;
        else if (!A(x - 1, y) || !A(x, y - 1)) f = 1.22;
        else if (!A(x, y + 1)) f = 0.8;
        if (f !== 1)
          for (let k = 0; k < 3; k++) d[i + k] = f > 1 ? d[i + k] + (255 - d[i + k]) * (f - 1) : d[i + k] * f;
        if (mode === "gray") {
          const l = (d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15) * 0.75;
          d[i] = l;
          d[i + 1] = l;
          d[i + 2] = l * 1.08;
        }
        if (mode === "white") {
          d[i] = d[i + 1] = d[i + 2] = 255;
        }
        if (mode === "ghost") {
          d[i] = 210;
          d[i + 1] = 220;
          d[i + 2] = 255;
          d[i + 3] = 150;
        }
      } else if (A(x - 1, y) || A(x + 1, y) || A(x, y - 1) || A(x, y + 1)) {
        d[i] = OUT[0];
        d[i + 1] = OUT[1];
        d[i + 2] = OUT[2];
        d[i + 3] = mode === "ghost" ? 110 : 255;
      }
    }
  c.putImageData(im, 0, 0);
  return cv;
}
function item(R, kind, hx, hy, pose) {
  if (kind === "scepter") {
    R(hx, hy - 9, 1, 12, GOLD);
    R(hx - 1, hy - 12, 3, 3, "#a85bd6");
    R(hx, hy - 12, 1, 1, "#f0d0ff");
  }
  if (kind === "dagger") {
    if (pose === "out") {
      R(hx + 2, hy, 6, 1, "#dfe5f0");
      R(hx + 1, hy - 1, 1, 3, "#6b4423");
    } else {
      R(hx, hy - 6, 1, 6, "#dfe5f0");
      R(hx - 1, hy, 3, 1, "#6b4423");
    }
  }
  if (kind === "sword") {
    if (pose === "out") {
      R(hx + 2, hy, 9, 1, "#dfe5f0");
      R(hx + 1, hy - 1, 1, 3, GOLD);
    } else {
      R(hx, hy - 10, 1, 10, "#dfe5f0");
      R(hx - 1, hy, 3, 1, GOLD);
    }
  }
  if (kind === "scroll") {
    R(hx - 1, hy - 3, 5, 6, "#f3e6c4");
    R(hx - 1, hy - 4, 5, 1, "#c8a35a");
    R(hx - 1, hy + 3, 5, 1, "#c8a35a");
    R(hx, hy - 1, 3, 1, "#b9a27a");
  }
  if (kind === "fan") {
    R(hx - 2, hy - 5, 7, 4, "#ff9fc1");
    R(hx - 1, hy - 6, 5, 1, "#ff9fc1");
    R(hx, hy - 5, 1, 4, "#d9648f");
    R(hx + 2, hy - 5, 1, 4, "#d9648f");
    R(hx + 1, hy - 1, 1, 2, "#6b4423");
  }
}
const SPR = {};
function sprite(role, v, pose, mod) {
  const key = [role, v, pose, mod].join("|");
  if (SPR[key]) return SPR[key];
  const cv = document.createElement("canvas");
  cv.width = SW;
  cv.height = SH;
  const c = cv.getContext("2d");
  const R = (x, y, w, h, k) => {
    c.fillStyle = k;
    c.fillRect(x, y, w, h);
  };
  v = (v || 0) % 3;
  const plain = mod === "plain",
    F = !plain && FACES[role];
  const skin = F ? F.skin[v] : SKIN0,
    hair = F ? F.hair[v] : plain ? "#6b4a2a" : "#3a2a1c",
    style = F ? F.style[v] : 0;
  let cloth = "#8a6b4a",
    pants = "#4a3a2c",
    boot = "#2a1d16",
    held = null,
    longRobe = false;
  if (mod && mod.startsWith("team")) cloth = mod.endsWith("A") ? "#d9922e" : "#3f86b8";
  if (!plain && role === "Duke") {
    cloth = ["#6b2f8f", "#5a2a7a", "#7a3a9a"][v];
    held = "scepter";
    longRobe = true;
    R(4, 17, 16, 17, ["#a3203a", "#8e1b3a", "#b8343a"][v]);
  }
  if (!plain && role === "Assassin") {
    cloth = ["#2a2433", "#3b1f2b", "#1f2d38"][v];
    pants = "#18141d";
    boot = "#0f0c12";
    held = "dagger";
    R(5, 16, 14, 15, sh(cloth, 0.7));
  }
  if (!plain && role === "Captain") {
    cloth = ["#1f3f73", "#23395e", "#1a4a6a"][v];
    pants = "#ece6da";
    boot = "#17121a";
    held = "sword";
  }
  if (!plain && role === "Ambassador") {
    cloth = ["#2b7a4b", "#356e3a", "#1f6a5a"][v];
    held = "scroll";
    longRobe = true;
  }
  if (!plain && role === "Contessa") {
    cloth = ["#b3263a", "#c2416b", "#8e1b3a"][v];
    held = "fan";
  }
  // legs or robe
  if (role === "Contessa" && !plain) {
    for (let i = 0; i < 13; i++) {
      const w = 10 + i;
      R(12 - (w >> 1), 23 + i, w, 1, i % 4 === 3 ? sh(cloth, 0.75) : cloth);
    }
    R(6, 34, 12, 1, "#ffd6e2");
  } else if (longRobe) {
    R(6, 17, 12, 17, cloth);
    R(6, 32, 12, 2, role === "Duke" ? GOLD : sh(cloth, 0.7));
    if (role === "Duke") R(11, 19, 2, 13, GOLD);
    R(8, 34, 3, 2, boot);
    R(13, 34, 3, 2, boot);
  } else {
    R(8, 27, 3, 7, pants);
    R(13, 27, 3, 7, pants);
    R(8, 32, 3, 4, boot);
    R(13, 32, 3, 4, boot);
    if (role === "Captain" && !plain) {
      R(8, 31, 3, 1, "#5a4632");
      R(13, 31, 3, 1, "#5a4632");
    }
  }
  // torso
  if (!longRobe || plain) {
    if (role === "Contessa" && !plain) R(8, 17, 8, 7, cloth);
    else R(7, 17, 10, 11, cloth);
  }
  if (plain) {
    R(9, 20, 2, 2, "#6b4f33");
    R(13, 24, 2, 2, "#6b4f33");
    R(7, 25, 10, 1, "#4a3424");
  } else if (role === "Duke") {
    R(6, 16, 12, 3, "#f4f0ea");
    [7, 10, 13, 16].forEach((x) => R(x, 17, 1, 1, "#222"));
  } else if (role === "Assassin") {
    for (let i = 0; i < 8; i++) R(7 + i, 18 + i, 2, 1, "#a32035");
    R(7, 25, 10, 1, "#110d14");
    R(14, 25, 2, 2, "#cfd6e0");
  } else if (role === "Captain") {
    R(6, 26, 12, 4, cloth);
    R(10, 17, 4, 6, "#f4f0ea");
    R(11, 17, 2, 5, "#d8d2c4");
    [19, 22, 25].forEach((y) => {
      R(9, y, 1, 1, GOLD);
      R(14, y, 1, 1, GOLD);
    });
    R(5, 17, 3, 2, GOLD);
    R(16, 17, 3, 2, GOLD);
  } else if (role === "Ambassador") {
    R(9, 17, 6, 1, GOLD);
    R(11, 18, 2, 1, GOLD);
    R(11, 19, 2, 2, "#e9c46a");
    for (let i = 0; i < 9; i++) R(15 - i, 18 + i, 1, 1, "#7a4a24");
    R(4, 24, 3, 4, "#7a4a24");
  } else if (role === "Contessa") {
    R(9, 17, 6, 1, "#fff");
    R(10, 18, 1, 1, "#fff");
    R(13, 18, 1, 1, "#fff");
  } else if (mod && mod.startsWith("team")) {
    R(7, 25, 10, 1, "#4a3424");
    R(11, 25, 2, 1, GOLD);
  }
  // arms
  const arm =
    pose === "up" ? [17, 10, 2, 8, 17, 8] : pose === "out" ? [17, 19, 6, 2, 22, 19] : [17, 18, 2, 8, 17, 26];
  R(5, 18, 2, 8, sh(cloth, 0.78));
  R(5, 26, 2, 2, skin);
  R(arm[0], arm[1], arm[2], arm[3], cloth);
  R(arm[4], arm[5], 2, 2, skin);
  if (held && !mod) item(R, held, arm[4], arm[5], pose);
  // head
  if (style === 1 && !plain && role !== "Assassin") R(7, 8, 10, 11, hair);
  R(8, 8, 8, 9, skin);
  if (role === "Assassin" && !plain) {
    R(7, 5, 10, 7, cloth);
    R(7, 7, 2, 11, cloth);
    R(15, 7, 2, 11, cloth);
    R(9, 10, 6, 5, "#2e2638");
    R(10, 12, 1, 1, ["#ff4d5e", "#ffb347", "#7cf0ff"][v]);
    R(13, 12, 1, 1, ["#ff4d5e", "#ffb347", "#7cf0ff"][v]);
    R(9, 14, 6, 3, "#8b1e2b");
  } else {
    R(8, 6, 8, 3, hair);
    if (style === 0 || plain) {
      R(7, 7, 1, 4, hair);
      R(16, 7, 1, 4, hair);
    }
    if (plain) {
      R(9, 5, 2, 1, hair);
      R(13, 5, 1, 1, hair);
    }
    R(10, 12, 1, 2, "#20131f");
    R(13, 12, 1, 2, "#20131f");
    R(11, 15, 2, 1, sh(skin, 0.72));
    if (style === 2 && !plain) {
      R(8, 14, 8, 4, hair);
      R(11, 15, 2, 1, sh(hair, 0.55));
    }
  }
  if (!plain) {
    if (role === "Duke") {
      R(8, 3, 8, 4, GOLD);
      R(8, 1, 2, 2, GOLD);
      R(11, 0, 2, 3, GOLD);
      R(14, 1, 2, 2, GOLD);
      R(11, 4, 2, 2, "#d6233a");
    }
    if (role === "Captain") {
      R(5, 5, 14, 3, "#16141c");
      R(7, 2, 10, 4, "#16141c");
      R(5, 7, 14, 1, GOLD);
      R(16, 0, 2, 5, ["#f4f0ea", "#ff7a5c", "#7cc6f0"][v]);
    }
    if (role === "Ambassador") {
      R(8, 7, 8, 1, GOLD);
      if (v === 0) {
        R(9, 12, 3, 1, GOLD);
        R(13, 12, 3, 1, GOLD);
      }
    }
    if (role === "Contessa") {
      R(9, 2, 6, 5, hair);
      R(15, 4, 2, 2, "#e23b52");
      R(8, 11, 8, 3, "#141016");
      R(10, 12, 1, 1, "#fff");
      R(13, 12, 1, 1, "#fff");
    }
  }
  post(cv);
  if (mod === "gray" || mod === "white" || mod === "ghost") {
    /* handled by tinted copies */
  }
  return (SPR[key] = cv);
}
function tinted(base, mode) {
  const k = "t" + mode;
  if (base[k]) return base[k];
  const cv = document.createElement("canvas");
  cv.width = SW;
  cv.height = SH;
  cv.getContext("2d").drawImage(base, 0, 0);
  const c = cv.getContext("2d"),
    im = c.getImageData(0, 0, SW, SH),
    d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    if (mode === "white") {
      d[i] = d[i + 1] = d[i + 2] = 255;
    } else if (mode === "gray") {
      const l = (d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15) * 0.8;
      d[i] = l;
      d[i + 1] = l;
      d[i + 2] = l * 1.1;
    } else {
      d[i] = 215;
      d[i + 1] = 222;
      d[i + 2] = 255;
      d[i + 3] = Math.min(d[i + 3], 140);
    }
  }
  c.putImageData(im, 0, 0);
  return (base[k] = cv);
}
// draw a character: x = centre, y = feet
function dude(c, x, y, role, v, o = {}) {
  let cv = sprite(
    o.cloth ? null : role,
    v,
    o.arm || "idle",
    o.cloth ? "team" + o.cloth : o.plain ? "plain" : "",
  );
  if (o.tint) cv = tinted(cv, o.tint);
  c.save();
  c.globalAlpha = o.alpha == null ? 1 : o.alpha;
  c.translate(Math.round(x), Math.round(y));
  if (o.rot) c.rotate(o.rot);
  if (o.flip) c.scale(-1, 1);
  if (!o.rot) {
    c.fillStyle = "#00000040";
    c.fillRect(-8, 0, 16, 2);
  }
  c.drawImage(cv, -12, -SH + 1);
  c.restore();
}
const BG = (() => {
  const cv = document.createElement("canvas");
  cv.width = PW;
  cv.height = PH;
  const c = cv.getContext("2d");
  const R = (x, y, w, h, k) => {
    c.fillStyle = k;
    c.fillRect(x, y, w, h);
  };
  ["#2c1f4a", "#33245a", "#3b2a66", "#443072", "#4d377d"].forEach((k, i) => R(0, i * 12, PW, 12, k));
  R(126, 8, 10, 10, "#e9dcff");
  R(124, 10, 14, 6, "#e9dcff");
  R(128, 6, 6, 14, "#e9dcff");
  R(129, 10, 3, 3, "#cdb8f2");
  R(133, 13, 2, 2, "#cdb8f2");
  for (let x = 0; x < PW; x++) {
    const h = 50 + Math.round(Math.sin(x / 13) * 4 + Math.sin(x / 5.3) * 1.5);
    R(x, h, 1, PH - h, "#5a3f86");
  }
  for (let x = 0; x < PW; x++) {
    const h = 58 + Math.round(Math.sin(x / 9 + 2) * 3);
    R(x, h, 1, PH - h, "#6a4a96");
  }
  R(141, 22, 7, 49, "#3a2850");
  R(143, 22, 2, 49, "#4a3463");
  R(134, 40, 8, 3, "#3a2850");
  [
    [146, 14, 14],
    [132, 18, 11],
    [152, 26, 10],
    [138, 8, 9],
  ].forEach(([x, y, r]) => {
    for (let dy = -r; dy <= r; dy++) {
      const w = Math.round(Math.sqrt(r * r - dy * dy));
      R(x - w, y + dy, w * 2, 1, dy < -r / 2 ? "#a77bd0" : "#8a5cb8");
    }
  });
  R(0, FY, PW, PH - FY, "#a35f9a");
  R(0, FY, PW, 3, "#e7a3d8");
  R(0, FY + 3, PW, 1, "#c47ab8");
  for (let x = 2; x < PW; x += 7) {
    R(x, FY - 2, 1, 2, "#e7a3d8");
    R(x + 3, FY - 1, 1, 1, "#e7a3d8");
  }
  for (let x = 5; x < PW; x += 11) R(x, FY + 6 + (x % 3) * 4, 2, 1, "#8a4c84");
  [
    [18, FY - 3, "#ffd36b"],
    [64, FY - 3, "#ff8fb8"],
    [104, FY - 3, "#ffd36b"],
    [150, FY - 3, "#9fe0ff"],
  ].forEach(([x, y, k]) => {
    R(x, y - 2, 1, 3, "#5c9a5a");
    R(x - 1, y - 3, 3, 1, k);
    R(x, y - 4, 1, 1, k);
  });
  return cv;
})();
const STARS = [
  [12, 8],
  [30, 20],
  [50, 6],
  [72, 16],
  [92, 9],
  [110, 24],
  [20, 34],
  [84, 30],
  [150, 40],
  [58, 40],
];
function sky(c, t) {
  for (const [i, [x, y]] of STARS.entries()) {
    const on = Math.sin(t / 240 + i * 1.7);
    if (on < -0.2) continue;
    c.fillStyle = "#fff6d6";
    c.fillRect(x, y, 1, 1);
    if (on > 0.6) {
      c.fillStyle = "#fff6d699";
      c.fillRect(x - 1, y, 1, 1);
      c.fillRect(x + 1, y, 1, 1);
      c.fillRect(x, y - 1, 1, 1);
      c.fillRect(x, y + 1, 1, 1);
    }
  }
}
const coinPx = (c, x, y) => {
  x = Math.round(x);
  y = Math.round(y);
  c.fillStyle = "#1b1022";
  c.fillRect(x - 3, y - 2, 6, 5);
  c.fillRect(x - 2, y - 3, 4, 7);
  c.fillStyle = "#d99a2b";
  c.fillRect(x - 2, y - 2, 4, 5);
  c.fillStyle = "#f6cf5a";
  c.fillRect(x - 2, y - 2, 3, 3);
  c.fillStyle = "#fff3c4";
  c.fillRect(x - 1, y - 1, 1, 1);
};
const txt = (c, s, x, y, k, size = 8) => {
  c.font = `bold ${size}px monospace`;
  c.textAlign = "center";
  c.fillStyle = "#1b1022";
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [1, 1],
  ])
    c.fillText(s, x + dx, y + dy);
  c.fillStyle = k;
  c.fillText(s, x, y);
};
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
const seg = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a)));
const teamOf = (id) => {
  const q = P(game, id);
  return q ? q.team : "A";
};
const bob = (t, k = 0) => Math.round(Math.sin(t / 180 + k) * 0.6);
function scene(draw, dur, caption, color) {
  return new Promise((res) => {
    const w = document.createElement("div");
    w.className = "pix";
    w.innerHTML = `<canvas width="${PW}" height="${PH}"></canvas><b></b>`;
    const b = w.querySelector("b");
    b.textContent = caption || "";
    b.style.color = color || "var(--brass)";
    fxLayer.appendChild(w);
    const c = w.querySelector("canvas").getContext("2d");
    c.imageSmoothingEnabled = false;
    const t0 = performance.now();
    const fr = (t) => {
      const e = t - t0,
        p = Math.min(1, e / dur);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.drawImage(BG, 0, 0);
      sky(c, e);
      draw(c, p, e);
      if (p < 1) requestAnimationFrame(fr);
      else {
        w.classList.add("out");
        setTimeout(() => {
          w.remove();
          res();
        }, 220);
      }
    };
    requestAnimationFrame(fr);
  });
}
const L = 46,
  Rx = 116;
const SC = {
  tax: (a) =>
    scene(
      (c, p, t) => {
        dude(c, 80, FY + bob(t), "Duke", a.v, { arm: p > 0.2 ? "up" : "idle" });
        for (let i = 0; i < 9; i++) {
          const q = seg(p, 0.12 + i * 0.06, 0.42 + i * 0.06);
          if (q > 0 && q < 1) coinPx(c, 66 + ((i * 11) % 30), lerp(-4, FY - 8, q));
        }
        const n = Math.round(seg(p, 0.3, 0.85) * 7);
        for (let i = 0; i < n; i++) coinPx(c, 100 + (i % 3) * 5, FY - 2 - Math.floor(i / 3) * 4);
        if (p > 0.55) txt(c, "+3", 80, 24 - 6 * seg(p, 0.55, 0.8), "#ffd36b", 11);
      },
      1600,
      `${nameOf(a.p)} collects tax as the Duke`,
    ),
  foreign_aid: (a) =>
    scene(
      (c, p, t) => {
        dude(c, 80, FY + bob(t), null, 0, { cloth: teamOf(a.p), arm: p > 0.45 ? "up" : "idle" });
        const y = lerp(-14, FY - 44, seg(p, 0, 0.45));
        c.fillStyle = "#1b1022";
        c.fillRect(73, y - 1, 14, 13);
        c.fillStyle = "#8a5a2b";
        c.fillRect(74, y, 12, 11);
        c.fillStyle = "#a8743a";
        c.fillRect(76, y - 3, 8, 3);
        txt(c, "$", 80, y + 9, "#ffd36b");
        if (p > 0.6) txt(c, "+2", 80, 22, "#ffd36b", 11);
      },
      1400,
      `${nameOf(a.p)} takes foreign aid`,
    ),
  steal: (a) =>
    scene(
      (c, p, t) => {
        const x = p < 0.5 ? lerp(30, 94, seg(p, 0, 0.35)) : lerp(94, 34, seg(p, 0.6, 0.95));
        dude(c, x, FY + bob(t), "Captain", a.v, { arm: p > 0.3 && p < 0.6 ? "out" : "idle", flip: p > 0.6 });
        dude(c, 128, FY + bob(t, 2), null, 0, { cloth: teamOf(a.to), flip: true });
        for (let i = 0; i < 2; i++) {
          const q = seg(p, 0.42 + i * 0.06, 0.95);
          if (q > 0) coinPx(c, lerp(122, x, q), FY - 16 - Math.sin(q * Math.PI) * 16);
        }
        if (p > 0.45 && p < 0.7) txt(c, "YOINK", 110, 26, "#9fd0ff", 9);
      },
      1600,
      `${nameOf(a.p)} steals from ${nameOf(a.to)}`,
    ),
  assassinate: (a) =>
    scene(
      (c, p, t) => {
        const x = lerp(22, 104, seg(p, 0, 0.33));
        if (p < 0.33)
          for (let k = 1; k < 4; k++) dude(c, x - k * 7, FY, "Assassin", a.v, { alpha: 0.25 / k });
        dude(c, x, FY, "Assassin", a.v, { arm: p > 0.28 && p < 0.6 ? "out" : "idle" });
        const hit = p > 0.35 && p < 0.55;
        dude(c, 128, FY, null, 0, {
          cloth: teamOf(a.to),
          flip: true,
          tint: hit && Math.floor(t / 60) % 2 ? "white" : null,
        });
        if (hit) {
          c.fillStyle = "#fff";
          for (let i = 0; i < 20; i++) c.fillRect(116 + i, FY - 30 + i, 2, 1);
          c.fillStyle = "#ff4d5e";
          for (let i = 0; i < 16; i++) c.fillRect(138 - i, FY - 28 + i, 2, 1);
        }
        if (p > 0.6) txt(c, "!!", 128, FY - 40, "#ff6363", 11);
      },
      1600,
      `${nameOf(a.p)} sends the Assassin`,
    ),
  coup: (a) =>
    scene(
      (c, p, t) => {
        dude(c, 80, FY, null, 0, { cloth: teamOf(a.to), tint: p > 0.4 && p < 0.6 ? "white" : null });
        if (p > 0.35 && p < 0.6) {
          c.fillStyle = "#ffffff55";
          c.fillRect(0, 0, PW, PH);
          c.fillStyle = "#1b1022";
          let x = 80;
          for (let y = 0; y < FY - 34; y += 4) {
            x += (y / 4) % 2 ? 4 : -4;
            c.fillRect(x - 2, y, 5, 4);
          }
          c.fillStyle = "#ffe56b";
          x = 80;
          for (let y = 0; y < FY - 34; y += 4) {
            x += (y / 4) % 2 ? 4 : -4;
            c.fillRect(x - 1, y, 3, 4);
          }
        }
        if (p > 0.6) txt(c, "COUP!", 80, 24, "#ff6363", 13);
      },
      1500,
      `${nameOf(a.p)} stages a coup on ${nameOf(a.to)}`,
    ),
  exchange: (a) =>
    scene(
      (c, p, t) => {
        dude(c, 80, FY + bob(t), "Ambassador", a.v, { arm: "out" });
        const card = (x, y) => {
          c.fillStyle = "#1b1022";
          c.fillRect(x - 5, y - 7, 10, 14);
          c.fillStyle = GOLD;
          c.fillRect(x - 4, y - 6, 8, 12);
          c.fillStyle = "#4a2457";
          c.fillRect(x - 3, y - 5, 6, 10);
        };
        for (let i = 0; i < 2; i++)
          card(
            lerp(8, 92 + i * 7, seg(p, 0.05 + i * 0.1, 0.45 + i * 0.1)),
            FY - 22 - Math.sin(seg(p, 0.05, 0.5) * Math.PI) * 18,
          );
        for (let i = 0; i < 2; i++) {
          const q = seg(p, 0.55 + i * 0.1, 0.95);
          if (q > 0) card(lerp(92 + i * 7, 152, q), FY - 22 - Math.sin(q * Math.PI) * 18);
        }
      },
      1600,
      `${nameOf(a.p)} trades cards with the court`,
    ),
  block: (a) => {
    const r = a.r;
    if (r === "Contessa")
      return scene(
        (c, p, t) => {
          const x = p < 0.45 ? lerp(20, 98, seg(p, 0, 0.4)) : lerp(98, 56, seg(p, 0.5, 0.8));
          dude(c, x, FY, "Assassin", null, {
            arm: p < 0.5 ? "out" : "idle",
            rot: p > 0.5 && p < 0.8 ? -0.15 : 0,
          });
          dude(c, 122, FY + bob(t), "Contessa", a.v, { flip: true, arm: p > 0.25 ? "up" : "idle" });
          if (p > 0.4 && p < 0.62) {
            const q = seg(p, 0.4, 0.62);
            for (let i = 0; i < 12; i++) {
              c.fillStyle = i % 2 ? "#ffe56b" : "#fff";
              c.fillRect(110 + Math.cos(i * 0.52) * 14 * q, FY - 18 + Math.sin(i * 0.52) * 14 * q, 2, 2);
            }
          }
          if (p > 0.45) {
            const q = seg(p, 0.45, 1);
            c.save();
            c.translate(108 - q * 34, FY - 20 - Math.sin(q * Math.PI) * 34);
            c.rotate(q * 14);
            c.fillStyle = "#1b1022";
            c.fillRect(-2, -7, 4, 12);
            c.fillStyle = "#dfe5f0";
            c.fillRect(-1, -6, 2, 8);
            c.fillStyle = "#6b4423";
            c.fillRect(-2, 2, 4, 2);
            c.restore();
          }
          if (p > 0.6) txt(c, "NOT TODAY", 80, 22, "#ffb3c6", 9);
        },
        1800,
        `${nameOf(a.p)} blocks with the Contessa`,
        "#ffb3c6",
      );
    if (r === "Duke")
      return scene(
        (c, p, t) => {
          dude(c, L, FY + bob(t), null, 0, { cloth: teamOf(a.to), arm: "up" });
          dude(c, Rx, FY + bob(t, 1), "Duke", a.v, { flip: true, arm: p > 0.2 ? "out" : "idle" });
          const y = p < 0.4 ? lerp(-14, FY - 50, seg(p, 0, 0.4)) : lerp(FY - 50, -16, seg(p, 0.5, 0.9)),
            bx = p < 0.4 ? L : lerp(L, Rx, seg(p, 0.4, 0.9));
          c.fillStyle = "#1b1022";
          c.fillRect(bx - 7, y - 1, 14, 13);
          c.fillStyle = "#8a5a2b";
          c.fillRect(bx - 6, y, 12, 11);
          txt(c, "$", bx, y + 9, "#ffd36b");
          if (p > 0.45) txt(c, "DENIED", 80, 22, "#d6b0ff", 10);
        },
        1600,
        `${nameOf(a.p)} blocks with the Duke`,
        "#d6b0ff",
      );
    if (r === "Captain")
      return scene(
        (c, p, t) => {
          const x = lerp(28, 88, seg(p, 0, 0.35));
          dude(c, x, FY, "Captain", 0, { arm: "out" });
          dude(c, 124, FY + bob(t), "Captain", a.v, { flip: true, arm: "out" });
          if (p > 0.35 && p < 0.6) {
            const q = seg(p, 0.35, 0.6);
            for (let i = 0; i < 10; i++) {
              c.fillStyle = i % 2 ? "#ffe56b" : "#fff";
              c.fillRect(106 + Math.cos(i * 0.63) * 10 * q, FY - 17 + Math.sin(i * 0.63) * 10 * q, 2, 2);
            }
          }
          if (p > 0.4) txt(c, "CLANG!", 80, 22, "#9fd0ff", 10);
        },
        1500,
        `${nameOf(a.p)} blocks with the Captain`,
        "#9fd0ff",
      );
    return scene(
      (c, p, t) => {
        const x = lerp(28, 82, seg(p, 0, 0.35));
        dude(c, x, FY, "Captain", 0, { arm: "out" });
        dude(c, 124, FY + bob(t), "Ambassador", a.v, { flip: true, arm: "out" });
        const h = Math.round(30 * seg(p, 0.3, 0.6));
        c.fillStyle = "#1b1022";
        c.fillRect(97, FY - 47, 22, h + 4);
        c.fillStyle = "#f3e6c4";
        c.fillRect(98, FY - 46, 20, h + 2);
        c.fillStyle = "#c8a35a";
        c.fillRect(97, FY - 47, 22, 2);
        if (h > 3) {
          c.fillRect(97, FY - 45 + h, 22, 2);
          txt(c, "NO", 108, FY - 30, "#b3263a", 10);
        }
      },
      1600,
      `${nameOf(a.p)} blocks with the Ambassador`,
      "#9fe0b5",
    );
  },
  challenge: (a) =>
    scene(
      (c, p, t) => {
        dude(c, L, FY + bob(t), null, 0, { cloth: teamOf(a.p), arm: "out" });
        dude(c, Rx, FY, null, 0, { cloth: teamOf(a.to), flip: true });
        const s = p < 0.5 ? Math.round(Math.sin(t / 25)) : 0;
        c.fillStyle = "#1b1022";
        c.fillRect(L - 9, FY - 55, 18, 13);
        c.fillStyle = "#fff";
        c.fillRect(L - 8, FY - 54, 16, 11);
        c.fillRect(L - 2, FY - 43, 3, 3);
        txt(c, "?!", L + s, FY - 45, "#e23b52", 10);
        if (p > 0.45) txt(c, "...", Rx, FY - 44, "#fff", 10);
      },
      1400,
      `${nameOf(a.p)} calls out ${nameOf(a.to)}`,
      "#ff6363",
    ),
  caught: (a) =>
    scene(
      (c, p, t) => {
        const off = p > 0.3;
        dude(c, 80, FY, a.r, null, { plain: off });
        if (off && a.r) {
          const q = seg(p, 0.3, 0.85);
          c.save();
          c.translate(lerp(0, -40, q), -Math.sin(q * Math.PI) * 22);
          c.globalAlpha = 1 - q * 0.7;
          dude(c, 80, FY, a.r, null, { rot: -q * 1.2 });
          c.restore();
          dude(c, 80, FY, a.r, null, { plain: true });
        }
        if (p > 0.45) {
          const d = Math.floor(t / 90) % 3;
          c.fillStyle = "#1b1022";
          c.fillRect(89, FY - 30 + d * 2, 4, 5);
          c.fillRect(66, FY - 28 + ((d + 1) % 3) * 2, 4, 5);
          c.fillStyle = "#9fe0ff";
          c.fillRect(90, FY - 29 + d * 2, 2, 3);
          c.fillRect(67, FY - 27 + ((d + 1) % 3) * 2, 2, 3);
        }
        if (p > 0.4) txt(c, "BLUFF!", 80, 22, "#ff6363", 13);
      },
      1700,
      `${nameOf(a.p)} had no ${a.r || "card"}`,
      "#ff6363",
    ),
  show: (a) =>
    scene(
      (c, p, t) => {
        if (p > 0.25) {
          c.fillStyle = "#ffd36b33";
          c.fillRect(60, FY - 46, 40, 46);
        }
        dude(c, 80, FY + bob(t), a.r, a.v, { arm: p > 0.25 ? "up" : "idle" });
        for (let i = 0; i < 16; i++) {
          const q = (p * 2 + i / 16) % 1;
          c.fillStyle = i % 2 ? "#ffd36b" : "#fff6d6";
          c.fillRect(64 + ((i * 7) % 32), FY - q * 50, 2, 2);
        }
        if (p > 0.3) txt(c, "TRUTH", 80, 20, "#5fd39a", 12);
      },
      1600,
      `${nameOf(a.p)} really had the ${a.r}`,
      "#5fd39a",
    ),
  reveal: (a) =>
    scene(
      (c, p, t) => {
        const fl = p < 0.35 && Math.floor(t / 70) % 2;
        const q = seg(p, 0.35, 0.6);
        dude(c, 80 + q * 10, FY - q * 2, a.r, a.v, {
          rot: (q * Math.PI) / 2,
          tint: fl ? "white" : p > 0.6 ? "gray" : null,
        });
        if (p > 0.35 && p < 0.5) {
          c.fillStyle = "#ffffff";
          for (let i = 0; i < 6; i++) c.fillRect(70 + i * 6, FY - 2 - ((i * 5) % 4), 2, 2);
        }
        if (p > 0.6) {
          const g = seg(p, 0.6, 1);
          dude(c, 80 + Math.sin(t / 120) * 3, FY - 14 - g * 34, a.r, a.v, {
            tint: "ghost",
            alpha: 1 - g * 0.8,
          });
        }
      },
      2000,
      `${nameOf(a.p)} loses the ${a.r}`,
      "#d8c8e0",
    ),
  cover: (a) =>
    scene(
      (c, p, t) => {
        // a teammate dives in front of the challenger and takes the blow
        const x = lerp(140, 96, seg(p, 0.1, 0.45));
        dude(c, 62, FY + bob(t), null, 0, { cloth: teamOf(a.to), flip: false });
        dude(c, x, FY - Math.sin(seg(p, 0.1, 0.45) * Math.PI) * 10, null, 0, {
          cloth: teamOf(a.p),
          flip: true,
          arm: "out",
          tint: p > 0.5 && p < 0.62 && Math.floor(t / 60) % 2 ? "white" : null,
        });
        if (p > 0.5) {
          const q = seg(p, 0.5, 0.7);
          for (let i = 0; i < 10; i++) {
            c.fillStyle = i % 2 ? "#ffd36b" : "#fff";
            c.fillRect(96 + Math.cos(i * 0.63) * 12 * q, FY - 18 + Math.sin(i * 0.63) * 12 * q, 2, 2);
          }
        }
        if (p > 0.55) txt(c, "I GOT YOU", 80, 22, "#ffd36b", 10);
      },
      1500,
      `${nameOf(a.p)} takes the hit for ${nameOf(a.to)}`,
      "#ffd36b",
    ),
  win: (a) =>
    scene(
      (c, p, t) => {
        const k = TEAM[a.team] ? TEAM[a.team].c : "#e0ad4c";
        for (let f = 0; f < 5; f++) {
          const q = seg(p, f * 0.12, f * 0.12 + 0.5);
          const cx = 20 + f * 30,
            cy = lerp(FY, 18 + (f % 2) * 12, Math.min(1, q * 2));
          if (q < 0.5) {
            c.fillStyle = "#fff6d6";
            c.fillRect(cx, cy, 1, 3);
          } else
            for (let i = 0; i < 14; i++) {
              const r = (q - 0.5) * 44;
              c.fillStyle = i % 2 ? k : "#fff6d6";
              c.fillRect(cx + Math.cos((i / 14) * 6.28) * r, cy + Math.sin((i / 14) * 6.28) * r, 2, 2);
            }
        }
        const champs = (game && game.players.filter((x) => x.team === a.team)) || [];
        champs.slice(0, 3).forEach((pl, i) =>
          dude(c, 56 + i * 24, FY - Math.abs(Math.round(Math.sin(t / 150 + i) * 4)), null, 0, {
            cloth: a.team,
            arm: "up",
          }),
        );
        txt(c, "VICTORY", 80, 14, k, 12);
      },
      2400,
      `Team ${TEAM[a.team] ? TEAM[a.team].n : ""} wins`,
      TEAM[a.team] ? TEAM[a.team].c : "",
    ),
};
