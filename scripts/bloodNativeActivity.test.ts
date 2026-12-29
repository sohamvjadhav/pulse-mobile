import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { upsertBloodActivity, upsertRationaleActivity, makeLauncher, stripReactNativeStartup, appendGradleBuild, ACTION_NAME } = require("../plugins/withBloodNativeActivity.js");

describe("Blood native activity config", () => {
  it("registers a mod that stops React Native from starting and installs the crash guard", () => {
    const config = { mods: {} };
    const result = stripReactNativeStartup(config);
    expect(typeof result.mods.android?.dangerous).toBe("function");
  });

  it("adds an idempotent Blood activity and takes the launcher over from the Expo one", () => {
    const launcher = {
      $: { "android:name": ".MainActivity", "android:exported": "true" },
      "intent-filter": [{ action: [{ $: { "android:name": "android.intent.action.MAIN" } }], category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }] }],
    };
    const manifest = { manifest: { application: [{ activity: [launcher] }] } };
    upsertBloodActivity(manifest);
    upsertRationaleActivity(manifest);
    makeLauncher(manifest);
    const once = JSON.stringify(manifest);
    upsertBloodActivity(manifest);
    upsertRationaleActivity(manifest);
    makeLauncher(manifest);
    expect(JSON.stringify(manifest)).toBe(once);

    const activities = manifest.manifest.application[0].activity;
    expect(activities).toHaveLength(3);
    const blood = activities[1];
    const rationale = activities[2];
    expect(rationale.$["android:name"]).toBe("app.pulse.hc.PermissionsRationaleActivity");
    expect(rationale["intent-filter"][0].action[0].$["android:name"]).toBe(
      "androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE",
    );
    expect(blood).toMatchObject({
      $: { "android:name": "app.pulse.hc.PulseActivity", "android:exported": "true" },
      "meta-data": [{ $: { "android:name": "android.app.lib_name", "android:value": "pulse_blood" } }],
    });
    expect(blood["intent-filter"][0].action[0].$["android:name"]).toBe(ACTION_NAME);

    // The icon opens Blood. The React Native activity keeps MAIN but loses LAUNCHER: still startable by an explicit
    // intent, no second icon in the drawer.
    const categories = (blood["intent-filter"] ?? []).flatMap((f: any) => (f.category ?? []).map((c: any) => c.$["android:name"]));
    expect(categories).toContain("android.intent.category.LAUNCHER");
    const rnCategories = (activities[0]["intent-filter"] ?? []).flatMap((f: any) => (f.category ?? []).map((c: any) => c.$["android:name"]));
    expect(rnCategories).not.toContain("android.intent.category.LAUNCHER");
    expect(activities[0]["intent-filter"][0].action[0].$["android:name"]).toBe("android.intent.action.MAIN");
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
