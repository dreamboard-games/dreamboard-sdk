import type { GameOutcome } from "@dreamboard-games/sdk/reducer";
import {
  FINISH_PROGRESS,
  SEAT_NAMES,
  TOKENS_PER_PLAYER,
  asSeatIndex,
  finishSpaceId,
  isOuterTrackSpace,
  isSafeSpace,
  progressForSpace,
  spaceForProgress,
  startSpaceId,
  yardSpacesForSeat,
  type SeatIndex,
} from "./board-topology";
import type { GameState } from "./game-model";
import { ids, type PieceId, type PlayerId, type SpaceId } from "./manifest";

export interface TokenSnapshot {
  readonly id: PieceId;
  readonly ownerId: PlayerId;
  readonly seat: SeatIndex;
  readonly tokenNumber: number;
  readonly spaceId: SpaceId;
  readonly progress: number;
}

export interface LegalTokenMove {
  readonly tokenId: PieceId;
  readonly tokenNumber: number;
  readonly fromSpace: SpaceId;
  readonly toSpace: SpaceId;
  readonly path: readonly SpaceId[];
  readonly fromProgress: number;
  readonly toProgress: number;
  readonly entersBoard: boolean;
  readonly reachesHome: boolean;
  readonly landsOnSafe: boolean;
  readonly captures: readonly TokenSnapshot[];
}

export function seatIndexOfPlayer(
  playerIds: readonly PlayerId[],
  playerId: PlayerId,
): SeatIndex {
  const index = playerIds.indexOf(playerId);
  if (index < 0) {
    throw new Error(`Player '${playerId}' is not seated in this Ludo game.`);
  }
  return asSeatIndex(index);
}

export function activePlayerIdOf(state: GameState): PlayerId {
  const playerId =
    state.publicState.playerIds[state.publicState.activePlayerIndex];
  if (!playerId) {
    throw new Error(
      `Missing active player at index ${state.publicState.activePlayerIndex}.`,
    );
  }
  return playerId;
}

export function getPlayerPieceIds(
  state: GameState,
  playerId: PlayerId,
): PieceId[] {
  return Object.values(state.table.pieces)
    .filter((piece) => piece.ownerId === playerId)
    .map((piece) => ids.pieceId.parse(piece.id))
    .sort((left, right) => left.localeCompare(right));
}

export function getAllTokenSnapshots(state: GameState): TokenSnapshot[] {
  const { playerIds } = state.publicState;
  const snapshots: TokenSnapshot[] = [];
  for (let seat = 0; seat < playerIds.length; seat += 1) {
    const seatIndex = asSeatIndex(seat);
    const ownerId = playerIds[seat];
    const pieceIds = getPlayerPieceIds(state, ownerId);
    for (let index = 0; index < pieceIds.length; index += 1) {
      const id = pieceIds[index];
      const location = state.table.componentLocations[id];
      if (
        !location ||
        location.type !== "OnSpace" ||
        location.boardId !== "ludo"
      ) {
        throw new Error(`Token '${id}' is not positioned on the Ludo board.`);
      }
      const spaceId = ids.spaceId.parse(location.spaceId);
      const progress = progressForSpace(seatIndex, spaceId);
      snapshots.push({
        id,
        ownerId,
        seat: seatIndex,
        tokenNumber: index + 1,
        spaceId,
        progress,
      });
    }
  }
  return snapshots;
}

export function computeLegalMovesFromTokens(
  tokens: readonly TokenSnapshot[],
  playerId: PlayerId,
  roll: number,
): LegalTokenMove[] {
  const owned = tokens.filter((token) => token.ownerId === playerId);
  const moves: LegalTokenMove[] = [];

  for (const token of owned) {
    if (token.progress === FINISH_PROGRESS) continue;

    if (token.progress === -1) {
      if (roll !== 6) continue;
      const toSpace = startSpaceId(token.seat);
      // Start squares are safe squares, so entering never captures.
      moves.push({
        tokenId: token.id,
        tokenNumber: token.tokenNumber,
        fromSpace: token.spaceId,
        toSpace,
        path: [toSpace],
        fromProgress: -1,
        toProgress: 0,
        entersBoard: true,
        reachesHome: false,
        landsOnSafe: true,
        captures: [],
      });
      continue;
    }

    const toProgress = token.progress + roll;
    if (toProgress > FINISH_PROGRESS) continue;

    const path: SpaceId[] = [];
    for (let step = token.progress + 1; step <= toProgress; step += 1) {
      path.push(spaceForProgress(token.seat, step));
    }
    const toSpace = path[path.length - 1];
    const safe = isSafeSpace(toSpace);
    const captures =
      isOuterTrackSpace(toSpace) && !safe
        ? tokens.filter(
            (other) => other.ownerId !== playerId && other.spaceId === toSpace,
          )
        : [];

    moves.push({
      tokenId: token.id,
      tokenNumber: token.tokenNumber,
      fromSpace: token.spaceId,
      toSpace,
      path,
      fromProgress: token.progress,
      toProgress,
      entersBoard: false,
      reachesHome: toProgress === FINISH_PROGRESS,
      landsOnSafe: safe || toProgress > 50,
      captures,
    });
  }

  return moves;
}

export function computeLegalMoves(
  state: GameState,
  playerId: PlayerId,
  roll: number,
): LegalTokenMove[] {
  return computeLegalMovesFromTokens(
    getAllTokenSnapshots(state),
    playerId,
    roll,
  );
}

export function findOpenYardSlots(
  state: GameState,
  ownerSeat: SeatIndex,
  count: number,
): SpaceId[] {
  const occupied = new Set<SpaceId>();
  for (const location of Object.values(state.table.componentLocations)) {
    if (location.type === "OnSpace" && location.boardId === "ludo") {
      occupied.add(ids.spaceId.parse(location.spaceId));
    }
  }
  const open = yardSpacesForSeat(ownerSeat).filter(
    (spaceId) => !occupied.has(spaceId),
  );
  if (open.length < count) {
    throw new Error(
      `Expected at least ${count} open yard slots for seat ${ownerSeat}; found ${open.length}.`,
    );
  }
  return open.slice(0, count);
}

export function finishedCountByPlayer(
  state: GameState,
): Record<PlayerId, number> {
  const tokens = getAllTokenSnapshots(state);
  const counts: Record<PlayerId, number> = {};
  for (const playerId of state.publicState.playerIds) {
    counts[playerId] = 0;
  }
  for (const token of tokens) {
    if (token.progress === FINISH_PROGRESS) {
      counts[token.ownerId] = (counts[token.ownerId] ?? 0) + 1;
    }
  }
  return counts;
}

export function computeStandings(
  state: GameState,
  winnerId: PlayerId,
): GameOutcome<PlayerId> {
  const tokens = getAllTokenSnapshots(state);
  const rows = state.publicState.playerIds.map((playerId, index) => {
    const owned = tokens.filter((token) => token.ownerId === playerId);
    const finished = owned.filter(
      (token) => token.progress === FINISH_PROGRESS,
    ).length;
    const progressTotal = owned.reduce(
      (sum, token) => sum + Math.max(0, token.progress),
      0,
    );
    return {
      playerId,
      seat: asSeatIndex(index),
      finished,
      progressTotal,
      // Combine finished count (dominant) and progress steps into one clear score
      score: finished * 1000 + progressTotal,
    };
  });

  const sorted = [...rows].sort(
    (left, right) =>
      right.finished - left.finished ||
      right.progressTotal - left.progressTotal ||
      left.seat - right.seat,
  );

  let currentRank = 1;
  const standings = sorted.map((row, index) => {
    const prev = index > 0 ? sorted[index - 1] : null;
    if (
      prev &&
      (prev.finished !== row.finished ||
        prev.progressTotal !== row.progressTotal)
    ) {
      currentRank = index + 1;
    }
    return {
      playerId: row.playerId,
      rank: currentRank,
      result: currentRank === 1 ? ("win" as const) : ("loss" as const),
      score: row.finished,
    };
  });

  const winnerSeat = seatIndexOfPlayer(state.publicState.playerIds, winnerId);
  return {
    standings,
    reason: {
      code: "ALL_TOKENS_HOME",
      message: `${SEAT_NAMES[winnerSeat]} brought all ${TOKENS_PER_PLAYER} tokens home.`,
    },
  };
}

export function describeMoveLabel(move: LegalTokenMove): string {
  const prefix = `Token ${move.tokenNumber}`;
  if (move.entersBoard) return `${prefix} · Enter start`;
  if (move.reachesHome) return `${prefix} · Home!`;
  if (move.captures.length > 0) return `${prefix} · Capture!`;
  if (move.landsOnSafe && isOuterTrackSpace(move.toSpace)) {
    return `${prefix} · Safe square`;
  }
  return `${prefix} · Advance`;
}

export function isPlayerFinished(
  state: GameState,
  playerId: PlayerId,
): boolean {
  const seat = seatIndexOfPlayer(state.publicState.playerIds, playerId);
  const finish = finishSpaceId(seat);
  const pieceIds = getPlayerPieceIds(state, playerId);
  return (
    pieceIds.length === TOKENS_PER_PLAYER &&
    pieceIds.every((pieceId) => {
      const location = state.table.componentLocations[pieceId];
      return (
        location?.type === "OnSpace" &&
        location.boardId === "ludo" &&
        location.spaceId === finish
      );
    })
  );
}
