// A clipboard export does not authenticate a UID. An overlap is only a guard
// against choosing the wrong local profile. Never apply without confirmation.
export function compareGrowth(old, incoming) {
  const index = (rows, key) => new Map(rows.map((row) => [row[key], row]));
  const cards = index(incoming.cards, "cardId");
  const times = new Set();
  let changed = 0,
    reason = "";
  if (
    cards.size !== incoming.cards.length ||
    old.cards.length !== index(old.cards, "cardId").size
  )
    reason = "存在重复卡牌";
  for (const c of old.cards) {
    const next = cards.get(c.cardId);
    if (!next) return { reason: "缺少原有卡牌" };
    if (c.createdAt != null) {
      if (c.createdAt !== next.createdAt)
        return { reason: "卡牌获得时间不匹配" };
      if (Number.isSafeInteger(c.createdAt) && c.createdAt > 0)
        times.add(c.createdAt);
    }
    const fields = [
      "level",
      "masterRank",
      "skillLevel",
      "isTrained",
      "episodeCount",
    ];
    if (fields.some((k) => next[k] == null || !Number.isFinite(+next[k])))
      reason = "卡牌养成数据缺失";
    else if (fields.some((k) => +next[k] < +c[k])) reason = "卡牌养成数值下降";
    if ([...fields, "hasTrainedArt"].some((k) => next[k] !== c[k])) changed++;
  }
  const count = (before, after, id, keys) => {
    const prior = index(before, id);
    const current = index(after, id);
    if (prior.size !== before.length || current.size !== after.length)
      reason = "道具或角色养成数据重复";
    let n = 0;
    for (const [key, b] of prior) {
      const a = current.get(key);
      if (!a || keys.some((k) => !Number.isFinite(a[k]) || a[k] < b[k]))
        reason = "道具或角色养成缺失或下降";
    }
    for (const [key, a] of current)
      if (keys.some((k) => a[k] !== prior.get(key)?.[k])) n++;
    return n;
  };
  const flat = (items) =>
    Object.entries(items)
      .filter(([k]) => k !== "potentials")
      .flatMap(([k, levels]) =>
        levels.flatMap((level, i) =>
          level == null ? [] : [{ id: k + "/" + i, level }],
        ),
      );
  const items = count(flat(old.items), flat(incoming.items), "id", ["level"]);
  const pot = count(old.pot, incoming.pot, "characterId", [
    "performanceLevel",
    "techniqueLevel",
    "visualLevel",
  ]);
  const tag = (rows) =>
    rows.map((r) => ({ ...r, id: r.characterId + "/" + r.bonusType }));
  const bonus = count(tag(old.bonus), tag(incoming.bonus), "id", [
    "performance",
    "technique",
    "visual",
  ]);
  if (times.size < 2) reason = "缺少可交叉核对的获得时间";
  return {
    reason,
    changed,
    added: cards.size - old.cards.length,
    items,
    pot,
    bonus,
  };
}
