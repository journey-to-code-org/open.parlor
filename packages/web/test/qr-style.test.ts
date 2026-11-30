// The parlor's own QR code (ui/qr-style.ts): the spade where the link is short enough to carry it,
// the felt look without it where it isn't, and every one read back before it's drawn.
import { loadQr } from "@journey-to-code/symbology";
import { describe, expect, it } from "vitest";
import { parlorQr, QR_COLORS } from "@open-parlor/ui/qr-style";

const qr = await loadQr();

describe("the parlor's QR code", () => {
  it("carries the spade on a table's invite", () => {
    const drawn = parlorQr(qr, "https://open-parlor.up.railway.app/?table=abc123xyz");
    expect(drawn.look).toBe("spade");
    expect(drawn.svg).toContain(QR_COLORS.cream);
    expect(drawn.svg).toContain(QR_COLORS.red);
    expect(drawn.svg).toContain("<image");
  });

  it("leaves the spade off a same-wifi link too long to carry it, and keeps the felt", () => {
    const drawn = parlorQr(qr, "https://open-parlor.up.railway.app/?wifi=join#" + "a1B2c3D4e5".repeat(13));
    expect(drawn.look).toBe("felt");
    expect(drawn.svg).not.toContain("<image");
    expect(drawn.svg).toContain(QR_COLORS.cream);
  });

  it("prints a call to action in a band under the code", () => {
    const drawn = parlorQr(qr, "https://open-parlor.up.railway.app/?table=abc", { cta: "SCAN TO JOIN" });
    expect(drawn.svg).toContain("SCAN TO JOIN");
  });

  it("can leave the spade out on purpose", () => {
    expect(parlorQr(qr, "https://open-parlor.up.railway.app/?table=abc", { spade: false }).look).toBe("felt");
  });
});
