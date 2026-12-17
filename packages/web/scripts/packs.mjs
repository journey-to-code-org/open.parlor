// Sorting the app's files into what is always kept for playing offline (the core) and what goes
// with each kind of game (a pack), from the manifest Vite writes. A pack is named in
// src/offline/packs.json by the screens it is for; its files are those screens' own, and whatever
// they bring with them that the core doesn't already have. A file two packs share is in both, so
// it is kept while either is. A pack can also claim files the build copies as they are (public/),
// by a pattern for their paths under dist (`files`): a game's pictures, say.
//
// Anything nobody claims goes in the core: a file is never left out by accident.

/**
 * Files of the app that are never kept for playing offline: they belong to games that need the
 * internet anyway. Forehead's face detector is eleven megabytes, and would otherwise be kept on
 * every device that visits.
 */
export const ONLINE_ONLY = [/(^|\/)vision_wasm[a-z_]*internal[^/]*\.(js|wasm)$/, /\.tflite$/];
export const keptOffline = (file) => !ONLINE_ONLY.some((pattern) => pattern.test(file));

/** Every file a chunk needs to run: its own, its styles, its workers, and the same of every chunk it imports outright. */
export function closure(manifest, key, seen = new Set()) {
  const chunk = manifest[key];
  if (!chunk || seen.has(key)) return [];
  seen.add(key);
  return [chunk.file, ...(chunk.css ?? []), ...(chunk.assets ?? []), ...(chunk.imports ?? []).flatMap((next) => closure(manifest, next, seen))];
}

/**
 * `files`: everything to be kept (paths under dist). Returns the core's files and each pack's, all
 * sorted. A pack whose screens the manifest doesn't know is an error: the list has gone stale.
 */
export function sortFiles(manifest, packs, files) {
  const all = new Set(files);
  const keys = Object.keys(manifest);
  const claimed = new Map(
    packs.map((pack) => {
      const match = pack.match ? new RegExp(pack.match) : null;
      const entries = [...(pack.entries ?? []), ...(match ? keys.filter((key) => match.test(key)) : [])];
      const missing = (pack.entries ?? []).filter((key) => !manifest[key]);
      if (missing.length) throw new Error(`packs: "${pack.id}" names ${missing.join(", ")}, which the build doesn't have`);
      if (!entries.length) throw new Error(`packs: "${pack.id}" has nothing in it`);
      return [pack.id, { entries, files: pack.files ? new RegExp(pack.files) : null }];
    }),
  );
  const packed = new Set([...claimed.values()].flatMap((c) => c.entries));
  // The core: the page itself and what it imports outright, and every screen fetched later that no pack has claimed.
  const core = new Set();
  for (const key of keys) {
    const chunk = manifest[key];
    if (chunk.isEntry || (chunk.isDynamicEntry && !packed.has(key))) for (const file of closure(manifest, key)) core.add(file);
  }
  const out = {};
  const inPack = new Set();
  // Files a pack claims by their path are that pack's, and not the core's, whatever else they are.
  const byPath = (file) => [...claimed.values()].some((c) => c.files?.test(file));
  for (const file of [...core]) if (byPath(file)) core.delete(file);
  for (const [id, { entries, files: pattern }] of claimed) {
    const own = new Set([...entries.flatMap((key) => closure(manifest, key)), ...(pattern ? files.filter((file) => pattern.test(file)) : [])].filter((file) => !core.has(file) && all.has(file)));
    out[id] = [...own].sort();
    for (const file of own) inPack.add(file);
  }
  for (const file of files) if (!inPack.has(file)) core.add(file);
  return { core: [...core].filter((file) => all.has(file)).sort(), packs: out };
}
