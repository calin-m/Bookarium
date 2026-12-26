// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const parity = require('./doc-and-legal-parity.js');

describe('scripts/lib/sast/doc-and-legal-parity', () => {
  it('flags missing SECURITY.md symbols and legal disclosure mismatches', () => {
    const secIssues = parity.auditSecurityDocumentationParity({
      securityMarkdown: '# Security\nMissing markers and symbols.',
      eslintRuleNames: ['no-unsafe-fetch'],
      sastValidatorExports: ['validateCspBuilderAst'],
      expectedDbTableCount: 16,
      syncCatalogText: '',
    });
    expect(secIssues.length).toBeGreaterThan(0);

    const legalIssues = parity.auditLegalDocumentationParity({
      privacyText: 'Incomplete privacy policy',
      termsText: 'Terms',
      copyrightText: 'Copyright',
      accountDeleteModalText: 'Delete',
      swCode: "const CACHE_NAME = 'bookarium-app-shell-v11';",
      syncCatalogText: '',
    });
    expect(legalIssues.length).toBeGreaterThan(0);
  });
});
