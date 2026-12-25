import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const SW_BUILD_ID_PLACEHOLDER = '__CLADE_SW_BUILD_ID__';

function collectFilesSorted(dirPath: string): string[] {
  if (!existsSync(dirPath)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesSorted(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

function stampServiceWorkerBuildPlugin(): Plugin {
  let rootDir = process.cwd();
  let outDir = 'dist';

  return {
    name: 'clade-stamp-sw-build',
    apply: 'build',
    configResolved(config) {
      rootDir = config.root;
      outDir = config.build.outDir;
    },
    closeBundle() {
      const distDir = resolve(rootDir, outDir);
      const indexPath = resolve(distDir, 'index.html');
      const swPath = resolve(distDir, 'sw.js');
      if (!existsSync(indexPath) || !existsSync(swPath)) {
        return;
      }

      const rawHtml = readFileSync(indexPath, 'utf8');
      const hasher = createHash('sha256');
      hasher.update(rawHtml);

      for (const assetFile of collectFilesSorted(resolve(distDir, 'assets'))) {
        hasher.update(assetFile.slice(distDir.length));
        hasher.update(readFileSync(assetFile));
      }

      const buildId = hasher.digest('hex').slice(0, 12);
      const metaTag = `<meta name="clade-build-id" content="${buildId}" />`;
      const updatedHtml = rawHtml.includes('name="clade-build-id"')
        ? rawHtml.replace(/<meta\s+name="clade-build-id"\s+content="[^"]*"\s*\/?>/i, metaTag)
        : rawHtml.replace(/<\/head>/i, `    ${metaTag}\n  </head>`);
      writeFileSync(indexPath, updatedHtml, 'utf8');

      const rawSw = readFileSync(swPath, 'utf8');
      if (rawSw.includes(SW_BUILD_ID_PLACEHOLDER)) {
        writeFileSync(swPath, rawSw.replaceAll(SW_BUILD_ID_PLACEHOLDER, buildId), 'utf8');
      }
    },
  };
}

export default defineConfig({
  plugins: [stampServiceWorkerBuildPlugin()],
  server: {
    port: 5175,
    strictPort: false,
  },
  build: {
    target: 'esnext',
    sourcemap: true,
  },
});
