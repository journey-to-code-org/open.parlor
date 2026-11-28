// How a video call's connection is doing, shared by the games with calls (Peekaboo, Forehead):
// connecting, connected and which way, or stuck, with the likely reason in words.

/** How a connection to another device is doing. */
export interface Link {
  state: "connecting" | "connected" | "failed";
  /** Since when it has been trying (kept across retries), or since when it has been connected. */
  since: number;
  /** Once connected, which way: on this network, through the internet, or through a relay server. */
  route: "here" | "internet" | "relay" | null;
  /** The kinds of address each side found for this connection: "host" (on this network), "srflx" (as the internet sees it), "relay". */
  mine: string[];
  theirs: string[];
}

/** A connection that has only just started. */
export const startLink = (now = Date.now()): Link => ({ state: "connecting", since: now, route: null, mine: [], theirs: [] });

/** The kind of address in an ICE candidate line ("… typ host …"). */
export const kindOf = (candidate: string | undefined) => /\btyp (\w+)/.exec(candidate ?? "")?.[1] ?? null;

/** The link with that kind of address noted for one side, or the same link if it was already there. */
export function noteKind(link: Link, side: "mine" | "theirs", candidate: string | undefined): Link {
  const kind = kindOf(candidate);
  return kind && !link[side].includes(kind) ? { ...link, [side]: [...link[side], kind] } : link;
}

/** Whether these ICE servers include a relay (TURN), for devices that can't reach each other. */
export const hasRelay = (ice: RTCIceServer[]) => ice.some((server) => [server.urls].flat().some((url) => /^turns?:/.test(url)));

/** Which way a connection that is up goes, from the pair of addresses it settled on; null if it can't tell. */
export async function routeOf(pc: RTCPeerConnection): Promise<Link["route"]> {
  try {
    const stats = await pc.getStats();
    let pair: { localCandidateId?: string; remoteCandidateId?: string } | undefined;
    stats.forEach((r) => {
      if (r.type === "transport" && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId);
    });
    stats.forEach((r) => {
      if (!pair && r.type === "candidate-pair" && r.nominated && r.state === "succeeded") pair = r;
    });
    if (!pair) return null;
    const kinds = [stats.get(pair.localCandidateId ?? "")?.candidateType, stats.get(pair.remoteCandidateId ?? "")?.candidateType];
    return kinds.includes("relay") ? "relay" : kinds.includes("srflx") ? "internet" : "here";
  } catch {
    return null;
  }
}

/** After this long trying, a connection is called stuck and the player is told why it might be. */
export const STUCK_MS = 15_000;

const ADDRESS: Record<string, string> = { host: "on this network", srflx: "through the internet", prflx: "through the internet", relay: "through a relay" };
const kinds = (list: string[]) => (list.length ? [...new Set(list.map((k) => ADDRESS[k] ?? k))].join(", ") : "nothing yet");

/**
 * What to say about a connection to `name` (whose device is called `device`), if anything: nothing once it's up. One trying for STUCK_MS, or one
 * that failed, is stuck: the likeliest reason is a network that won't let two devices reach each
 * other, which only a relay server (TURN) gets round.
 */
export function linkWords(link: Link, name: string, relay: boolean, now: number, device = `${name}'s device`): { title: string; why: string | null; stuck: boolean; details: string } | null {
  if (link.state === "connected") return null;
  const details = `Ways this device found: ${kinds(link.mine)}. Ways ${device} found: ${kinds(link.theirs)}. ${relay ? "This parlor has a relay server." : "This parlor has no relay server (TURN)."}`;
  const stuck = link.state === "failed" || now - link.since >= STUCK_MS;
  if (!stuck) return { title: `Connecting to ${name}…`, why: null, stuck, details };
  const why = !link.theirs.length
    ? `Nothing has come back from ${device} yet. If they're on the call, try again.`
    : relay
      ? "Your devices can't reach each other, even through the parlor's relay. A guest or work network can block calls."
      : "Your network may be keeping your devices from reaching each other directly, and this parlor has no relay server for that. On one wifi, try a phone on mobile data.";
  return { title: `Can't connect to ${name}`, why, stuck, details };
}
