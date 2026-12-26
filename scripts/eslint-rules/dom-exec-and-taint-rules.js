/**
 * @module scripts/eslint-rules/dom-exec-and-taint-rules
 * @scope ESLint/Babel AST security rules `noDangerousExecutionRule` (`bookarium-security/no-dangerous-execution`), `noUnsafeDomInjectionRule` (`bookarium-security/no-unsafe-dom-injection`), and `noTaintedRequestSinkRule` (`bookarium-security/no-tainted-request-sink`) extracted from `scripts/eslint-rules/bookarium-security.js`.
 * @invariant Imports downward strictly from `./security-taint-helpers` with zero lateral rule imports, keeping `isSafeClientNavigationTarget` local, enforcing `{ shell: false }` in CLI scripts, banning unsafe DOM/XSS/`CWE-116` sinks, and preserving intra-procedural request/CLI taint analysis identically across IDE ESLint and Pass 0.75.
 * @rationale Decomposes the 9-rule `bookarium-security.js` monolith inside `scripts/eslint-rules/` to preserve `verify-build.js` env-audit exemption, `generate-quality-report.js` Security/SAST bucketing, and `plan-impact.js` T4 classification.
 * @adr ADR-073, ADR-080, ADR-082, ADR-083, ADR-084
 */

const {
  DB_WRITE_METHODS,
  FS_ACCESS_METHODS,
  unwrapTsExpression,
  isShellExecCall,
  isFetchCall,
  extractPatternBindingNames,
  normalizeFilename,
  isTestOrMockFile,
  getPropertyName,
  getCalleeName,
  getNodeSanitizedSinks,
  isSanitizedNode,
  evaluateNodeTaint,
  extractUrlValidatorGuardedVars,
  blockAlwaysReturnsOrThrows,
  isFetchReferenceExpr,
  extractLocationHeaderValueExpr,
} = require('./security-taint-helpers');

function isSafeClientNavigationTarget(argNode) {
  const unwrapped = unwrapTsExpression(argNode);
  if (!unwrapped) return false;
  if (unwrapped.type === 'TemplateLiteral') {
    const q0 =
      unwrapped.quasis && unwrapped.quasis[0] && unwrapped.quasis[0].value
        ? String(unwrapped.quasis[0].value.cooked ?? unwrapped.quasis[0].value.raw ?? '')
        : '';
    if (/^\/[^\/\\]/.test(q0) || q0.startsWith('#')) {
      return true;
    }
    if (q0 === '' && unwrapped.expressions && unwrapped.expressions[0]) {
      const e0 = unwrapTsExpression(unwrapped.expressions[0]);
      const firstObj =
        e0 &&
        (e0.type === 'MemberExpression' || e0.type === 'OptionalMemberExpression') &&
        e0.object &&
        e0.object.type === 'Identifier'
          ? e0.object.name
          : getCalleeName({ callee: e0 }).objectName;
      if (firstObj === 'ROUTES') {
        return true;
      }
    }
  }
  return false;
}

/**
   * 4. `bookarium-security/no-dangerous-execution`
   * Flags eval(), new Function(), string-argument setTimeout/setInterval, child_process in src/,
   * and catastrophic backtracking ReDoS regex literals (CWE-1333).
   */
  const noDangerousExecutionRule = {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Disallow dangerous code execution primitives (eval, new Function, string timers, shell execution in src/, and ReDoS regexes).',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      if (isTestOrMockFile(filename)) return {};

      const nestedQuantifierRedosRegex =
        /\((?:\?:)?(?:\\.|[^()\\])*(?:\+|\*|\{\d+,\d*\})\)(?:\+|\*|\{\d+,\d*\})/;
      const overlappingNewlineWhitespaceRedosRegex = /\\n\\s\*\\n\)?\\s\*/;
      const shellInterpreterBins = new Set([
        'cmd',
        'cmd.exe',
        'sh',
        '/bin/sh',
        'bash',
        '/bin/bash',
        'powershell',
        'powershell.exe',
        'pwsh',
      ]);
      const allowedDevRunnerExecScripts = new Set([
        'scripts/verify-build.js',
        'scripts/generate-quality-report.js',
      ]);
      const isAllowedDevRunnerExecFile =
        allowedDevRunnerExecScripts.has(filename) ||
        filename.endsWith('/scripts/verify-build.js') ||
        filename.endsWith('/scripts/generate-quality-report.js');

      function checkRegexPattern(node, pattern) {
        if (typeof pattern !== 'string') return;
        if (nestedQuantifierRedosRegex.test(pattern)) {
          context.report({
            node,
            message: `Catastrophic backtracking ReDoS pattern (CWE-1333): nested repeating quantifier detected in /${pattern}/. Rewrite using non-overlapping linear quantifiers.`,
          });
          return;
        }
        if (overlappingNewlineWhitespaceRedosRegex.test(pattern)) {
          context.report({
            node,
            message: `Catastrophic backtracking ReDoS pattern (CWE-1333): overlapping \\n\\s*\\n\\s* quantifier detected in /${pattern}/. Use disjoint horizontal whitespace (\\n[ \\t]*\\n)[ \\t]*.`,
          });
        }
      }

      function extractArrayLiteralStrings(arrNode) {
        if (!arrNode || arrNode.type !== 'ArrayExpression') return [];
        const out = [];
        for (const el of arrNode.elements || []) {
          if (
            el &&
            (el.type === 'Literal' || el.type === 'StringLiteral') &&
            typeof el.value === 'string'
          ) {
            out.push(el.value);
          }
        }
        return out;
      }

      function getStaticRegexString(argNode) {
        if (!argNode) return null;
        if ((argNode.type === 'Literal' || argNode.type === 'StringLiteral') && typeof argNode.value === 'string') {
          return argNode.value;
        }
        if (argNode.type === 'TemplateLiteral' && (!argNode.expressions || argNode.expressions.length === 0)) {
          const q0 = argNode.quasis && argNode.quasis[0];
          return q0 && q0.value ? String(q0.value.cooked ?? q0.value.raw ?? '') : '';
        }
        return null;
      }

      return {
        ArrayExpression(node) {
          if (!/(?:^|\/)scripts\//.test(filename)) return;
          const items = extractArrayLiteralStrings(node);
          if (items.length === 0) return;
          const looksLikeRsyncFlags = items.some(
            (s) =>
              s === '--no-motd' ||
              s === '--ignore-missing-args' ||
              s.startsWith('--contimeout=') ||
              s.startsWith('--files-from=') ||
              s === 'rsync'
          );
          if (!looksLikeRsyncFlags) return;
          const hasUnsafeLinkFlag = items.some(
            (s) =>
              s === '-l' ||
              s === '--links' ||
              s === '-a' ||
              s === '-az' ||
              s === '-avz' ||
              /^-[a-zA-Z]*l[a-zA-Z]*$/.test(s)
          );
          const hasNoLinksFlag = items.includes('--no-links');
          if (hasUnsafeLinkFlag && !hasNoLinksFlag) {
            context.report({
              node,
              message:
                'Unsafe rsync symlink flag (-l/-rltz/-a/--links) without "--no-links" risks symlink file exfiltration (CWE-59). Use "-tz" with "--no-links", "--no-devices", "--no-specials".',
            });
          }
        },
        Literal(node) {
          if (node.regex && typeof node.regex.pattern === 'string') {
            checkRegexPattern(node, node.regex.pattern);
          }
        },
        RegExpLiteral(node) {
          if (typeof node.pattern === 'string') {
            checkRegexPattern(node, node.pattern);
          }
        },
        CallExpression(node) {
          const { objectName, methodName } = getCalleeName(node);

          if (
            methodName === 'RegExp' &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis')
          ) {
            const patternArg = node.arguments && node.arguments[0];
            const staticPattern = getStaticRegexString(patternArg);
            if (staticPattern !== null) {
              checkRegexPattern(patternArg, staticPattern);
            }
          }

          if (
            methodName === 'eval' &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis' ||
              objectName === 'global')
          ) {
            context.report({
              node,
              message: 'Dangerous execution primitive eval() is strictly forbidden.',
            });
            return;
          }

          if (
            methodName === 'Function' &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis')
          ) {
            context.report({
              node,
              message: 'Dynamic Function() constructor call is strictly forbidden.',
            });
            return;
          }

          if (
            (methodName === 'setTimeout' || methodName === 'setInterval') &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis')
          ) {
            const firstArg = node.arguments && node.arguments[0];
            if (
              firstArg &&
              (firstArg.type === 'Literal' ||
                firstArg.type === 'StringLiteral' ||
                firstArg.type === 'TemplateLiteral')
            ) {
              context.report({
                node: firstArg,
                message: `Passing a string literal or template to ${methodName}() acts as eval() and is forbidden. Pass a function reference instead.`,
              });
            }
            return;
          }

          if (isShellExecCall(node)) {
            if (!/(?:^|\/)scripts\//.test(filename)) {
              context.report({
                node,
                message: `Shell execution primitive "${methodName}()" is forbidden inside application source code.`,
              });
            } else {
              if ((methodName === 'exec' || methodName === 'execSync') && !isAllowedDevRunnerExecFile) {
                context.report({
                  node,
                  message: `Shell-invoking "${methodName}()" is forbidden in scripts/ (Command Injection risk). Use spawn/spawnSync/execFileSync with argument arrays and { shell: false }.`,
                });
              }
              const firstArg = node.arguments && node.arguments[0];
              const cmdLiteral =
                firstArg &&
                (firstArg.type === 'Literal' || firstArg.type === 'StringLiteral') &&
                typeof firstArg.value === 'string'
                  ? firstArg.value.trim().toLowerCase()
                  : '';
              const secondArgStrings = extractArrayLiteralStrings(node.arguments && node.arguments[1]);
              if (
                cmdLiteral &&
                shellInterpreterBins.has(cmdLiteral) &&
                (secondArgStrings.includes('/c') ||
                  secondArgStrings.includes('-c') ||
                  cmdLiteral.includes('powershell') ||
                  cmdLiteral === 'pwsh')
              ) {
                context.report({
                  node,
                  message: `Spawning shell interpreter "${cmdLiteral}" via "${methodName}()" is forbidden in scripts/ (Command Injection risk). Invoke the target executable directly with { shell: false }.`,
                });
              }
              for (const arg of node.arguments || []) {
                if (arg && arg.type === 'ObjectExpression') {
                  for (const prop of arg.properties || []) {
                    if (
                      prop &&
                      (prop.type === 'Property' || prop.type === 'ObjectProperty') &&
                      prop.key &&
                      (prop.key.name || prop.key.value) === 'shell'
                    ) {
                      const isStrictFalse =
                        prop.value &&
                        (prop.value.type === 'BooleanLiteral' || prop.value.type === 'Literal') &&
                        prop.value.value === false;
                      if (!isStrictFalse) {
                        const isStrictTrue =
                          prop.value &&
                          (prop.value.type === 'BooleanLiteral' || prop.value.type === 'Literal') &&
                          prop.value.value === true;
                        context.report({
                          node: prop,
                          message: isStrictTrue
                            ? `Passing { shell: true } to "${methodName}()" in scripts/ is forbidden (Command Injection risk). Use array arguments with { shell: false }.`
                            : `Passing non-false "shell" option to "${methodName}()" in scripts/ is forbidden (Command Injection risk). Use array arguments with { shell: false } explicitly.`,
                        });
                      }
                    }
                  }
                }
              }
            }
          }
        },
        NewExpression(node) {
          const { objectName, methodName } = getCalleeName(node);
          if (
            methodName === 'Function' &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis')
          ) {
            context.report({
              node,
              message: 'Dynamic new Function() constructor is strictly forbidden.',
            });
            return;
          }

          if (
            methodName === 'RegExp' &&
            (objectName === null ||
              objectName === 'window' ||
              objectName === 'globalThis')
          ) {
            const patternArg = node.arguments && node.arguments[0];
            const staticPattern = getStaticRegexString(patternArg);
            if (staticPattern !== null) {
              checkRegexPattern(patternArg, staticPattern);
            }
          }
        },
      };
    },
  };

/**
   * 5. `bookarium-security/no-unsafe-dom-injection`
   * Flags dangerouslySetInnerHTML, .innerHTML, .outerHTML, iframe.srcdoc, document.write,
   * insertAdjacentHTML, createContextualFragment, JSX javascript:/data:text/html URIs,
   * Reverse Tabnabbing (<a target="_blank"> without rel="noopener"), and wildcard postMessage('*').
   */
  const noUnsafeDomInjectionRule = {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Disallow DOM XSS injection sinks, unsafe JSX URI schemes, reverse tabnabbing, wildcard postMessage origins, and CWE-116 chained entity double-escaping.',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      if (isTestOrMockFile(filename)) return {};

      const visitedReplaceChains = new WeakSet();
      const domParserVars = new Set();
      const isAllowedDomParserFile =
        filename === 'src/lib/epub/epub-reader.ts' ||
        filename.endsWith('/src/lib/epub/epub-reader.ts');
      const OTHER_UNESCAPE_ENTITIES = new Set(['&lt;', '&gt;', '&quot;', '&apos;', '&#39;', '&#039;', '&#x27;']);
      const RAW_ESCAPE_TO_ENTITY = new Map([
        ['<', '&lt;'],
        ['>', '&gt;'],
        ['"', '&quot;'],
        ["'", '&apos;'],
      ]);
      const ENTITY_TO_RAW = new Map([
        ['&lt;', '<'],
        ['&gt;', '>'],
        ['&quot;', '"'],
        ['&apos;', "'"],
        ['&#39;', "'"],
        ['&#039;', "'"],
        ['&#x27;', "'"],
      ]);

      function extractStaticReplaceToken(argNode) {
        const cur = unwrapTsExpr(argNode);
        if (!cur) return null;
        if (cur.type === 'RegExpLiteral' && typeof cur.pattern === 'string') {
          return cur.pattern.toLowerCase();
        }
        if (cur.type === 'Literal' && cur.regex && typeof cur.regex.pattern === 'string') {
          return cur.regex.pattern.toLowerCase();
        }
        const constStr = resolveConstantStringExpr(cur);
        return typeof constStr === 'string' ? constStr.toLowerCase() : null;
      }

      function collectChainedReplaceSteps(outerCall) {
        const steps = [];
        let cur = outerCall;
        while (
          cur &&
          cur.type === 'CallExpression' &&
          cur.callee &&
          cur.callee.type === 'MemberExpression'
        ) {
          const prop = getPropertyName(cur.callee);
          if ((prop !== 'replace' && prop !== 'replaceAll') || !cur.arguments || cur.arguments.length < 2) {
            break;
          }
          const patternToken = extractStaticReplaceToken(cur.arguments[0]);
          const replStr = resolveConstantStringExpr(cur.arguments[1]);
          steps.unshift({
            node: cur,
            argNode: cur.arguments[0],
            patternToken,
            replacement: typeof replStr === 'string' ? replStr.toLowerCase() : null,
          });
          visitedReplaceChains.add(cur);
          cur = cur.callee.object;
        }
        return steps;
      }

      function unwrapTsExpr(expr) {
        let cur = expr;
        while (
          cur &&
          (cur.type === 'TSAsExpression' ||
            cur.type === 'TSTypeAssertion' ||
            cur.type === 'TSNonNullExpression' ||
            cur.type === 'ParenthesizedExpression')
        ) {
          cur = cur.expression;
        }
        return cur;
      }

      function resolveConstantStringExpr(expr) {
        const cur = unwrapTsExpr(expr);
        if (!cur) return null;
        if ((cur.type === 'Literal' || cur.type === 'StringLiteral') && typeof cur.value === 'string') {
          return cur.value;
        }
        if (cur.type === 'TemplateLiteral' && (!cur.expressions || cur.expressions.length === 0)) {
          const q0 = cur.quasis && cur.quasis[0];
          return q0 && q0.value ? String(q0.value.cooked ?? q0.value.raw ?? '') : '';
        }
        if (cur.type === 'BinaryExpression' && cur.operator === '+') {
          const leftVal = resolveConstantStringExpr(cur.left);
          const rightVal = resolveConstantStringExpr(cur.right);
          if (leftVal !== null && rightVal !== null) {
            return leftVal + rightVal;
          }
        }
        return null;
      }

      function extractExprLeadingStrings(expr) {
        const cur = unwrapTsExpr(expr);
        if (!cur) return [];
        const constant = resolveConstantStringExpr(cur);
        if (constant !== null) {
          return [constant];
        }
        if (cur.type === 'TemplateLiteral' && cur.quasis && cur.quasis[0] && cur.quasis[0].value) {
          return [String(cur.quasis[0].value.cooked ?? cur.quasis[0].value.raw ?? '')];
        }
        if (cur.type === 'BinaryExpression' && cur.operator === '+') {
          const leftConst = resolveConstantStringExpr(cur.left);
          if (leftConst !== null) {
            const rightStrings = extractExprLeadingStrings(cur.right);
            if (rightStrings.length > 0) {
              return rightStrings.map((s) => `${leftConst}${s}`);
            }
            return leftConst.trim().length > 0 ? [leftConst] : [];
          }
          const leftStrings = extractExprLeadingStrings(cur.left);
          if (leftStrings.some((s) => s.trim().length > 0)) {
            return leftStrings;
          }
          return extractExprLeadingStrings(cur.right);
        }
        if (cur.type === 'ConditionalExpression') {
          return [
            ...extractExprLeadingStrings(cur.consequent),
            ...extractExprLeadingStrings(cur.alternate),
          ];
        }
        if (cur.type === 'LogicalExpression') {
          return [
            ...extractExprLeadingStrings(cur.left),
            ...extractExprLeadingStrings(cur.right),
          ];
        }
        return [];
      }

      function getJsxAttrStaticString(attrNode) {
        if (!attrNode || !attrNode.value) return null;
        const val = attrNode.value;
        if ((val.type === 'Literal' || val.type === 'StringLiteral') && typeof val.value === 'string') {
          return val.value;
        }
        if (val.type === 'JSXExpressionContainer' && val.expression) {
          const candidates = extractExprLeadingStrings(val.expression);
          return candidates.length > 0 ? candidates[0] : null;
        }
        return null;
      }

      function getJsxAttrCandidateStrings(attrNode) {
        if (!attrNode || !attrNode.value) return [];
        const val = attrNode.value;
        if ((val.type === 'Literal' || val.type === 'StringLiteral') && typeof val.value === 'string') {
          return [val.value];
        }
        if (val.type === 'JSXExpressionContainer' && val.expression) {
          return extractExprLeadingStrings(val.expression);
        }
        return [];
      }

      return {
        JSXAttribute(node) {
          if (!node.name || node.name.type !== 'JSXIdentifier') return;
          const attrName = node.name.name;
          if (attrName === 'dangerouslySetInnerHTML') {
            context.report({
              node,
              message:
                'DOM XSS sink "dangerouslySetInnerHTML" is forbidden. Render structured React elements instead.',
            });
            return;
          }
          if (attrName === 'srcDoc' || attrName === 'srcdoc') {
            context.report({
              node,
              message:
                'DOM XSS sink "srcDoc" on JSX elements is forbidden. Render structured React elements instead.',
            });
            return;
          }
          if (
            attrName === 'href' ||
            attrName === 'src' ||
            attrName === 'action' ||
            attrName === 'formAction'
          ) {
            const candidates = getJsxAttrCandidateStrings(node);
            for (const rawVal of candidates) {
              if (
                typeof rawVal === 'string' &&
                /^\s*(?:javascript\s*:|vbscript\s*:|data\s*:\s*text\/html)/i.test(rawVal)
              ) {
                context.report({
                  node,
                  message: `DOM XSS sink: dangerous "${attrName}" URI scheme (${rawVal.trim().slice(0, 24)}) is forbidden.`,
                });
                break;
              }
            }
          }
        },
        JSXOpeningElement(node) {
          const tagName =
            node.name && node.name.type === 'JSXIdentifier' ? node.name.name : null;
          if (tagName !== 'a' && tagName !== 'area') return;

          const attrs = Array.isArray(node.attributes) ? node.attributes : [];
          let targetBlankAttr = null;
          let relValue = null;

          for (const attr of attrs) {
            if (!attr || attr.type !== 'JSXAttribute' || !attr.name) continue;
            const name = attr.name.name;
            if (name === 'target') {
              const v = getJsxAttrStaticString(attr);
              if (v && v.trim().toLowerCase() === '_blank') {
                targetBlankAttr = attr;
              }
            } else if (name === 'rel') {
              relValue = getJsxAttrStaticString(attr);
            }
          }

          if (
            targetBlankAttr &&
            (!relValue || !/\b(?:noopener|noreferrer)\b/i.test(relValue))
          ) {
            context.report({
              node: targetBlankAttr,
              message: `Reverse Tabnabbing risk (CWE-1022): <${tagName} target="_blank"> must include rel="noopener noreferrer".`,
            });
          }
        },
        AssignmentExpression(node) {
          if (node.left && node.left.type === 'MemberExpression') {
            const prop = getPropertyName(node.left);
            if (prop === 'innerHTML' || prop === 'outerHTML' || prop === 'srcdoc') {
              context.report({
                node: node.left,
                message: `Unsafe DOM injection sink ".${prop} =" is forbidden.`,
              });
            }
          }
        },
        VariableDeclarator(node) {
          if (node.id && node.id.type === 'Identifier' && node.init) {
            const initUnwrapped = unwrapTsExpression(node.init);
            if (
              initUnwrapped &&
              initUnwrapped.type === 'NewExpression' &&
              initUnwrapped.callee &&
              initUnwrapped.callee.type === 'Identifier' &&
              initUnwrapped.callee.name === 'DOMParser'
            ) {
              domParserVars.add(node.id.name);
            } else {
              domParserVars.delete(node.id.name);
            }
          }
        },
        CallExpression(node) {
          const { objectName, methodName } = getCalleeName(node);
          if (
            (methodName === 'write' || methodName === 'writeln') &&
            (objectName === 'document' || objectName === 'window')
          ) {
            context.report({
              node,
              message: `Unsafe DOM sink "document.${methodName}()" is forbidden.`,
            });
            return;
          }
          if (
            methodName === 'insertAdjacentHTML' ||
            methodName === 'createContextualFragment' ||
            methodName === 'setHTMLUnsafe' ||
            methodName === 'parseHTMLUnsafe'
          ) {
            context.report({
              node,
              message: `Unsafe HTML parsing sink ".${methodName}()" is forbidden.`,
            });
            return;
          }
          if (methodName === 'parseFromString') {
            const calleeObj =
              node.callee &&
              (node.callee.type === 'MemberExpression' || node.callee.type === 'OptionalMemberExpression')
                ? unwrapTsExpression(node.callee.object)
                : null;
            const isInlineDomParser =
              calleeObj &&
              calleeObj.type === 'NewExpression' &&
              calleeObj.callee &&
              calleeObj.callee.type === 'Identifier' &&
              calleeObj.callee.name === 'DOMParser';
            if (isInlineDomParser || (objectName && domParserVars.has(objectName))) {
              const mimeCandidates = extractExprLeadingStrings(node.arguments && node.arguments[1]);
              if (mimeCandidates.some((m) => typeof m === 'string' && m.trim().toLowerCase() === 'image/svg+xml')) {
                context.report({
                  node,
                  message:
                    'DOMParser.parseFromString(..., "image/svg+xml") executes SVG script vectors and is strictly forbidden.',
                });
                return;
              }
              if (!isAllowedDomParserFile) {
                context.report({
                  node,
                  message:
                    'Unsafe HTML/XML parsing sink "DOMParser.parseFromString()" is restricted to src/lib/epub/epub-reader.ts.',
                });
                return;
              }
              if (
                mimeCandidates.length === 0 ||
                mimeCandidates.some(
                  (m) =>
                    !['text/html', 'application/xml', 'application/xhtml+xml'].includes(
                      String(m || '').trim().toLowerCase()
                    )
                )
              ) {
                context.report({
                  node,
                  message:
                    'DOMParser.parseFromString() inside src/lib/epub/epub-reader.ts must pass static HTML/XML MIME types only.',
                });
                return;
              }
            }
          }
          if (
            methodName === 'setAttribute' &&
            node.arguments &&
            node.arguments.length >= 2
          ) {
            const attrArg = node.arguments[0];
            const attrKey =
              attrArg &&
              (attrArg.type === 'Literal' || attrArg.type === 'StringLiteral') &&
              typeof attrArg.value === 'string'
                ? attrArg.value.trim().toLowerCase()
                : null;
            if (attrKey === 'srcdoc') {
              context.report({
                node,
                message: 'Unsafe DOM injection sink ".setAttribute(\'srcdoc\', ...)" is forbidden.',
              });
              return;
            }
            if (attrKey === 'href' || attrKey === 'src') {
              const candidates = extractExprLeadingStrings(node.arguments[1]);
              for (const rawVal of candidates) {
                if (
                  typeof rawVal === 'string' &&
                  /^\s*(?:javascript\s*:|vbscript\s*:|data\s*:\s*text\/html)/i.test(rawVal)
                ) {
                  context.report({
                    node: node.arguments[1],
                    message: `DOM XSS sink: dangerous "${attrKey}" URI scheme (${rawVal.trim().slice(0, 24)}) in setAttribute() is forbidden.`,
                  });
                  break;
                }
              }
            }
          }
          if (
            methodName === 'open' &&
            (objectName === 'window' || objectName === 'globalThis' || objectName === 'self') &&
            node.arguments &&
            node.arguments.length >= 2
          ) {
            const targetStrings = extractExprLeadingStrings(node.arguments[1]);
            const targetsBlank = targetStrings.some(
              (s) => typeof s === 'string' && s.trim().toLowerCase() === '_blank'
            );
            if (targetsBlank) {
              const featuresArg = node.arguments[2];
              if (!featuresArg) {
                context.report({
                  node,
                  message:
                    'Reverse Tabnabbing risk (CWE-1022): window.open(..., "_blank") must specify "noopener,noreferrer" in windowFeatures.',
                });
              } else {
                const featureStrings = extractExprLeadingStrings(featuresArg);
                if (
                  featureStrings.length > 0 &&
                  !featureStrings.some(
                    (s) => typeof s === 'string' && /\b(?:noopener|noreferrer)\b/i.test(s)
                  )
                ) {
                  context.report({
                    node: featuresArg,
                    message:
                      'Reverse Tabnabbing risk (CWE-1022): window.open(..., "_blank", features) must include "noopener" or "noreferrer".',
                  });
                }
              }
            }
          }
          if (
            methodName === 'postMessage' &&
            (objectName === 'window' || objectName === 'self' || objectName === 'globalThis') &&
            node.arguments &&
            node.arguments.length >= 2
          ) {
            const targetOriginArg = node.arguments[1];
            if (
              targetOriginArg &&
              (targetOriginArg.type === 'Literal' || targetOriginArg.type === 'StringLiteral') &&
              targetOriginArg.value === '*'
            ) {
              context.report({
                node: targetOriginArg,
                message:
                  'Cross-origin message leak (CWE-345): postMessage() with wildcard "*" targetOrigin is forbidden. Specify window.location.origin.',
              });
            }
          }
          if (
            (methodName === 'replace' || methodName === 'replaceAll') &&
            !visitedReplaceChains.has(node)
          ) {
            const chain = collectChainedReplaceSteps(node);
            if (chain.length >= 2) {
              const firstAmpUnescapeIdx = chain.findIndex(
                (s) => s.patternToken === '&amp;' && s.replacement === '&'
              );
              if (firstAmpUnescapeIdx !== -1) {
                const laterEntityUnescape = chain
                  .slice(firstAmpUnescapeIdx + 1)
                  .find(
                    (s) =>
                      s.patternToken &&
                      OTHER_UNESCAPE_ENTITIES.has(s.patternToken) &&
                      ENTITY_TO_RAW.get(s.patternToken) === s.replacement
                  );
                if (laterEntityUnescape) {
                  context.report({
                    node: chain[firstAmpUnescapeIdx].node,
                    message:
                      'Double-unescaping hazard (CWE-116 / js/double-escaping): replacing "&amp;" before other XML/HTML entities corrupts doubly-encoded sequences (e.g. "&amp;lt;"). Decode entities in a single regex/map pass.',
                  });
                  return;
                }
              }

              const firstOtherEscapeIdx = chain.findIndex(
                (s) =>
                  s.patternToken &&
                  RAW_ESCAPE_TO_ENTITY.has(s.patternToken) &&
                  (s.replacement === RAW_ESCAPE_TO_ENTITY.get(s.patternToken) ||
                    s.replacement === '&#39;' ||
                    s.replacement === '&#x27;')
              );
              if (firstOtherEscapeIdx !== -1) {
                const laterAmpEscape = chain
                  .slice(firstOtherEscapeIdx + 1)
                  .find((s) => s.patternToken === '&' && s.replacement === '&amp;');
                if (laterAmpEscape) {
                  context.report({
                    node: laterAmpEscape.node,
                    message:
                      'Double-escaping hazard (CWE-116 / js/double-escaping): replacing "&" with "&amp;" after escaping "<", ">", quotes, or apostrophes corrupts already-escaped entities (e.g. "&lt;" -> "&amp;lt;"). Encode entities in a single regex/map pass.',
                  });
                }
              }
            }
          }
        },
      };
    },
  };

/**
   * 6. `bookarium-security/no-tainted-request-sink`
   * Intra-procedural taint analysis tracking request-driven data (request params, searchParams,
   * headers, cookies, body) and flagging when unsanitized data reaches fetch, redirect, DB writes,
   * shell commands, file access, or external URLs.
   */
  const noTaintedRequestSinkRule = {
    meta: {
      type: 'problem',
      docs: {
        description:
          'Track request-originating taint and flag when unsanitized values reach sensitive sinks.',
      },
      schema: [],
    },
    create(context) {
      const filename = normalizeFilename(context);
      if (isTestOrMockFile(filename)) return {};

      const scopeStack = [];
      const positiveGuardRestoreMap = new WeakMap();

      function restorePositiveGuards(node) {
        const restoreFn = positiveGuardRestoreMap.get(node);
        if (restoreFn) {
          positiveGuardRestoreMap.delete(node);
          restoreFn();
        }
      }

      function currentScope() {
        return scopeStack[scopeStack.length - 1] || null;
      }

      function enterFunctionScope(fnNode) {
        const parentScope = currentScope();
        const taintedVars = new Map(parentScope ? parentScope.taintedVars : undefined);
        const sanitizedVars = new Map(parentScope ? parentScope.sanitizedVars : undefined);
        const fetchAliases = new Set(parentScope ? parentScope.fetchAliases : undefined);

        // Shadow any inherited module/outer variable that matches this function's own parameters
        if (fnNode && Array.isArray(fnNode.params)) {
          for (const param of fnNode.params) {
            for (const name of extractPatternBindingNames(param)) {
              taintedVars.delete(name);
              sanitizedVars.delete(name);
              fetchAliases.delete(name);
            }
            if (param.type === 'ObjectPattern') {
              for (const prop of param.properties || []) {
                const keyName = prop.key && prop.key.name;
                if (keyName === 'params' && prop.value) {
                  for (const paramBinding of extractPatternBindingNames(prop.value)) {
                    taintedVars.set(paramBinding, 'request params');
                  }
                }
              }
            }
          }
        }

        scopeStack.push({ taintedVars, sanitizedVars, fetchAliases });
      }

      function exitFunctionScope() {
        scopeStack.pop();
      }

      function recordBindingFromInit(idNode, initNode, operator = '=') {
        const scope = currentScope();
        if (!scope || !idNode) return;

        // Uninitialized declarations (`let x;`) shadow outer tainted/sanitized state cleanly
        if (!initNode) {
          for (const boundName of extractPatternBindingNames(idNode)) {
            scope.taintedVars.delete(boundName);
            scope.sanitizedVars.delete(boundName);
            scope.fetchAliases.delete(boundName);
          }
          return;
        }

        // Compound assignments (`+=`, `||=`, `??=`, `&&=`): propagate RHS taint, keep LHS taint, evict stale sanitization
        if (operator !== '=') {
          const rhsTaint = evaluateNodeTaint(
            initNode,
            scope.taintedVars,
            scope.sanitizedVars,
            'UNKNOWN'
          );
          for (const boundName of extractPatternBindingNames(idNode)) {
            scope.sanitizedVars.delete(boundName);
            scope.fetchAliases.delete(boundName);
            if (rhsTaint) {
              scope.taintedVars.set(boundName, rhsTaint);
            }
          }
          return;
        }

        if (idNode.type === 'Identifier') {
          if (isFetchReferenceExpr(initNode, scope.fetchAliases)) {
            scope.fetchAliases.add(idNode.name);
          } else {
            scope.fetchAliases.delete(idNode.name);
          }

          const sinks = getNodeSanitizedSinks(initNode, scope.sanitizedVars, scope.taintedVars);
          const taintSource = evaluateNodeTaint(
            initNode,
            scope.taintedVars,
            scope.sanitizedVars,
            'UNKNOWN'
          );
          if (sinks) {
            scope.sanitizedVars.set(idNode.name, sinks);
            if (sinks.has('*')) {
              scope.taintedVars.delete(idNode.name);
            } else if (taintSource) {
              scope.taintedVars.set(idNode.name, taintSource);
            } else {
              scope.taintedVars.delete(idNode.name);
            }
            return;
          }

          scope.sanitizedVars.delete(idNode.name);
          if (taintSource) {
            scope.taintedVars.set(idNode.name, taintSource);
          } else {
            scope.taintedVars.delete(idNode.name);
          }
          return;
        }

        const initTaint = evaluateNodeTaint(
          initNode,
          scope.taintedVars,
          scope.sanitizedVars,
          'UNKNOWN'
        );
        for (const targetId of extractPatternBindingNames(idNode, { excludeNames: ['searchParams'] })) {
          scope.sanitizedVars.delete(targetId);
          scope.fetchAliases.delete(targetId);
          if (initTaint) {
            scope.taintedVars.set(targetId, initTaint);
          } else {
            scope.taintedVars.delete(targetId);
          }
        }
      }

      return {
        Program: enterFunctionScope,
        'Program:exit': exitFunctionScope,
        FunctionDeclaration: enterFunctionScope,
        'FunctionDeclaration:exit': exitFunctionScope,
        FunctionExpression: enterFunctionScope,
        'FunctionExpression:exit': exitFunctionScope,
        ArrowFunctionExpression: enterFunctionScope,
        'ArrowFunctionExpression:exit': exitFunctionScope,

        VariableDeclarator(node) {
          recordBindingFromInit(node.id, node.init);
        },

        AssignmentExpression(node) {
          const scope = currentScope();
          if (!scope) return;

          // Check external URL assignment sink & Prototype Pollution computed key sink
          if (node.left && node.left.type === 'MemberExpression') {
            if (node.left.computed && node.left.property) {
              const keyTaint = evaluateNodeTaint(
                node.left.property,
                scope.taintedVars,
                scope.sanitizedVars,
                '*'
              );
              if (keyTaint && !keyTaint.startsWith('CLI ')) {
                context.report({
                  node: node.left.property,
                  message: `Tainted key from ${keyTaint} used in dynamic computed property assignment (Prototype Pollution risk). Validate key against an explicit allowlist or use a Map.`,
                });
                return;
              }
            }

            const prop = getPropertyName(node.left);
            const objName =
              node.left.object && node.left.object.type === 'Identifier'
                ? node.left.object.name
                : node.left.object &&
                    node.left.object.type === 'MemberExpression'
                  ? getPropertyName(node.left.object)
                  : null;

            if (objName === 'location' && (prop === 'href' || prop === 'search')) {
              const taint = evaluateNodeTaint(
                node.right,
                scope.taintedVars,
                scope.sanitizedVars,
                'navigation'
              );
              if (taint) {
                context.report({
                  node: node.right,
                  message: `Tainted data from ${taint} reaches external URL sink (location.${prop}) without sanitization.`,
                });
              }
              return;
            }
          }

          recordBindingFromInit(node.left, node.right, node.operator);
        },

        JSXAttribute(node) {
          const scope = currentScope();
          if (!scope || !node.name || node.name.type !== 'JSXIdentifier') return;
          const attrName = node.name.name;
          if (
            attrName !== 'href' &&
            attrName !== 'action' &&
            attrName !== 'formAction' &&
            attrName !== 'src'
          ) {
            return;
          }
          if (!node.value || node.value.type !== 'JSXExpressionContainer' || !node.value.expression) {
            return;
          }
          if (isSafeClientNavigationTarget(node.value.expression)) {
            return;
          }
          const taint = evaluateNodeTaint(
            node.value.expression,
            scope.taintedVars,
            scope.sanitizedVars,
            'navigation'
          );
          if (taint) {
            context.report({
              node: node.value.expression,
              message: `Tainted data from ${taint} reaches JSX "${attrName}" sink without sanitization.`,
            });
          }
        },

        IfStatement(node) {
          const scope = currentScope();
          if (!scope) return;
          const { positiveGuarded, negativeGuarded } = extractUrlValidatorGuardedVars(
            node.test
          );
          // Positive guard: `if (isAllowedR2EndpointUrl(x)) { ... }` -> mark sanitized strictly inside consequent
          if (positiveGuarded.length > 0 && node.consequent) {
            const snapshots = positiveGuarded.map((item) => ({
              name: item.name,
              hadSanitized: scope.sanitizedVars.has(item.name),
              prevSanitized: scope.sanitizedVars.get(item.name),
              hadTainted: scope.taintedVars.has(item.name),
              prevTainted: scope.taintedVars.get(item.name),
            }));
            for (const item of positiveGuarded) {
              scope.sanitizedVars.set(item.name, item.sinks);
              if (item.sinks.has('*')) {
                scope.taintedVars.delete(item.name);
              }
            }
            let restored = false;
            const restoreFn = () => {
              if (restored) return;
              restored = true;
              for (const snap of snapshots) {
                if (snap.hadSanitized) {
                  scope.sanitizedVars.set(snap.name, snap.prevSanitized);
                } else {
                  scope.sanitizedVars.delete(snap.name);
                }
                if (snap.hadTainted) {
                  scope.taintedVars.set(snap.name, snap.prevTainted);
                } else {
                  scope.taintedVars.delete(snap.name);
                }
              }
            };
            positiveGuardRestoreMap.set(node.consequent, restoreFn);
            positiveGuardRestoreMap.set(node, restoreFn);
          }
          // Early-return negative guard: `if (!isAllowedR2EndpointUrl(x)) { return ... }` -> mark sanitized for rest of scope
          if (
            negativeGuarded.length > 0 &&
            blockAlwaysReturnsOrThrows(node.consequent)
          ) {
            for (const item of negativeGuarded) {
              scope.sanitizedVars.set(item.name, item.sinks);
              if (item.sinks.has('*')) {
                scope.taintedVars.delete(item.name);
              }
            }
          }
        },

        'BlockStatement:exit'(node) {
          restorePositiveGuards(node);
        },
        'ExpressionStatement:exit'(node) {
          restorePositiveGuards(node);
        },
        'ReturnStatement:exit'(node) {
          restorePositiveGuards(node);
        },
        'IfStatement:exit'(node) {
          restorePositiveGuards(node);
        },

        CallExpression(node) {
          const scope = currentScope();
          if (!scope) return;

          const { objectName, methodName } = getCalleeName(node);
          const arg0 = node.arguments && node.arguments[0];
          const arg1 = node.arguments && node.arguments[1];

          // 1. SINK: fetch(urlArg) or Node http/https client `.get(urlArg)` / `.request(urlArg)`
          const isNodeHttpCall =
            (objectName === 'http' || objectName === 'https' || objectName === 'client') &&
            (methodName === 'get' || methodName === 'request');
          const isFetchSinkCall = isFetchCall(node, scope.fetchAliases);
          if (isFetchSinkCall || isNodeHttpCall) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'fetch'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches ${isNodeHttpCall ? `${objectName}.${methodName}` : 'fetch'}() sink without sanitization (SSRF risk). Validate with isAllowedR2EndpointUrl() or numeric/origin sanitization first.`,
              });
            }
            return;
          }

          // 2. SINK: NextResponse.redirect / Response.redirect / redirect / permanentRedirect / Location headers
          if (
            ((objectName === 'NextResponse' || objectName === 'Response') &&
              methodName === 'redirect') ||
            (objectName === null &&
              (methodName === 'redirect' || methodName === 'permanentRedirect'))
          ) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'redirect'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches ${methodName}() sink without sanitization (Open Redirect risk). Use sanitizeRedirectPath() and resolveCanonicalAuthOrigin().`,
              });
            }
            return;
          }

          if (
            (methodName === 'set' || methodName === 'append') &&
            (objectName === 'headers' || String(objectName || '').toLowerCase().endsWith('headers')) &&
            arg0 &&
            (arg0.type === 'Literal' || arg0.type === 'StringLiteral') &&
            typeof arg0.value === 'string' &&
            /^location$/i.test(arg0.value.trim()) &&
            arg1
          ) {
            const locTaint = evaluateNodeTaint(
              arg1,
              scope.taintedVars,
              scope.sanitizedVars,
              'redirect'
            );
            if (locTaint) {
              context.report({
                node: arg1,
                message: `Tainted data from ${locTaint} reaches Location redirect header without sanitization (Open Redirect risk). Use sanitizeRedirectPath() and resolveCanonicalAuthOrigin().`,
              });
            }
            return;
          }

          if (
            (objectName === 'NextResponse' || objectName === 'Response') &&
            methodName === 'json' &&
            arg1 &&
            arg1.type === 'ObjectExpression'
          ) {
            for (const prop of arg1.properties || []) {
              if (!prop || prop.type === 'SpreadElement' || !prop.key) continue;
              if ((prop.key.name || prop.key.value) === 'headers' && prop.value) {
                for (const locVal of extractLocationHeaderValueExpr(prop.value)) {
                  const locTaint = evaluateNodeTaint(
                    locVal,
                    scope.taintedVars,
                    scope.sanitizedVars,
                    'redirect'
                  );
                  if (locTaint) {
                    context.report({
                      node: locVal,
                      message: `Tainted data from ${locTaint} reaches Location redirect header without sanitization (Open Redirect risk).`,
                    });
                  }
                }
              }
            }
          }

          // 2b. SINK: DOMParser.parseFromString(taintedHtml, ...)
          if (methodName === 'parseFromString' && arg0) {
            const parseTaint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'dom'
            );
            if (parseTaint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${parseTaint} reaches DOMParser.parseFromString() sink without sanitization.`,
              });
              return;
            }
          }

          // 3. SINK: Database writes (.insert, .upsert, .update, .rpc)
          if (
            methodName &&
            DB_WRITE_METHODS.has(methodName) &&
            node.callee.type === 'MemberExpression'
          ) {
            const payloadArg = methodName === 'rpc' ? arg1 || arg0 : arg0;
            const taint = evaluateNodeTaint(
              payloadArg,
              scope.taintedVars,
              scope.sanitizedVars,
              'db'
            );
            if (taint && !taint.startsWith('CLI ')) {
              context.report({
                node: payloadArg || node,
                message: `Tainted data from ${taint} reaches database write sink (.${methodName}()) without validation or sanitization.`,
              });
            }
            return;
          }

          // 4. SINK: Shell commands (exec, execSync, spawn, etc.)
          if (isShellExecCall(node)) {
            const isDirectNoShellSpawn =
              (methodName === 'spawn' ||
                methodName === 'spawnSync' ||
                methodName === 'execFile' ||
                methodName === 'execFileSync') &&
              (node.arguments || []).some(
                (arg) =>
                  arg &&
                  arg.type === 'ObjectExpression' &&
                  (arg.properties || []).some(
                    (p) =>
                      p &&
                      (p.type === 'Property' || p.type === 'ObjectProperty') &&
                      p.key &&
                      (p.key.name || p.key.value) === 'shell' &&
                      p.value &&
                      (p.value.type === 'BooleanLiteral' || p.value.type === 'Literal') &&
                      p.value.value === false
                  )
              );
            const callArgs = node.arguments || [];
            for (let idx = 0; idx < callArgs.length; idx += 1) {
              const arg = callArgs[idx];
              const sinkKind = isDirectNoShellSpawn
                ? idx === 0
                  ? 'shell'
                  : 'local-dev-url'
                : 'shell';
              const taint = evaluateNodeTaint(
                arg,
                scope.taintedVars,
                scope.sanitizedVars,
                sinkKind
              );
              if (taint) {
                context.report({
                  node: arg,
                  message: `Tainted data from ${taint} reaches shell command sink (${methodName}()) (Command Injection risk).`,
                });
              }
            }
            return;
          }

          // 5. SINK: File system access (fs.readFile*, fs.writeFile*, fs.unlink*, etc.)
          if (methodName && FS_ACCESS_METHODS.has(methodName)) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'fs'
            );
            if (taint && !taint.startsWith('CLI ')) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches file system sink (${methodName}()) (Path Traversal risk).`,
              });
            }
            return;
          }

          // 6. SINK: External URL navigation (window.open, location.assign, location.replace)
          if (
            (objectName === 'window' && methodName === 'open') ||
            (objectName === 'location' &&
              (methodName === 'assign' || methodName === 'replace'))
          ) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'navigation'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches external URL navigation sink (${objectName}.${methodName}()) without sanitization.`,
              });
            }
            return;
          }

          // 6b. SINK: Client router navigation (router.push, router.replace) — skip static relative single-slash / ROUTES prefixes
          if (
            objectName === 'router' &&
            (methodName === 'push' || methodName === 'replace') &&
            arg0
          ) {
            if (!isSafeClientNavigationTarget(arg0)) {
              const taint = evaluateNodeTaint(
                arg0,
                scope.taintedVars,
                scope.sanitizedVars,
                'navigation'
              );
              if (taint) {
                context.report({
                  node: arg0,
                  message: `Tainted data from ${taint} reaches client navigation sink (${objectName}.${methodName}()) without sanitization.`,
                });
              }
            }
            return;
          }

          // 7. SINK: PostgREST filter string injection (.or(), .filter()) (CWE-943)
          if (
            (methodName === 'or' || methodName === 'filter') &&
            node.callee.type === 'MemberExpression'
          ) {
            for (const arg of node.arguments || []) {
              const taint = evaluateNodeTaint(
                arg,
                scope.taintedVars,
                scope.sanitizedVars,
                'filter'
              );
              if (taint) {
                context.report({
                  node: arg,
                  message: `Tainted data from ${taint} reaches PostgREST .${methodName}() filter string without sanitization (PostgREST Filter Injection CWE-943). Sanitize via parseCatalogQuery() or numeric validation first.`,
                });
                continue;
              }
              if (methodName === 'or' && arg && arg.type === 'TemplateLiteral') {
                for (const expr of arg.expressions || []) {
                  if (!isSanitizedNode(expr, 'filter', scope.sanitizedVars, null)) {
                    context.report({
                      node: expr,
                      message:
                        'Unvalidated interpolation inside PostgREST .or() filter template (PostgREST Filter Injection CWE-943). Validate identifiers with isSafePostgrestFilterId() or isValidUuid() first.',
                    });
                    break;
                  }
                }
              }
            }
            return;
          }

          // 8. SINK: Dynamic RegExp(tainted) call (ReDoS CWE-1333)
          if (
            methodName === 'RegExp' &&
            (objectName === null ||
              objectName === 'globalThis' ||
              objectName === 'window')
          ) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'regex'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches dynamic RegExp() constructor without sanitization (ReDoS CWE-1333 risk).`,
              });
            }
          }
        },

        OptionalCallExpression(node) {
          const scope = currentScope();
          if (!scope) return;
          if (isFetchCall(node, scope.fetchAliases)) {
            const arg0 = node.arguments && node.arguments[0];
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'fetch'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches fetch() sink without sanitization (SSRF risk). Validate with isAllowedR2EndpointUrl() or numeric/origin sanitization first.`,
              });
            }
          }
        },
        NewExpression(node) {
          const scope = currentScope();
          if (!scope) return;
          const { objectName, methodName } = getCalleeName(node);
          const arg0 = node.arguments && node.arguments[0];
          const arg1 = node.arguments && node.arguments[1];
          if (
            methodName === 'RegExp' &&
            (objectName === null ||
              objectName === 'globalThis' ||
              objectName === 'window')
          ) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'regex'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches dynamic new RegExp() constructor without sanitization (ReDoS CWE-1333 risk).`,
              });
            }
          } else if (
            methodName === 'Request' &&
            (objectName === null ||
              objectName === 'globalThis' ||
              objectName === 'window' ||
              objectName === 'self' ||
              objectName === 'global')
          ) {
            const taint = evaluateNodeTaint(
              arg0,
              scope.taintedVars,
              scope.sanitizedVars,
              'fetch'
            );
            if (taint) {
              context.report({
                node: arg0,
                message: `Tainted data from ${taint} reaches new Request() sink without sanitization (SSRF risk). Validate with isAllowedR2EndpointUrl() or numeric/origin sanitization first.`,
              });
            }
          } else if (objectName === null && methodName === 'Headers' && arg0) {
            for (const locVal of extractLocationHeaderValueExpr(arg0)) {
              const locTaint = evaluateNodeTaint(
                locVal,
                scope.taintedVars,
                scope.sanitizedVars,
                'redirect'
              );
              if (locTaint) {
                context.report({
                  node: locVal,
                  message: `Tainted data from ${locTaint} reaches Location redirect header without sanitization (Open Redirect risk).`,
                });
              }
            }
          } else if (
            objectName === null &&
            (methodName === 'Response' || methodName === 'NextResponse') &&
            arg1 &&
            arg1.type === 'ObjectExpression'
          ) {
            for (const prop of arg1.properties || []) {
              if (!prop || prop.type === 'SpreadElement' || !prop.key) continue;
              if ((prop.key.name || prop.key.value) === 'headers' && prop.value) {
                for (const locVal of extractLocationHeaderValueExpr(prop.value)) {
                  const locTaint = evaluateNodeTaint(
                    locVal,
                    scope.taintedVars,
                    scope.sanitizedVars,
                    'redirect'
                  );
                  if (locTaint) {
                    context.report({
                      node: locVal,
                      message: `Tainted data from ${locTaint} reaches Location redirect header without sanitization (Open Redirect risk).`,
                    });
                  }
                }
              }
            }
          }
        },
      };
    },
  };

module.exports = {
  noDangerousExecutionRule,
  noUnsafeDomInjectionRule,
  noTaintedRequestSinkRule,
};
