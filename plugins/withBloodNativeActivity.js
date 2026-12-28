const path = require("node:path");
const { withAndroidManifest, withAppBuildGradle } = require("expo/config-plugins");

const GRADLE_MARKER = "// pulse:blood-native-activity";
const ACTIVITY_NAME = "android.app.NativeActivity";
const LIBRARY_NAME = "pulse_blood";
const ACTION_NAME = "in.portlabs.pulse.OPEN_BLOOD";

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
  const packageDir = options.packageDir ?? "../pulse-blood-handoff/merged/pui/android_app";
  const ndkVersion = options.ndkVersion ?? "29.0.14206865";
  config = withAndroidManifest(config, (mod) => {
    upsertBloodActivity(mod.modResults);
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
module.exports.appendGradleBuild = appendGradleBuild;
module.exports.ACTION_NAME = ACTION_NAME;
