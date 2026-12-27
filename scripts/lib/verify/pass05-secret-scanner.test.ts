// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const {
  SECRET_PATTERNS,
  scanFileContentForSecretsAndControls,
  auditTransitiveClientServerBoundaries,
  runPass05SecretScan,
} = require('./pass05-secret-scanner.js');

const tmpDirs: string[] = [];

function makeFixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-pass05-'));
  tmpDirs.push(dir);
  return dir;
}

function writeFixtureFile(root: string, relPath: string, content: string): void {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf-8');
}

function makeFakeJwt(payloadObj: Record<string, string>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  return [header, payload, 'signature_padding_123'].join('.');
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('scripts/lib/verify/pass05-secret-scanner', () => {
  it('detects all 17 secret patterns using dynamically constructed synthetic tokens', () => {
    expect(SECRET_PATTERNS).toHaveLength(17);

    const dash5 = '-'.repeat(5);
    const samples: Array<{ label: string; content: string; expectedIssue: string }> = [
      {
        label: 'AWS Access Key',
        content: ['AK', 'IA', '0123456789ABCDEF'].join(''),
        expectedIssue: 'AWS Access Key',
      },
      {
        label: 'RSA Private Key',
        content: [dash5, 'BEGIN ', 'RSA PRIVATE KEY', dash5].join(''),
        expectedIssue: 'RSA Private Key',
      },
      {
        label: 'Generic Private Key',
        content: [dash5, 'BEGIN ', 'PRIVATE KEY', dash5].join(''),
        expectedIssue: 'Generic Private Key',
      },
      {
        label: 'EC Private Key',
        content: [dash5, 'BEGIN ', 'EC PRIVATE KEY', dash5].join(''),
        expectedIssue: 'EC / OpenSSH Private Key',
      },
      {
        label: 'GitHub PAT',
        content: ['gh', 'p_', 'a'.repeat(36)].join(''),
        expectedIssue: 'GitHub Personal Token',
      },
      {
        label: 'GitHub Fine-Grained PAT',
        content: ['github', '_pat_', 'B'.repeat(82)].join(''),
        expectedIssue: 'GitHub Fine-Grained PAT',
      },
      {
        label: 'Supabase PAT',
        content: ['sb', 'p_', 'a1b2'.repeat(10)].join(''),
        expectedIssue: 'Supabase Personal Access Token',
      },
      {
        label: 'Supabase Secret Key',
        content: ['sb_', 'secret_', 'x'.repeat(24)].join(''),
        expectedIssue: 'Supabase Secret / Service Key',
      },
      {
        label: 'OpenAI Key',
        content: ['sk-', 'proj-', 'Z'.repeat(26)].join(''),
        expectedIssue: 'OpenAI / Anthropic API Key',
      },
      {
        label: 'Google API Key',
        content: ['AI', 'za', 'c'.repeat(35)].join(''),
        expectedIssue: 'Google Cloud / Gemini API Key',
      },
      {
        label: 'npm Token',
        content: ['np', 'm_', 'd'.repeat(36)].join(''),
        expectedIssue: 'npm Automation Token',
      },
      {
        label: 'Vercel Token',
        content: ['ver', 'cel_', 'e'.repeat(26)].join(''),
        expectedIssue: 'Vercel Access Token',
      },
      {
        label: 'Stripe Live Key',
        content: ['sk_', 'live_', 'f'.repeat(26)].join(''),
        expectedIssue: 'Stripe Live Secret Key',
      },
      {
        label: 'Slack Webhook',
        content: ['https://', 'hooks.slack.com/', 'services/T12345/B67890/abcdefghij'].join(''),
        expectedIssue: 'Slack / Discord Webhook URL',
      },
      {
        label: 'Generic Secret Assignment',
        content: ['client', '_secret', ' = "', 'z'.repeat(22), '"'].join(''),
        expectedIssue: 'Generic Secret Token',
      },
      {
        label: 'R2 Access Key Literal',
        content: ['r2_access', '_key_id', ' = "', 'A'.repeat(34), '"'].join(''),
        expectedIssue: 'Cloudflare R2 / AWS S3 Access Key Literal',
      },
      {
        label: 'PostgreSQL URI Credentials',
        content: ['post', 'gresql://', 'reader', ':', 'pass123', '@db.local/app'].join(''),
        expectedIssue: 'PostgreSQL / Database URI with Embedded Credentials',
      },
    ];

    for (const sample of samples) {
      const found = scanFileContentForSecretsAndControls(sample.content, 'src/sample.ts');
      expect(
        found.some((v: { issue: string }) => v.issue === sample.expectedIssue),
        `Expected "${sample.expectedIssue}" for ${sample.label}`
      ).toBe(true);
    }
  });

  it('flags service_role JWTs, Trojan Source BiDi chars, and zero-width/mid-file BOM in code files', () => {
    const privilegedJwt = makeFakeJwt({ role: ['service', 'role'].join('_') });
    const benignJwt = makeFakeJwt({ role: 'anon' });

    const privHits = scanFileContentForSecretsAndControls(privilegedJwt, 'src/auth.ts');
    expect(privHits.some((v: { issue: string }) => v.issue.includes('service_role JWT'))).toBe(true);
    expect(scanFileContentForSecretsAndControls(benignJwt, 'src/auth.ts')).toEqual([]);

    const bidiChar = String.fromCharCode(0x202e);
    const isolateChar = String.fromCharCode(0x2066);
    expect(
      scanFileContentForSecretsAndControls(`const x = "${bidiChar}";`, 'src/bidi.ts').some(
        (v: { issue: string }) => v.issue.includes('Trojan Source')
      )
    ).toBe(true);
    expect(
      scanFileContentForSecretsAndControls(`// ${isolateChar}`, 'docs/note.md').some(
        (v: { issue: string }) => v.issue.includes('Trojan Source')
      )
    ).toBe(true);

    const zwsp = String.fromCharCode(0x200b);
    const bom = String.fromCharCode(0xfeff);
    expect(
      scanFileContentForSecretsAndControls(`const a${zwsp} = 1;`, 'src/zw.ts').some(
        (v: { issue: string }) => v.issue.includes('zero-width')
      )
    ).toBe(true);
    expect(
      scanFileContentForSecretsAndControls(`const x = 1;${bom}const y = 2;`, 'src/bom.ts').some(
        (v: { issue: string }) => v.issue.includes('BOM')
      )
    ).toBe(true);
    // Leading BOM and zero-width chars in non-executable Markdown pass cleanly
    expect(scanFileContentForSecretsAndControls(`${bom}const clean = 1;`, 'src/clean.ts')).toEqual([]);
    expect(scanFileContentForSecretsAndControls(`text${zwsp}here`, 'docs/readme.md')).toEqual([]);
  });

  it('validates .gitignore, tracked .env files, forbidden artifacts, root TS files, .env.example, and AST env parity', () => {
    const dir = makeFixture();
    writeFixtureFile(dir, '.gitignore', 'node_modules\n');
    writeFixtureFile(dir, '.env.example', 'KNOWN_VAR=\n');
    writeFixtureFile(dir, '.env.local', 'DUMMY=1\n');
    writeFixtureFile(dir, 'cert.pem', 'placeholder');
    writeFixtureFile(dir, 'Thumbs.db', 'placeholder');
    writeFixtureFile(dir, 'rogue.ts', 'export const bad = true;\n');
    writeFixtureFile(dir, 'next.config.ts', 'export default {};\n');
    writeFixtureFile(
      dir,
      'src/app.ts',
      'export const leaked = process.env.UNDOCUMENTED_PASS05_FLAG;\n'
    );

    const res = runPass05SecretScan({
      rootDir: dir,
      trackedGitFiles: new Set(['.env.local']),
      skipClientServerGraph: true,
    });
    const issues = res.violations.map((v: { file: string; issue: string }) => `${v.file}:${v.issue}`);
    expect(issues.some((m: string) => m.includes('.gitignore:'))).toBe(true);
    expect(issues.some((m: string) => m.includes('.env.local:') && m.includes('tracked/staged'))).toBe(true);
    expect(issues.some((m: string) => m.includes('cert.pem:'))).toBe(true);
    expect(issues.some((m: string) => m.includes('Thumbs.db:'))).toBe(true);
    expect(issues.some((m: string) => m.includes('rogue.ts:'))).toBe(true);
    expect(issues.some((m: string) => m.includes('next.config.ts:'))).toBe(false);
    expect(issues.some((m: string) => m.includes('UNDOCUMENTED_PASS05_FLAG'))).toBe(true);

    // Missing .env.example template fails closed
    const noEnvDir = makeFixture();
    writeFixtureFile(noEnvDir, '.gitignore', '.env*\n!.env.example\n');
    const noEnvRes = runPass05SecretScan({
      rootDir: noEnvDir,
      trackedGitFiles: new Set<string>(),
      skipClientServerGraph: true,
    });
    expect(
      noEnvRes.violations.some(
        (v: { file: string; issue: string }) =>
          v.file === '.env.example' && v.issue.includes('Missing mandatory')
      )
    ).toBe(true);

    // Clean fixture with untracked .env.local passes with zero violations
    const cleanDir = makeFixture();
    writeFixtureFile(cleanDir, '.gitignore', '.env*\n!.env.example\n');
    writeFixtureFile(cleanDir, '.env.example', 'MY_APP_FLAG=\n');
    writeFixtureFile(cleanDir, '.env.local', 'MY_APP_FLAG=1\n');
    writeFixtureFile(cleanDir, 'src/ok.ts', 'export const flag = process.env.MY_APP_FLAG;\n');
    const cleanRes = runPass05SecretScan({
      rootDir: cleanDir,
      trackedGitFiles: new Set<string>(),
      skipClientServerGraph: true,
    });
    expect(cleanRes.violations).toEqual([]);
    expect(cleanRes.scannedFilesCount).toBe(1);
  });

  it('detects direct and 2-hop transitive client-to-server AST dependency leaks', () => {
    const dir = makeFixture();
    writeFixtureFile(
      dir,
      'src/components/DirectLeak.tsx',
      `'use client';\nimport { cookies } from 'next/headers';\nexport function DirectLeak() { return String(Boolean(cookies)); }\n`
    );
    writeFixtureFile(
      dir,
      'src/components/TransitiveLeak.tsx',
      `'use client';\nimport { helper } from '../lib/helper';\nexport function TransitiveLeak() { return helper(); }\n`
    );
    writeFixtureFile(
      dir,
      'src/lib/helper.ts',
      `import { readR2 } from './r2-client';\nexport function helper() { return readR2(); }\n`
    );
    writeFixtureFile(
      dir,
      'src/lib/r2-client.ts',
      `export function readR2() { return 'secret'; }\n`
    );
    writeFixtureFile(
      dir,
      'src/components/Clean.tsx',
      `'use client';\nexport function Clean() { return 'ok'; }\n`
    );

    const violations = auditTransitiveClientServerBoundaries(dir);
    expect(
      violations.some(
        (v: { file: string; issue: string }) =>
          v.file === 'src/components/DirectLeak.tsx' && v.issue.includes('next/headers')
      )
    ).toBe(true);
    expect(
      violations.some(
        (v: { file: string; issue: string }) =>
          v.file === 'src/components/TransitiveLeak.tsx' &&
          v.issue.includes('src/lib/r2-client.ts') &&
          v.issue.includes('src/lib/helper.ts')
      )
    ).toBe(true);
    expect(
      violations.some((v: { file: string }) => v.file === 'src/components/Clean.tsx')
    ).toBe(false);
  });
});
