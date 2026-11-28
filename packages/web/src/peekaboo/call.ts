// Peekaboo's video call: one parent with the baby, the other anywhere. Camera, microphone and the
// shared board go browser to browser over WebRTC; the parlor's server only carries the handshake
// between them (packages/server/src/calls.ts).
//
// The side that starts the call ("a", with the baby) always makes the offer; the side that joins
// ("b") answers. When b joins again (a reload, another phone), or the connection fails, a offers
// again on a new connection, numbered, so a late message for an old one is ignored.
//
// The handshake goes one message at a time, in order: sent side by side, an address could reach the
// server before the offer it belongs to and be thrown away. How the connection is doing (`link`) is
// there for the screen to say: connecting, or stuck and why (src/call/link.ts).
import { hasRelay, noteKind, routeOf, startLink, type Link } from "../call/link";

export type CallState = "waiting" | "connecting" | "connected" | "reconnecting" | "ended";
export type Side = "a" | "b";

interface Signal {
  type: "joined" | "offer" | "answer" | "candidate" | "bye";
  gen?: number;
  sdp?: string;
  candidate?: RTCIceCandidateInit | null;
  rejoin?: boolean;
}

interface Ticket {
  code: string;
  side: Side;
  token: string;
  ice: RTCIceServer[];
}

/** The largest piece sent over the board's channel at once (browsers take about 256 KB; this stays well under). */
const PIECE = 60_000;
interface Piece {
  __piece: string;
  i: number;
  n: number;
  s: string;
}

const error = async (r: Response) => ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `The server said ${r.status}`;

/** The link the other parent opens to join. */
export const joinLink = (code: string) => {
  const url = new URL(location.href);
  url.search = "?peekaboo=join";
  url.hash = code;
  return url.href;
};

/** Camera and microphone, or as much of them as there is leave to use. */
async function media(): Promise<{ stream: MediaStream; note: string | null }> {
  const md = navigator.mediaDevices;
  if (!md?.getUserMedia) return { stream: new MediaStream(), note: "This browser can't use a camera here (it needs a secure https address)." };
  try {
    return {
      stream: await md.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }),
      note: null,
    };
  } catch {
    try {
      return { stream: await md.getUserMedia({ audio: true }), note: "No camera: the call is sound only from this side." };
    } catch {
      return { stream: new MediaStream(), note: "No camera or microphone: the board is shared, but there's no picture or sound from this side." };
    }
  }
}

export class PeekabooCall<M = unknown> {
  state: CallState;
  remote: MediaStream | null = null;
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private gen = 0;
  private after = 0;
  private stopped = false;
  private pending: RTCIceCandidateInit[] = [];
  /** Addresses for an offer that hasn't arrived yet, by its number. */
  private early: { gen: number; candidate: RTCIceCandidateInit }[] = [];
  /** Handshake messages go one at a time, so they reach the server in the order they were made. */
  private queue: Promise<unknown> = Promise.resolve();
  /** How the connection to the other phone is doing, once there is one to make. */
  link: Link | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private listeners = { state: new Set<(s: CallState) => void>(), remote: new Set<(s: MediaStream | null) => void>(), message: new Set<(m: M) => void>(), open: new Set<() => void>(), link: new Set<(l: Link | null) => void>() };

  private constructor(
    private readonly ticket: Ticket,
    readonly local: MediaStream,
    /** Why there's no camera or microphone, if there isn't. */
    readonly note: string | null,
  ) {
    this.state = ticket.side === "a" ? "waiting" : "connecting";
    void this.hear();
  }

  get code() {
    return this.ticket.code;
  }
  get side() {
    return this.ticket.side;
  }
  get open() {
    return this.channel?.readyState === "open";
  }
  /** Whether the parlor gave this call a relay server (TURN), for phones that can't reach each other. */
  get relay() {
    return hasRelay(this.ticket.ice);
  }

  /** Start the connection over: the caller offers again, or the joiner asks it to. */
  reconnect() {
    if (this.stopped) return;
    if (this.retry) clearTimeout(this.retry);
    this.setLink(null);
    if (this.ticket.side === "a") void this.offer();
    else void this.say({ type: "joined", rejoin: true });
  }

  private setLink(link: Link | null) {
    this.link = link;
    this.listeners.link.forEach((l) => l(link));
  }
  private noteAddress(side: "mine" | "theirs", candidate: string | undefined) {
    if (!this.link) return;
    const noted = noteKind(this.link, side, candidate);
    if (noted !== this.link) this.setLink(noted);
  }

  /** Start a call, from the device with the baby. */
  static async start<M>(): Promise<PeekabooCall<M>> {
    const { stream, note } = await media();
    const r = await fetch("/calls", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
    if (!r?.ok) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error(r ? await error(r) : "Couldn't reach the parlor's server: a call needs the internet.");
    }
    return new PeekabooCall<M>((await r.json()) as Ticket, stream, note);
  }

  /** Join a call from its link. */
  static async join<M>(code: string): Promise<PeekabooCall<M>> {
    const { stream, note } = await media();
    const r = await fetch(`/calls/${encodeURIComponent(code)}/join`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
    if (!r?.ok) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error(r ? await error(r) : "Couldn't reach the parlor's server: a call needs the internet.");
    }
    return new PeekabooCall<M>((await r.json()) as Ticket, stream, note);
  }

  on(event: "state", heard: (s: CallState) => void): () => void;
  on(event: "remote", heard: (s: MediaStream | null) => void): () => void;
  on(event: "message", heard: (m: M) => void): () => void;
  on(event: "open", heard: () => void): () => void;
  on(event: "link", heard: (l: Link | null) => void): () => void;
  on(event: keyof PeekabooCall["listeners"], heard: (x: never) => void) {
    const set = this.listeners[event] as Set<typeof heard>;
    set.add(heard);
    return () => set.delete(heard);
  }

  /** Send to the other end. A big message (photos) goes in pieces, put back together there. */
  send(message: M) {
    if (this.channel?.readyState !== "open") return;
    const text = JSON.stringify(message);
    try {
      if (text.length <= PIECE) return this.channel.send(text);
      const id = Math.random().toString(36).slice(2);
      const n = Math.ceil(text.length / PIECE);
      for (let i = 0; i < n; i++) this.channel.send(JSON.stringify({ __piece: id, i, n, s: text.slice(i * PIECE, (i + 1) * PIECE) }));
    } catch {}
  }

  setMicrophone(on: boolean) {
    this.local.getAudioTracks().forEach((t) => (t.enabled = on));
  }
  setCamera(on: boolean) {
    this.local.getVideoTracks().forEach((t) => (t.enabled = on));
  }

  async hangUp() {
    if (this.stopped) return;
    this.finish();
    await fetch(`/calls/${this.ticket.code}/end`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ side: this.ticket.side, token: this.ticket.token }), keepalive: true }).catch(() => {});
  }

  private finish() {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    this.local.getTracks().forEach((t) => t.stop());
    this.channel?.close();
    this.pc?.close();
    this.pc = null;
    this.setLink(null);
    this.setRemote(null);
    this.setState("ended");
  }

  private setState(s: CallState) {
    if (this.state === s) return;
    this.state = s;
    this.listeners.state.forEach((l) => l(s));
  }
  private setRemote(s: MediaStream | null) {
    this.remote = s;
    this.listeners.remote.forEach((l) => l(s));
  }

  private say(message: Signal) {
    const send = () => fetch(`/calls/${this.ticket.code}/say`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ side: this.ticket.side, token: this.ticket.token, message }) }).catch(() => {});
    const sent = this.queue.then(send, send);
    this.queue = sent;
    return sent;
  }

  /** Listen for the other side's handshake, for as long as the call lasts. */
  private async hear() {
    let quietFor = 0;
    while (!this.stopped) {
      const r = await fetch(`/calls/${this.ticket.code}/hear?side=${this.ticket.side}&token=${this.ticket.token}&after=${this.after}`, { cache: "no-store" }).catch(() => null);
      if (this.stopped) return;
      if (!r) {
        // No connection to the server just now: the call itself may still be fine. Try again soon.
        await new Promise((w) => setTimeout(w, Math.min(10_000, 1000 * ++quietFor)));
        continue;
      }
      quietFor = 0;
      if (r.status === 403 || r.status === 404) return this.finish(); // the call ended, or someone else took this side
      if (!r.ok) {
        await new Promise((w) => setTimeout(w, 2000));
        continue;
      }
      const { messages, next } = (await r.json()) as { messages: Signal[]; next: number };
      this.after = next;
      for (const m of messages) await this.handle(m).catch(() => {});
    }
  }

  private async handle(m: Signal) {
    if (m.type === "bye") return this.finish();
    if (m.type === "joined" && this.ticket.side === "a") return this.offer();
    if (m.type === "offer" && this.ticket.side === "b" && m.sdp && m.gen) {
      this.gen = m.gen;
      const pc = this.connect();
      // Any of its addresses that came first.
      this.pending.push(...this.early.filter((e) => e.gen === m.gen).map((e) => e.candidate));
      this.early = this.early.filter((e) => e.gen > m.gen!);
      await pc.setRemoteDescription({ type: "offer", sdp: m.sdp });
      await this.flush(pc);
      await pc.setLocalDescription(await pc.createAnswer());
      await this.say({ type: "answer", gen: this.gen, sdp: pc.localDescription!.sdp });
      return;
    }
    if (m.type === "answer" && this.ticket.side === "a" && m.gen === this.gen && this.pc && m.sdp) {
      await this.pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
      await this.flush(this.pc);
      return;
    }
    if (m.type === "candidate" && m.candidate && m.gen && m.gen > this.gen && this.ticket.side === "b") {
      // An address for an offer still on its way: kept for it.
      if (this.early.length < 100) this.early.push({ gen: m.gen, candidate: m.candidate });
      return;
    }
    if (m.type === "candidate" && m.gen === this.gen && m.candidate) {
      this.noteAddress("theirs", m.candidate.candidate);
      if (this.pc?.remoteDescription) await this.pc.addIceCandidate(m.candidate).catch(() => {});
      else this.pending.push(m.candidate);
    }
  }

  private async flush(pc: RTCPeerConnection) {
    for (const c of this.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
  }

  /** A new connection, in place of any before it. */
  private connect(): RTCPeerConnection {
    this.pc?.close();
    this.pending = [];
    const gen = this.gen;
    const pc = new RTCPeerConnection({ iceServers: this.ticket.ice });
    this.pc = pc;
    // A retry keeps counting from when it first started trying.
    this.setLink({ ...startLink(), since: this.link && this.link.state !== "connected" ? this.link.since : Date.now() });
    for (const track of this.local.getTracks()) pc.addTrack(track, this.local);
    // Receive picture and sound even from a side that has neither to send.
    if (!this.local.getVideoTracks().length) pc.addTransceiver("video", { direction: "recvonly" });
    if (!this.local.getAudioTracks().length) pc.addTransceiver("audio", { direction: "recvonly" });
    pc.addEventListener("icecandidate", (e) => {
      if (!e.candidate || this.pc !== pc) return;
      this.noteAddress("mine", e.candidate.candidate);
      void this.say({ type: "candidate", gen, candidate: e.candidate.toJSON() });
    });
    pc.addEventListener("track", (e) => {
      if (this.pc !== pc) return;
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      if (this.remote !== stream) this.setRemote(stream);
    });
    pc.addEventListener("connectionstatechange", () => {
      if (this.pc !== pc || this.stopped) return;
      if (pc.connectionState === "connected") {
        this.setState("connected");
        if (this.link) this.setLink({ ...this.link, state: "connected", since: Date.now() });
        void routeOf(pc).then((route) => route && this.pc === pc && this.link && this.setLink({ ...this.link, route }));
      } else if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
        this.setState("reconnecting");
        if (pc.connectionState === "failed" && this.link) this.setLink({ ...this.link, state: "failed" });
        // The caller tries again on a new connection; a brief "disconnected" often comes back by itself.
        if (this.ticket.side === "a") {
          if (this.retry) clearTimeout(this.retry);
          this.retry = setTimeout(() => this.pc === pc && pc.connectionState !== "connected" && void this.offer(), pc.connectionState === "failed" ? 500 : 5000);
        }
      }
    });
    if (this.ticket.side === "a") this.useChannel(pc.createDataChannel("board"));
    else pc.addEventListener("datachannel", (e) => this.pc === pc && this.useChannel(e.channel));
    return pc;
  }

  private useChannel(channel: RTCDataChannel) {
    this.channel = channel;
    channel.addEventListener("open", () => this.channel === channel && this.listeners.open.forEach((l) => l()));
    const pieces = new Map<string, string[]>();
    channel.addEventListener("message", (e) => {
      if (this.channel !== channel) return;
      try {
        let m = JSON.parse(String(e.data)) as M | Piece;
        if (m && typeof m === "object" && "__piece" in m) {
          const p = m as Piece;
          if (p.n > 200 || p.i >= p.n) return;
          const got = pieces.get(p.__piece) ?? Array<string>(p.n);
          got[p.i] = p.s;
          pieces.set(p.__piece, got);
          if (got.filter((x) => x !== undefined).length < p.n) return;
          pieces.delete(p.__piece);
          m = JSON.parse(got.join("")) as M;
        }
        this.listeners.message.forEach((l) => l(m as M));
      } catch {}
    });
  }

  private async offer() {
    if (this.stopped) return;
    this.gen++;
    this.setState(this.state === "waiting" ? "connecting" : "reconnecting");
    const pc = this.connect();
    await pc.setLocalDescription(await pc.createOffer());
    await this.say({ type: "offer", gen: this.gen, sdp: pc.localDescription!.sdp });
  }
}
