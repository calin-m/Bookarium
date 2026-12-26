/**
 * @module scripts/lib/sast/ast-utils
 * @scope Layer-0 Babel 8 AST traversal and expression-inspection primitives exporting `parseSecurityModuleAst`, `unwrapTsExpressions`, `getAstStringLiteralValue`, `getAstPropertyName`, `getMemberPropertyName`, `getCallCalleeParts`, `visitAstNodes`, `isAstFunctionNode`, `collectModuleFunctionsMap`, `collectReachableFunctionNodes`, `expressionContainsSubnode`, `isProcessEnvMemberExpr`, and `collectExprIdentifierNames`.
 * @invariant Stay purely functional and side-effect-free with zero imports from sibling `scripts/lib/sast/*` modules or `sast-validators.js`, unwrap TypeScript assertions cleanly without losing nested AST nodes, and never execute inspected source code.
 * @rationale Centralizing shared Babel AST helpers in Layer 0 prevents horizontal imports between Service Worker/CSP and Env/Proxy SAST modules while keeping the public `sast-validators.js` barrel strictly limited to its 20 documented exports.
 * @adr ADR-073, ADR-080, ADR-081
 */

const parser = require('@babel/parser');

const NON_AST_METADATA_KEYS = new Set([
  'type',
  'start',
  'end',
  'loc',
  'extra',
  'comments',
  'leadingComments',
  'trailingComments',
  'innerComments',
  'errors',
]);

/**
 * Parses JS/TS/JSX module or script source with Babel AST without modifying behavior.
 */
function parseSecurityModuleAst(code, options = {}) {
  if (typeof code !== 'string') {
    return { ast: null, error: new Error('Source input must be a string.') };
  }
  try {
    const ast = parser.parse(code, {
      sourceType: options.sourceType || 'unambiguous',
      allowReturnOutsideFunction: Boolean(options.allowReturnOutsideFunction),
      plugins: Array.isArray(options.plugins)
        ? options.plugins
        : ['typescript', 'jsx', 'decorators-legacy'],
    });
    return { ast, error: null };
  } catch (err) {
    return { ast: null, error: err instanceof Error ? err : new Error(String(err)) };
  }
}

function unwrapTsExpressions(node) {
  let curr = node;
  while (
    curr &&
    (curr.type === 'TSAsExpression' ||
      curr.type === 'TSTypeAssertion' ||
      curr.type === 'TSNonNullExpression' ||
      curr.type === 'TSSatisfiesExpression' ||
      curr.type === 'TSTypeCastExpression' ||
      curr.type === 'ParenthesizedExpression')
  ) {
    curr = curr.expression;
  }
  return curr;
}

function getAstStringLiteralValue(node) {
  const unwrapped = unwrapTsExpressions(node);
  if (!unwrapped) return null;
  if (
    (unwrapped.type === 'StringLiteral' || unwrapped.type === 'Literal') &&
    typeof unwrapped.value === 'string'
  ) {
    return unwrapped.value;
  }
  if (
    unwrapped.type === 'TemplateLiteral' &&
    Array.isArray(unwrapped.quasis) &&
    unwrapped.expressions.length === 0
  ) {
    return unwrapped.quasis.map((q) => String(q.value.cooked ?? q.value.raw ?? '')).join('');
  }
  if (unwrapped.type === 'BinaryExpression' && unwrapped.operator === '+') {
    const leftVal = getAstStringLiteralValue(unwrapped.left);
    const rightVal = getAstStringLiteralValue(unwrapped.right);
    if (leftVal !== null && rightVal !== null) {
      return `${leftVal}${rightVal}`;
    }
  }
  if (
    unwrapped.type === 'TemplateLiteral' &&
    Array.isArray(unwrapped.quasis) &&
    unwrapped.expressions.length > 0
  ) {
    let out = '';
    for (let i = 0; i < unwrapped.quasis.length; i++) {
      out += String(unwrapped.quasis[i].value.cooked ?? unwrapped.quasis[i].value.raw ?? '');
      if (i < unwrapped.expressions.length) {
        const exprVal = getAstStringLiteralValue(unwrapped.expressions[i]);
        if (exprVal === null) return null;
        out += exprVal;
      }
    }
    return out;
  }
  return null;
}

function getAstPropertyName(propNode, computed = false) {
  if (!propNode) return null;
  if (!computed) {
    if (propNode.type === 'Identifier') return propNode.name;
    if (propNode.type === 'StringLiteral' || propNode.type === 'Literal') {
      return typeof propNode.value === 'string' ? propNode.value : null;
    }
  }
  return getAstStringLiteralValue(propNode);
}

function getMemberPropertyName(memberNode) {
  if (!memberNode || memberNode.type !== 'MemberExpression') return null;
  return getAstPropertyName(memberNode.property, Boolean(memberNode.computed));
}

function getCallCalleeParts(callNode) {
  if (!callNode || !callNode.callee) return { objectNode: null, objectName: null, methodName: null };
  const callee = unwrapTsExpressions(callNode.callee);
  if (!callee) return { objectNode: null, objectName: null, methodName: null };
  if (callee.type === 'Identifier') {
    return { objectNode: null, objectName: null, methodName: callee.name };
  }
  if (callee.type === 'MemberExpression') {
    const obj = unwrapTsExpressions(callee.object);
    const methodName = getMemberPropertyName(callee);
    const objectName = obj && obj.type === 'Identifier' ? obj.name : null;
    return { objectNode: obj, objectName, methodName };
  }
  return { objectNode: null, objectName: null, methodName: null };
}

function visitAstNodes(rootNode, callback, parent = null) {
  if (!rootNode || typeof rootNode !== 'object') return;
  if (Array.isArray(rootNode)) {
    for (const item of rootNode) {
      visitAstNodes(item, callback, parent);
    }
    return;
  }
  if (typeof rootNode.type === 'string') {
    const shouldDescend = callback(rootNode, parent);
    if (shouldDescend === false) return;
  }
  for (const key of Object.keys(rootNode)) {
    if (NON_AST_METADATA_KEYS.has(key)) continue;
    const child = rootNode[key];
    if (child && typeof child === 'object') {
      visitAstNodes(child, callback, typeof rootNode.type === 'string' ? rootNode : parent);
    }
  }
}

function isAstFunctionNode(node) {
  return Boolean(
    node &&
      (node.type === 'FunctionDeclaration' ||
        node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression' ||
        node.type === 'ObjectMethod')
  );
}

function collectModuleFunctionsMap(ast) {
  const fnMap = new Map();
  visitAstNodes(ast, (node) => {
    if (node.type === 'FunctionDeclaration' && node.id && node.id.name) {
      fnMap.set(node.id.name, node);
    } else if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'Identifier') {
      const init = unwrapTsExpressions(node.init);
      if (isAstFunctionNode(init)) {
        fnMap.set(node.id.name, init);
      }
    }
  });
  return fnMap;
}

function collectReachableFunctionNodes(entryNodes, fnMap) {
  const visitedFns = new Set();
  const queue = [];
  for (const entry of entryNodes) {
    if (entry && !visitedFns.has(entry)) {
      visitedFns.add(entry);
      queue.push(entry);
    }
  }
  while (queue.length > 0) {
    const fnNode = queue.shift();
    visitAstNodes(fnNode, (node) => {
      if (node.type === 'CallExpression') {
        const callee = unwrapTsExpressions(node.callee);
        if (callee && callee.type === 'Identifier' && fnMap.has(callee.name)) {
          const target = fnMap.get(callee.name);
          if (!visitedFns.has(target)) {
            visitedFns.add(target);
            queue.push(target);
          }
        }
        for (const arg of node.arguments || []) {
          const unwrappedArg = unwrapTsExpressions(arg);
          if (unwrappedArg && unwrappedArg.type === 'Identifier' && fnMap.has(unwrappedArg.name)) {
            const target = fnMap.get(unwrappedArg.name);
            if (!visitedFns.has(target)) {
              visitedFns.add(target);
              queue.push(target);
            }
          }
        }
      }
    });
  }
  return Array.from(visitedFns);
}

function expressionContainsSubnode(expr, predicate) {
  let matched = false;
  visitAstNodes(expr, (node) => {
    if (predicate(node)) {
      matched = true;
      return false;
    }
  });
  return matched;
}

function isProcessEnvMemberExpr(node) {
  const n = unwrapTsExpressions(node);
  if (!n || (n.type !== 'MemberExpression' && n.type !== 'OptionalMemberExpression')) return false;
  if (getMemberPropertyName(n) !== 'env') return false;
  const obj = unwrapTsExpressions(n.object);
  if (!obj) return false;
  if (obj.type === 'Identifier' && obj.name === 'process') return true;
  if (
    (obj.type === 'MemberExpression' || obj.type === 'OptionalMemberExpression') &&
    getMemberPropertyName(obj) === 'process'
  ) {
    const root = unwrapTsExpressions(obj.object);
    return Boolean(root && root.type === 'Identifier' && (root.name === 'globalThis' || root.name === 'global'));
  }
  return false;
}

function collectExprIdentifierNames(node) {
  const names = [];
  visitAstNodes(node, (n) => {
    if (n.type === 'Identifier') {
      names.push(n.name);
    }
  });
  return names;
}

module.exports = {
  parseSecurityModuleAst,
  unwrapTsExpressions,
  getAstStringLiteralValue,
  getAstPropertyName,
  getMemberPropertyName,
  getCallCalleeParts,
  visitAstNodes,
  isAstFunctionNode,
  collectModuleFunctionsMap,
  collectReachableFunctionNodes,
  expressionContainsSubnode,
  isProcessEnvMemberExpr,
  collectExprIdentifierNames,
};
