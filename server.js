import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const distIndex = path.join(distDir, 'index.html');
const serverBundle = path.join(distDir, 'server.mjs');

if (!fs.existsSync(distIndex)) {
  console.log('Compilando interface React com Vite...');
  const { build: viteBuild } = await import('vite');
  await viteBuild();
}

if (!fs.existsSync(serverBundle)) {
  console.log('Compilando servidor Express...');
  const esbuild = await import('esbuild');
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'server.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: serverBundle,
  });
}

process.env.NODE_ENV = process.env.NODE_ENV || 'production';
await import(pathToFileURL(serverBundle).href);
