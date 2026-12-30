const { withAppBuildGradle } = require('expo/config-plugins');

// Hash long object paths before Ninja hits Windows' 260-character path limit.
module.exports = function withShortCmakePaths(config) {
  return withAppBuildGradle(config, (mod) => {
    const gradle = mod.modResults;
    if (!gradle.contents.includes('CMAKE_OBJECT_PATH_MAX')) {
      gradle.contents +=
        '\nandroid.defaultConfig.externalNativeBuild.cmake.arguments "-DCMAKE_OBJECT_PATH_MAX=245"\n';
    }
    return mod;
  });
};
