// The Android app's link to the site: /.well-known/assetlinks.json, only once it's set up.
import { describe, expect, it } from "vitest";
import { createAndroid } from "../src/android.js";

const KEY = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, "0").toUpperCase()).join(":");
const ask = (a: ReturnType<typeof createAndroid>, path = "/.well-known/assetlinks.json") => a.fetch(new Request(`https://parlor.test${path}`));

describe("the Android app's asset links", () => {
  it("names the app and its keys", async () => {
    const a = createAndroid({ package: "dev.mnix.parlor", fingerprints: [KEY.toLowerCase(), "not a key"] });
    const response = ask(a)!;
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "dev.mnix.parlor", sha256_cert_fingerprints: [KEY] } }]);
    expect(ask(a, "/.well-known/other")).toBeNull();
  });

  it("is a 404 until there's a package and a key", () => {
    expect(ask(createAndroid())!.status).toBe(404);
    expect(ask(createAndroid({ package: "dev.mnix.parlor" }))!.status).toBe(404);
    expect(ask(createAndroid({ package: "not a package", fingerprints: [KEY] }))!.status).toBe(404);
  });
});
