import { encodeBestdoriProfile } from "./upstream";
import type { Library } from "./library";
import {
  getGameProfileCards,
  replaceGameProfileCards,
} from "@/lib/user-game-profile-payload";

export function blankProfile(name: string) {
  return encodeBestdoriProfile({ name, server: 3, cards: [], items: {}, potentials: [] });
}

type Selection = {
  action: "add" | "grow" | "drop";
  ids: number[];
  train?: boolean;
  maxLevel?: boolean;
  maxSkill?: boolean;
  maxRank?: boolean;
  stories?: boolean;
};

export function editSelection(
  payload: Library["payload"],
  masters: Record<number, any>,
  edit: Selection,
) {
  const byId = new Map(getGameProfileCards(payload).map(c => [c.cardId, c]));
  for (const cardId of edit.ids) {
    const old = byId.get(cardId);
    if (edit.action === "drop") {
      byId.delete(cardId);
      continue;
    }
    if (edit.action === "add" && old) throw Error("卡牌已持有，请重新选择");
    if (edit.action === "grow" && !old) throw Error("卡牌已移除，请重新选择");
    const m = masters[cardId];
    if (!m) throw Error("国服数据中没有这张卡牌");
    const card = old ?? {
      cardId, level: 1, skillLevel: 1, masterRank: 0, episodeCount: 0,
      isTrained: false, hasTrainedArt: false, isExcluded: false,
    };
    const extra = m.stat.training?.levelLimit || 0;
    if (edit.train && extra && !card.isTrained) {
      card.isTrained = true;
      card.hasTrainedArt = true;
      card.level = Math.max(card.level, m.levelLimit);
    }
    if (edit.maxLevel)
      card.level = Math.max(card.level, m.levelLimit + (card.isTrained ? extra : 0));
    if (edit.maxSkill) card.skillLevel = 5;
    if (edit.maxRank) card.masterRank = 4;
    if (edit.stories) card.episodeCount = Math.max(card.episodeCount, m.stat.episodes?.length || 0);
    byId.set(cardId, card);
  }
  return replaceGameProfileCards(payload, [...byId.values()]);
}
