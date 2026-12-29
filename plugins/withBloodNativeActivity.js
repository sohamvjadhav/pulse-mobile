const path = require("node:path");
const fs = require("node:fs");
const { withAndroidManifest, withAppBuildGradle, withDangerousMod } = require("expo/config-plugins");

const GRADLE_MARKER = "// pulse:blood-native-activity";
// PulseActivity is a NativeActivity subclass in modules/pulse-engine: it reads Health Connect and scores through the
// Blood engine before the native surface opens, then hands the frame to libpulse_blood.so.
const ACTIVITY_NAME = "app.pulse.hc.PulseActivity";
const RATIONALE_NAME = "app.pulse.hc.PermissionsRationaleActivity";
const RATIONALE_ACTION = "androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE";
const LIBRARY_NAME = "pulse_blood";
const ACTION_NAME = "in.portlabs.pulse.OPEN_BLOOD";
const MAIN_ACTION = "android.intent.action.MAIN";
const LAUNCHER_CATEGORY = "android.intent.category.LAUNCHER";

/** Whether an intent-filter is a launcher entry (MAIN plus LAUNCHER). */
const isLauncherFilter = (filter) =>
  (filter.action ?? []).some((item) => item.$?.["android:name"] === MAIN_ACTION) &&
  (filter.category ?? []).some((item) => item.$?.["android:name"] === LAUNCHER_CATEGORY);

/**
 * Makes the Blood activity the one the launcher icon opens, and takes the icon away from every other activity.
 *
 * The React Native activity stays in the manifest and can still be started by an explicit intent; it just is not what
 * tapping Pulse runs. A second MAIN/LAUNCHER activity would otherwise put two icons in the drawer, and Android would
 * leave the choice to whichever the user picked first.
 */
/**
 * Stops the generated application class from starting React Native.
 *
 * Expo asserts that the manifest's application element is MainApplication, so the class cannot be swapped out. Instead
 * the two lines that bring up Hermes, SoLoader and the JS host are removed from its onCreate. The Blood UI needs none
 * of that, and if that startup throws, the app closes on the icon with nothing on screen to say why.
 */
function stripReactNativeStartup(config) {
  return withDangerousMod(config, [
    "android",
    async (c) => {
      const root = path.join(c.modRequest.platformProjectRoot, "app/src/main/java");
      const file = findByName(root, "MainApplication.kt") || findByName(root, "MainApplication.java");
      if (!file) return c;
      const before = fs.readFileSync(file, "utf8");
      let after = before
        .replace(
          /^[ \t]*loadReactNative\(this\)[ \t]*$/m,
          "    // Pulse draws its screens in Blood: React Native is never started, so nothing native or JS runs here.",
        )
        .replace(/^[ \t]*ApplicationLifecycleDispatcher\.onApplicationCreate\(this\)[ \t]*\n/m, "");
      // The crash guard goes in first, before anything else the application does, so an exception thrown by the rest
      // of onCreate is recorded and can be shown on the next launch instead of closing with nothing on screen.
      after = after.replace(
        /(override fun onCreate\(\) \{\n)/,
        "$1    app.pulse.hc.CrashGuard.install(this)\n",
      );
      if (after !== before) fs.writeFileSync(file, after);
      return c;
    },
  ]);
}

/** The first file with this name under root, or null. The package directory is generated, so it is searched, not built. */
function findByName(root, name) {
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name === name) return full;
    }
  }
  return null;
}

/** Health Connect opens this when someone asks why the app wants their data. Without it the permission screen is bare. */
function upsertRationaleActivity(manifest) {
  const application = manifest.manifest?.application?.[0];
  if (!application) throw new Error("[withBloodNativeActivity] Android application is missing");
  const activities = application.activity ?? (application.activity = []);
  const existing = activities.find((item) => item.$?.["android:name"] === RATIONALE_NAME);
  if (existing) return manifest;
  activities.push({
    $: { "android:name": RATIONALE_NAME, "android:exported": "true", "android:theme": "@android:style/Theme.NoTitleBar" },
    "intent-filter": [{ action: [{ $: { "android:name": RATIONALE_ACTION } }] }],
  });
  return manifest;
}

function makeLauncher(manifest) {
  const application = manifest.manifest?.application?.[0];
  if (!application) throw new Error("[withBloodNativeActivity] Android application is missing");
  const blood = (application.activity ?? []).find((item) => item.$?.["android:name"] === ACTIVITY_NAME);
  if (!blood) throw new Error("[withBloodNativeActivity] the Blood activity is missing");

  for (const activity of application.activity ?? []) {
    if (activity === blood) continue;
    for (const filter of activity["intent-filter"] ?? []) {
      filter.category = (filter.category ?? []).filter((item) => item.$?.["android:name"] !== LAUNCHER_CATEGORY);
    }
    activity["intent-filter"] = (activity["intent-filter"] ?? []).filter(
      (filter) => (filter.action ?? []).length > 0 || (filter.category ?? []).length > 0,
    );
  }

  blood["intent-filter"] ??= [];
  if (!blood["intent-filter"].some(isLauncherFilter)) {
    blood["intent-filter"].push({
      action: [{ $: { "android:name": MAIN_ACTION } }],
      category: [{ $: { "android:name": LAUNCHER_CATEGORY } }],
    });
  }
  return manifest;
}

function upsertBloodActivity(manifest) {
  const application = manifest.manifest?.application?.[0];
  if (!application) throw new Error("[withBloodNativeActivity] Android application is missing");
  application.activity ??= [];

  let activity = application.activity.find((item) => item.$?.["android:name"] === ACTIVITY_NAME);
  if (!activity) {
    activity = { $: { "android:name": ACTIVITY_NAME } };
    application.activity.push(activity);
  }
  Object.assign(activity.$, {
    "android:configChanges": "orientation|screenSize|keyboardHidden|keyboard|navigation|screenLayout|uiMode|smallestScreenSize",
    "android:exported": "true",
    "android:screenOrientation": "portrait",
    "android:windowSoftInputMode": "adjustResize",
  });

  activity["meta-data"] ??= [];
  const metadata = { $: { "android:name": "android.app.lib_name", "android:value": LIBRARY_NAME } };
  const metadataIndex = activity["meta-data"].findIndex((item) => item.$?.["android:name"] === "android.app.lib_name");
  if (metadataIndex < 0) activity["meta-data"].push(metadata);
  else activity["meta-data"][metadataIndex] = metadata;

  activity["intent-filter"] ??= [];
  const hasBloodAction = activity["intent-filter"].some((filter) =>
    (filter.action ?? []).some((item) => item.$?.["android:name"] === ACTION_NAME),
  );
  if (!hasBloodAction) {
    activity["intent-filter"].push({
      action: [{ $: { "android:name": ACTION_NAME } }],
      category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
    });
  }
  return manifest;
}

function gradleSnippet(packageDirFromProject, ndkVersion) {
  const packageLiteral = JSON.stringify(packageDirFromProject);
  const ndkVersionLiteral = JSON.stringify(ndkVersion);
  return `\n${GRADLE_MARKER}\n` +
    `def pulseBloodPackageDir = new File(rootProject.projectDir.parentFile, ${packageLiteral})\n` +
    `def pulseBloodWorkspaceDir = pulseBloodPackageDir.parentFile\n` +
    `def pulseBloodJniRoot = file("$buildDir/generated/pulseBlood/jniLibs")\n` +
    `def pulseBloodOutput = new File(pulseBloodJniRoot, "arm64-v8a/lib${LIBRARY_NAME}.so")\n` +
    `android { sourceSets { main { jniLibs.srcDir(pulseBloodJniRoot) } } }\n` +
    `tasks.register("compilePulseBlood", Exec) {\n` +
    `    inputs.dir(pulseBloodPackageDir)\n` +
    `    inputs.dir(new File(pulseBloodWorkspaceDir, "app"))\n` +
    `    inputs.dir(new File(pulseBloodWorkspaceDir, "ui"))\n` +
    `    inputs.file(new File(pulseBloodWorkspaceDir, "workspace.blood"))\n` +
    `    outputs.file(pulseBloodOutput)\n` +
    `    workingDir(pulseBloodPackageDir)\n` +
    `    doFirst {\n` +
    `        if (!pulseBloodPackageDir.isDirectory()) throw new GradleException("Pulse Blood package not found: $pulseBloodPackageDir")\n` +
    `        pulseBloodOutput.parentFile.mkdirs()\n` +
    `        def blood = System.getenv("BLOOD_BIN") ?: new File(System.getProperty("user.home"), ".blood/bin/blood").absolutePath\n` +
    `        if (!new File(blood).exists()) {\n` +
    `            // A fresh runner has no Blood toolchain: install the pinned version here, so the build works from the repo alone.\n` +
    `            def installer = File.createTempFile("blood-install", ".sh")\n` +
    `            installer.deleteOnExit()\n` +
    `            installer.text = new URL("https://blood-lang.org/install.sh").text\n` +
    `            def proc = ["sh", installer.absolutePath, "--version", "0.0.25"].execute()\n` +
    `            proc.waitForProcessOutput(System.out, System.err)\n` +
    `            if (proc.exitValue() != 0 || !new File(blood).exists()) throw new GradleException("Blood toolchain install failed")\n` +
    `        }\n` +
    `        def sdk = System.getenv("ANDROID_HOME") ?: System.getenv("ANDROID_SDK_ROOT") ?: new File(System.getProperty("user.home"), "Library/Android/sdk").absolutePath\n` +
    `        def ndkVersion = ${ndkVersionLiteral}\n` +
    `        def ndk = System.getenv("ANDROID_NDK_HOME") ?: System.getenv("ANDROID_NDK_ROOT") ?: new File(sdk, "ndk/" + ndkVersion).absolutePath\n` +
    `        environment "ANDROID_NDK_HOME", ndk\n` +
    `        commandLine blood, "build", "pulse_blood.main", "--emit", "cdylib", "--target", "android-arm64", "-o", pulseBloodOutput.absolutePath\n` +
    `    }\n` +
    `}\n` +
    `tasks.named("preBuild").configure { dependsOn(tasks.named("compilePulseBlood")) }\n`;
}

function appendGradleBuild(contents, { projectRoot, packageDir, ndkVersion = "29.0.14206865" }) {
  if (contents.includes(GRADLE_MARKER)) return contents;
  const resolvedPackageDir = path.resolve(projectRoot, packageDir);
  const packageDirFromProject = path.relative(projectRoot, resolvedPackageDir);
  return contents + gradleSnippet(packageDirFromProject, ndkVersion);
}

module.exports = function withBloodNativeActivity(config, options = {}) {
  config = stripReactNativeStartup(config);
  const packageDir = options.packageDir ?? "./blood/pui/android_app";
  const ndkVersion = options.ndkVersion ?? "29.0.14206865";
  config = withAndroidManifest(config, (mod) => {
    upsertBloodActivity(mod.modResults);
    upsertRationaleActivity(mod.modResults);
    if (options.launcher ?? true) makeLauncher(mod.modResults);
    return mod;
  });
  return withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = appendGradleBuild(mod.modResults.contents, {
      projectRoot: mod.modRequest.projectRoot,
      packageDir,
      ndkVersion,
    });
    return mod;
  });
};

module.exports.upsertBloodActivity = upsertBloodActivity;
module.exports.makeLauncher = makeLauncher;
module.exports.upsertRationaleActivity = upsertRationaleActivity;
module.exports.stripReactNativeStartup = stripReactNativeStartup;
module.exports.appendGradleBuild = appendGradleBuild;
module.exports.ACTION_NAME = ACTION_NAME;
