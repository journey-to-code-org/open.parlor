// Flying together: every device flies its own ship and tells the others where it is, many times a
// second, through one of the parlor's meets (/wasm/meet/<name>, the relay Road to the Shootout's
// races use). The meet only passes messages on; the device that opened the flight is its host, and
// in a mission the host is the one that runs the raiders and says what was destroyed.
//
// Every message is a line of JSON with a `t`. The meet adds `from` (the sender's id) and passes it
// to everyone else, or to the one member named in `to`.

export type FlightMode = "coop" | "dogfight";

/** What the host says about the flight before it starts. */
export interface Lobby { t: "lobby"; mode: FlightMode; mission: string; flying: boolean }
/** Everyone, go: the host's choice of place and mode. */
export interface Start { t: "start"; mode: FlightMode; mission: string }

export interface Member { id: number; name: string }

/** A four-letter code, in letters nobody mistakes for others. */
export function newCode(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz";
  let code = "";
  for (let i = 0; i < 4; i++) code += letters[Math.floor(Math.random() * letters.length)];
  return code;
}
export const cleanCode = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "").slice(0, 4);

/** The link that brings someone into this flight. */
export const joinLink = (code: string) => `${location.origin}${location.pathname}?skyrift=join&code=${code}`;

export class Flight {
  private socket: WebSocket | null = null;
  me = 0;
  readonly members = new Map<number, string>();
  /** Whatever anyone says, after the meet's own messages are dealt with. */
  onMessage: (from: number, message: Record<string, unknown>) => void = () => {};
  onMembers: () => void = () => {};
  onJoin: (id: number) => void = () => {};
  onLeft: (id: number) => void = () => {};
  onClose: (why: string) => void = () => {};
  private closed = false;
  private queued: string[] = [];

  /** `room` names the meet: Skyrift's are sky-<code>; another game can have its own. */
  constructor(readonly code: string, private name: string, private room = "sky") {}

  open(): Promise<void> {
    return new Promise((resolve, reject) => {
      const scheme = location.protocol === "https:" ? "wss" : "ws";
      let socket: WebSocket;
      try {
        socket = new WebSocket(`${scheme}://${location.host}/wasm/meet/${this.room}-${this.code}`);
      } catch (e) {
        reject(e);
        return;
      }
      this.socket = socket;
      let ready = false;
      socket.onopen = () => socket.send(JSON.stringify({ t: "hello", name: this.name || "Pilot" }));
      socket.onmessage = (e) => {
        let m: Record<string, unknown>;
        try { m = JSON.parse(String(e.data)) as Record<string, unknown>; } catch { return; }
        if (m.t === "you") {
          this.me = Number(m.id);
          for (const x of (m.members as Member[]) ?? []) this.members.set(x.id, x.name);
          ready = true;
          for (const q of this.queued) socket.send(q);
          this.queued = [];
          this.onMembers();
          resolve();
          return;
        }
        if (m.t === "full") { this.onClose("That flight is full."); return; }
        if (m.t === "join") { this.members.set(Number(m.id), String(m.name ?? "Pilot")); this.onJoin(Number(m.id)); this.onMembers(); return; }
        if (m.t === "left") { this.members.delete(Number(m.id)); this.onLeft(Number(m.id)); this.onMembers(); return; }
        this.onMessage(Number(m.from), m);
      };
      socket.onclose = (e) => {
        if (!ready) reject(new Error(e.reason || "Couldn't reach the parlor."));
        if (!this.closed) this.onClose(e.reason || "Lost the connection to the parlor.");
      };
      socket.onerror = () => {};
    });
  }

  /** Say something to everyone, or to one member. */
  send(message: Record<string, unknown>, to?: number) {
    const text = JSON.stringify(to === undefined ? message : { ...message, to });
    if (this.socket?.readyState === WebSocket.OPEN && this.me) this.socket.send(text);
    else this.queued.push(text);
  }

  close() {
    this.closed = true;
    this.socket?.close();
    this.socket = null;
  }
}

// Numbers on the wire are rounded: a tenth of a metre is plenty, and keeps messages short.
export const r1 = (v: number) => Math.round(v * 10) / 10;
export const r3 = (v: number) => Math.round(v * 1000) / 1000;
