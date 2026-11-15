/** @import { ParsedRequest, ParsedResponse } from './lib/types.js' */
import { parseScript } from 'meriyah';

export function parseRequest(postBody) {
  if (!postBody) return { callCount: 0, calls: [] };
  const map = {};
  for (const line of postBody.split('\n')) {
    const eq = line.indexOf('=');
    if (eq !== -1) map[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  const callCount = parseInt(map.callCount ?? '0', 10);
  const calls = [];
  for (let n = 0; n < callCount; n++) {
    const p = `c${n}-`;
    const params = [];
    let m = 0;
    while (map[`${p}param${m}`] !== undefined) {
      const raw = map[`${p}param${m}`];
      const colon = raw.indexOf(':');
      params.push({ type: raw.slice(0, colon), value: raw.slice(colon + 1) });
      m++;
    }
    calls.push({
      scriptName: map[`${p}scriptName`] ?? '',
      methodName: map[`${p}methodName`] ?? '',
      callId: map[`${p}id`] ?? String(n),
      params,
    });
  }
  return { callCount, calls };
}

export function parseResponse(body) {
  if (!body) return { results: [] };

  // Strip DWR preamble lines before the actual JS
  const js = body
    .split('\n')
    .filter(l => !l.startsWith('throw ') && !l.startsWith('//#DWR'))
    .join('\n')
    .trim();

  if (!js) return { results: [] };

  let ast;
  try {
    ast = parseScript(js);
  } catch {
    return { results: [] };
  }

  // Walk AST to build variable map and collect callback results
  const vars = {};
  const results = [];

  const resolveNode = (node) => {
    if (!node) return null;
    switch (node.type) {
      case 'Literal': return node.value;
      case 'ArrayExpression': return node.elements.map(resolveNode);
      case 'ObjectExpression': {
        const obj = {};
        for (const p of node.properties) obj[p.key.name ?? p.key.value] = resolveNode(p.value);
        return obj;
      }
      case 'Identifier': return vars[node.name] ?? node.name;
      case 'UnaryExpression': return node.operator === '-' ? -resolveNode(node.argument) : resolveNode(node.argument);
      default: return null;
    }
  };

  // Second-pass: resolve any string values that are var names (forward refs)
  const deepResolve = (val) => {
    if (typeof val === 'string' && val in vars) return deepResolve(vars[val]);
    if (Array.isArray(val)) return val.map(deepResolve);
    if (val && typeof val === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(val)) out[k] = deepResolve(v);
      return out;
    }
    return val;
  };

  for (const stmt of ast.body) {
    // var s0 = {}  or  var s0 = { ... }
    if (stmt.type === 'VariableDeclaration') {
      for (const decl of stmt.declarations) {
        if (decl.id.type === 'Identifier') vars[decl.id.name] = resolveNode(decl.init) ?? {};
      }
    }
    // s0.prop = value
    else if (
      stmt.type === 'ExpressionStatement' &&
      stmt.expression.type === 'AssignmentExpression' &&
      stmt.expression.left.type === 'MemberExpression' &&
      stmt.expression.left.object.type === 'Identifier'
    ) {
      const name = stmt.expression.left.object.name;
      const prop = stmt.expression.left.property.name ?? stmt.expression.left.property.value;
      if (!(name in vars)) vars[name] = {};
      if (typeof vars[name] === 'object' && vars[name] !== null) {
        vars[name][prop] = resolveNode(stmt.expression.right);
      }
    }
    // dwr.engine._remoteHandleCallback / _remoteHandleException
    else if (
      stmt.type === 'ExpressionStatement' &&
      stmt.expression.type === 'CallExpression'
    ) {
      const callee = stmt.expression.callee;
      if (callee.type !== 'MemberExpression') continue;
      const fn = callee.property.name;
      const args = stmt.expression.arguments;
      if (fn === '_remoteHandleCallback') {
        results.push({ callId: args[1]?.value ?? '', value: deepResolve(resolveNode(args[2])), error: null });
      } else if (fn === '_remoteHandleException') {
        results.push({ callId: args[1]?.value ?? '', value: null, error: deepResolve(resolveNode(args[2])) });
      }
    }
  }

  return { results };
}
