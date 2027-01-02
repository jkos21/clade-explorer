import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, test } from 'node:test';

const ROOT_DIR = resolve(import.meta.dirname, '..');

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(ROOT_DIR, relPath), 'utf8');
}

describe('Public-Readiness License, Disclaimers & CI Hygiene', () => {
  test('root LICENSE exists and is MIT', () => {
    const licensePath = resolve(ROOT_DIR, 'LICENSE');
    assert.ok(existsSync(licensePath), 'Root LICENSE file must exist');
    const text = readRepoFile('LICENSE');
    assert.ok(text.includes('MIT License'), 'LICENSE must specify MIT License');
    assert.ok(
      text.includes('without warranty of any kind'.toUpperCase().replace('WITHOUT WARRANTY OF ANY KIND', 'WITHOUT WARRANTY OF ANY KIND')),
      'LICENSE must include MIT warranty disclaimer',
    );
  });

  test('README.md and AboutProvenanceSheet surface matching disclaimers, privacy disclosure, and MIT licensing', () => {
    const readme = readRepoFile('README.md');
    const about = readRepoFile('src/components/sheets/AboutProvenanceSheet.tsx');

    for (const [label, content] of [
      ['README.md', readme],
      ['AboutProvenanceSheet.tsx', about],
    ] as const) {
      assert.ok(
        /educational and informational purposes/i.test(content),
        `${label} missing educational purpose disclaimer`,
      );
      assert.ok(
        /without warranty of any kind/i.test(content),
        `${label} missing no-warranty disclaimer`,
      );
      assert.ok(
        /forage, or handle wildlife/i.test(content),
        `${label} missing wildlife safety disclaimer`,
      );
      assert.ok(
        /visitor IP address/i.test(content),
        `${label} missing direct-API visitor IP privacy disclosure`,
      );
      assert.ok(/MIT License/i.test(content), `${label} missing MIT License attribution`);
    }
  });

  test('public docs and config contain zero local paths, cloud identifiers, or parent-repo links', () => {
    const filesToScan = [
      'README.md',
      'ROADMAP.md',
      'ARCHITECTURE.md',
      'AGENTS.md',
      'GEMINI.md',
      'docs/PARITY.md',
      'index.html',
      'LICENSE',
      '.github/workflows/ci.yml',
      '.github/dependabot.yml',
    ];

    // Generic structural patterns so this public test never stores real identifiers
    const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
      { label: 'local home directory path', regex: /\/(?:Users|home)\/[a-z0-9._-]+\//i },
      { label: 'AWS ARN prefix', regex: /\barn:aws:[a-z0-9-]*:/i },
      { label: 'S3 URI scheme', regex: /\bs3:\/\//i },
      { label: 'CloudFront domain', regex: /\.cloudfront\.net\b/i },
      { label: 'CloudFront distribution ID', regex: /\bE[A-Z0-9]{12,13}\b/ },
      { label: 'Route 53 hosted zone ID', regex: /\bZ[A-Z0-9]{13}\b/ },
      { label: 'personal gmail address', regex: /[a-z0-9._%+-]+@gmail\.com\b/i },
      { label: 'private infra phrasing', regex: /\bmanaged\s+privately\b/i },
      { label: 'parent-directory markdown link', regex: /\]\(\.\.\//i },
    ];

    for (const relPath of filesToScan) {
      const content = readRepoFile(relPath);
      for (const { label, regex } of forbiddenPatterns) {
        assert.equal(
          regex.test(content),
          false,
          `${relPath} must not contain ${label}`,
        );
      }
    }
  });

  test('CI workflow defines required test-and-syntax job running npm ci and npm run verify', () => {
    const ci = readRepoFile('.github/workflows/ci.yml');
    assert.ok(ci.includes('test-and-syntax:'), 'CI workflow must define job test-and-syntax');
    assert.ok(ci.includes('npm ci'), 'CI workflow must run npm ci');
    assert.ok(ci.includes('npm run verify'), 'CI workflow must run npm run verify');
    assert.ok(
      existsSync(resolve(ROOT_DIR, '.github/dependabot.yml')),
      '.github/dependabot.yml must exist',
    );
  });
});
