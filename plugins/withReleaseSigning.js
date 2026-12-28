const { withAppBuildGradle } = require("expo/config-plugins");

const MARKER = "// pulse:release-signing";

/** Where the keystore sits, relative to android/app/build.gradle, which prebuild generates one level below android/. */
const KEYSTORE_RELATIVE_PATH = "../../keystore/pulse-release.jks";
const KEY_ALIAS = "pulse";
const DEFAULT_PASSWORD = "pulse-release-keystore";

/**
 * Signs the release build with the app's own key instead of the shared Android debug key.
 *
 * A release signed with the debug key installs, but every build of every app shares that identity and any machine can
 * produce one. This keystore is Pulse's: the file lives in the repo at keystore/pulse-release.jks so a CI runner can
 * reach it, and the password comes from PULSE_STORE_PASSWORD / PULSE_KEY_PASSWORD when they are set. Because the
 * keystore is in a public repository, treat the key as public: it identifies builds, it does not protect them.
 */
function releaseSigningConfig() {
  return `${MARKER}
        release {
            storeFile file(System.getenv("PULSE_KEYSTORE") ?: "${KEYSTORE_RELATIVE_PATH}")
            storePassword System.getenv("PULSE_STORE_PASSWORD") ?: "${DEFAULT_PASSWORD}"
            keyAlias System.getenv("PULSE_KEY_ALIAS") ?: "${KEY_ALIAS}"
            keyPassword System.getenv("PULSE_KEY_PASSWORD") ?: "${DEFAULT_PASSWORD}"
        }
`;
}

/** The release build type's signing line, which the React Native template points at the debug key. */
const RELEASE_SIGNING_LINE = /(release\s*\{[^}]*?signingConfig\s+)signingConfigs\.debug/s;

function addReleaseSigning(contents) {
  if (contents.includes(MARKER)) return contents;

  const androidAt = contents.indexOf("android {");
  if (androidAt < 0) throw new Error("[withReleaseSigning] android block not found in app/build.gradle");

  const signingAt = contents.indexOf("signingConfigs {", androidAt);
  let withConfig;
  if (signingAt >= 0) {
    const insertAt = signingAt + "signingConfigs {".length;
    withConfig = contents.slice(0, insertAt) + "\n" + releaseSigningConfig() + contents.slice(insertAt);
  } else {
    const insertAt = androidAt + "android {".length;
    withConfig = `${contents.slice(0, insertAt)}\n    signingConfigs {\n${releaseSigningConfig()}    }\n${contents.slice(insertAt)}`;
  }

  if (!RELEASE_SIGNING_LINE.test(withConfig)) {
    throw new Error("[withReleaseSigning] release build type does not sign with signingConfigs.debug; refusing to guess");
  }
  return withConfig.replace(RELEASE_SIGNING_LINE, "$1signingConfigs.release");
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = addReleaseSigning(mod.modResults.contents);
    return mod;
  });
};

module.exports.addReleaseSigning = addReleaseSigning;
module.exports.MARKER = MARKER;
