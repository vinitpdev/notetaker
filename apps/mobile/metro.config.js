const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");
const fs = require("fs");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];
config.resolver.unstable_enablePackageExports = true;

// Ensure Expo peer deps resolve from the mobile app even when requesters live in pnpm store paths.
const extra = {};
for (const name of [
  "expo-linking",
  "expo-constants",
  "expo-font",
  "expo-asset",
  "expo-status-bar",
  "expo-splash-screen",
  "@expo/metro-runtime",
  "whatwg-fetch",
  "react",
  "react-native",
  "react-native-gesture-handler",
  "react-native-safe-area-context",
  "react-native-screens",
  "firebase",
  "@notetaker/shared",
  "@notetaker/firebase",
]) {
  const candidate = path.resolve(projectRoot, "node_modules", name);
  if (fs.existsSync(candidate)) {
    extra[name] = candidate;
  }
}
config.resolver.extraNodeModules = extra;

const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    moduleName.startsWith(".") &&
    moduleName.endsWith(".js") &&
    context.originModulePath.includes(`${path.sep}packages${path.sep}`)
  ) {
    const tsCandidate = moduleName.replace(/\.js$/, ".ts");
    try {
      return context.resolveRequest(context, tsCandidate, platform);
    } catch {
      // fall through
    }
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
