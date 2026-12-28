const { withAppBuildGradle } = require("expo/config-plugins");

const MARKER = "// pulse:arm64-package-filter";
const FILTER = `
        ${MARKER}
        ndk { abiFilters "arm64-v8a" }
`;

module.exports = function withArm64AbiFilter(config) {
  return withAppBuildGradle(config, (c) => {
    if (c.modResults.language !== "groovy") {
      throw new Error("[withArm64AbiFilter] app/build.gradle must use Groovy");
    }

    const contents = c.modResults.contents;
    if (contents.includes(MARKER)) return c;

    const anchor = "defaultConfig {";
    if (!contents.includes(anchor)) {
      throw new Error("[withArm64AbiFilter] defaultConfig block not found");
    }

    c.modResults.contents = contents.replace(anchor, `${anchor}${FILTER}`);
    return c;
  });
};
