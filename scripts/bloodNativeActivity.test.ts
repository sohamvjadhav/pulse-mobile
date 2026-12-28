import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { upsertBloodActivity, appendGradleBuild, ACTION_NAME } = require("../plugins/withBloodNativeActivity.js");

describe("Blood native activity config", () => {
  it("adds an idempotent NativeActivity without changing the Expo launcher", () => {
    const launcher = {
      $: { "android:name": ".MainActivity", "android:exported": "true" },
      "intent-filter": [{ action: [{ $: { "android:name": "android.intent.action.MAIN" } }], category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }] }],
    };
    const manifest = { manifest: { application: [{ activity: [launcher] }] } };
    upsertBloodActivity(manifest);
    const once = JSON.stringify(manifest);
    upsertBloodActivity(manifest);
    expect(JSON.stringify(manifest)).toBe(once);
    expect(manifest.manifest.application[0].activity).toHaveLength(2);
    expect(manifest.manifest.application[0].activity[0]).toEqual(launcher);
    expect(manifest.manifest.application[0].activity[1]).toMatchObject({
      $: { "android:name": "android.app.NativeActivity", "android:exported": "true" },
      "meta-data": [{ $: { "android:name": "android.app.lib_name", "android:value": "pulse_blood" } }],
    });
    expect(manifest.manifest.application[0].activity[1]["intent-filter"][0].action[0].$["android:name"]).toBe(ACTION_NAME);
  });

  it("wires the generated ARM64 Blood cdylib into preBuild", () => {
    const base = "plugins { id 'com.android.application' }\n";
    const first = appendGradleBuild(base, {
      projectRoot: "/pulse-mobile",
      packageDir: "../handoff/pui/android_app",
      ndkVersion: "29.0.14297000",
    });
    expect(first).toContain("compilePulseBlood");
    expect(first).toContain("--target");
    expect(first).toContain("android-arm64");
    expect(first).toContain("arm64-v8a/libpulse_blood.so");
    expect(first).toContain("/handoff/pui/android_app");
    expect(first).toContain("inputs.dir(new File(pulseBloodWorkspaceDir, \"app\"))");
    expect(appendGradleBuild(first, { projectRoot: "/other", packageDir: "other" })).toBe(first);
  });
});
