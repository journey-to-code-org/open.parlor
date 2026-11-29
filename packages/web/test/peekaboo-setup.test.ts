// Making Peekaboo his: whose recording is whose, and finding the baby in the family.
import { describe, expect, it } from "vitest";
import { babyIndex, personKey, PEOPLE_IDEAS, THING_IDEAS } from "../src/peekaboo/setup";
import { DEFAULT_FAMILY, familyThings, type Person } from "../src/peekaboo/things";

describe("making it his", () => {
  it("finds the baby: the one that started as Baby", () => {
    expect(babyIndex(DEFAULT_FAMILY)).toBe(2);
    expect(babyIndex([{ name: "Benny", emoji: "👶" }, { name: "Mama", emoji: "👩" }])).toBe(0);
    expect(babyIndex([{ name: "Mama", emoji: "👩" }])).toBe(-1);
  });

  it("keeps each person's recording under their picture's id, whoever has no name yet", () => {
    const family: Person[] = [
      { name: "Mama", emoji: "👩" },
      { name: "", emoji: "🙂" },
      { name: "Benny", emoji: "👶" },
      { name: "Grammi", emoji: "👵" },
    ];
    const ids = familyThings(family).map((th) => th.id);
    expect(personKey(family, 0)).toBe(ids[0]);
    expect(personKey(family, 1)).toBeNull();
    expect(personKey(family, 2)).toBe(ids[1]);
    expect(personKey(family, 3)).toBe(ids[2]);
    expect(familyThings(family)[2]!.word).toBe("Grammi");
    expect(personKey(family, 9)).toBeNull();
  });

  it("has ideas that fit what the family and pictures hold", () => {
    for (const p of PEOPLE_IDEAS) expect(p.name.length).toBeLessThanOrEqual(24);
    for (const t of THING_IDEAS) expect(["things", "animals", "vehicles"]).toContain(t.category);
  });
});
