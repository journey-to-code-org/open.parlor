// Tower of Ryan's run as a picture to share: the run's lines on a card, as a PNG, sent with the
// device's share sheet where there is one, saved as a download where there isn't.

export interface ShareRun {
  title: string;
  wave: number;
  score: string;
  lines: { label: string; value: string }[];
  /** "Wild · Long Valley", "Daily 2026-12-06". */
  rules: string;
}

/** Paint the card on a canvas of its own: 1080 by 1350, the shape the share sheets like. */
export function paintShareCard(run: ShareRun): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1350;
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, 1350);
  sky.addColorStop(0, "#1a2a4a");
  sky.addColorStop(0.55, "#3a2a50");
  sky.addColorStop(1, "#0b1020");
  g.fillStyle = sky;
  g.fillRect(0, 0, 1080, 1350);
  // A tower on a hill, the board's road winding down to a gate.
  g.fillStyle = "#2f5a2c";
  g.beginPath();
  g.ellipse(540, 1400, 900, 420, 0, Math.PI, 0);
  g.fill();
  g.strokeStyle = "#a89d8c";
  g.lineWidth = 46;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(330, 1350);
  g.quadraticCurveTo(700, 1180, 520, 1040);
  g.stroke();
  g.fillStyle = "#6a707c";
  g.fillRect(470, 820, 140, 230);
  g.fillStyle = "#9b2c2c";
  g.beginPath();
  g.moveTo(450, 830);
  g.lineTo(540, 720);
  g.lineTo(630, 830);
  g.closePath();
  g.fill();
  g.fillStyle = "#ffd166";
  g.fillRect(522, 880, 36, 50);
  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.font = "900 64px system-ui, sans-serif";
  g.fillText(run.title, 540, 120);
  g.fillStyle = "#c9d6ff";
  g.font = "600 38px system-ui, sans-serif";
  g.fillText(run.rules, 540, 180);
  g.fillStyle = "#ffd166";
  g.font = "900 190px system-ui, sans-serif";
  g.fillText(`Wave ${run.wave}`, 540, 390);
  g.fillStyle = "#ffffff";
  g.font = "800 56px system-ui, sans-serif";
  g.fillText(run.score, 540, 470);
  g.textAlign = "left";
  g.font = "600 40px system-ui, sans-serif";
  run.lines.slice(0, 5).forEach((l, i) => {
    const y = 560 + i * 54;
    g.fillStyle = "#9fb0d8";
    g.fillText(l.label, 150, y);
    g.fillStyle = "#ffffff";
    g.textAlign = "right";
    g.fillText(l.value, 930, y);
    g.textAlign = "left";
  });
  return c;
}

/** Share the card (the share sheet, with the picture) or, failing that, download it. */
export async function shareCard(run: ShareRun): Promise<"shared" | "saved" | "failed"> {
  const canvas = paintShareCard(run);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) return "failed";
  const file = new File([blob], `tower-of-ryan-wave-${run.wave}.png`, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  try {
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file], title: run.title, text: `I held to wave ${run.wave} in ${run.title}.` });
      return "shared";
    }
  } catch {
    /* turned down, or not allowed: save it instead */
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "saved";
}
