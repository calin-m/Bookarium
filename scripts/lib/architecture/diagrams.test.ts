// @vitest-environment node
import { createRequire } from 'module';
import path from 'path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { buildArchitectureDiagrams } = require('./diagrams');
const { validateMermaidDiagramsInMarkdown } = require('../mermaid-validator');
const {
  extractRuntimeSpecConstants,
  extractServiceWorkerMetadata,
} = require('../ast-parser');

const rootDir = path.resolve(process.cwd());

describe('scripts/lib/architecture/diagrams', () => {
  it('returns all 20 fenced Mermaid diagrams passing validateMermaidDiagramsInMarkdown cleanly', () => {
    const runtimeSpec = extractRuntimeSpecConstants(rootDir);
    const swMeta = extractServiceWorkerMetadata(rootDir);
    const dbCatalog = {
      tables: Array.from({ length: 16 }, (_, i) => ({ name: `t${i}` })),
      userScopedTables: Array.from({ length: 12 }, (_, i) => `u${i}`),
      indexes: Array.from({ length: 24 }, (_, i) => ({ name: `idx${i}` })),
      functions: Array.from({ length: 18 }, (_, i) => ({ name: `fn${i}` })),
      seedTranslationCount: 181,
    };
    const testHarness = {
      totalSuites: 395,
      scriptSuites: [
        'scripts/lib/architecture/diagrams.test.ts',
        'scripts/lib/architecture/doc-syncers.test.ts',
      ],
    };

    const diagrams = buildArchitectureDiagrams({
      runtimeSpec,
      swMeta,
      dbCatalog,
      securityRuleCount: 9,
      testHarness,
      componentCount: 144,
    });

    const keys = Object.keys(diagrams);
    expect(keys).toHaveLength(20);

    for (let i = 1; i <= 20; i++) {
      const key = `diagram${i}`;
      expect(diagrams).toHaveProperty(key);
      const lines = diagrams[key];
      expect(Array.isArray(lines)).toBe(true);
      expect(lines[0]).toBe('```mermaid');
      expect(lines[lines.length - 1]).toBe('```');

      const md = `### Diagram ${i}\n\n${lines.join('\n')}\n`;
      const issues = validateMermaidDiagramsInMarkdown(md, `test:${key}`);
      expect(issues).toEqual([]);
    }
  });
});
