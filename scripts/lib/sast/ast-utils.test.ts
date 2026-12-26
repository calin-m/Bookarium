// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const astUtils = require('./ast-utils.js');

describe('scripts/lib/sast/ast-utils', () => {
  it('parses modules, unwraps TS assertions, and extracts call/string metadata', () => {
    const { ast, error } = astUtils.parseSecurityModuleAst(
      `const x = ('hello' as string);
       function helper(env: Record<string, string>) { return env.FOO; }
       function entry() { helper(process.env as Record<string, string>); fetch('https://example.com'); }`
    );
    expect(error).toBeNull();
    expect(ast).toBeTruthy();

    const fnMap = astUtils.collectModuleFunctionsMap(ast);
    expect(fnMap.has('helper')).toBe(true);
    expect(fnMap.has('entry')).toBe(true);

    const reachable = astUtils.collectReachableFunctionNodes([fnMap.get('entry')], fnMap);
    expect(reachable.length).toBeGreaterThanOrEqual(1);

    const callees: string[] = [];
    let sawProcessEnv = false;
    astUtils.visitAstNodes(ast, (node: unknown) => {
      if (astUtils.isProcessEnvMemberExpr(node)) sawProcessEnv = true;
      const typed = node as { type?: string; callee?: unknown; init?: unknown };
      if (typed.type === 'CallExpression') {
        const parts = astUtils.getCallCalleeParts(typed);
        callees.push(parts.objectName ? `${parts.objectName}.${parts.methodName}` : parts.methodName);
      }
      if (typed.type === 'VariableDeclarator' && typed.init) {
        expect(astUtils.getAstStringLiteralValue(astUtils.unwrapTsExpressions(typed.init))).toBe('hello');
      }
    });
    expect(sawProcessEnv).toBe(true);
    expect(callees).toContain('fetch');
  });

  it('detects matching subnodes and collects identifier names', () => {
    const { ast } = astUtils.parseSecurityModuleAst('const res = foo(bar + 1);');
    const decl = ast.program.body[0].declarations[0];
    expect(
      astUtils.expressionContainsSubnode(decl.init, (n: { type?: string; name?: string }) => n.name === 'bar')
    ).toBe(true);
    const ids = astUtils.collectExprIdentifierNames(decl.init);
    expect(ids).toContain('foo');
    expect(ids).toContain('bar');
  });
});
