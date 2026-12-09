export const manifestRunner = `export async function run(artifactUrl) {
function manifestDeterminismError(api) {
  return new Error("manifest.ts may not use " + api + "; manifest evaluation must be deterministic.");
}

function deny(api) {
  return function deniedManifestApi() {
    throw manifestDeterminismError(api);
  };
}

function installDeterminismGuards() {
  const originalDate = globalThis.Date;
  Object.defineProperty(globalThis, "Date", {
    configurable: true,
    value: new Proxy(originalDate, {
      apply() {
        throw manifestDeterminismError("Date");
      },
      construct() {
        throw manifestDeterminismError("Date");
      },
      get(target, property, receiver) {
        if (property === "now" || property === "parse" || property === "UTC") {
          return deny("Date." + String(property));
        }
        return Reflect.get(target, property, receiver);
      },
    }),
  });

  Object.defineProperty(globalThis, "Math", {
    configurable: true,
    value: new Proxy(globalThis.Math, {
      get(target, property, receiver) {
        if (property === "random") {
          return deny("Math.random");
        }
        return Reflect.get(target, property, receiver);
      },
    }),
  });

  if (globalThis.crypto) {
    Object.defineProperty(globalThis.crypto, "randomUUID", {
      configurable: true,
      value: deny("crypto.randomUUID"),
    });
    Object.defineProperty(globalThis.crypto, "getRandomValues", {
      configurable: true,
      value: deny("crypto.getRandomValues"),
    });
  }

  if (globalThis.performance) {
    Object.defineProperty(globalThis.performance, "now", {
      configurable: true,
      value: deny("performance.now"),
    });
  }
}

function assertJsonCompatible(value, path, seen) {
  if (value === undefined) {
    throw new Error(path + " is undefined, which is not JSON-compatible.");
  }
  const valueType = typeof value;
  if (valueType === "function" || valueType === "symbol" || valueType === "bigint") {
    throw new Error(path + " is a " + valueType + ", which is not JSON-compatible.");
  }
  if (value === null || valueType === "string" || valueType === "number" || valueType === "boolean") {
    if (valueType === "number" && !Number.isFinite(value)) {
      throw new Error(path + " is not a finite number.");
    }
    return;
  }
  if (typeof value.then === "function") {
    throw new Error(path + " is a Promise, which is not JSON-compatible.");
  }
  if (seen.has(value)) {
    throw new Error(path + " contains a cyclic value.");
  }
  seen.add(value);
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      assertJsonCompatible(value[index], path + "[" + index + "]", seen);
    }
    seen.delete(value);
    return;
  }
  for (const [key, entry] of Object.entries(value)) {
    assertJsonCompatible(entry, path + "." + key, seen);
  }
  seen.delete(value);
}

  installDeterminismGuards();
  const manifestModule = await import(artifactUrl);
  const candidate = await manifestModule.default;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    throw new Error("manifest.ts default export must resolve to a JSON-compatible object.");
  }
  // Zod objects live inside the isolated evaluator. Normalize through the SDK before crossing JSON.
  let manifest;
  try {
    manifest = manifestModule.normalize(candidate);
  } catch (error) {
    throw new Error("Invalid manifest: " + (error instanceof Error ? error.message : String(error)));
  }
  assertJsonCompatible(manifest, "$", new WeakSet());
  return manifest;
}`;
