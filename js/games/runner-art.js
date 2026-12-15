/**
 * Endless Runner artwork: every visual is drawn in code (no image files to load, nothing to break).
 *
 *  - Characters: an articulated 2D rig (hips, knees, shoulders, elbows) driven by pose functions,
 *    so run, jump, double-jump flip, slide, landing and hit are real animations, not recolours.
 *    Kai, Nova and Vanta each have their own proportions, silhouette, clothing and accessories.
 *  - Obstacles, coins and effects.
 *  - A four-biome parallax city: sky, far skyline, mid towers, neighbouring rooftops and the
 *    rooftop floor. Static layers are painted once into off-screen canvases and then only scrolled.
 *
 * Needs a browser canvas, but every call is guarded so it also loads (as a no-op) in the Node test DOM.
 */
const RunnerArt = (() => {
  const TAU = Math.PI * 2;
  const OUT = '#090612';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeCanvas(w, h) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const c = document.createElement('canvas');
    if (!c || typeof c.getContext !== 'function') return null;
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }

  /* ------------------------------------------------------------------ glow sprites */
  const glowCache = {};
  function glowSprite(color) {
    if (glowCache[color]) return glowCache[color];
    const c = makeCanvas(64, 64);
    if (!c) return null;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, color);
    grad.addColorStop(0.35, color + '66');
    grad.addColorStop(1, color + '00');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    glowCache[color] = c;
    return c;
  }
  /** Soft additive light. `color` must be a #rrggbb string. */
  function glow(ctx, x, y, r, color, alpha) {
    const s = glowSprite(color);
    if (!s) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.drawImage(s, x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }

  /* ------------------------------------------------------------------ drawing helpers */
  function line(ctx, ax, ay, bx, by) { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }

  /** A rounded limb segment with a dark outline and a soft highlight. */
  function seg(ctx, a, b, w, fill, hl) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = OUT; ctx.lineWidth = w + 2.4; line(ctx, a[0], a[1], b[0], b[1]);
    ctx.strokeStyle = fill; ctx.lineWidth = w; line(ctx, a[0], a[1], b[0], b[1]);
    if (hl) {
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      let nx = -dy / len, ny = dx / len;
      if (Math.abs(ny) > 0.3 ? ny > 0 : nx < 0) { nx = -nx; ny = -ny; }
      const o = w * 0.22;
      ctx.strokeStyle = hl; ctx.lineWidth = Math.max(1, w * 0.26);
      line(ctx, a[0] + nx * o, a[1] + ny * o, b[0] + nx * o, b[1] + ny * o);
    }
  }
  function poly(ctx, pts, fill, stroke) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.lineJoin = 'round';
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke !== false) { ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke(); }
  }
  function circle(ctx, x, y, r, fill, stroke) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke !== false) { ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke(); }
  }
  function rrect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke !== false) { ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke(); }
  }
  const vec = (a, len) => [Math.sin(a) * len, Math.cos(a) * len];   // angle 0 = straight down, positive = forward

  /* ------------------------------------------------------------------ poses */
  // All angles are in radians from "straight down"; positive swings FORWARD (toward +x).
  const P = (fT, fS, bT, bS, fU, fF, bU, bF, lean) => ({ fT, fS, bT, bS, fU, fF, bU, bF, lean });
  const POSE_IDLE = P(0.08, 0.04, -0.06, -0.1, 0.12, 0.7, -0.1, 0.5, 0.04);
  const POSE_RISE = P(1.05, -0.35, -0.6, -1.5, 1.9, 2.4, -1.0, -0.35, 0.1);
  const POSE_FALL = P(0.5, 0.3, -0.35, -0.55, 1.25, 1.55, -1.1, -0.9, 0.02);
  const POSE_TUCK = P(1.7, -0.7, 1.35, -1.0, 1.0, 2.3, 0.7, 2.0, 0.55);
  const POSE_SLIDE = P(1.42, 1.5, 1.2, 1.3, 1.5, 1.9, -0.7, -0.35, -1.2);
  const POSE_LAND = P(0.95, -0.45, 0.45, -0.95, 0.7, 1.15, -0.4, 0.3, 0.5);
  const POSE_HIT = P(0.9, 0.2, -0.7, -1.3, 2.5, 2.9, -2.3, -2.7, -0.5);

  function blend(a, b, t) {
    const o = {};
    for (const k in a) o[k] = lerp(a[k], b[k], t);
    return o;
  }
  function runPose(p) {
    const s = Math.sin(p), c = Math.cos(p), s2 = Math.sin(p + Math.PI), c2 = Math.cos(p + Math.PI);
    const fT = 0.95 * s + 0.12, bT = 0.95 * s2 + 0.12;
    return {
      fT, fS: fT - (0.35 + 1.15 * Math.max(0, c)),
      bT, bS: bT - (0.35 + 1.15 * Math.max(0, c2)),
      fU: -0.95 * s + 0.1, fF: -0.95 * s + 1.4,
      bU: -0.95 * s2 + 0.1, bF: -0.95 * s2 + 1.4,
      lean: 0.2
    };
  }

  /** Decide the pose from the gameplay state. */
  function poseFor(o) {
    switch (o.state) {
      case 'slide': return { pose: POSE_SLIDE, lift: 6 };
      case 'hit': return { pose: POSE_HIT, lift: 0 };
      case 'double': return { pose: POSE_TUCK, lift: 0 };
      case 'air': {
        const t = clamp((o.vy + 8) / 16, 0, 1);       // rising -> falling
        return { pose: blend(POSE_RISE, POSE_FALL, t), lift: 0 };
      }
      case 'idle': {
        const b = Math.sin(o.t * 2.2) * 0.04;
        const p = blend(POSE_IDLE, POSE_IDLE, 0); p.lean += b; p.fU += b * 2; p.bU -= b * 2;
        return { pose: p, lift: 0 };
      }
      default: {
        let p = runPose(o.phase);
        if (o.landT > 0) p = blend(p, POSE_LAND, clamp(o.landT, 0, 1));
        return { pose: p, lift: 0 };
      }
    }
  }

  /* ------------------------------------------------------------------ character styles */
  const RIGS = {
    kai:   { legU: 14, legL: 14.5, torso: 17, neck: 2, head: 7, armU: 10.5, armL: 10, tW: 6.4, sW: 5.2, uW: 4.8, fW: 4.2 },
    nova:  { legU: 15.5, legL: 15.5, torso: 15, neck: 2, head: 6.7, armU: 9.5, armL: 9.5, tW: 5.8, sW: 4.5, uW: 4.1, fW: 3.6 },
    vanta: { legU: 14, legL: 14, torso: 19, neck: 1, head: 7.6, armU: 11, armL: 10, tW: 8.2, sW: 7, uW: 6.4, fW: 5.8 }
  };

  /** Shoe / boot shared by all: `f` is the forward direction of the foot. */
  function shoe(ctx, ankle, shinA, len, h, fill, sole, soleGlow) {
    const f = [Math.cos(shinA), -Math.sin(shinA)];       // forward
    const d = [Math.sin(shinA), Math.cos(shinA)];        // down the shin
    const toe = [ankle[0] + f[0] * len + d[0] * 1.5, ankle[1] + f[1] * len + d[1] * 1.5];
    const heel = [ankle[0] - f[0] * 2.5 + d[0] * 1.5, ankle[1] - f[1] * 2.5 + d[1] * 1.5];
    const top = [ankle[0] - d[0] * 1.5, ankle[1] - d[1] * 1.5];
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = OUT; ctx.lineWidth = h + 2.2; line(ctx, heel[0], heel[1], toe[0], toe[1]);
    ctx.strokeStyle = fill; ctx.lineWidth = h; line(ctx, heel[0], heel[1], toe[0], toe[1]);
    if (sole) {
      const o = h * 0.5;
      ctx.strokeStyle = sole; ctx.lineWidth = Math.max(1.4, h * 0.3);
      line(ctx, heel[0] + d[0] * o, heel[1] + d[1] * o, toe[0] + d[0] * o, toe[1] + d[1] * o);
    }
    return { toe, heel, top };
  }

  const STYLES = {
    /* ---------- KAI: cropped cyan bomber, visor shades, quiff, orange-soled sneakers, hip pack ---------- */
    kai: {
      back(ctx, J, env) {
        // slim orange pack on the back
        const c = [J.S[0] - J.v[0] * 7 + J.u[0] * -6, J.S[1] - J.v[1] * 7 + J.u[1] * -6];
        ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(-J.lean);
        rrect(ctx, -4.5, -6.5, 9, 13, 3, '#ff8a3d'); rrect(ctx, -3, -2.5, 6, 3.4, 1.4, '#ffd0a0', false);
        ctx.restore();
      },
      leg(ctx, J, rig, front) {
        const k = front ? J.legF : J.legB;
        seg(ctx, J.H, k.knee, rig.tW, front ? '#222a43' : '#181e33', front ? '#3a4568' : '#2a3250');
        seg(ctx, k.knee, k.foot, rig.sW, front ? '#222a43' : '#181e33', front ? '#3a4568' : '#2a3250');
        // reflective stripe + cuff
        const m = [lerp(J.H[0], k.knee[0], 0.45), lerp(J.H[1], k.knee[1], 0.45)];
        ctx.strokeStyle = '#2de2e6'; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
        line(ctx, m[0] + 1.2, m[1], lerp(k.knee[0], k.foot[0], 0.35) + 1, lerp(k.knee[1], k.foot[1], 0.35));
        const s = shoe(ctx, k.foot, k.shinA, 9, 5.6, '#f2f5fa', '#ff8a3d');
        glow(ctx, s.heel[0] + 1, s.heel[1] + 3, 6, '#ff8a3d', 0.5);
      },
      arm(ctx, J, rig, front) {
        const a = front ? J.armF : J.armB;
        const sleeve = front ? '#16b6c9' : '#0e8a9c';
        seg(ctx, J.S, a.elbow, rig.uW + 0.6, sleeve, front ? '#6fe9f5' : null);
        // white sleeve stripe
        ctx.strokeStyle = '#f4fbff'; ctx.lineWidth = 1.1; ctx.lineCap = 'butt';
        line(ctx, lerp(J.S[0], a.elbow[0], 0.5) - 1.6, lerp(J.S[1], a.elbow[1], 0.5) - 1.6, lerp(J.S[0], a.elbow[0], 0.5) + 1.6, lerp(J.S[1], a.elbow[1], 0.5) + 1.6);
        seg(ctx, a.elbow, a.hand, rig.fW, '#e6b08a', front ? '#f6cfae' : null);
        // wrist band
        circle(ctx, lerp(a.elbow[0], a.hand[0], 0.7), lerp(a.elbow[1], a.hand[1], 0.7), 2.6, '#ff8a3d', false);
        circle(ctx, a.hand[0], a.hand[1], 2.7, '#e6b08a');
      },
      torso(ctx, J, rig) {
        const { H, S, u, v } = J;
        const pts = [
          [H[0] - v[0] * 5 + u[0] * -1, H[1] - v[1] * 5 + u[1] * -1],
          [H[0] + v[0] * 4.6, H[1] + v[1] * 4.6],
          [S[0] + v[0] * 5.8, S[1] + v[1] * 5.8],
          [S[0] - v[0] * 6.2, S[1] - v[1] * 6.2]
        ];
        poly(ctx, pts, '#16b6c9');
        // darker lower back + hem band
        const hem = [
          [H[0] - v[0] * 5.2, H[1] - v[1] * 5.2],
          [H[0] + v[0] * 4.8, H[1] + v[1] * 4.8],
          [H[0] + v[0] * 4.6 + u[0] * 3.6, H[1] + v[1] * 4.6 + u[1] * 3.6],
          [H[0] - v[0] * 5 + u[0] * 3.6, H[1] - v[1] * 5 + u[1] * 3.6]
        ];
        poly(ctx, hem, '#10192b');
        // chest stripe + zip
        ctx.strokeStyle = '#f4fbff'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
        const a = [lerp(H[0], S[0], 0.48) - v[0] * 4.6, lerp(H[1], S[1], 0.48) - v[1] * 4.6];
        const b = [lerp(H[0], S[0], 0.48) + v[0] * 4.8, lerp(H[1], S[1], 0.48) + v[1] * 4.8];
        line(ctx, a[0], a[1], b[0], b[1]);
        ctx.strokeStyle = '#ff8a3d'; ctx.lineWidth = 1.2;
        line(ctx, a[0] + u[0] * 2.2, a[1] + u[1] * 2.2, b[0] + u[0] * 2.2, b[1] + u[1] * 2.2);
        // collar
        circle(ctx, S[0] + v[0] * 0.8, S[1] + v[1] * 0.8, 3.6, '#0e8a9c');
      },
      head(ctx, J, rig, env) {
        const C = J.C, r = rig.head, tilt = J.headTilt;
        ctx.save(); ctx.translate(C[0], C[1]); ctx.rotate(tilt);
        circle(ctx, 0, 0, r, '#e6b08a');
        // ear + jaw shade
        circle(ctx, -1.2, 1.2, 1.5, '#c98f6b', false);
        // hair: swept quiff forward + back
        ctx.fillStyle = '#1a1030'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-r - 0.6, 1);
        ctx.quadraticCurveTo(-r - 1, -r - 1.5, 0.5, -r - 1.4);
        ctx.quadraticCurveTo(r + 3.5, -r - 4.2, r + 5, -r + 0.6);          // the quiff
        ctx.quadraticCurveTo(r + 0.5, -r + 0.2, r - 1.2, -r + 2.6);
        ctx.quadraticCurveTo(0.5, -r + 0.2, -2.5, -1.2);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#4b34a8'; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(-3, -r - 0.4); ctx.quadraticCurveTo(2, -r - 2.4, r + 2.4, -r - 1.2); ctx.stroke();
        // visor shades
        rrect(ctx, 0.4, -2.6, r + 1.6, 3.4, 1.6, '#12303a');
        ctx.strokeStyle = '#2de2e6'; ctx.lineWidth = 1.5;
        line(ctx, 1.6, -0.9, r + 0.4, -0.9);
        ctx.restore();
        glow(ctx, C[0] + Math.cos(tilt) * (r - 1), C[1] - 1, 9, '#2de2e6', 0.55);
      }
    },

    /* ---------- NOVA: long streaming ponytail, crop top, shorts, glowing knee boots, headband ---------- */
    nova: {
      back(ctx, J, env) {
        // ponytail: two flowing strands that stream behind her and wave with the run
        const base = [J.C[0] - Math.cos(J.headTilt) * 5.4, J.C[1] - 3.2];
        const sp = clamp(env.speed / 12, 0.4, 1);
        const wave = env.t * 9;
        const strand = (len, off, c1, c2, w) => {
          ctx.beginPath(); ctx.moveTo(base[0], base[1]);
          const pts = [];
          for (let i = 1; i <= 7; i++) {
            const k = i / 7;
            pts.push([base[0] - k * len * (0.55 + 0.45 * sp), base[1] + k * k * 14 * (1.15 - sp * 0.6) + Math.sin(wave - k * 3.4 + off) * 4.4 * k]);
          }
          const g = ctx.createLinearGradient(base[0], base[1], pts[6][0], pts[6][1]);
          g.addColorStop(0, c1); g.addColorStop(1, c2);
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.strokeStyle = OUT; ctx.lineWidth = w + 2;
          ctx.beginPath(); ctx.moveTo(base[0], base[1]); pts.forEach(p => ctx.lineTo(p[0], p[1])); ctx.stroke();
          ctx.strokeStyle = g; ctx.lineWidth = w;
          ctx.beginPath(); ctx.moveTo(base[0], base[1]); pts.forEach(p => ctx.lineTo(p[0], p[1])); ctx.stroke();
        };
        strand(30, 0.8, '#ff4fd8', '#7a4dff', 5);
        strand(24, 0, '#ff7be8', '#9b7bff', 3.4);
        glow(ctx, base[0] - 14 * sp, base[1] + 4, 14, '#ff4fd8', 0.28);
      },
      leg(ctx, J, rig, front) {
        const k = front ? J.legF : J.legB;
        const skin = front ? '#c58a63' : '#a8704d';
        seg(ctx, J.H, k.knee, rig.tW, skin, front ? '#e3a984' : null);
        // knee-high boot: white shaft with magenta glow trim
        const sk = [lerp(k.knee[0], k.foot[0], 0.18), lerp(k.knee[1], k.foot[1], 0.18)];
        seg(ctx, sk, k.foot, rig.sW + 0.7, front ? '#f4f0ff' : '#cfc8e6', front ? '#ffffff' : null);
        ctx.strokeStyle = '#ff4fd8'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
        const t1 = [lerp(k.knee[0], k.foot[0], 0.28), lerp(k.knee[1], k.foot[1], 0.28)];
        line(ctx, t1[0] - 2.4, t1[1] - 0.4, t1[0] + 2.4, t1[1] + 0.4);
        const s = shoe(ctx, k.foot, k.shinA, 8.4, 5, front ? '#f4f0ff' : '#cfc8e6', '#ff4fd8');
        glow(ctx, s.heel[0] + 2, s.heel[1] + 3, 7, '#ff4fd8', 0.6);
      },
      arm(ctx, J, rig, front) {
        const a = front ? J.armF : J.armB;
        seg(ctx, J.S, a.elbow, rig.uW, front ? '#c58a63' : '#a8704d', front ? '#e3a984' : null);
        // arm sleeve from elbow to wrist (violet)
        seg(ctx, a.elbow, a.hand, rig.fW + 0.9, front ? '#7a4dff' : '#5e3bd0', front ? '#b79cff' : null);
        circle(ctx, a.hand[0], a.hand[1], 2.5, front ? '#c58a63' : '#a8704d');
      },
      torso(ctx, J, rig) {
        const { H, S, u, v } = J;
        // waist (skin)
        poly(ctx, [
          [H[0] - v[0] * 4, H[1] - v[1] * 4], [H[0] + v[0] * 3.6, H[1] + v[1] * 3.6],
          [S[0] + v[0] * 4.2, S[1] + v[1] * 4.2], [S[0] - v[0] * 4.6, S[1] - v[1] * 4.6]
        ], '#c58a63');
        // high-waist shorts
        const sh = 4.2;
        poly(ctx, [
          [H[0] - v[0] * 4.8 - u[0] * 1, H[1] - v[1] * 4.8 - u[1] * 1],
          [H[0] + v[0] * 4.4, H[1] + v[1] * 4.4],
          [H[0] + v[0] * 4 + u[0] * sh, H[1] + v[1] * 4 + u[1] * sh],
          [H[0] - v[0] * 4.4 + u[0] * sh, H[1] - v[1] * 4.4 + u[1] * sh]
        ], '#2a1457');
        ctx.strokeStyle = '#ff4fd8'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
        line(ctx, H[0] - v[0] * 4.6 + u[0] * 1.6, H[1] - v[1] * 4.6 + u[1] * 1.6, H[0] + v[0] * 4.2 + u[0] * 1.6, H[1] + v[1] * 4.2 + u[1] * 1.6);
        // crop top
        const t0 = 0.42;
        const M = [lerp(H[0], S[0], t0), lerp(H[1], S[1], t0)];
        poly(ctx, [
          [M[0] - v[0] * 4.6, M[1] - v[1] * 4.6], [M[0] + v[0] * 4.6, M[1] + v[1] * 4.6],
          [S[0] + v[0] * 4.8, S[1] + v[1] * 4.8], [S[0] - v[0] * 5.2, S[1] - v[1] * 5.2]
        ], '#f5eaff');
        ctx.strokeStyle = '#ff4fd8'; ctx.lineWidth = 1.4;
        line(ctx, M[0] - v[0] * 4.6, M[1] - v[1] * 4.6, M[0] + v[0] * 4.6, M[1] + v[1] * 4.6);
        // small waist bag
        const bg = [H[0] - v[0] * 5.2 + u[0] * 1.2, H[1] - v[1] * 5.2 + u[1] * 1.2];
        circle(ctx, bg[0], bg[1], 2.6, '#9b7bff');
      },
      head(ctx, J, rig, env) {
        const C = J.C, r = rig.head, tilt = J.headTilt;
        ctx.save(); ctx.translate(C[0], C[1]); ctx.rotate(tilt);
        // hair back mass
        ctx.fillStyle = '#c4309f'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(-1.2, -0.4, r + 1.2, Math.PI * 0.55, Math.PI * 1.75); ctx.closePath(); ctx.fill(); ctx.stroke();
        circle(ctx, 0, 0, r, '#c58a63');
        circle(ctx, -0.6, 1.8, 1.4, '#a8704d', false);
        // fringe swept over forehead
        ctx.fillStyle = '#ff4fd8'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.3; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-r - 0.6, -0.4);
        ctx.quadraticCurveTo(-r, -r - 2.4, 1, -r - 1.6);
        ctx.quadraticCurveTo(r + 1.6, -r - 0.6, r + 1.2, -1.6);
        ctx.quadraticCurveTo(r - 1, -r + 1.2, -1.2, -r + 2.4);
        ctx.quadraticCurveTo(-3, -r + 3.6, -r - 0.6, -0.4);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        // headband
        ctx.strokeStyle = '#9be7ff'; ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(0, -0.4, r - 0.2, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
        // eye + lash
        circle(ctx, r - 2.3, -0.5, 1.05, '#1a0c2e', false);
        ctx.strokeStyle = '#1a0c2e'; ctx.lineWidth = 0.9; line(ctx, r - 3.5, -1.5, r - 1.3, -1.9);
        // earring
        circle(ctx, -1.5, 3.2, 1.1, '#9be7ff', false);
        ctx.restore();
        glow(ctx, C[0], C[1] - r + 1, 8, '#9be7ff', 0.28);
      }
    },

    /* ---------- VANTA: heavy plated armour, T-visor helmet, big pauldrons, amber jet pack ---------- */
    vanta: {
      back(ctx, J, env) {
        // jet pack + flame
        const c = [J.S[0] - J.v[0] * 8.6 - J.u[0] * 6.2, J.S[1] - J.v[1] * 8.6 - J.u[1] * 6.2];
        ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(-J.lean);
        const burn = env.airborne ? 1 : 0.35 + 0.15 * Math.sin(env.t * 30);
        // flame (under the nozzles)
        const fl = 7 + burn * 12 + Math.sin(env.t * 50) * 1.6;
        const g = ctx.createLinearGradient(0, 7, 0, 7 + fl);
        g.addColorStop(0, '#fff2c0'); g.addColorStop(0.4, '#ffb02e'); g.addColorStop(1, 'rgba(255,100,20,0)');
        ctx.fillStyle = g;
        [-2.6, 2.6].forEach(x => { ctx.beginPath(); ctx.moveTo(x - 2, 7); ctx.lineTo(x + 2, 7); ctx.lineTo(x, 7 + fl); ctx.closePath(); ctx.fill(); });
        rrect(ctx, -5.5, -9, 11, 17, 3, '#2b3042');
        rrect(ctx, -4, -6.5, 8, 3, 1.2, '#ffb02e', false);
        rrect(ctx, -5.2, 6, 4.4, 3.4, 1.2, '#161a26'); rrect(ctx, 0.8, 6, 4.4, 3.4, 1.2, '#161a26');
        ctx.restore();
        glow(ctx, c[0], c[1] + 12, 12, '#ffb02e', burn * 0.6);
      },
      leg(ctx, J, rig, front) {
        const k = front ? J.legF : J.legB;
        const c1 = front ? '#3b4254' : '#2b3042', hl = front ? '#6c7691' : null;
        seg(ctx, J.H, k.knee, rig.tW, c1, hl);
        seg(ctx, k.knee, k.foot, rig.sW, front ? '#323849' : '#262b3b', hl);
        // knee guard
        circle(ctx, k.knee[0] + 1.4, k.knee[1], 4.4, front ? '#4a5268' : '#343a4c');
        ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
        line(ctx, k.knee[0] - 1.4, k.knee[1] - 1.8, k.knee[0] + 4, k.knee[1] - 1.8);
        // heavy boot with vents
        const s = shoe(ctx, k.foot, k.shinA, 9.4, 7, front ? '#262b3b' : '#1b1f2c', '#ffb02e');
        ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 1;
        line(ctx, s.top[0] + 1, s.top[1] + 1, s.top[0] + 3.4, s.top[1] + 1);
        glow(ctx, s.heel[0] + 2, s.heel[1] + 3, 7, '#ffb02e', 0.38);
      },
      arm(ctx, J, rig, front) {
        const a = front ? J.armF : J.armB;
        const c1 = front ? '#3b4254' : '#2b3042';
        seg(ctx, J.S, a.elbow, rig.uW, c1, front ? '#6c7691' : null);
        seg(ctx, a.elbow, a.hand, rig.fW, front ? '#323849' : '#262b3b', front ? '#6c7691' : null);
        // gauntlet
        const g = [lerp(a.elbow[0], a.hand[0], 0.78), lerp(a.elbow[1], a.hand[1], 0.78)];
        circle(ctx, g[0], g[1], 4, front ? '#4a5268' : '#343a4c');
        ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
        line(ctx, g[0] - 2.2, g[1] - 1, g[0] + 2.2, g[1] - 1);
        circle(ctx, a.hand[0], a.hand[1], 3.2, '#1b1f2c');
        if (front) {
          // pauldron over the shoulder
          circle(ctx, J.S[0] - J.v[0] * 0.8, J.S[1] - J.v[1] * 0.8 + 0.6, 5.4, '#4a5268');
          ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(J.S[0] - J.v[0] * 0.8, J.S[1] - J.v[1] * 0.8 + 0.6, 3.6, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
        }
      },
      torso(ctx, J, rig, env) {
        const { H, S, u, v } = J;
        // undersuit + wide chest plate
        poly(ctx, [
          [H[0] - v[0] * 6, H[1] - v[1] * 6], [H[0] + v[0] * 5.4, H[1] + v[1] * 5.4],
          [S[0] + v[0] * 8, S[1] + v[1] * 8], [S[0] - v[0] * 8.4, S[1] - v[1] * 8.4]
        ], '#3b4254');
        // belt
        poly(ctx, [
          [H[0] - v[0] * 6.4, H[1] - v[1] * 6.4], [H[0] + v[0] * 5.8, H[1] + v[1] * 5.8],
          [H[0] + v[0] * 5.8 + u[0] * 3.4, H[1] + v[1] * 5.8 + u[1] * 3.4], [H[0] - v[0] * 6.4 + u[0] * 3.4, H[1] - v[1] * 6.4 + u[1] * 3.4]
        ], '#1b1f2c');
        // chest plate highlight
        ctx.strokeStyle = '#6c7691'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
        line(ctx, S[0] + v[0] * 6.2 - u[0] * 1.5, S[1] + v[1] * 6.2 - u[1] * 1.5, lerp(H[0], S[0], 0.45) + v[0] * 5.2, lerp(H[1], S[1], 0.45) + v[1] * 5.2);
        // core
        const core = [lerp(H[0], S[0], 0.62) + v[0] * 1.6, lerp(H[1], S[1], 0.62) + v[1] * 1.6];
        circle(ctx, core[0], core[1], 3.3, '#1b1f2c');
        circle(ctx, core[0], core[1], 2, '#ffcf5a', false);
        glow(ctx, core[0], core[1], 9, '#ffb02e', 0.55 + 0.25 * Math.sin(env.t * 5));
        // hazard chevrons at the waist
        ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 1.3;
        for (let i = -1; i <= 1; i++) {
          const p = [H[0] + v[0] * i * 3 + u[0] * 1.8, H[1] + v[1] * i * 3 + u[1] * 1.8];
          line(ctx, p[0] - 1, p[1] + 1, p[0] + 1, p[1] - 1);
        }
      },
      head(ctx, J, rig, env) {
        const C = J.C, r = rig.head, tilt = J.headTilt;
        ctx.save(); ctx.translate(C[0], C[1]); ctx.rotate(tilt);
        // helmet shell + back fin
        ctx.fillStyle = '#3b4254'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(-r - 0.5, 3); ctx.lineTo(-r - 6.5, -3.2); ctx.lineTo(-r + 0.6, -3.6); ctx.closePath(); ctx.fill(); ctx.stroke();   // fin
        ctx.beginPath(); ctx.arc(0, 0, r + 0.8, 0, TAU); ctx.fill(); ctx.stroke();
        // crest line
        ctx.strokeStyle = '#6c7691'; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.arc(0, 0, r - 0.4, Math.PI * 1.15, Math.PI * 1.75); ctx.stroke();
        // T-visor (amber)
        ctx.fillStyle = '#2a1b05';
        rrect(ctx, 0.2, -3.2, r + 1, 3.2, 1.4, '#2a1b05');
        rrect(ctx, 2.4, -3.2, 2.6, 7.4, 1.2, '#2a1b05');
        ctx.fillStyle = '#ffcf5a';
        ctx.fillRect(0.9, -2.6, r - 0.4, 1.7); ctx.fillRect(3, -2.6, 1.4, 5.6);
        // chin guard
        rrect(ctx, 0.5, 3.2, r - 0.6, 3.2, 1.2, '#2b3042');
        ctx.restore();
        glow(ctx, C[0] + 4, C[1] - 1, 10, '#ffb02e', 0.55);
      }
    }
  };

  /* ------------------------------------------------------------------ character renderer */
  /**
   * Draw a runner.
   * o: { x, y (feet on the ground), scale, state: run|air|double|slide|hit|idle, phase, t, vy, landT,
   *      spin (radians, double-jump flip), speed, alpha, flash (0..1 white), tumble (radians) }
   */
  function drawCharacter(ctx, id, o) {
    const rig = RIGS[id] || RIGS.kai, style = STYLES[id] || STYLES.kai;
    const S = o.scale || 1.15;
    const pp = poseFor(o), pose = pp.pose;

    // joints (hip-relative; we place the hip so the lowest foot touches y = 0)
    const lean = pose.lean;
    const u = [Math.sin(lean), -Math.cos(lean)];
    const v = [Math.cos(lean), Math.sin(lean)];
    const legPos = (th, sh) => {
      const k = vec(th, rig.legU), f = vec(sh, rig.legL);
      return { knee: k, foot: [k[0] + f[0], k[1] + f[1]], shinA: sh };
    };
    const lf = legPos(pose.fT, pose.fS), lb = legPos(pose.bT, pose.bS);
    let hipY = -Math.max(lf.foot[1], lb.foot[1]) - pp.lift;
    if (o.state === 'double' || o.state === 'hit') hipY = -(rig.legU + rig.legL) * 0.82;
    const H = [0, hipY];
    const abs = p => [p[0] + H[0], p[1] + H[1]];
    const legF = { knee: abs(lf.knee), foot: abs(lf.foot), shinA: lf.shinA };
    const legB = { knee: abs(lb.knee), foot: abs(lb.foot), shinA: lb.shinA };
    const S0 = [H[0] + u[0] * rig.torso, H[1] + u[1] * rig.torso];
    const headTilt = o.state === 'slide' ? 0.5 : o.state === 'hit' ? -0.5 : lean * 0.4 - 0.05;
    const hu = [Math.sin(lean * 0.5 + headTilt * 0.4), -Math.cos(lean * 0.5 + headTilt * 0.4)];
    const C = [S0[0] + hu[0] * (rig.neck + rig.head * 0.85), S0[1] + hu[1] * (rig.neck + rig.head * 0.85)];
    const arm = (a1, a2) => {
      const e = vec(a1, rig.armU), h = vec(a2, rig.armL);
      return { elbow: [S0[0] + e[0], S0[1] + e[1]], hand: [S0[0] + e[0] + h[0], S0[1] + e[1] + h[1]] };
    };
    const J = { H, S: S0, u, v, lean, C, headTilt, legF, legB, armF: arm(pose.fU, pose.fF), armB: arm(pose.bU, pose.bF) };
    const env = { t: o.t || 0, speed: o.speed || 6, airborne: o.state === 'air' || o.state === 'double' };

    ctx.save();
    ctx.translate(o.x, o.y);
    if (o.alpha !== undefined && o.alpha < 1) ctx.globalAlpha = o.alpha;
    ctx.scale(S, S);
    if (o.spin || o.tumble) {
      const cx = 0, cy = hipY - rig.torso * 0.4;
      ctx.translate(cx, cy); ctx.rotate((o.spin || 0) + (o.tumble || 0)); ctx.translate(-cx, -cy);
    }
    if (style.back) style.back(ctx, J, env);
    style.arm(ctx, J, rig, false);
    style.leg(ctx, J, rig, false);
    style.torso(ctx, J, rig, env);
    style.head(ctx, J, rig, env);
    style.leg(ctx, J, rig, true);
    style.arm(ctx, J, rig, true);

    if (o.flash > 0) glow(ctx, 0, hipY - 18, 46, '#ffffff', clamp(o.flash, 0, 1) * 0.9);   // hit flash
    ctx.restore();
  }

  /* ------------------------------------------------------------------ obstacles */
  // Obstacle sizes live here so the engine's hitboxes and the artwork always agree.
  const OB = {
    spike: { w: 28, h: 40 },            // one spike unit; clusters are 1-3 units wide
    crate: { w: 46, h: 44 },
    drone: { w: 48, top: 92, bottom: 50 },   // hitbox spans (ground - top) .. (ground - bottom)
    gate: { w: 52, bottom: 50 },             // hangs from the top of the screen down to (ground - bottom)
    saw: { w: 34, h: 34 }
  };

  function drawSpike(ctx, ob, gy, t, col) {
    const n = ob.n || 1, w = OB.spike.w * n, x = ob.x, h = OB.spike.h;
    // base plate
    rrect(ctx, x - 2, gy - 6, w + 4, 8, 2, '#2a2f45');
    ctx.fillStyle = '#ff8a3d'; ctx.fillRect(x + 2, gy - 5, w - 4, 1.6);
    for (let i = 0; i < n; i++) {
      const bx = x + i * OB.spike.w;
      const g = ctx.createLinearGradient(bx, gy - h, bx, gy);
      g.addColorStop(0, '#fff1d0'); g.addColorStop(0.35, '#ffa23d'); g.addColorStop(1, '#a8420f');
      ctx.beginPath(); ctx.moveTo(bx + 2, gy - 5); ctx.lineTo(bx + OB.spike.w / 2, gy - h); ctx.lineTo(bx + OB.spike.w - 2, gy - 5); ctx.closePath();
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1;
      line(ctx, bx + OB.spike.w / 2 - 1, gy - h + 6, bx + 7, gy - 8);
    }
    glow(ctx, x + w / 2, gy - h + 4, 14 + 3 * Math.sin(t * 5), '#ff8a3d', 0.35);
  }

  function drawCrate(ctx, ob, gy, t) {
    const { w, h } = OB.crate, x = ob.x, y = gy - h;
    rrect(ctx, x, y, w, h, 4, '#2b3150');
    ctx.fillStyle = '#394066'; ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
    // hazard chevrons
    ctx.save(); ctx.beginPath(); ctx.rect(x + 3, y + h - 15, w - 6, 9); ctx.clip();
    for (let i = -2; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#10131f' : '#ffb02e';
      ctx.beginPath(); ctx.moveTo(x + i * 9, y + h - 6); ctx.lineTo(x + i * 9 + 7, y + h - 6); ctx.lineTo(x + i * 9 + 14, y + h - 15); ctx.lineTo(x + i * 9 + 7, y + h - 15); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = '#5a6496'; ctx.lineWidth = 1.2; ctx.strokeRect(x + 5.5, y + 5.5, w - 11, h - 24);
    // status light
    const on = (Math.sin(t * 6 + x) > 0);
    circle(ctx, x + w - 8, y + 9, 2.6, on ? '#ff4757' : '#5a1a22', false);
    if (on) glow(ctx, x + w - 8, y + 9, 10, '#ff4757', 0.7);
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.strokeRect(x, y, w, h);
  }

  function drawDrone(ctx, ob, gy, t) {
    const w = OB.drone.w, x = ob.x, cy = gy - (OB.drone.top + OB.drone.bottom) / 2 + (ob.bob || 0), top = cy - 22;
    // rotors (blurred discs)
    [[x + 6, top + 1], [x + w - 6, top + 1]].forEach((r, i) => {
      ctx.fillStyle = 'rgba(190,210,255,0.28)';
      ctx.beginPath(); ctx.ellipse(r[0], r[1], 11, 2.4, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#cfd8ff'; ctx.lineWidth = 1.2;
      const a = Math.sin(t * 40 + i * 2) * 10; line(ctx, r[0] - a, r[1], r[0] + a, r[1]);
      ctx.strokeStyle = '#3a3f60'; ctx.lineWidth = 2; line(ctx, r[0], r[1], r[0] + (i ? -3 : 3), r[1] + 7);
    });
    // body
    const g = ctx.createLinearGradient(x, top + 6, x, top + 30);
    g.addColorStop(0, '#5a6496'); g.addColorStop(1, '#262b45');
    ctx.beginPath(); ctx.ellipse(x + w / 2, top + 17, w / 2 - 2, 12, 0, 0, TAU);
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.stroke();
    // eye
    const pulse = 0.6 + 0.4 * Math.sin(t * 8);
    circle(ctx, x + w / 2 + 3, top + 17, 5.4, '#2a0a10');
    circle(ctx, x + w / 2 + 3, top + 17, 3.2, '#ff4757', false);
    glow(ctx, x + w / 2 + 3, top + 17, 18, '#ff4757', pulse * 0.8);
    // emitter + laser scanner cone down to the hitbox bottom
    const by = top + 29, endY = gy - OB.drone.bottom + (ob.bob || 0) + 2;
    ctx.fillStyle = '#10131f'; ctx.fillRect(x + w / 2 - 5, by - 2, 10, 4);
    const lg = ctx.createLinearGradient(0, by, 0, endY);
    lg.addColorStop(0, 'rgba(255,71,87,0.55)'); lg.addColorStop(1, 'rgba(255,71,87,0.04)');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.moveTo(x + w / 2 - 4, by); ctx.lineTo(x + w / 2 + 4, by); ctx.lineTo(x + w / 2 + 16, endY); ctx.lineTo(x + w / 2 - 16, endY); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ff4757'; ctx.lineWidth = 1.5; line(ctx, x + w / 2 - 16, endY, x + w / 2 + 16, endY);
  }

  function drawGate(ctx, ob, gy, t) {
    const w = OB.gate.w, x = ob.x, bottom = gy - OB.gate.bottom;
    // gantry arms from the top of the screen
    ctx.fillStyle = '#1d2138'; ctx.fillRect(x + 4, -4, 7, bottom + 4); ctx.fillRect(x + w - 11, -4, 7, bottom + 4);
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.strokeRect(x + 4, -4, 7, bottom + 4); ctx.strokeRect(x + w - 11, -4, 7, bottom + 4);
    // shield slab with hazard stripe edge
    const top = bottom - 34;
    rrect(ctx, x, top, w, 34, 4, '#2b3150');
    ctx.save(); ctx.beginPath(); ctx.rect(x + 2, bottom - 11, w - 4, 9); ctx.clip();
    for (let i = -2; i < 9; i++) {
      ctx.fillStyle = i % 2 ? '#10131f' : '#ff4757';
      ctx.beginPath(); ctx.moveTo(x + i * 9, bottom - 2); ctx.lineTo(x + i * 9 + 7, bottom - 2); ctx.lineTo(x + i * 9 + 14, bottom - 11); ctx.lineTo(x + i * 9 + 7, bottom - 11); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // warning lamps
    for (let i = 0; i < 3; i++) {
      const on = Math.sin(t * 7 - i * 1.4) > 0;
      circle(ctx, x + 10 + i * 16, top + 9, 2.6, on ? '#ff4757' : '#4a1a22', false);
      if (on) glow(ctx, x + 10 + i * 16, top + 9, 11, '#ff4757', 0.7);
    }
    // downward slide cue: soft chevrons under the slab
    ctx.strokeStyle = 'rgba(255,71,87,0.55)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    const k = (t * 3) % 1;
    ctx.globalAlpha = 1 - k; line(ctx, x + w / 2 - 6, bottom + 5 + k * 6, x + w / 2, bottom + 10 + k * 6); line(ctx, x + w / 2, bottom + 10 + k * 6, x + w / 2 + 6, bottom + 5 + k * 6);
    ctx.globalAlpha = 1;
  }

  function drawSaw(ctx, ob, gy, t) {
    const r = OB.saw.w / 2, cx = ob.x + r, cy = gy - r;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-t * 14);
    ctx.beginPath();
    const teeth = 12;
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i / (teeth * 2)) * TAU, rr = i % 2 ? r - 4 : r + 1;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
    g.addColorStop(0, '#d9e2ff'); g.addColorStop(1, '#6e7ab0');
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = '#ff4757'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, TAU); ctx.stroke();
    circle(ctx, 0, 0, 3, '#1d2138');
    ctx.restore();
    // sparks at the contact point
    ctx.fillStyle = '#ffd23d';
    for (let i = 0; i < 3; i++) {
      const k = ((t * 6 + i * 0.37) % 1);
      ctx.globalAlpha = 1 - k; ctx.fillRect(cx - 4 - k * 14 - i * 2, gy - 2 - k * 10 * (i + 1) * 0.5, 2, 2);
    }
    ctx.globalAlpha = 1;
    glow(ctx, cx, gy - 2, 16, '#ffd23d', 0.35);
  }

  function drawObstacle(ctx, ob, gy, t) {
    switch (ob.type) {
      case 'spike': return drawSpike(ctx, ob, gy, t);
      case 'crate': return drawCrate(ctx, ob, gy, t);
      case 'drone': return drawDrone(ctx, ob, gy, t);
      case 'gate': return drawGate(ctx, ob, gy, t);
      case 'saw': return drawSaw(ctx, ob, gy, t);
      default: return undefined;
    }
  }

  /* ------------------------------------------------------------------ coins */
  function drawCoin(ctx, x, y, t, seed, pulled) {
    const phase = t * 4.2 + seed * 0.7;
    const sx = Math.max(0.16, Math.abs(Math.cos(phase)));
    const bob = Math.sin(t * 3 + seed) * 2;
    const r = 8.5;
    glow(ctx, x, y + bob, r * 2.4, '#ffc93d', pulled ? 0.6 : 0.4);
    ctx.save(); ctx.translate(x, y + bob); ctx.scale(sx, 1);
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, '#fff3b0'); g.addColorStop(0.5, '#ffc21f'); g.addColorStop(1, '#c47a00');
    circle(ctx, 0, 0, r, g);
    ctx.strokeStyle = '#a85f00'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(0, 0, r - 2.6, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#fff6c9'; ctx.fillRect(-1.1, -3.6, 2.2, 7.2);
    ctx.restore();
    // glint
    if (Math.sin(phase * 0.5 + seed) > 0.93) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2;
      line(ctx, x + 4, y + bob - 9, x + 4, y + bob - 3); line(ctx, x + 1, y + bob - 6, x + 7, y + bob - 6);
    }
  }

  /* ------------------------------------------------------------------ UI icons (inline SVG) */
  const ICON_PATHS = {
    coin: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.6 9.6c0-1 1-1.6 2.4-1.6s2.4.6 2.4 1.6-1 1.5-2.4 1.9-2.4.9-2.4 1.9 1 1.7 2.4 1.7 2.4-.7 2.4-1.7"/>',
    magnet: '<path d="M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4z"/><path d="M5 8h4M15 8h4"/>',
    shield: '<path d="M12 3 5 6v5.5c0 4.3 2.9 7.6 7 9.5 4.1-1.9 7-5.2 7-9.5V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
    jump: '<path d="m6 11 6-6 6 6"/><path d="m6 18 6-6 6 6"/>',
    multiplier: '<path d="m4 8 6 8M10 8l-6 8"/><path d="M13.2 9.6a2.3 2.3 0 0 1 4.4.7c0 1.7-2.1 2.4-4.4 5.7h4.8"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    play: '<path d="M7 4.8v14.4l12-7.2z" fill="currentColor"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    restart: '<path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5"/>',
    bag: '<path d="M6 8h12l-1 12H7z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
    runner: '<circle cx="14" cy="5" r="2"/><path d="m11 21 2-6-3-3 2-5 3 2 3 1M10 8 7 11M12 15l-4 2"/>',
    back: '<path d="M15 5 8 12l7 7"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4"/>',
    flag: '<path d="M6 21V4M6 5h11l-2.5 3.5L17 12H6"/>',
    arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    sound: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
    spark: '<path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>'
  };
  function icon(name, size) {
    const s = size || 20;
    return `<svg class="rn-ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON_PATHS[name] || ''}</svg>`;
  }

  /* ------------------------------------------------------------------ colour helpers */
  function hexToRgb(h) {
    const s = h.replace('#', '');
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }
  function rgba(h, a) { const c = hexToRgb(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }
  function mix(h1, h2, t) {
    const a = hexToRgb(h1), b = hexToRgb(h2);
    const m = a.map((v, i) => Math.round(lerp(v, b[i], t)));
    return '#' + m.map(v => v.toString(16).padStart(2, '0')).join('');
  }

  /* ------------------------------------------------------------------ parallax city */
  const SW = 1024;   // width of every repeating strip (wider than the 800 px view)
  const FAR_H = 300, MID_H = 330, NEAR_H = 140;

  function stripCanvas(sw, sh, q) {
    const c = makeCanvas(sw * q, sh * q);
    if (!c) return null;
    const g = c.getContext('2d');
    g.scale(q, q);
    return { c, g };
  }

  function buildFar(b, q, seed) {
    const s = stripCanvas(SW, FAR_H, q); if (!s) return null;
    const { g } = s, rng = mulberry32(seed), lights = [];
    let x = 0;
    while (x < SW) {
      let w = 34 + rng() * 48; if (x + w > SW - 8) w = SW - x;
      const h = 70 + rng() * 150 + (rng() < 0.12 ? 60 : 0);
      g.fillStyle = b.far; g.fillRect(x, FAR_H - h, w, h);
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x, FAR_H - h, 1.5, h);
      if (rng() < 0.4) { g.fillStyle = b.far; g.fillRect(x + w * 0.3, FAR_H - h - 12, w * 0.4, 12); }
      if (rng() < 0.3) { g.strokeStyle = b.far; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x + w / 2, FAR_H - h); g.lineTo(x + w / 2, FAR_H - h - 26 - rng() * 20); g.stroke(); lights.push({ x: x + w / 2, y: FAR_H - h - 28, c: '#ff4757' }); }
      g.fillStyle = rgba(b.win, 0.34);
      const n = Math.floor(w * h / 900);
      for (let i = 0; i < n; i++) g.fillRect(x + 3 + rng() * (w - 7), FAR_H - h + 8 + rng() * (h - 14), 2, 2.4);
      x += w + rng() * 5;
    }
    const f = g.createLinearGradient(0, FAR_H - 120, 0, FAR_H);
    f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(1, b.fog);
    g.fillStyle = f; g.fillRect(0, FAR_H - 120, SW, 120);
    return { c: s.c, w: SW, h: FAR_H, lights, signs: [] };
  }

  function buildMid(b, q, seed) {
    const s = stripCanvas(SW, MID_H, q); if (!s) return null;
    const { g } = s, rng = mulberry32(seed + 77), lights = [], signs = [];
    let x = 0;
    while (x < SW) {
      let w = 58 + rng() * 64; if (x + w > SW - 10) w = SW - x;
      const h = 120 + rng() * 170;
      const top = MID_H - h;
      const grad = g.createLinearGradient(0, top, 0, MID_H);
      grad.addColorStop(0, mix(b.mid, '#ffffff', 0.06)); grad.addColorStop(1, b.mid);
      g.fillStyle = grad; g.fillRect(x, top, w, h);
      g.fillStyle = 'rgba(255,255,255,0.09)'; g.fillRect(x, top, 2, h);           // lit left edge
      g.fillStyle = rgba(b.neon2, 0.5); g.fillRect(x, top, w, 1.5);                // roof rim light
      // window grid
      for (let wy = top + 12; wy < MID_H - 14; wy += 13) {
        for (let wx = x + 7; wx < x + w - 9; wx += 10) {
          const lit = rng() < 0.34;
          g.fillStyle = lit ? rgba(b.win, 0.5 + rng() * 0.35) : 'rgba(0,0,0,0.28)';
          g.fillRect(wx, wy, 5, 7);
        }
      }
      // rooftop kit
      const k = rng();
      if (k < 0.3) { g.fillStyle = mix(b.mid, '#000000', 0.25); g.fillRect(x + w * 0.2, top - 9, 16, 9); g.fillRect(x + w * 0.2 + 3, top - 13, 10, 4); }
      else if (k < 0.55) {
        g.strokeStyle = mix(b.mid, '#ffffff', 0.12); g.lineWidth = 1.6; g.beginPath(); g.moveTo(x + w * 0.65, top); g.lineTo(x + w * 0.65, top - 30 - rng() * 24); g.stroke();
        lights.push({ x: x + w * 0.65, y: top - 31, c: '#ff4757' });
      } else if (k < 0.7) { g.fillStyle = mix(b.mid, '#000000', 0.2); g.beginPath(); g.ellipse(x + w * 0.5, top - 8, 11, 8, 0, 0, TAU); g.fill(); g.fillRect(x + w * 0.5 - 8, top - 2, 16, 3); }
      // vertical neon sign
      if (rng() < 0.3) {
        const sh = 36 + rng() * 44, sx = x + (rng() < 0.5 ? -2 : w - 4), sy = top + 24 + rng() * 30;
        const col = rng() < 0.5 ? b.neon : b.neon2;
        g.fillStyle = col; g.fillRect(sx, sy, 5, sh);
        g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(sx + 1.8, sy, 1.4, sh);
        signs.push({ x: sx + 2.5, y: sy + sh / 2, r: sh * 0.8, c: col });
      }
      // billboard
      if (rng() < 0.16 && w > 80) {
        const col = rng() < 0.5 ? b.neon : b.neon2, bx = x + 10, by = top + 22;
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(bx - 2, by - 2, w - 16, 26);
        g.fillStyle = rgba(col, 0.85); g.fillRect(bx, by, w - 20, 22);
        g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(bx + 4, by + 5, (w - 28) * 0.6, 3); g.fillRect(bx + 4, by + 12, (w - 28) * 0.35, 3);
        signs.push({ x: bx + (w - 20) / 2, y: by + 11, r: 34, c: col });
      }
      x += w + rng() * 4;
    }
    const f = g.createLinearGradient(0, MID_H - 90, 0, MID_H);
    f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(1, b.fog);
    g.fillStyle = f; g.fillRect(0, MID_H - 90, SW, 90);
    return { c: s.c, w: SW, h: MID_H, lights, signs };
  }

  function buildNear(b, q, seed, kind) {
    const s = stripCanvas(SW, NEAR_H, q); if (!s) return null;
    const { g } = s, rng = mulberry32(seed + 191), lights = [], steam = [];
    let x = 0;
    while (x < SW) {
      let w = 110 + rng() * 120; if (x + w > SW - 20) w = SW - x;
      const h = 26 + rng() * 40, top = NEAR_H - h;
      g.fillStyle = b.near; g.fillRect(x, top, w, h);
      g.fillStyle = rgba(b.neon2, 0.42); g.fillRect(x, top, w, 1.5);
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x, top + 1.5, w, 3);
      // parapet blocks
      g.fillStyle = mix(b.near, '#ffffff', 0.05);
      for (let px = x + 8; px < x + w - 14; px += 22) g.fillRect(px, top - 3, 12, 3);
      const props = 1 + Math.floor(rng() * 3);
      for (let i = 0; i < props; i++) {
        const px = x + 14 + rng() * (w - 44), r = rng();
        g.fillStyle = mix(b.near, '#000000', 0.12); g.strokeStyle = g.fillStyle;
        if (r < 0.28) {                       // water tank on legs
          g.lineWidth = 2; g.beginPath(); g.moveTo(px + 2, top); g.lineTo(px + 4, top - 14); g.moveTo(px + 18, top); g.lineTo(px + 16, top - 14); g.stroke();
          g.fillRect(px, top - 32, 20, 18); g.beginPath(); g.moveTo(px - 1, top - 32); g.lineTo(px + 10, top - 40); g.lineTo(px + 21, top - 32); g.closePath(); g.fill();
        } else if (r < 0.5) {                 // AC units
          g.fillRect(px, top - 12, 22, 12); g.fillRect(px + 24, top - 9, 14, 9);
          g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(px + 11, top - 6, 4, 0, TAU); g.fill();
        } else if (r < 0.72) {                // mast with beacon
          const mh = 38 + rng() * 34;
          g.lineWidth = 2; g.beginPath(); g.moveTo(px, top); g.lineTo(px, top - mh); g.stroke();
          g.lineWidth = 1.4; g.beginPath(); g.moveTo(px - 7, top - mh + 10); g.lineTo(px + 7, top - mh + 10); g.moveTo(px - 5, top - mh + 20); g.lineTo(px + 5, top - mh + 20); g.stroke();
          lights.push({ x: px, y: top - mh - 1, c: '#ff4757' });
        } else if (r < 0.86) {                // satellite dish
          g.lineWidth = 2; g.beginPath(); g.moveTo(px + 8, top); g.lineTo(px + 8, top - 10); g.stroke();
          g.beginPath(); g.arc(px + 8, top - 16, 10, Math.PI * 0.15, Math.PI * 1.05); g.closePath(); g.fill();
        } else {                              // stack / chimney (smoke in the reactor biome)
          g.fillRect(px, top - 34, 10, 34); g.fillStyle = rgba(b.neon, 0.5); g.fillRect(px, top - 34, 10, 2);
          if (kind === 'reactor') steam.push({ x: px + 5, y: top - 36 });
        }
      }
      // little window strip on the facade
      for (let wx = x + 8; wx < x + w - 10; wx += 14) { if (rng() < 0.4) { g.fillStyle = rgba(b.win, 0.4); g.fillRect(wx, top + 10, 6, 4); } }
      x += w;
    }
    return { c: s.c, w: SW, h: NEAR_H, lights, steam };
  }

  function buildGround(b, q, seed, H, groundY) {
    const tw = 512, sy = 8, sh = H - groundY + sy;
    const s = stripCanvas(tw, sh, q); if (!s) return null;
    const { g } = s, rng = mulberry32(seed + 313);
    // surface slab
    const top = mix(b.ground, '#ffffff', 0.16);
    const sg = g.createLinearGradient(0, sy, 0, sy + 18);
    sg.addColorStop(0, top); sg.addColorStop(1, b.ground);
    g.fillStyle = b.ground; g.fillRect(0, 0, tw, sh);
    g.fillStyle = sg; g.fillRect(0, sy, tw, 18);
    // seams + rivets on the surface
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let x = 0; x < tw; x += 128) g.fillRect(x, sy, 2, 18);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    for (let x = 12; x < tw; x += 32) g.fillRect(x, sy + 5, 2, 2);
    // neon trim
    g.fillStyle = rgba(b.neon, 0.35); g.fillRect(0, sy - 1, tw, 6);
    g.fillStyle = b.neon; g.fillRect(0, sy, tw, 2);
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(0, sy, tw, 0.8);
    // facade: panels, windows, vents, cables
    for (let x = 0; x < tw; x += 128) {
      g.fillStyle = 'rgba(255,255,255,0.035)'; g.fillRect(x + 2, sy + 22, 124, sh - sy - 24);
      g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(x, sy + 20, 2, sh);
      for (let i = 0; i < 4; i++) {
        const lit = rng() < 0.55;
        g.fillStyle = lit ? rgba(b.win, 0.55) : 'rgba(0,0,0,0.35)';
        g.fillRect(x + 14 + i * 26, sy + 30, 14, 8);
      }
      // vent grille
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(x + 20, sy + 52, 40, 18);
      g.fillStyle = 'rgba(255,255,255,0.1)'; for (let k = 0; k < 4; k++) g.fillRect(x + 22, sy + 54 + k * 4, 36, 1.4);
      // cable
      g.strokeStyle = rgba(b.neon2, 0.5); g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x + 70, sy + 22); g.quadraticCurveTo(x + 96, sy + 70, x + 124, sy + 24); g.stroke();
    }
    // hazard dashes along the lower edge
    g.fillStyle = rgba(b.neon2, 0.4);
    for (let x = 0; x < tw; x += 24) g.fillRect(x, sh - 6, 12, 3);
    return { c: s.c, w: tw, h: sh, sy };
  }

  function forWraps(offset, sw, viewW, fn) {
    const start = -((offset % sw) + sw) % sw;
    for (let dx = start; dx < viewW; dx += sw) fn(dx);
  }

  function createWorld(W, H, groundY, quality) {
    const q = quality || 1;
    const BIOMES = (typeof RunnerCore !== 'undefined' ? RunnerCore : require('./runner-core.js').RunnerCore).BIOMES;
    const world = {
      W, H, groundY, q, biomes: [], queue: [], t: 0, scroll: 0,
      stars: [], cars: [], motes: [], lastBiome: 0
    };
    const rng = mulberry32(4242);
    for (let i = 0; i < 70; i++) world.stars.push({ x: rng() * W, y: rng() * (groundY - 140), r: 0.5 + rng() * 1.3, p: rng() * TAU, s: 0.6 + rng() * 1.8 });
    for (let i = 0; i < 7; i++) world.cars.push({ y: groundY - 240 + rng() * 150, v: (rng() < 0.5 ? -1 : 1) * (18 + rng() * 34), x0: rng() * (W + 200), c: rng() < 0.5 ? 0 : 1, big: rng() < 0.3 });
    for (let i = 0; i < 38; i++) world.motes.push({ x: rng() * W, y: rng() * groundY, v: 8 + rng() * 22, d: rng() * 6, r: 0.8 + rng() * 1.8 });

    const task = (i, kind) => () => {
      const b = BIOMES[i]; world.biomes[i] = world.biomes[i] || {};
      const seed = 1000 + i * 97;
      if (kind === 'far') world.biomes[i].far = buildFar(b, q, seed);
      else if (kind === 'mid') world.biomes[i].mid = buildMid(b, q, seed);
      else if (kind === 'near') world.biomes[i].near = buildNear(b, q, seed, b.id === 'reactor' ? 'reactor' : '');
      else world.biomes[i].ground = buildGround(b, q, seed, H, groundY);
    };
    world.build = i => { ['far', 'mid', 'near', 'ground'].forEach(k => task(i, k)()); };
    world.queueBiome = i => {
      if (i >= BIOMES.length || (world.biomes[i] && world.biomes[i].ground) || world.queue.some(t => t.i === i)) return;
      ['far', 'mid', 'near', 'ground'].forEach(k => world.queue.push({ i, run: task(i, k) }));
    };
    /** Build one queued strip per call, so a new district never costs a whole frame. */
    world.tick = () => { const t = world.queue.shift(); if (t) t.run(); };
    world.layer = (i, kind) => { for (let k = i; k >= 0; k--) { const b = world.biomes[k]; if (b && b[kind]) return b[kind]; } return null; };
    world.build(0);
    return world;
  }

  /** Where are we between two districts? */
  function biomeMix(distance) {
    const RC = (typeof RunnerCore !== 'undefined' ? RunnerCore : require('./runner-core.js').RunnerCore);
    const idx = RC.biomeIndexForDistance(distance);
    const next = Math.min(RC.BIOMES.length - 1, idx + 1);
    let t = 0;
    if (next !== idx) {
      const start = RC.BIOMES[next].from - 380;
      t = clamp((distance - start) / 380, 0, 1);
      t = t * t * (3 - 2 * t);
    }
    return { a: idx, b: next, t };
  }

  function drawStrip(ctx, world, strip, scroll, factor, y0, alpha) {
    if (!strip || !strip.c) return;
    if (alpha !== undefined && alpha < 1) { ctx.save(); ctx.globalAlpha = alpha; }
    forWraps(scroll * factor, strip.w, world.W, dx => ctx.drawImage(strip.c, dx, y0, strip.w, strip.h));
    if (alpha !== undefined && alpha < 1) ctx.restore();
  }

  /** Everything BEHIND the runner. st: { distance, scroll, t, speed } */
  function drawWorldBack(ctx, world, st) {
    const { W, H, groundY } = world, BIOMES = (typeof RunnerCore !== 'undefined' ? RunnerCore : require('./runner-core.js').RunnerCore).BIOMES;
    const m = biomeMix(st.distance), A = BIOMES[m.a], B = BIOMES[m.b], t = st.t;
    if (m.t > 0 && !(world.biomes[m.b] && world.biomes[m.b].ground)) world.queueBiome(m.b);
    else if (m.a + 1 < BIOMES.length && st.distance > BIOMES[m.a].from + 250) world.queueBiome(m.a + 1);
    world.tick();

    // --- sky
    const sky = (bm, a) => {
      const g = ctx.createLinearGradient(0, 0, 0, groundY);
      bm.sky.forEach((c, i) => g.addColorStop(i / (bm.sky.length - 1), c));
      ctx.globalAlpha = a; ctx.fillStyle = g; ctx.fillRect(0, 0, W, groundY + 2); ctx.globalAlpha = 1;
    };
    sky(A, 1); if (m.t > 0) sky(B, m.t);

    // --- stars
    const starA = lerp(A.stars, B.stars, m.t);
    if (starA > 0.02) {
      ctx.fillStyle = '#ffffff';
      world.stars.forEach(s => {
        const tw = 0.45 + 0.55 * Math.sin(t * s.s + s.p);
        ctx.globalAlpha = starA * tw * clamp(1 - s.y / (groundY - 120), 0.1, 1);
        ctx.fillRect(s.x - (st.scroll * 0.01 % W) + (s.x - (st.scroll * 0.01 % W) < 0 ? W : 0), s.y, s.r, s.r);
      });
      ctx.globalAlpha = 1;
    }
    // --- sun / moon with halo
    const sunX = W * 0.74, sunY = groundY - 170;
    const sunC = mix(A.sun, B.sun, m.t);
    glow(ctx, sunX, sunY, 150, sunC, 0.5);
    const sg = ctx.createRadialGradient(sunX - 8, sunY - 8, 4, sunX, sunY, 40);
    sg.addColorStop(0, '#ffffff'); sg.addColorStop(1, sunC);
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sunX, sunY, 38, 0, TAU); ctx.fill();
    if (A.id === 'heights' || B.id === 'heights') {   // moon craters
      ctx.fillStyle = 'rgba(80,120,170,0.25)';
      [[-10, -6, 7], [9, 8, 5], [4, -14, 3.5]].forEach(c => { ctx.beginPath(); ctx.arc(sunX + c[0], sunY + c[1], c[2], 0, TAU); ctx.fill(); });
    }
    // --- orbital planet + ring
    const orb = (A.id === 'orbital' ? 1 - m.t : 0) + (B.id === 'orbital' ? m.t : 0);
    if (orb > 0.02) {
      ctx.save(); ctx.globalAlpha = orb;
      const px = W * 0.2, py = 120;
      const pg = ctx.createRadialGradient(px - 14, py - 14, 6, px, py, 52);
      pg.addColorStop(0, '#d9c8ff'); pg.addColorStop(0.55, '#7a4dff'); pg.addColorStop(1, '#1b0e5c');
      ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, 46, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(190,170,255,0.65)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(px, py, 84, 16, -0.35, Math.PI * 0.95, Math.PI * 2.05); ctx.stroke();
      ctx.restore();
    }
    // --- aurora (Skyline Heights)
    const au = (A.id === 'heights' ? 1 - m.t : 0) + (B.id === 'heights' ? m.t : 0);
    if (au > 0.02) {
      for (let r = 0; r < 2; r++) {
        const g = ctx.createLinearGradient(0, 30, 0, 170);
        g.addColorStop(0, 'rgba(90,255,200,0)'); g.addColorStop(0.5, r ? 'rgba(155,123,255,0.5)' : 'rgba(90,255,200,0.5)'); g.addColorStop(1, 'rgba(90,255,200,0)');
        ctx.save(); ctx.globalAlpha = au * 0.22; ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(0, 170);
        for (let x = 0; x <= W; x += 20) ctx.lineTo(x, 70 + r * 26 + Math.sin(x * 0.012 + t * 0.7 + r * 2) * 24);
        ctx.lineTo(W, 170); ctx.closePath(); ctx.fill(); ctx.restore();
      }
    }
    // --- searchlights (downtown + heights)
    const sl = (A.id === 'downtown' || A.id === 'heights' ? 1 - m.t : 0) + (B.id === 'downtown' || B.id === 'heights' ? m.t : 0);
    if (sl > 0.02) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      [W * 0.28, W * 0.62].forEach((bx, i) => {
        const ang = -Math.PI / 2 + Math.sin(t * 0.45 + i * 2.1) * 0.55, len = 520;
        const g = ctx.createLinearGradient(bx, groundY - 90, bx + Math.cos(ang) * len, groundY - 90 + Math.sin(ang) * len);
        g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = sl; ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(bx, groundY - 90);
        ctx.lineTo(bx + Math.cos(ang - 0.05) * len, groundY - 90 + Math.sin(ang - 0.05) * len);
        ctx.lineTo(bx + Math.cos(ang + 0.05) * len, groundY - 90 + Math.sin(ang + 0.05) * len); ctx.closePath(); ctx.fill();
      });
      ctx.restore();
    }
    // --- far skyline
    const farY = groundY - FAR_H + 10;
    drawStrip(ctx, world, world.layer(m.a, 'far'), st.scroll, 0.08, farY, 1);
    if (m.t > 0) drawStrip(ctx, world, world.layer(m.b, 'far'), st.scroll, 0.08, farY, m.t);
    // blinking beacons
    const beacons = (strip, factor, y0, a) => {
      if (!strip || !strip.lights) return;
      strip.lights.forEach((L, i) => {
        if (Math.sin(t * 2.4 + i * 1.7) < 0.35) return;
        forWraps(st.scroll * factor, strip.w, W, dx => glow(ctx, dx + L.x, y0 + L.y, 7, '#ff4757', 0.9 * a));
      });
    };
    beacons(world.layer(m.a, 'far'), 0.08, farY, 1 - m.t);
    // --- hover traffic
    world.cars.forEach(c => {
      const span = W + 200, x = (((c.x0 + t * c.v) % span) + span) % span - 100;
      const col = c.c ? A.neon : A.neon2, dir = c.v > 0 ? 1 : -1, len = c.big ? 26 : 14;
      ctx.fillStyle = '#0a0714'; ctx.fillRect(x - len / 2, c.y, len, c.big ? 5 : 3);
      glow(ctx, x + dir * len / 2, c.y + 1.5, c.big ? 12 : 8, '#ffffff', 0.7);
      glow(ctx, x - dir * len / 2, c.y + 1.5, c.big ? 16 : 11, col, 0.8);
      ctx.fillStyle = rgba(col, 0.25); ctx.fillRect(x - dir * len / 2 - (dir > 0 ? 34 : 0), c.y + 0.5, 34, 1.6);
    });
    // --- mid towers + animated signs
    const midY = groundY - MID_H + 14;
    drawStrip(ctx, world, world.layer(m.a, 'mid'), st.scroll, 0.2, midY, 1);
    if (m.t > 0) drawStrip(ctx, world, world.layer(m.b, 'mid'), st.scroll, 0.2, midY, m.t);
    const ms = world.layer(m.a, 'mid');
    if (ms) {
      ms.signs.forEach((S, i) => {
        const a = 0.45 + 0.35 * Math.sin(t * 3 + i * 1.9) + (Math.sin(t * 17 + i * 5) > 0.97 ? 0.4 : 0);
        forWraps(st.scroll * 0.2, ms.w, W, dx => glow(ctx, dx + S.x, midY + S.y, S.r, S.c, clamp(a, 0, 1) * (1 - m.t * 0.6)));
      });
      beacons(ms, 0.2, midY, 1 - m.t);
    }
    // horizon haze
    const hz = ctx.createLinearGradient(0, groundY - 150, 0, groundY);
    hz.addColorStop(0, 'rgba(0,0,0,0)'); hz.addColorStop(1, A.fog);
    ctx.fillStyle = hz; ctx.fillRect(0, groundY - 150, W, 150);
    // --- near rooftops
    const nearY = groundY - NEAR_H + 2;
    drawStrip(ctx, world, world.layer(m.a, 'near'), st.scroll, 0.5, nearY, 1);
    if (m.t > 0) drawStrip(ctx, world, world.layer(m.b, 'near'), st.scroll, 0.5, nearY, m.t);
    const ns = world.layer(m.a, 'near');
    if (ns) {
      beacons(ns, 0.5, nearY, 1 - m.t);
      (ns.steam || []).forEach((S, i) => {
        forWraps(st.scroll * 0.5, ns.w, W, dx => {
          for (let k = 0; k < 4; k++) {
            const p = ((t * 0.5 + k / 4 + i * 0.13) % 1);
            ctx.globalAlpha = (1 - p) * 0.3; ctx.fillStyle = '#ffb38a';
            ctx.beginPath(); ctx.arc(dx + S.x + Math.sin(p * 6 + i) * 6, nearY + S.y - p * 46, 4 + p * 9, 0, TAU); ctx.fill();
          }
          ctx.globalAlpha = 1;
        });
      });
    }
    // --- ground tile
    const gr = world.layer(m.a, 'ground'), gr2 = m.t > 0 ? world.layer(m.b, 'ground') : null;
    const gY = groundY - (gr ? gr.sy : 8);
    const gdraw = (strip, a) => {
      if (!strip) return;
      if (a < 1) { ctx.save(); ctx.globalAlpha = a; }
      forWraps(st.scroll, strip.w, W, dx => ctx.drawImage(strip.c, dx, gY, strip.w, strip.h));
      if (a < 1) ctx.restore();
    };
    gdraw(gr, 1); gdraw(gr2, m.t);
    // reactor heat glow / orbital motes
    const heat = (A.id === 'reactor' ? 1 - m.t : 0) + (B.id === 'reactor' ? m.t : 0);
    if (heat > 0.02) glow(ctx, W * 0.5, groundY + 4, 420, '#ff5a1f', 0.16 * heat * (0.8 + 0.2 * Math.sin(t * 2)));
    return m;
  }

  /** Floating embers / motes. Drawn in front of the world, behind the HUD. */
  function drawAmbient(ctx, world, st, m) {
    const RC = (typeof RunnerCore !== 'undefined' ? RunnerCore : require('./runner-core.js').RunnerCore);
    const A = RC.BIOMES[m.a], B = RC.BIOMES[m.b], { W, groundY } = world;
    const ember = (A.id === 'reactor' ? 1 - m.t : 0) + (B.id === 'reactor' ? m.t : 0);
    const mote = (A.id === 'orbital' ? 1 - m.t : 0) + (B.id === 'orbital' ? m.t : 0);
    const amt = Math.max(ember, mote);
    if (amt < 0.02) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = ember >= mote ? '#ff9a3d' : '#b08cff';
    world.motes.forEach((p, i) => {
      const dir = ember >= mote ? -1 : 0.25;
      const y = ((p.y + dir * (st.t * p.v) % groundY) + groundY * 4) % groundY;
      const x = (((p.x - st.scroll * 0.35 * (0.4 + p.d * 0.1) + Math.sin(st.t + p.d) * 14) % W) + W) % W;
      ctx.globalAlpha = amt * (0.3 + 0.5 * Math.sin(st.t * 2 + i));
      ctx.beginPath(); ctx.arc(x, y, p.r, 0, TAU); ctx.fill();
    });
    ctx.restore();
  }

  /** Speed streaks + vignette: the very last thing drawn on the world. */
  function drawWorldFront(ctx, world, st) {
    const { W, H } = world;
    const k = clamp((st.speed - 8.5) / 4, 0, 1);
    if (k > 0 && !st.reduced) {
      ctx.save(); ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round';
      for (let i = 0; i < 10; i++) {
        const y = ((i * 97.3 + 40) % (H - 150)) + 30;
        const x = (((i * 211 - st.scroll * (2.6 + (i % 3) * 0.7)) % (W + 160)) + W + 160) % (W + 160) - 80;
        ctx.globalAlpha = 0.06 + 0.14 * k * ((i % 3) / 3 + 0.4); ctx.lineWidth = 1 + (i % 2);
        line(ctx, x, y, x + 40 + 70 * k, y);
      }
      ctx.restore();
    }
    if (!world._vig) {
      const c = makeCanvas(W, H);
      if (c) {
        const g = c.getContext('2d');
        const gr = g.createRadialGradient(W / 2, H * 0.55, H * 0.35, W / 2, H * 0.55, H * 0.95);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,8,0.55)');
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
        world._vig = c;
      }
    }
    if (world._vig) ctx.drawImage(world._vig, 0, 0, W, H);
  }

  return {
    RIGS, OB, drawCharacter, drawObstacle, drawCoin, glow, icon, ICON_PATHS,
    createWorld, drawWorldBack, drawAmbient, drawWorldFront, biomeMix,
    mulberry32, clamp, lerp, mix, rgba
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { RunnerArt };
}
