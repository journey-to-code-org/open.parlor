// What a call says while it connects, shared by Peekaboo and Forehead (src/call/link.ts).
import { describe, expect, it } from "vitest";
import { hasRelay, kindOf, linkWords, noteKind, startLink, STUCK_MS } from "../src/call/link";

describe("a call that isn't up yet", () => {
  const link = { state: "connecting" as const, since: 1000, route: null, mine: ["host", "srflx"], theirs: ["host"] };
  it("says it is connecting, then that it can't, and why", () => {
    expect(linkWords({ ...link, state: "connected" }, "Wife", false, 99_000)).toBeNull();
    expect(linkWords(link, "Wife", false, 2000)).toMatchObject({ title: "Connecting to Wife…", stuck: false, why: null });
    const stuck = linkWords(link, "Wife", false, 1000 + STUCK_MS)!;
    expect(stuck).toMatchObject({ title: "Can't connect to Wife", stuck: true });
    expect(stuck.why).toMatch(/no relay server/);
    expect(stuck.details).toBe("Ways this device found: on this network, through the internet. Ways Wife's device found: on this network. This parlor has no relay server (TURN).");
    // Peekaboo's other end is a phone, not a person's device.
    expect(linkWords({ ...link, theirs: [] }, "the other phone", false, 1000 + STUCK_MS, "the other phone")!.why).toBe("Nothing has come back from the other phone yet. If they're on the call, try again.");
    expect(linkWords({ ...link, state: "failed" }, "Wife", true, 2000)!.why).toMatch(/even through the parlor's relay/);
    expect(linkWords({ ...link, theirs: [] }, "Wife", false, 1000 + STUCK_MS)!.why).toMatch(/Nothing has come back/);
  });
});

describe("a call's addresses", () => {
  it("are noted by kind, each once", () => {
    expect(kindOf("candidate:1 1 udp 2122260223 192.168.1.20 54321 typ host generation 0")).toBe("host");
    expect(kindOf("candidate:2 1 udp 1686052607 203.0.113.5 40000 typ srflx raddr 0.0.0.0 rport 0")).toBe("srflx");
    expect(kindOf("")).toBeNull();
    const a = startLink(5);
    const b = noteKind(a, "mine", "x typ host");
    expect(b.mine).toEqual(["host"]);
    expect(noteKind(b, "mine", "y typ host")).toBe(b);
    expect(noteKind(b, "theirs", "nonsense")).toBe(b);
  });

  it("know whether there is a relay", () => {
    expect(hasRelay([{ urls: "stun:stun.l.google.com:19302" }])).toBe(false);
    expect(hasRelay([{ urls: ["stun:a.test", "turns:b.test:443"] }])).toBe(true);
  });
});
