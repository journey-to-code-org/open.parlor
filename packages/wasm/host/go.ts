// The WASI a module built by Go (GOOS=wasip1) asks for, which is not what a C program asks for:
// Go's runtime wants its arguments and environment, a clock, random bytes (for its own hashing),
// a way to wait, and somewhere to print a panic. It touches no files. None of this reaches the game:
// a Go game keeps to its own seeded numbers and its own tics (see games/commando/sim/game.go), so
// the clock and the random bytes here can be the real ones.

import { Exit } from "./wasi.ts";

const OK = 0;
const EBADF = 8;
const EINVAL = 28;

export interface GoWasiOptions {
  /** The module's memory. Asked for on every call, since growing it replaces the buffer. */
  memory: () => WebAssembly.Memory;
  /** The program's name, which is all Go is told of a command line. */
  name?: string;
  stdout?: (line: string) => void;
  stderr?: (line: string) => void;
}

/** The imports for `wasi_snapshot_preview1`. */
export function goWasi(options: GoWasiOptions): Record<string, (...args: never[]) => number | void> {
  const name = new TextEncoder().encode(`${options.name ?? "game"}\0`);
  const decoder = new TextDecoder();
  const lines: Record<number, string> = { 1: "", 2: "" };
  const view = () => new DataView(options.memory().buffer);
  const bytes = (at: number, length: number) => new Uint8Array(options.memory().buffer, at, length);
  const started = performance.now();

  function print(fd: number, chunk: Uint8Array) {
    const text = lines[fd] + decoder.decode(chunk);
    const whole = text.split("\n");
    lines[fd] = whole.pop() ?? "";
    for (const line of whole) (fd === 1 ? options.stdout : options.stderr)?.(line);
  }

  return {
    args_sizes_get(count: number, size: number) {
      view().setUint32(count, 1, true);
      view().setUint32(size, name.length, true);
      return OK;
    },
    args_get(argv: number, buffer: number) {
      view().setUint32(argv, buffer, true);
      bytes(buffer, name.length).set(name);
      return OK;
    },
    environ_sizes_get(count: number, size: number) {
      view().setUint32(count, 0, true);
      view().setUint32(size, 0, true);
      return OK;
    },
    environ_get() {
      return OK;
    },
    clock_time_get(id: number, _precision: bigint, out: number) {
      // 0 is the time of day; the others are clocks that only count up.
      const ns = id === 0 ? BigInt(Date.now()) * 1_000_000n : BigInt(Math.round((performance.now() - started) * 1e6)) + 1n;
      view().setBigUint64(out, ns, true);
      return OK;
    },
    random_get(at: number, length: number) {
      // getRandomValues takes at most 64 KB at a time.
      for (let done = 0; done < length; done += 65536) crypto.getRandomValues(bytes(at + done, Math.min(65536, length - done)));
      return OK;
    },
    sched_yield() {
      return OK;
    },
    poll_oneoff(subscriptions: number, events: number, count: number, out: number) {
      // A page can't wait. Go only asks this when it has nothing to do until a timer, which a game
      // that runs one step a call never does; answer every subscription at once, as if the time had
      // come, so that it carries on rather than hangs.
      if (count === 0) return EINVAL;
      const memory = view();
      for (let i = 0; i < count; i++) {
        const sub = subscriptions + i * 48;
        const event = events + i * 32;
        memory.setBigUint64(event, memory.getBigUint64(sub, true), true);
        memory.setUint16(event + 8, 0, true);
        memory.setUint8(event + 10, memory.getUint8(sub + 8));
        for (let k = 11; k < 32; k++) memory.setUint8(event + k, 0);
      }
      memory.setUint32(out, count, true);
      return OK;
    },
    fd_write(fd: number, iovs: number, count: number, out: number) {
      if (fd !== 1 && fd !== 2) return EBADF;
      const memory = view();
      let total = 0;
      for (let i = 0; i < count; i++) {
        const at = memory.getUint32(iovs + i * 8, true);
        const length = memory.getUint32(iovs + i * 8 + 4, true);
        print(fd, bytes(at, length).slice());
        total += length;
      }
      view().setUint32(out, total, true);
      return OK;
    },
    proc_exit(code: number) {
      for (const fd of [1, 2]) if (lines[fd]) print(fd, new Uint8Array([0x0a]));
      throw new Exit(code);
    },
  } as Record<string, (...args: never[]) => number | void>;
}
