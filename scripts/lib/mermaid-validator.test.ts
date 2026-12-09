// @vitest-environment node
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const mermaidValidator = require('./mermaid-validator');

describe('scripts/lib/mermaid-validator', () => {
  it('tokenizes flowchart edge chains with inline quoted operators while ignoring non-chain lines', () => {
    expect(mermaidValidator.splitMermaidEdgeChainSegments('plainNode["A"]')).toBeNull();
    expect(mermaidValidator.splitMermaidEdgeChainSegments('A["x --> y"]')).toBeNull();
    expect(
      mermaidValidator.splitMermaidEdgeChainSegments('A -->|"ok --> note"| B -.-> C')
    ).toEqual(['A', 'B', 'C']);
    expect(mermaidValidator.MERMAID_RESERVED_NODE_IDS.has('subgraph')).toBe(true);
    expect(mermaidValidator.MERMAID_RESERVED_NODE_IDS.has('end')).toBe(true);
  });

  it('validates well-formed flowchart and sequence diagrams without violations', () => {
    const md = [
      '```mermaid',
      'flowchart LR',
      '  subgraph sgA ["Reader Layer"]',
      '    Client["Reader UI"]',
      '  end',
      '  Api["API Route"]',
      '  Client -->|"HTTPS request"| Api',
      '```',
      '',
      '```mermaid',
      'sequenceDiagram',
      '  autonumber',
      '  participant U as User',
      '  participant S as Server',
      '  alt Authorized',
      '    U->>S: GET /api/books',
      '  else Guest',
      '    U-->>S: Redirect',
      '  end',
      '```',
    ].join('\n');

    expect(mermaidValidator.validateMermaidDiagramsInMarkdown('', 'empty.md')).toEqual([]);
    expect(mermaidValidator.validateMermaidDiagramsInMarkdown(md, 'sample.md')).toEqual([]);
  });

  it('detects unclosed fences, invalid headers, reserved IDs, HTML tags, unquoted edge parens, and orphan nodes', () => {
    const brokenMd = [
      '```mermaid',
      'flowchart TD',
      '  end["Reserved Node"]',
      '  badHtml["<script>alert</script>"]',
      '  badEmpty["a <> b"]',
      '  Orphan["Unconnected Node"]',
      '  badHtml -->|step (1)| badEmpty',
      '```',
      '',
      '```mermaid',
      'mindmap',
      '  root((Unsupported))',
      '```',
      '',
      '```mermaid',
      'sequenceDiagram',
      '  participant A',
      '  A->>Ghost: Missing Actor',
      '```',
    ].join('\n');

    const issues = mermaidValidator.validateMermaidDiagramsInMarkdown(brokenMd, 'broken.md');
    expect(issues.some((v: string) => v.includes('Reserved Mermaid keyword "end"'))).toBe(true);
    expect(issues.some((v: string) => v.includes('HTML-like tag <script>'))).toBe(true);
    expect(issues.some((v: string) => v.includes('Empty "<>" operator'))).toBe(true);
    expect(issues.some((v: string) => v.includes('Disconnected orphan node "Orphan"'))).toBe(true);
    expect(issues.some((v: string) => v.includes('Unquoted Mermaid edge label |step (1)|'))).toBe(
      true
    );
    expect(issues.some((v: string) => v.includes('Invalid Mermaid diagram header "mindmap"'))).toBe(
      true
    );
    expect(issues.some((v: string) => v.includes('Undeclared sequence actor "Ghost"'))).toBe(true);

    const unclosedIssues = mermaidValidator.validateMermaidDiagramsInMarkdown(
      '```mermaid\nflowchart TD\nA --> B\n',
      'unclosed.md'
    );
    expect(unclosedIssues).toEqual(['unclosed.md:1 Unclosed ```mermaid code fence.']);
  });
});
