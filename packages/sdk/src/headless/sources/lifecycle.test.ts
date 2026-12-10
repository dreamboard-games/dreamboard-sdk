import type { SourceCommand } from "./types.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGameInstance } from "../instance.js";
import { createSourceLifecycle } from "./lifecycle.js";
import { playerSeatColor } from "../../shared/protocol/players.js";
import { staticSource } from "./static.js";

import { session, frame } from "./__fixtures__/frames.js";
function setup() {
  const send = vi.fn<(command: SourceCommand) => void>();
  const recover = vi.fn();
  const close = vi.fn();
  const lifecycle = createSourceLifecycle({
    context: { sessionId: session.sessionId, playerId: "alice" },
    send,
    recover,
    close,
    timeoutMs: 100,
  });
  lifecycle.session(session);
  lifecycle.frame(frame());
  return { ...lifecycle, send, recover, close };
}
afterEach(() => vi.useRealTimers());
describe("source request lifecycle", () => {
  it("deduplicates snapshots while completing duplicate-frame recovery", () => {
    const x = setup();
    const snapshot = x.source.store.get().snapshot;
    const listener = vi.fn();
    const subscription = x.source.store.subscribe(listener);
    x.frame(frame());
    expect(listener).not.toHaveBeenCalled();
    x.recovering();
    x.frame(frame());
    expect(x.source.store.get().connection).toBe("ready");
    expect(x.source.store.get().snapshot).toBe(snapshot);
    subscription.unsubscribe();
    x.source.dispose();
  });
  it("does not retry after synchronous recovery acknowledges an unchanged frame", async () => {
    vi.useFakeTimers();
    const x = setup();
    const promise = x.source.submit("move", {});
    const command = x.send.mock.calls[0][0];
    x.frame(frame(2));
    const snapshot = x.source.store.get().snapshot;
    x.recover.mockImplementation(() =>
      x.frame(frame(2), command.clientActionId),
    );
    vi.advanceTimersByTime(300);
    await expect(promise).resolves.toEqual({ accepted: true });
    expect(x.source.store.get().snapshot).toBe(snapshot);
    expect(x.source.store.get().request).toBeNull();
    expect(x.send).toHaveBeenCalledOnce();
    expect(x.close).not.toHaveBeenCalled();
    x.source.dispose();
  });
  it("only acknowledgment completes a request, preserving a later frame's actual cause", async () => {
    const x = setup();
    const promise = x.source.submit("move", {});
    const command = x.send.mock.calls[0][0];
    x.frame({ ...frame(2), causedBy: command.clientActionId });
    expect(x.source.store.get().request?.clientActionId).toBe(
      command.clientActionId,
    );
    x.retry();
    expect(x.send.mock.calls[1][0]).toBe(command);
    x.frame({ ...frame(7), causedBy: "another-action" });
    const snapshot = x.source.store.get().snapshot;
    x.frame(frame(7), "unrelated");
    expect(x.source.store.get().request).not.toBeNull();
    x.frame(frame(7), command.clientActionId);
    await expect(promise).resolves.toEqual({ accepted: true });
    expect(x.source.store.get().snapshot).toBe(snapshot);
    expect(snapshot?.causedBy).toBe("another-action");
    expect(x.source.store.get().request).toBeNull();
    x.source.dispose();
  });
  it("acknowledges the committing move during a supported seat handoff", async () => {
    const send = vi.fn<(command: SourceCommand) => void>();
    const x = createSourceLifecycle({
      send,
      recover: vi.fn(),
      close: vi.fn(),
      followHostSeat: true,
    });
    x.session(session);
    x.frame(frame());
    const promise = x.source.submit("move", {});
    x.frame(frame(2, "bob"), send.mock.calls[0][0].clientActionId);
    await expect(promise).resolves.toEqual({ accepted: true });
    expect(x.source.store.get()).toMatchObject({
      snapshot: { me: "bob", version: 2 },
      request: null,
    });
    x.source.dispose();
  });
  it("rejects pending work when the host changes perspective even at the same version", async () => {
    const x = createSourceLifecycle({
      send: vi.fn(),
      recover: vi.fn(),
      close: vi.fn(),
      followHostSeat: true,
    });
    x.session(session);
    x.frame(frame());
    const promise = x.source.submit("move", {});
    x.frame(frame(1, "bob"));
    await expect(promise).rejects.toThrow("perspective changed");
    expect(x.source.store.get().snapshot?.me).toBe("bob");
    expect(x.source.store.get().request).toBeNull();
    x.source.dispose();
  });
  it("uses the frame roster with fixed metadata and stable fallback names and colors", () => {
    const x = createSourceLifecycle({
      send: vi.fn(),
      recover: vi.fn(),
      close: vi.fn(),
    });
    x.session({
      ...session,
      players: [
        { playerId: "alice", displayName: "A", color: "purple" },
        { playerId: "absent", displayName: "Absent" },
      ],
    });
    x.frame({ ...frame(), players: ["bob", "alice", "charlie"] });
    expect(x.source.store.get().snapshot?.players).toEqual([
      { playerId: "bob", displayName: "Player 1", color: playerSeatColor(0) },
      { playerId: "alice", displayName: "A", color: "purple" },
      {
        playerId: "charlie",
        displayName: "Player 3",
        color: playerSeatColor(2),
      },
    ]);
    x.session({
      ...session,
      players: [{ playerId: "alice", displayName: "Changed" }],
    });
    x.frame({ ...frame(2), players: ["charlie", "alice", "bob"] });
    expect(
      x.source.store
        .get()
        .snapshot?.players.map((p) => [p.displayName, p.color]),
    ).toEqual([
      ["Player 3", playerSeatColor(2)],
      ["A", "purple"],
      ["Player 1", playerSeatColor(0)],
    ]);
    expect(playerSeatColor(8)).toBe(playerSeatColor(0));
    x.source.dispose();
  });
  it("rejects a frame from a different authority session", () => {
    const x = setup();
    const value = frame(2);
    x.frame({
      ...value,
      basis: { ...value.basis, sessionId: "another-session" },
    });
    expect(x.source.store.get().connection).toBe("failed");
    expect(x.source.store.get().failure?.message).toContain(
      "authority session changed",
    );
    x.source.dispose();
  });
  it("never converts malformed submit params to cancellation", async () => {
    const x = setup();
    await expect(
      Reflect.apply(x.source.submit, null, ["move", undefined]),
    ).rejects.toThrow();
    expect(x.send).not.toHaveBeenCalled();
    expect(x.source.store.get().request).toBeNull();
    x.source.dispose();
  });

  it("publishes the covering frame and clears pending before promise completion", async () => {
    const x = setup();
    const promise = x.source.submit("move", {});
    const id = x.send.mock.calls[0][0].clientActionId;
    x.frame(frame(2), id);
    expect(x.source.store.get().snapshot?.version).toBe(2);
    expect(x.source.store.get().request).toBeNull();
    await expect(promise).resolves.toEqual({ accepted: true });
    x.source.dispose();
  });
  it("copies original command and retries exact ID/basis, rejecting concurrent intent", async () => {
    const x = setup();
    const params = { target: ["a"] };
    const p = x.source.submit("move", params);
    params.target.push("b");
    x.frame(frame(2));
    x.retry();
    expect(x.send.mock.calls[1][0]).toBe(x.send.mock.calls[0][0]);
    expect(x.send.mock.calls[0][0]).toMatchObject({
      params: { target: ["a"] },
    });
    expect(Object.isFrozen(x.send.mock.calls[0][0].basis)).toBe(true);
    await expect(x.source.cancel("move")).rejects.toThrow("already pending");
    x.result({
      type: "interaction.result",
      clientActionId: x.send.mock.calls[0][0].clientActionId,
      accepted: false,
      errorCode: "stale-basis",
    });
    expect((await p).accepted).toBe(false);
    x.retry();
    expect(x.send).toHaveBeenCalledTimes(2);
    x.source.dispose();
  });
  it("resumes and retries unconfirmed intent, then closes on exhaustion", async () => {
    vi.useFakeTimers();
    const x = setup();
    const p = x.source.cancel("move").catch((error: unknown) => error);
    const command = x.send.mock.calls[0][0];
    vi.advanceTimersByTime(100);
    expect(x.recover).toHaveBeenCalledWith(command.clientActionId);
    expect(x.send.mock.calls.map(([value]) => value)).toEqual([
      command,
      command,
    ]);
    vi.advanceTimersByTime(100);
    expect(await p).toEqual(new Error("Gameplay source recovery timed out."));
    expect(x.close).toHaveBeenCalledOnce();
  });
  it("disposal rejects unresolved promise and ignores obsolete ingress", async () => {
    const x = setup();
    const p = x.source.submit("move", null);
    const snapshot = x.source.store.get().snapshot;
    x.source.dispose();
    await expect(p).rejects.toThrow("disposed");
    expect(x.source.store.get().connection).toBe("closed");
    expect(x.source.store.get().snapshot).toBe(snapshot);
    const state = x.source.store.get();
    expect(state.failure).toBeNull();
    x.frame(frame(9));
    x.session(session);
    expect(x.source.store.get()).toBe(state);
  });
  it("retains the original idle failure and ignores later failures", () => {
    const x = setup();
    const failure = new Error("Permission denied.");
    const snapshot = x.source.store.get().snapshot;
    x.fail(failure);
    expect(x.source.store.get().connection).toBe("failed");
    expect(x.source.store.get().snapshot).toBe(snapshot);
    expect(x.source.store.get().failure).toBe(failure);
    x.fail(new Error("Later error"));
    x.source.dispose();
    expect(x.source.store.get().failure).toBe(failure);
    expect(x.source.store.get().connection).toBe("failed");
    expect(x.source.store.get().snapshot).toBe(snapshot);
  });
  it("closes on changed session without replaying across context", async () => {
    const x = setup();
    const p = x.source.submit("move", null);
    x.session({ ...session, sessionId: "replacement" });
    await expect(p).rejects.toThrow("session changed");
    expect(x.close).toHaveBeenCalledOnce();
  });
  it("resolves delivered card images once and revokes them on close", () => {
    const x = createSourceLifecycle({
      send: vi.fn(),
      recover: vi.fn(),
      close: vi.fn(),
    });
    const front = new Blob(["front"], { type: "image/webp" });
    const card = {
      id: "card-1",
      cardType: "spell",
      frontImage: "assets/cards/spell.webp",
      backImage: "assets/cards/missing.webp",
      properties: { power: 7 },
    };
    const assets = { "assets/cards/spell.webp": front };
    x.session({ ...session, assets });
    x.session({ ...session, assets });
    x.frame({
      ...frame(),
      zones: {
        hand: {
          alice: {
            tiles: [],
            cardIds: [
              "card-1",
              "card-2",
              "card-ref:sha256:1fe9af8545d00ca652f78745366c7359b7f7e10414dcd4ed779adc4c4befc984",
            ],
            cardViewsById: {
              "card-1": card,
              "card-2": {
                id: "card-2",
                cardType: "ranked",
                properties: { rank: "A" },
              },
            },
            cardBacksById: {
              "card-ref:sha256:1fe9af8545d00ca652f78745366c7359b7f7e10414dcd4ed779adc4c4befc984":
                "assets/cards/spell.webp",
            },
            playableByCardId: {},
          },
        },
      },
    });
    const view =
      x.source.store.get().snapshot!.frame.zones.hand.alice.cardViewsById[
        "card-1"
      ];
    expect(view.frontImage).toMatch(/^blob:/);
    expect(view.backImage).toBe("assets/cards/missing.webp");
    expect(
      x.source.store.get().snapshot!.frame.zones.hand.alice.cardBacksById[
        "card-ref:sha256:1fe9af8545d00ca652f78745366c7359b7f7e10414dcd4ed779adc4c4befc984"
      ],
    ).toBe(view.frontImage);
    expect(view.properties).toEqual({ power: 7 });
    expect(
      x.source.store.get().snapshot!.frame.zones.hand.alice.cardViewsById[
        "card-2"
      ],
    ).toEqual({ id: "card-2", cardType: "ranked", properties: { rank: "A" } });
    expect(card.frontImage).toBe("assets/cards/spell.webp");
    expect(Object.isFrozen(view)).toBe(true);
    expect(Object.isFrozen(view.properties)).toBe(true);
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    x.source.dispose();
    expect(revoke).toHaveBeenCalledExactlyOnceWith(view.frontImage);
    revoke.mockRestore();
  });
  it("hydrates delivered asset paths in custom view data and exposes game.assets + resolveAsset", () => {
    const x = createSourceLifecycle({
      send: vi.fn(),
      recover: vi.fn(),
      close: vi.fn(),
    });
    const token = new Blob(["token"], { type: "image/png" });
    const card = new Blob(["card"], { type: "image/webp" });
    x.session({
      ...session,
      assets: {
        "assets/critters/fox.png": token,
        "assets/studio/fox-front.webp": card,
      },
    });
    x.frame({
      ...frame(),
      view: {
        market: [
          { id: "constructor", frontImage: "assets/studio/fox-front.webp" },
        ],
        label: "toString",
      },
    });
    const hydratedView = x.source.store.get().snapshot!.frame.view as {
      market: Array<{ id: string; frontImage: string }>;
      label: string;
    };
    expect(hydratedView.market[0].frontImage).toMatch(/^blob:/);
    expect(hydratedView.market[0].id).toBe("constructor");
    expect(hydratedView.label).toBe("toString");
    expect(x.resolveAsset("constructor")).toBeUndefined();

    const assetsConfig = {
      foxToken: "assets/critters/fox.png",
      missing: "assets/critters/missing.png",
    } as const;
    const instance = createGameInstance()({
      source: x.source,
      assets: assetsConfig,
    });
    const snap = instance.getSnapshot();
    const resolvedAssets: Readonly<Record<string, string>> = snap.assets;
    expect(resolvedAssets.foxToken).toMatch(/^blob:/);
    expect(resolvedAssets.missing).toBe("assets/critters/missing.png");
    expect(snap.resolveAsset("assets/critters/fox.png")).toBe(
      resolvedAssets.foxToken,
    );
    expect(snap.resolveAsset("assets/critters/missing.png")).toBe(
      "assets/critters/missing.png",
    );
    instance.dispose();
  });
  it("static source is immutable and connection updates reuse frame", () => {
    const original = frame();
    const source = staticSource({
      me: "alice",
      players: session.players,
      version: 1,
      frame: {
        players: ["alice"],
        events: [],
        view: original.view,
        flow: original.flow,
        availableInteractions: [],
        zones: {},
      },
    });
    expect(source.store.get().snapshot?.frame).not.toBe(original);
    expect(Object.isFrozen(source.store.get().snapshot?.frame?.view)).toBe(
      true,
    );
    const previous = source.store.get().snapshot?.frame;
    expect(Object.isFrozen(source.store.get())).toBe(true);
    source.dispose();
    expect(Object.isFrozen(source.store.get())).toBe(true);
    expect(source.store.get().snapshot?.frame).toBe(previous);
  });
});
