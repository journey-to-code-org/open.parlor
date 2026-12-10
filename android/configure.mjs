#!/usr/bin/env node
// Points the Android app at the parlor's address (and, if asked, another package name): fills in
// twa-manifest.json, then says what to set on the server. No dependencies.
//
//   node android/configure.mjs --host parlor.example.com [--package dev.mnix.parlor]
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("./twa-manifest.json", import.meta.url);
const args = Object.fromEntries(process.argv.slice(2).join(" ").split("--").filter(Boolean).map((a) => a.trim().split(/\s+/)));
const host = String(args.host ?? "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) {
  console.error("Give the parlor's address: node android/configure.mjs --host parlor.example.com");
  process.exit(1);
}
const text = readFileSync(file, "utf8");
const was = JSON.parse(text).host;
const manifest = JSON.parse(text.split(was).join(host));
if (args.package) {
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(args.package)) {
    console.error("A package name is like dev.mnix.parlor: lower case, dots between.");
    process.exit(1);
  }
  manifest.packageId = args.package;
}
writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`twa-manifest.json now points at https://${host}/ as ${manifest.packageId}.`);
console.log("\nOn the server, once you have the signing key's fingerprint (keytool -list -v ...):");
console.log(`  CARDROOM_ANDROID_PACKAGE=${manifest.packageId}`);
console.log("  CARDROOM_ANDROID_FINGERPRINTS=AA:BB:...   (comma-separate the upload key's and Play's app signing key's)");
