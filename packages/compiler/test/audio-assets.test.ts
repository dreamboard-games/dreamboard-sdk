import { describe, expect, test } from "vitest";
import type { GameTopologyManifest } from "@dreamboard-games/sdk/reducer";
import {
  assertCardImagesInSource,
  MAX_AUDIO_ASSET_BYTES,
  partitionSourceTree,
} from "../src/sources.js";

function manifestWith(
  overrides: Partial<GameTopologyManifest>,
): GameTopologyManifest {
  return {
    players: { minPlayers: 1, maxPlayers: 2 },
    cardSets: [],
    ...overrides,
  };
}

const VALID_OGG = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02]);
const VALID_WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0x00]);
const VALID_M4A = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20,
]);
const VALID_MP3_ID3 = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]);
const VALID_MP3_SYNC = new Uint8Array([0xff, 0xfb, 0x90, 0x00, 0x00, 0x00]);

describe("audio assets in manifest.assets", () => {
  test("accepts valid .ogg, .webm, .m4a, and .mp3 files under 5 MiB", async () => {
    const tree = partitionSourceTree([
      { path: "assets/audio/loop.ogg", bytes: VALID_OGG },
      { path: "assets/audio/loop.webm", bytes: VALID_WEBM },
      { path: "assets/audio/loop.m4a", bytes: VALID_M4A },
      { path: "assets/audio/id3.mp3", bytes: VALID_MP3_ID3 },
      { path: "assets/audio/raw.mp3", bytes: VALID_MP3_SYNC },
    ]);
    await expect(
      assertCardImagesInSource(
        manifestWith({
          assets: {
            ogg: "assets/audio/loop.ogg",
            webm: "assets/audio/loop.webm",
            m4a: "assets/audio/loop.m4a",
            id3: "assets/audio/id3.mp3",
            raw: "assets/audio/raw.mp3",
          },
        }),
        tree,
      ),
    ).resolves.toBeUndefined();
  });

  test("rejects uncompressed .wav and .flac audio files", async () => {
    const wav = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00]);
    const tree = partitionSourceTree([
      { path: "assets/audio/theme.wav", bytes: wav },
    ]);
    await expect(
      assertCardImagesInSource(
        manifestWith({ assets: { theme: "assets/audio/theme.wav" } }),
        tree,
      ),
    ).rejects.toMatchObject({
      code: "UNSUPPORTED_AUDIO_ASSET",
      details: { path: "assets/audio/theme.wav" },
    });
  });

  test("rejects audio assets exceeding 5 MiB", async () => {
    const huge = new Uint8Array(MAX_AUDIO_ASSET_BYTES + 1);
    huge.set(VALID_OGG, 0);
    const tree = partitionSourceTree([
      { path: "assets/audio/huge.ogg", bytes: huge },
    ]);
    await expect(
      assertCardImagesInSource(
        manifestWith({ assets: { huge: "assets/audio/huge.ogg" } }),
        tree,
      ),
    ).rejects.toMatchObject({
      code: "AUDIO_ASSET_TOO_LARGE",
      details: { path: "assets/audio/huge.ogg" },
    });
  });

  test("rejects corrupt or mismatched audio bytes", async () => {
    const junk = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05]);
    const tree = partitionSourceTree([
      { path: "assets/audio/fake.ogg", bytes: junk },
    ]);
    await expect(
      assertCardImagesInSource(
        manifestWith({ assets: { fake: "assets/audio/fake.ogg" } }),
        tree,
      ),
    ).rejects.toMatchObject({
      code: "INVALID_AUDIO_ASSET",
      details: { path: "assets/audio/fake.ogg" },
    });
  });

  test("still rejects audio files used as card frontImage", async () => {
    const tree = partitionSourceTree([
      { path: "assets/audio/loop.ogg", bytes: VALID_OGG },
    ]);
    await expect(
      assertCardImagesInSource(
        manifestWith({
          cardSets: [
            {
              id: "deck",
              name: "Deck",
              cards: [
                {
                  id: "c1",
                  name: "Card 1",
                  frontImage: "assets/audio/loop.ogg",
                },
              ],
            },
          ],
          assets: { loop: "assets/audio/loop.ogg" },
        }),
        tree,
      ),
    ).rejects.toMatchObject({
      code: "INVALID_CARD_IMAGE",
      details: { path: "assets/audio/loop.ogg" },
    });
  });
});
