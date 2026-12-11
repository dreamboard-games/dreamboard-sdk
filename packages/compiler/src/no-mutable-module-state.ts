import type { Rule, Scope } from "eslint";

const MUTATING_METHODS = new Set([
  // Array / TypedArray
  "push",
  "pop",
  "shift",
  "unshift",
  "splice",
  "sort",
  "reverse",
  "fill",
  "copyWithin",
  // Map / Set / WeakMap / WeakSet
  "set",
  "add",
  "delete",
  "clear",
  // Date
  "setTime",
  "setMilliseconds",
  "setUTCMilliseconds",
  "setSeconds",
  "setUTCSeconds",
  "setMinutes",
  "setUTCMinutes",
  "setHours",
  "setUTCHours",
  "setDate",
  "setUTCDate",
  "setMonth",
  "setUTCMonth",
  "setFullYear",
  "setUTCFullYear",
]);

const CONTAINER_ACCESS_METHODS = new Set(["get", "at"]);

const OBJECT_MUTATOR_METHODS = new Set([
  "assign",
  "defineProperty",
  "defineProperties",
  "setPrototypeOf",
]);

const REFLECT_MUTATOR_METHODS = new Set([
  "set",
  "deleteProperty",
  "defineProperty",
  "setPrototypeOf",
]);

const GLOBAL_OBJECTS = new Set(["globalThis", "self", "window", "global"]);

const SYNC_CALLBACK_METHODS = new Set([
  "forEach",
  "map",
  "filter",
  "flatMap",
  "some",
  "every",
  "find",
  "findIndex",
  "findLast",
  "findLastIndex",
  "reduce",
  "reduceRight",
  "sort",
]);

export const mutableModuleStateGuidance =
  "Reducer code must not mutate module-owned or shared state across calls. Keep mutable game state in reducer state, use immutable lookup tables, or create temporary collections inside a single call.";

/**
 * Runtime view of an ESTree/TSESTree node (including TS wrapper nodes that
 * `@types/estree` does not enumerate).
 */
type AnyNode = Rule.Node & {
  [key: string]: unknown;
  parent?: AnyNode | null;
};

function isNode(value: unknown): value is AnyNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string"
  );
}

function asNode(value: unknown): AnyNode | null {
  return isNode(value) ? value : null;
}

const TS_WRAPPER_TYPES = new Set([
  "TSAsExpression",
  "TSTypeAssertion",
  "TSNonNullExpression",
  "TSSatisfiesExpression",
  "ChainExpression",
]);

function unwrap(raw: unknown): AnyNode | null {
  let node = asNode(raw);
  while (node && TS_WRAPPER_TYPES.has(node.type)) {
    node = asNode(node.expression);
  }
  return node;
}

function getPropertyName(member: AnyNode): string | null {
  const property = asNode(member.property);
  if (!property) return null;
  if (!member.computed && property.type === "Identifier") {
    return typeof property.name === "string" ? property.name : null;
  }
  if (
    member.computed &&
    property.type === "Literal" &&
    typeof property.value === "string"
  ) {
    return property.value;
  }
  return null;
}

function isFunctionNode(node: AnyNode): boolean {
  return (
    node.type === "FunctionDeclaration" ||
    node.type === "FunctionExpression" ||
    node.type === "ArrowFunctionExpression"
  );
}

function enclosingFunction(node: AnyNode): AnyNode | null {
  let cur = asNode(node.parent);
  while (cur) {
    if (isFunctionNode(cur)) return cur;
    cur = asNode(cur.parent);
  }
  return null;
}

function findVariable(
  scope: Scope.Scope | null,
  name: string,
): Scope.Variable | null {
  let cur = scope;
  while (cur) {
    const found = cur.set.get(name);
    if (found) return found;
    cur = cur.upper;
  }
  return null;
}

function isModuleScope(scope: Scope.Scope | null): boolean {
  return scope !== null && (scope.type === "module" || scope.type === "global");
}

function isNonEscapingLocalHelper(
  fnNode: AnyNode,
  scope: Scope.Scope | null,
  declBlock: AnyNode,
  sourceCode: Rule.RuleContext["sourceCode"],
  visited: Set<AnyNode>,
): boolean {
  if (visited.has(fnNode)) return true;
  visited.add(fnNode);
  let helperName: string | null = null;
  const parent = asNode(fnNode.parent);
  if (fnNode.type === "FunctionDeclaration") {
    const id = asNode(fnNode.id);
    if (id?.type === "Identifier" && typeof id.name === "string") {
      helperName = id.name;
    }
  } else if (parent?.type === "VariableDeclarator" && parent.init === fnNode) {
    const id = asNode(parent.id);
    if (id?.type === "Identifier" && typeof id.name === "string") {
      helperName = id.name;
    }
  }
  if (!helperName || !scope?.upper) return false;
  const variable = findVariable(scope.upper, helperName);
  if (!variable || isModuleScope(variable.scope)) return false;
  return variable.references.every((ref) => {
    if (ref.init) return true;
    const id = asNode(ref.identifier);
    const idParent = asNode(id?.parent);
    if (idParent?.type !== "CallExpression" || idParent.callee !== id) {
      return false;
    }
    return isInsideSingleCallContext(idParent, declBlock, sourceCode, visited);
  });
}

function isSingleCallCallback(
  fnNode: AnyNode,
  scope: Scope.Scope | null,
  declBlock: AnyNode,
  sourceCode: Rule.RuleContext["sourceCode"],
  visited: Set<AnyNode>,
): boolean {
  const parent = asNode(fnNode.parent);
  if (!parent) return false;
  if (parent.type === "CallExpression" && parent.callee === fnNode) {
    return true;
  }
  if (parent.type === "CallExpression" && Array.isArray(parent.arguments)) {
    const callee = unwrap(parent.callee);
    if (
      parent.arguments.some((arg) => arg === fnNode) &&
      callee?.type === "MemberExpression"
    ) {
      const name = getPropertyName(callee);
      if (name && SYNC_CALLBACK_METHODS.has(name)) return true;
    }
  }
  return isNonEscapingLocalHelper(
    fnNode,
    scope,
    declBlock,
    sourceCode,
    visited,
  );
}

function isInsideSingleCallContext(
  node: AnyNode,
  declBlock: AnyNode,
  sourceCode: Rule.RuleContext["sourceCode"],
  visited: Set<AnyNode>,
): boolean {
  let fn = enclosingFunction(node);
  while (fn && fn !== declBlock) {
    const fnScope = sourceCode.getScope(fn);
    if (!isSingleCallCallback(fn, fnScope, declBlock, sourceCode, visited)) {
      return false;
    }
    fn = enclosingFunction(fn);
  }
  return fn === declBlock;
}

function collectPatternTargets(
  raw: unknown,
  out: AnyNode[] = [],
  skipRest = false,
): AnyNode[] {
  const pattern = unwrap(raw);
  if (!pattern) return out;
  switch (pattern.type) {
    case "Identifier":
    case "MemberExpression":
      out.push(pattern);
      break;
    case "AssignmentPattern":
      collectPatternTargets(pattern.left, out, skipRest);
      break;
    case "RestElement":
      if (!skipRest) collectPatternTargets(pattern.argument, out, skipRest);
      break;
    case "ArrayPattern":
      if (Array.isArray(pattern.elements)) {
        for (const element of pattern.elements) {
          collectPatternTargets(element, out, skipRest);
        }
      }
      break;
    case "ObjectPattern":
      if (Array.isArray(pattern.properties)) {
        for (const rawProp of pattern.properties) {
          const property = asNode(rawProp);
          if (!property) continue;
          if (property.type === "RestElement") {
            if (!skipRest) {
              collectPatternTargets(property.argument, out, skipRest);
            }
          } else {
            collectPatternTargets(property.value, out, skipRest);
          }
        }
      }
      break;
  }
  return out;
}

function rootIdentifierOfMember(raw: unknown): AnyNode | null {
  let cur = unwrap(raw);
  while (cur) {
    if (cur.type === "Identifier") return cur;
    if (cur.type === "MemberExpression") {
      cur = unwrap(cur.object);
    } else if (cur.type === "CallExpression") {
      const callee = unwrap(cur.callee);
      if (
        callee?.type === "MemberExpression" &&
        CONTAINER_ACCESS_METHODS.has(getPropertyName(callee) ?? "")
      ) {
        cur = unwrap(callee.object);
      } else {
        return null;
      }
    } else {
      return null;
    }
  }
  return null;
}

/**
 * Flags writes to module-owned variables and mutations of module-owned objects,
 * arrays, maps, sets, globals, static class fields, and escaping factory closures
 * so reducer workers can be safely reused across moves and tutorials.
 */
export const noMutableModuleStateRule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow mutating module-owned or shared closure state across reducer calls.",
    },
    schema: [],
  },
  create(context) {
    const { sourceCode } = context;
    const aliasedModuleVars = new Map<Scope.Variable, string>();

    function moduleRootOf(raw: unknown, scope: Scope.Scope): string | null {
      const expr = unwrap(raw);
      if (!expr) return null;

      if (expr.type === "Identifier" && typeof expr.name === "string") {
        const variable = findVariable(scope, expr.name);
        if (!variable) {
          return GLOBAL_OBJECTS.has(expr.name) ? expr.name : null;
        }
        const aliased = aliasedModuleVars.get(variable);
        if (aliased !== undefined) return aliased;
        if (isModuleScope(variable.scope)) {
          if (variable.defs.length === 0) {
            return GLOBAL_OBJECTS.has(variable.name) ? variable.name : null;
          }
          return variable.name;
        }
        return null;
      }

      if (expr.type === "MemberExpression") {
        if (getPropertyName(expr) === "prototype") {
          return sourceCode.getText(expr);
        }
        return moduleRootOf(expr.object, scope);
      }

      if (expr.type === "CallExpression") {
        const callee = unwrap(expr.callee);
        if (callee?.type === "MemberExpression") {
          const method = getPropertyName(callee);
          if (method && CONTAINER_ACCESS_METHODS.has(method)) {
            return moduleRootOf(callee.object, scope);
          }
        }
        return null;
      }

      if (expr.type === "ThisExpression") {
        let cur = asNode(expr.parent);
        while (cur) {
          if (cur.type === "StaticBlock") return "class static state";
          if (cur.type === "MethodDefinition") {
            return cur.static === true ? "class static state" : null;
          }
          const curParent = asNode(cur.parent);
          if (isFunctionNode(cur) && curParent?.type !== "MethodDefinition") {
            return null;
          }
          cur = curParent;
        }
        return null;
      }

      return null;
    }

    function isRetainedClosureVariable(
      variable: Scope.Variable,
      node: AnyNode,
    ): boolean {
      if (isModuleScope(variable.scope)) return false;
      const declBlock = asNode(variable.scope.variableScope.block);
      if (!declBlock || !isFunctionNode(declBlock)) return false;
      return !isInsideSingleCallContext(node, declBlock, sourceCode, new Set());
    }

    function reportWrite(node: AnyNode, targetName: string, action: string) {
      context.report({
        node,
        message: `Cannot ${action} '${targetName}' in reducer code. ${mutableModuleStateGuidance}`,
      });
    }

    function checkWriteTarget(rawTarget: unknown, reportNode: AnyNode) {
      const scope = sourceCode.getScope(reportNode);
      const expr = unwrap(rawTarget);
      if (!expr) return;

      if (expr.type === "Identifier" && typeof expr.name === "string") {
        const variable = findVariable(scope, expr.name);
        if (!variable) {
          if (GLOBAL_OBJECTS.has(expr.name)) {
            reportWrite(reportNode, expr.name, "reassign");
          }
          return;
        }
        if (isModuleScope(variable.scope)) {
          reportWrite(reportNode, variable.name, "reassign module variable");
        } else if (isRetainedClosureVariable(variable, reportNode)) {
          reportWrite(
            reportNode,
            variable.name,
            "reassign shared closure variable",
          );
        }
        return;
      }

      if (expr.type === "MemberExpression") {
        const root = moduleRootOf(expr, scope);
        if (root && enclosingFunction(reportNode)) {
          reportWrite(reportNode, root, "mutate module-owned");
          return;
        }
        const base = rootIdentifierOfMember(expr);
        if (base && typeof base.name === "string") {
          const variable = findVariable(scope, base.name);
          if (variable && isRetainedClosureVariable(variable, reportNode)) {
            reportWrite(reportNode, variable.name, "mutate shared closure");
          }
        }
      }
    }

    return {
      VariableDeclarator(rawNode) {
        const node = asNode(rawNode);
        if (!node || !node.init || !enclosingFunction(node)) return;
        const scope = sourceCode.getScope(rawNode);
        const root = moduleRootOf(node.init, scope);
        if (!root) return;
        // Rest destructuring (`[...copy]`, `{ ...copy }`) allocates a fresh container, not an alias.
        for (const target of collectPatternTargets(node.id, [], true)) {
          if (target.type === "Identifier" && typeof target.name === "string") {
            const variable = findVariable(scope, target.name);
            if (variable && !isModuleScope(variable.scope)) {
              aliasedModuleVars.set(variable, root);
            }
          }
        }
      },

      AssignmentExpression(rawNode) {
        const node = asNode(rawNode);
        if (!node) return;
        for (const target of collectPatternTargets(node.left)) {
          checkWriteTarget(target, node);
        }
      },

      UpdateExpression(rawNode) {
        const node = asNode(rawNode);
        if (node) checkWriteTarget(node.argument, node);
      },

      UnaryExpression(rawNode) {
        const node = asNode(rawNode);
        if (!node || node.operator !== "delete") return;
        const arg = unwrap(node.argument);
        if (arg?.type === "MemberExpression") {
          checkWriteTarget(arg, node);
        }
      },

      ForInStatement(rawNode) {
        const node = asNode(rawNode);
        const left = asNode(node?.left);
        if (node && left && left.type !== "VariableDeclaration") {
          for (const target of collectPatternTargets(left)) {
            checkWriteTarget(target, node);
          }
        }
      },

      ForOfStatement(rawNode) {
        const node = asNode(rawNode);
        const left = asNode(node?.left);
        if (node && left && left.type !== "VariableDeclaration") {
          for (const target of collectPatternTargets(left)) {
            checkWriteTarget(target, node);
          }
        }
      },

      CallExpression(rawNode) {
        const node = asNode(rawNode);
        if (!node) return;
        const callee = unwrap(node.callee);
        if (callee?.type !== "MemberExpression") return;
        const method = getPropertyName(callee);
        if (!method) return;
        const scope = sourceCode.getScope(rawNode);

        if (MUTATING_METHODS.has(method)) {
          const root = moduleRootOf(callee.object, scope);
          if (root && enclosingFunction(node)) {
            reportWrite(node, root, `call '${method}()' on module-owned`);
            return;
          }
          const base = rootIdentifierOfMember(callee.object);
          if (base && typeof base.name === "string") {
            const variable = findVariable(scope, base.name);
            if (variable && isRetainedClosureVariable(variable, node)) {
              reportWrite(
                node,
                variable.name,
                `call '${method}()' on shared closure`,
              );
              return;
            }
          }
        }

        const obj = unwrap(callee.object);
        const args: unknown[] = Array.isArray(node.arguments)
          ? node.arguments
          : [];
        if (
          obj?.type === "Identifier" &&
          typeof obj.name === "string" &&
          ((obj.name === "Object" && OBJECT_MUTATOR_METHODS.has(method)) ||
            (obj.name === "Reflect" && REFLECT_MUTATOR_METHODS.has(method))) &&
          args.length > 0
        ) {
          const targetArg = args[0];
          const root = moduleRootOf(targetArg, scope);
          if (root && enclosingFunction(node)) {
            reportWrite(
              node,
              root,
              `mutate via ${obj.name}.${method}() on module-owned`,
            );
            return;
          }
          const base = rootIdentifierOfMember(targetArg);
          if (base && typeof base.name === "string") {
            const variable = findVariable(scope, base.name);
            if (variable && isRetainedClosureVariable(variable, node)) {
              reportWrite(
                node,
                variable.name,
                `mutate via ${obj.name}.${method}() on shared closure`,
              );
            }
          }
        }
      },
    };
  },
};
