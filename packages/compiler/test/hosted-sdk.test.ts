import { afterEach, expect, test, vi } from "vitest";
import { checkHostedSdk } from "../src/hosted-sdk.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

const installed = "0.5.0-alpha.9";

test("matching versions only request public deployment metadata", async () => {
  const request = vi.fn(async () => Response.json({ uiSdkVersion: installed }));
  vi.stubGlobal("fetch", request);
  expect(await checkHostedSdk(installed)).toBeUndefined();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "https://api.dreamboard.games/api/version",
    { signal: expect.any(AbortSignal), redirect: "error" },
  );
});

test("numeric prereleases compare in release order and explain recovery", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ uiSdkVersion: "0.5.0-alpha.10" }),
  );
  const issue = await checkHostedSdk(installed);
  expect(issue).toMatchObject({
    severity: "error",
    code: "SDK_VERSION_OUTDATED",
  });
  expect(issue?.message).toContain(installed);
  expect(issue?.message).toContain("0.5.0-alpha.10");
  expect(issue?.message).toContain("pnpm check");
});

test("a newer local SDK warns without requiring a downgrade", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ uiSdkVersion: "0.5.0-alpha.8" }),
  );
  expect(await checkHostedSdk(installed)).toMatchObject({
    severity: "warning",
    code: "SDK_VERSION_AHEAD",
  });
});

test.each([
  () => Response.json({ uiSdkVersion: "unknown" }),
  () => Response.json({ uiSdkVersion: null }),
  () => new Response("unavailable", { status: 503 }),
  () => new Response("not JSON"),
  () => Promise.reject(new DOMException("timeout", "TimeoutError")),
])("an unavailable version preserves local success (%#)", async (response) => {
  vi.stubGlobal("fetch", response);
  expect(await checkHostedSdk(installed)).toMatchObject({
    severity: "warning",
    code: "HOSTED_SDK_UNAVAILABLE",
  });
});
