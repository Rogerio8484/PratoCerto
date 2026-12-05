'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const rootDir = __dirname;
const distIndex = path.join(rootDir, 'dist', 'index.html');
const serverBundle = path.join(rootDir, 'dist', 'server.cjs');

process.env.NODE_ENV = process.env.NODE_ENV || 'production';

if (!fs.existsSync(distIndex) || !fs.existsSync(serverBundle)) {
  console.log('Artefatos de produção ausentes; executando npm run build...');
  execSync('npm run build', { cwd: rootDir, stdio: 'inherit' });
}

module.exports = require(serverBundle);
