import {
  decodeMedleyProfile,
  importBestdoriGameProfilePayload,
  resolveBandoriCardForServer,
  BANDORI_AREA_ITEM_GROUPS,
} from "./upstream";
import type { HhwxBestdoriProfileExtension } from "@/lib/user-game-profile-payload";
import type { BestdoriProfile } from "@/lib/bestdori-profile-codec";

export type Library = {
  version: 1;
  source: string;
  payload: ReturnType<typeof importBestdoriGameProfilePayload>;
};
export function importLibrary(value: unknown, allowEmpty = false): Library {
  const file = value as BestdoriProfile & {
    hhwx?: HhwxBestdoriProfileExtension;
  };
  if (file?.server !== 3 || file.compression !== "2")
    throw Error('Expected CN server=3, compression="2"');
  if (!file.data?.cards || !file.data.items)
    throw Error("Missing card or item fields");
  const { hhwx, ...base } = file;
  if (hhwx !== undefined && hhwx?.format !== "hhwx-profile-v1")
    throw Error("Unsupported HHWX extension");
  // Check RLE bounds before the permissive compatibility codec expands the arrays.
  const groups = new Set([
    ...BANDORI_AREA_ITEM_GROUPS.map((g) => g.key),
    "potentials",
  ]);
  for (const k of Object.keys(base.data.items))
    if (!groups.has(k)) throw Error("Unknown item group " + k);
  const pot = base.data.items.potentials ?? [];
  if (
    !Array.isArray(pot) ||
    pot.length % 2 ||
    pot.some((n, i) => !(i % 2) && (!Number.isSafeInteger(n) || n <= 0)) ||
    pot.reduce((n, v, i) => (i % 2 ? n : n + Number(v)), 0) > 65535
  )
    throw Error("Invalid potential runs");
  const checked = decodeMedleyProfile({
    bestdoriProfile: base,
    characterPotentials: hhwx?.characterPotentials,
    characterMissionBonuses: hhwx?.characterMissionBonuses,
  });
  if (checked.areaItems.some((i) => i.level > 65535))
    throw Error("Area level out of range");
  if (!allowEmpty && !checked.cards.length) throw Error("Empty library");
  const payload = importBestdoriGameProfilePayload(file);
  return { version: 1, source: hhwx ? "hhwx" : "bestdori", payload };
}

export function catalog(masters: Record<string, any>) {
  const cardsById: Record<string, any> = {};
  for (const [id, card] of Object.entries(masters.cards)) {
    const resolved = resolveBandoriCardForServer(card as object, 3);
    if (resolved) cardsById[id] = resolved;
  }
  return {
    cardsById,
    charactersById: masters.characters,
    skillsById: masters.skills,
    areaItemsById: masters.areaItems,
    songsById: masters.music,
    events: masters.events,
    charts: masters.charts,
  };
}
