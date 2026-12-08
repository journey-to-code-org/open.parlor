// The Android app (android/ at the repo's root): a Trusted Web Activity, the parlor itself shown
// full-screen by Chrome. Android only shows it without an address bar once this site says the app
// is its own: /.well-known/assetlinks.json names the app's package and the fingerprint of the key
// it's signed with (Digital Asset Links).
//
//   CARDROOM_ANDROID_PACKAGE        the app's package name (android/twa-manifest.json, packageId)
//   CARDROOM_ANDROID_FINGERPRINTS   its signing keys' SHA-256 fingerprints, comma-separated: the
//                                   upload key's and, once the app is on Google Play, Play's app signing key's
//
// Without them, the address answers 404 and the app opens with Chrome's bar at the top.

export interface AndroidOptions {
  package?: string;
  fingerprints?: string[];
}

/** A SHA-256 fingerprint as keytool and the Play Console print it: 32 bytes, colon-separated hex. */
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
const PACKAGE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;

export function createAndroid({ package: pkg, fingerprints = [] }: AndroidOptions = {}) {
  const keys = fingerprints.map((f) => f.trim().toUpperCase()).filter((f) => FINGERPRINT.test(f));
  const enabled = !!pkg && PACKAGE.test(pkg) && keys.length > 0;
  const body = enabled ? JSON.stringify([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: keys } }]) : "";
  return {
    enabled,
    fetch(request: Request): Response | null {
      if (new URL(request.url).pathname !== "/.well-known/assetlinks.json") return null;
      if (!enabled) return new Response(JSON.stringify({ error: "No Android app is linked to this parlor." }), { status: 404, headers: { "content-type": "application/json" } });
      return new Response(body, { headers: { "content-type": "application/json", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } });
    },
  };
}
