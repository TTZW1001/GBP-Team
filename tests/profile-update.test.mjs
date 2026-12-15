import test from "node:test";
import assert from "node:assert/strict";
import { compareGrowth } from "../ui/profile-update.mjs";
const fixture = () => ({
  cards: [1, 2, 3].map((cardId) => ({
    cardId,
    createdAt: 1000 + cardId,
    level: 3,
    episodeCount: 1,
    masterRank: 1,
    skillLevel: 2,
    isTrained: true,
  })),
  items: { band: [2, null] },
  pot: [
    { characterId: 1, performanceLevel: 5, techniqueLevel: 1, visualLevel: 5 },
  ],
  bonus: [
    {
      characterId: 1,
      bonusType: "COLLECTION",
      performance: 10,
      technique: 0,
      visual: 2,
    },
  ],
});
for (const [why, change] of Object.entries({
  missing: (v) => v.cards.pop(),
  missingSkill: (v) => delete v.cards[0].skillLevel,
  missingBonus: (v) => delete v.bonus[0].visual,
  duplicateGrowth: (v) => v.pot.push({ ...v.pot[0] }),
  stale: (v) => v.cards[0].level--,
  mismatched: (v) => v.cards[1].createdAt++,
  unbound: (v) => v.cards.forEach((c) => delete c.createdAt),
  ambiguous: (v) => v.cards.forEach((c) => (c.createdAt = 1)),
  duplicate: (v) => v.cards.push(v.cards[0]),
  item: (v) => (v.items.band[0] = null),
  character: (v) => v.pot.splice(0),
  training: (v) => v.bonus[0].visual--,
})) {
  test(why + " cannot replace current profile", () => {
    const old = fixture(),
      next = fixture();
    if (["unbound", "ambiguous"].includes(why)) change(old);
    change(next);
    assert.ok(compareGrowth(old, next).reason);
  });
}
test("mixed updates count once per record; reorder does not change identity", () => {
  const next = fixture();
  next.cards.reverse();
  next.cards[0].level++;
  next.cards[0].skillLevel++;
  next.cards.push({ ...next.cards[0], cardId: 4 });
  next.items.band[1] = 1;
  next.pot[0].visualLevel++;
  next.bonus[0].visual++;
  assert.deepEqual(compareGrowth(fixture(), next), {
    added: 1,
    changed: 1,
    items: 1,
    pot: 1,
    bonus: 1,
    reason: "",
  });
});
