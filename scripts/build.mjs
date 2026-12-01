// 打包 main.mjs 与侧栏页面，产物直接落在插件根目录，供 EnsoCode 目录安装。
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('view', { recursive: true });

await build({
  entryPoints: ['src/main/index.js'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'main.mjs',
  legalComments: 'none',
  logLevel: 'info',
});

await build({
  entryPoints: ['src/view/app.js'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  outfile: 'view/app.js',
  legalComments: 'none',
  logLevel: 'info',
});

copyFileSync('src/view/index.html', 'view/index.html');
console.log('build ok: main.mjs, view/index.html, view/app.js, view/app.css');
