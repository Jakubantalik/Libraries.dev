// The example runs the library straight from ../src. Bare imports in the
// library resolve from the example's node_modules, so there is one React, one
// Reanimated and one Skia — never the web workspace's at the repo root.
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const libSrc = path.resolve(projectRoot, "../src");
const config = getDefaultConfig(projectRoot);

config.watchFolders = [libSrc];
config.resolver.nodeModulesPaths = [path.join(projectRoot, "node_modules")];
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "react-native-distortion-waves") {
    return { type: "sourceFile", filePath: path.join(libSrc, "index.ts") };
  }
  if (!moduleName.startsWith(".") && context.originModulePath.startsWith(libSrc)) {
    return context.resolveRequest({ ...context, originModulePath: path.join(projectRoot, "index.ts") }, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
