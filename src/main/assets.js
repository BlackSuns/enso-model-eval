// 资产定位：打包后 main.mjs 在插件根目录，源码运行时在 src/main/ 下。
import { existsSync, readFileSync } from 'node:fs';

const candidates = [
  new URL('../../assets/', import.meta.url),
  new URL('./assets/', import.meta.url),
];

export const assetsDir = candidates.find((url) => existsSync(url));
if (!assetsDir) throw new Error('找不到插件 assets 目录');

export function assetUrl(name) {
  return new URL(name, assetsDir);
}

export function readAssetText(name) {
  return readFileSync(assetUrl(name), 'utf8');
}

export function readAssetBuffer(name) {
  return readFileSync(assetUrl(name));
}
