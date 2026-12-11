// Iceberg Ahead!'s themes: one of the parlor's, with what the host saved laid over it, and the
// game's words said in the theme's.
import { describe, expect, it } from "vitest";
import { PINBALL_THEMES, readPinballTheme, themedWords } from "../src/arcade/pinball/theme";

describe("Iceberg Ahead!'s theme", () => {
  it("is the Titanic's until the host picks another", () => {
    expect(readPinballTheme(undefined)).toEqual(PINBALL_THEMES.titanic);
    expect(readPinballTheme({ theme: "space" }).art).toBe("space");
  });

  it("lays the host's words and colours over the theme, and ignores what isn't one", () => {
    const theme = readPinballTheme({ theme: "neon", words: { title: "RYAN'S", targets: "ryanwin", ship: "   " }, colours: { sky: "#ABCDEF", sea: "blue" } });
    expect(theme.title).toBe("RYAN'S");
    expect(theme.subtitle).toBe(PINBALL_THEMES.neon.subtitle);
    expect(theme.targets).toBe("RYANWIN");
    expect(theme.ship).toBe(PINBALL_THEMES.neon.ship);
    expect(theme.colours.sky).toBe("#abcdef");
    expect(theme.colours.sea).toBe(PINBALL_THEMES.neon.colours.sea);
  });

  it("says the game's words in the theme's", () => {
    const theme = readPinballTheme({ theme: "wizard" });
    expect(themedWords(theme, "SINK THE TITANIC!")).toBe("STORM THE TOWER!");
    expect(themedWords(theme, "ICEBERG AHEAD! Hit the breach")).toBe("WIZARDS AHEAD! Hit the breach");
    expect(themedWords(theme, "Iceberg ramp")).toBe("Wizards ramp");
    expect(themedWords(theme, "TITANIC SUNK! Extra ball")).toBe("TOWER SUNK! Extra ball");
    expect(themedWords(readPinballTheme(undefined), "SINK THE TITANIC!")).toBe("SINK THE TITANIC!");
  });
});
