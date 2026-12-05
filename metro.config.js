const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

const backendDir = path.resolve(__dirname, 'backend').replace(/[\\]/g, '\\\\');
const existingBlockList = Array.isArray(config.resolver.blockList)
  ? config.resolver.blockList
  : config.resolver.blockList
    ? [config.resolver.blockList]
    : [];

config.resolver.blockList = [
  ...existingBlockList,
  new RegExp(`^${backendDir}[\\\\/].*`),
];

module.exports = config;
