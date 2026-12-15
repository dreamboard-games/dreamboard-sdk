import { compare, valid } from "semver";
import { z } from "zod";
import type { CompilerDiagnostic } from "./diagnostics.js";

const versionResponse = z.object({
  uiSdkVersion: z.string().refine((value) => valid(value) === value),
});

export async function checkHostedSdk(
  installed: string,
): Promise<CompilerDiagnostic | undefined> {
  let hosted: string;
  try {
    const response = await fetch("https://api.dreamboard.games/api/version", {
      signal: AbortSignal.timeout(2000),
      redirect: "error",
    });
    if (!response.ok) throw new Error(response.statusText);
    hosted = versionResponse.parse(await response.json()).uiSdkVersion;
  } catch {
    return {
      type: "project",
      category: "configuration",
      severity: "warning",
      code: "HOSTED_SDK_UNAVAILABLE",
      message:
        "Could not confirm the hosted SDK version. Only local checks ran.",
    };
  }

  const order = compare(installed, hosted);
  if (order === 0) return;
  return {
    type: "project",
    category: "configuration",
    context: { file: "package.json" },
    severity: order < 0 ? "error" : "warning",
    code: order < 0 ? "SDK_VERSION_OUTDATED" : "SDK_VERSION_AHEAD",
    message:
      order < 0
        ? `Installed SDK ${installed} is older than hosted SDK ${hosted}. Pin @dreamboard-games/sdk, @dreamboard-games/compiler and @dreamboard-games/table (if used) to ${hosted}, run pnpm install, then rerun pnpm check.`
        : `Installed SDK ${installed} is newer than hosted SDK ${hosted}. Hosted builds may fail until the deployment catches up.`,
  };
}
