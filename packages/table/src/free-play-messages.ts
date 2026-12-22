import type { FreePlayMove } from "./free-play-state";
import type { TableLocale } from "./table-messages";

const en = {
  playCard: "Play card",
  reorder: "Choose position",
  place: "Place at position",
  sendToBack: "Send to back",
  shuffle: "Shuffle",
  move: "Move",
  deal: "Deal",
  draw: "Draw",
  refill: "Refill",
  flip: "Flip",
  exhaust: "Exhaust / ready",
  rotateLeft: "Rotate left",
  rotateRight: "Rotate right",
  addDamage: "+1 damage",
  removeDamage: "−1 damage",
  addCounter: "Add counter",
  removeCounter: "Remove counter",
  createCopy: "Create copy",
  removeCopy: "Remove copy",
  lookAtTop: "Look at top cards",
  placeLookedCard: "Put card back",
  finishLooking: "Finish looking",
  searchDeck: "Search deck",
  takeSearchedCard: "Take card",
  finishSearching: "Finish searching",
  increaseCounter: "+1 counter",
  decreaseCounter: "−1 counter",
  rollDie: "Roll die",
  rollTray: "Roll dice",
  setDieValue: "Set die value",
  placeComponent: "Place on card",
  returnComponent: "Return to tray",
};

const ja: typeof en = {
  playCard: "カードを出す",
  reorder: "位置を選ぶ",
  place: "指定位置に置く",
  sendToBack: "一番後ろへ送る",
  shuffle: "シャッフル",
  move: "移動",
  deal: "配る",
  draw: "引く",
  refill: "補充",
  flip: "裏返す",
  exhaust: "消耗／回復",
  rotateLeft: "左に90°回転",
  rotateRight: "右に90°回転",
  addDamage: "ダメージを1増やす",
  removeDamage: "ダメージを1減らす",
  addCounter: "カードにカウンターを置く",
  removeCounter: "カードからカウンターを取り除く",
  createCopy: "コピーを作る",
  removeCopy: "コピーを取り除く",
  lookAtTop: "上のカードを見る",
  placeLookedCard: "カードを戻す",
  finishLooking: "見るのを終える",
  searchDeck: "山札を探す",
  takeSearchedCard: "カードを取る",
  finishSearching: "探すのを終える",
  increaseCounter: "カウンターを1増やす",
  decreaseCounter: "カウンターを減らす",
  rollDie: "ダイスを振る",
  rollTray: "ダイスをまとめて振る",
  setDieValue: "ダイスの目を変更",
  placeComponent: "カードに置く",
  returnComponent: "トレイに戻す",
};

export type FreePlayAction = keyof typeof en;
export const freePlayActionLabels = { en, ja };

export const freePlayPlayer = {
  en: (index: number) => `Player ${index + 1}`,
  ja: (index: number) => `プレイヤー${index + 1}`,
};

export const freePlayErrors = {
  counterOwner: {
    en: "Only the owner can adjust this counter.",
    ja: "このカウンターを変更できるのは持ち主だけです。",
  },
  counterZero: {
    en: "This counter is already zero.",
    ja: "このカウンターはすでに0です。",
  },
  reorder: {
    en: "Reorder within the same zone and owner.",
    ja: "同じ持ち主の同じゾーン内で並べ替えてください。",
  },
  place: {
    en: "This card set is not allowed in that zone.",
    ja: "このカードセットはそのゾーンに置けません。",
  },
  copyLimit: {
    en: "All copies are in use. Remove one to make another.",
    ja: "コピーはすべて使用中です。新しく作るには、どれかを取り除いてください。",
  },
  slotIncompatible: {
    en: "That component cannot be placed in this slot.",
    ja: "このスロットにはそのコンポーネントを置けません。",
  },
  slotFull: {
    en: "This slot is already full.",
    ja: "このスロットはすでに埋まっています。",
  },
  noComponentHome: {
    en: "No home tray is configured for this component.",
    ja: "このコンポーネントの戻し先トレイが見つかりません。",
  },
};

const moveText: Record<
  TableLocale,
  Record<FreePlayMove["kind"], string | ((count: number) => string)>
> = {
  en: {
    deal: "dealt cards to everyone",
    draw: "drew a card",
    refill: "refilled a zone",
    playCard: "played a card",
    move: "moved cards",
    reorder: "reordered cards",
    sendToBack: "sent cards to the back",
    flip: "flipped cards",
    shuffle: "shuffled a zone",
    exhaust: "changed exhaustion",
    rotateLeft: "rotated cards left",
    rotateRight: "rotated cards right",
    addDamage: "added damage",
    removeDamage: "removed damage",
    addCounter: "added counters to cards",
    removeCounter: "removed counters from cards",
    createCopy: "created a copy of a card",
    removeCopy: "removed a copy",
    lookAtTop: (count) =>
      count === 1
        ? "looked at the top card of a deck"
        : `looked at the top ${count} cards of a deck`,
    putOnTop: "put 1 card on top of a deck",
    putOnBottom: "put 1 card on the bottom of a deck",
    discardLooked: "discarded 1 card from a deck",
    finishLooking: "finished looking at a deck",
    searchDeck: (count) =>
      `searched a deck of ${count} ${count === 1 ? "card" : "cards"}`,
    takeSearchedCard: "took 1 card from a deck",
    finishSearching: "finished searching a deck",
    increaseCounter: "increased a counter",
    decreaseCounter: "decreased a counter",
    rollDie: "rolled a die",
    rollTray: "rolled dice",
    setDieValue: "set a die",
    placeComponent: "placed a component on a card",
    returnComponent: "returned a component to the tray",
  },
  ja: {
    deal: "全員にカードを配りました",
    draw: "カードを引きました",
    refill: "ゾーンを補充しました",
    playCard: "カードを出しました",
    move: "カードを移動しました",
    reorder: "カードを並べ替えました",
    sendToBack: "カードを一番後ろへ送りました",
    flip: "カードを裏返しました",
    shuffle: "カードをシャッフルしました",
    exhaust: "カードの消耗状態を切り替えました",
    rotateLeft: "カードを左に回転しました",
    rotateRight: "カードを右に回転しました",
    addDamage: "ダメージを増やしました",
    removeDamage: "ダメージを減らしました",
    addCounter: "カードにカウンターを置きました",
    removeCounter: "カードからカウンターを取り除きました",
    createCopy: "カードのコピーを作りました",
    removeCopy: "コピーを取り除きました",
    lookAtTop: (count) => `山札の上から${count}枚を見ました`,
    putOnTop: "カードを1枚、山札の上に置きました",
    putOnBottom: "カードを1枚、山札の下に置きました",
    discardLooked: "山札のカードを1枚捨てました",
    finishLooking: "山札を見終えました",
    searchDeck: (count) => `${count}枚の山札を探しました`,
    takeSearchedCard: "山札からカードを1枚取りました",
    finishSearching: "山札を探し終えました",
    increaseCounter: "カウンターを増やしました",
    decreaseCounter: "カウンターを減らしました",
    rollDie: "ダイスを振りました",
    rollTray: "ダイスをまとめて振りました",
    setDieValue: "ダイスの目を変更しました",
    placeComponent: "カードにコンポーネントを置きました",
    returnComponent: "コンポーネントをトレイに戻しました",
  },
};

export function freePlayMoveText(
  name: string,
  { kind, count = 1 }: Pick<FreePlayMove, "kind" | "count">,
  locale: TableLocale,
) {
  const text = moveText[locale][kind];
  const action = typeof text === "string" ? text : text(count);
  return locale === "ja" ? `${name}さんが${action}。` : `${name} ${action}`;
}
