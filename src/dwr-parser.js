/** @import { ParsedRequest, ParsedResponse } from './lib/types.js' */
import { parseScript } from "meriyah";

export function parseRequest(postBody) {
  if (!postBody) return { callCount: 0, calls: [] };
  console.log("parsing request", postBody);
  const map = {};
  for (const line of postBody.split("\n")) {
    const eq = line.indexOf("=");
    if (eq !== -1) map[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  const callCount = parseInt(map.callCount ?? "0", 10);
  const calls = [];
  for (let n = 0; n < callCount; n++) {
    const p = `c${n}-`;
    const params = [];
    // holds c0-e1, c0-e2 args
    const extraMap = new Map();

    let eIdx = 1;
    while (map[`${p}e${eIdx}`] !== undefined) {
      extraMap.set(`${p}e${eIdx}`, map[`${p}e${eIdx}`]);
      eIdx++;
    }

    console.log("extraMap", extraMap);

    let m = 0;
    while (map[`${p}param${m}`] !== undefined) {
      const raw = map[`${p}param${m}`];
      const colon = raw.indexOf(":");
      params.push({ type: raw.slice(0, colon), value: raw.slice(colon + 1) });
      m++;
    }

    // deepresolve params
    for (const p of params) {
      p.value = deepResolveRequest(p.value, p.type, extraMap, new Map());
    }

    console.log("params", params);
    calls.push({
      scriptName: map[`${p}scriptName`] ?? "",
      methodName: map[`${p}methodName`] ?? "",
      callId: map[`${p}id`] ?? String(n),
      params,
    });
  }
  return { callCount, calls };
}
function splitAtFirstDelimiter(str, delim = ":") {
  const i = str.indexOf(delim);
  if (i === -1) {
    console.error("no delim", str);
    assert(false, "no delimiter");
  }
  return [str.slice(0, i).trim(), str.slice(i + 1).trim()];
}

function deepResolveRequest(val, type, extraMap, referenceStore) {
  if (type === "Array") {
    return val
      .slice(1, -1)
      .trim()
      .split(",")
      .filter((v) => v.trim() !== "")
      .map((v) => {
        let [type, value] = splitAtFirstDelimiter(v);
        return deepResolveRequest(value, type, extraMap, referenceStore);
      });
  } else if (type.startsWith("Object")) {
    let assignments = val.slice(1, -1).split(",");
    const obj = {};
    for (const assignment of assignments) {
      if (assignment.trim() === "") {
        continue;
      }
      let [key, valueWithType] = splitAtFirstDelimiter(assignment);
      let [type, value] = splitAtFirstDelimiter(valueWithType);
      console.log(`${key}=>${value}`);
      obj[key] = deepResolveRequest(value, type, extraMap, referenceStore);
    }
    return obj;
  } else if (type == "reference") {
    if (referenceStore.has(val)) {
      return referenceStore.get(val);
    }
    if (extraMap.has(val)) {
      let [t, v] = splitAtFirstDelimiter(extraMap.get(val));
      let resolvedReference = deepResolveRequest(
        v,
        t,
        extraMap,
        referenceStore,
      );
      referenceStore.set(val, resolvedReference);
      console.log("referenceStore", referenceStore);
      return resolvedReference;
    }
  } else if (type === "number") {
    return Number(val);
  } else if (type === "string") {
    return String(val);
  }
  console.log("returned plain", val);
  return val;
}

export function parseResponse(body) {
  // console.log("parsing response",body);
  if (!body) return { results: [] };

  // Strip DWR preamble lines before the actual JS
  const js = body
    .split("\n")
    .filter((l) => !l.startsWith("throw ") && !l.startsWith("//#DWR"))
    .join("\n")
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
      case "Literal":
        return node.value;
      case "ArrayExpression":
        return node.elements.map(resolveNode);
      case "ObjectExpression": {
        const obj = {};
        for (const p of node.properties)
          obj[p.key.name ?? p.key.value] = resolveNode(p.value);
        return obj;
      }
      case "Identifier":
        return vars[node.name] ?? node.name;
      case "UnaryExpression":
        return node.operator === "-"
          ? -resolveNode(node.argument)
          : resolveNode(node.argument);
      default:
        return null;
    }
  };

  // Second-pass: resolve any string values that are var names (forward refs)
  const deepResolve = (val, visitedVars) => {
    console.log("visitedVars", visitedVars);
    if (visitedVars.has(val)) {
      return "<<< Circular Dependency detected - NOT_SUPPORTED >>";
    }
    if (typeof val === "string" && val in vars) {
      let resolved = deepResolve(vars[val], new Set([...visitedVars, val]));

      return resolved;
    }

    if (Array.isArray(val)) {
      let resolved = val.map((e) =>
        deepResolve(e, new Set([...visitedVars, val])),
      );

      return resolved;
    }
    if (val && typeof val === "object") {
      const out = {};
      for (const [k, v] of Object.entries(val))
        out[k] = deepResolve(v, new Set([...visitedVars, val]));

      return out;
    }
    return val;
  };

  for (const stmt of ast.body) {
    // var s0 = {}  or  var s0 = { ... }
    if (stmt.type === "VariableDeclaration") {
      for (const decl of stmt.declarations) {
        console.log(
          "stmt",
          decl.id.name,
          "resolved to ",
          resolveNode(decl.init),
          "for node type",
          decl.init.type,
        );
        if (decl.id.type === "Identifier")
          vars[decl.id.name] = resolveNode(decl.init) ?? {};
      }
    }
    // s0.prop = value
    else if (
      stmt.type === "ExpressionStatement" &&
      stmt.expression.type === "AssignmentExpression" &&
      stmt.expression.left.type === "MemberExpression" &&
      stmt.expression.left.object.type === "Identifier"
    ) {
      const name = stmt.expression.left.object.name;
      const prop =
        stmt.expression.left.property.name ??
        stmt.expression.left.property.value;
      if (!(name in vars)) vars[name] = {};
      if (typeof vars[name] === "object" && vars[name] !== null) {
        vars[name][prop] = resolveNode(stmt.expression.right);
      }
    }
    // dwr.engine._remoteHandleCallback / _remoteHandleException
    else if (
      stmt.type === "ExpressionStatement" &&
      stmt.expression.type === "CallExpression"
    ) {
      const callee = stmt.expression.callee;
      if (callee.type !== "MemberExpression") continue;
      const fn = callee.property.name;
      const args = stmt.expression.arguments;
      if (fn === "_remoteHandleCallback") {
        results.push({
          callId: args[1]?.value ?? "",
          value: deepResolve(resolveNode(args[2]), new Set()),
          error: null,
        });
      } else if (fn === "_remoteHandleException") {
        results.push({
          callId: args[1]?.value ?? "",
          value: null,
          error: deepResolve(resolveNode(args[2]), new Set()),
        });
      }
    }
  }

  return { results };
}
