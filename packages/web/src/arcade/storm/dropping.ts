// What it is raining: one dropping, painted. The 3-D scene and the flat drawing both draw a bullet
// with this, so it is the same thing in both: three coils and a curl on top, shiny, with a dark
// edge so it shows on anything.

/** Paint one, standing on (cx, base), `r` wide at its foot from the middle. */
export function paintDropping(g: CanvasRenderingContext2D, cx: number, base: number, r: number) {
  // The coils, from the foot up: how far up, how wide, how tall.
  const coils: [up: number, wide: number, tall: number][] = [
    [0.3, 1, 0.36],
    [0.78, 0.74, 0.32],
    [1.2, 0.48, 0.27],
  ];
  const shape = () => {
    g.beginPath();
    for (const [up, wide, tall] of coils) {
      g.moveTo(cx + r * wide, base - r * up);
      g.ellipse(cx, base - r * up, r * wide, r * tall, 0, 0, Math.PI * 2);
    }
    // The curl on top, leaning over.
    g.moveTo(cx - r * 0.22, base - r * 1.36);
    g.quadraticCurveTo(cx - r * 0.1, base - r * 1.85, cx + r * 0.3, base - r * 1.82);
    g.quadraticCurveTo(cx + r * 0.12, base - r * 1.6, cx + r * 0.24, base - r * 1.34);
    g.closePath();
  };
  g.save();
  g.lineJoin = "round";
  shape();
  g.strokeStyle = "#241306";
  g.lineWidth = r * 0.26;
  g.stroke();
  const body = g.createLinearGradient(cx - r, base - r * 1.8, cx + r, base);
  body.addColorStop(0, "#c98a4b");
  body.addColorStop(0.45, "#96602f");
  body.addColorStop(1, "#5a3517");
  g.fillStyle = body;
  shape();
  g.fill();
  // Where each coil sits on the one under it.
  g.strokeStyle = "rgba(48, 26, 9, 0.75)";
  g.lineWidth = r * 0.09;
  for (const [up, wide, tall] of coils.slice(1)) {
    g.beginPath();
    g.ellipse(cx, base - r * up, r * wide, r * tall, 0, 0.15, Math.PI - 0.15);
    g.stroke();
  }
  // And the shine.
  g.fillStyle = "rgba(255, 240, 214, 0.75)";
  for (const [up, wide, tall] of coils) {
    g.beginPath();
    g.ellipse(cx - r * wide * 0.42, base - r * up - r * tall * 0.3, r * wide * 0.26, r * tall * 0.22, -0.5, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** The light round a bullet, white (it is tinted the bullet's colour when drawn): a bright edge, and a glow going out from it. */
export function paintBulletGlow(g: CanvasRenderingContext2D, size: number) {
  const mid = size / 2;
  const glow = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
  glow.addColorStop(0, "rgba(255,255,255,0.3)");
  glow.addColorStop(0.36, "rgba(255,255,255,0.42)");
  glow.addColorStop(0.47, "rgba(255,255,255,1)");
  glow.addColorStop(0.56, "rgba(255,255,255,0.7)");
  glow.addColorStop(0.72, "rgba(255,255,255,0.24)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, size, size);
}
