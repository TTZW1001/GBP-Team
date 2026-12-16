import test from "node:test";
import assert from "node:assert/strict";
import { load } from "../tools/snapshot.mjs";
import { native } from "../tools/native.mjs";
import {
  blankProfile, importLibrary, decodeMedleyProfile,
  editSelection, exportBestdoriGameProfilePayload,
} from "../dist/adapter.mjs";
import { prepare } from "../dist/adapter.mjs";
import { compareGrowth } from "../ui/profile-update.mjs";

const data = load("data/public");
const blank = () => importLibrary(blankProfile("手动建库"), true).payload;
const edit = (payload, action, ids, options = {}) =>
  editSelection(payload, data.cardsById, { action, ids, ...options });
const roundTrip = payload => importLibrary(
  JSON.parse(JSON.stringify(exportBestdoriGameProfilePayload(payload))), true,
).payload;

test("blank profile and removal of last card have zero growth and no invented items", () => {
  const p = blank();
  assert.throws(() => importLibrary(blankProfile("空")), /Empty/);
  const added = edit(p, "add", [4]);
  assert.deepEqual(decodeMedleyProfile(roundTrip(added)).cards, [{
    cardId: 4, skillLevel: 1, level: 1, episodeCount: 0, masterRank: 0,
    isTrained: false, hasTrainedArt: false, isExcluded: false,
  }]);
  for (const state of [p, roundTrip(edit(added, "drop", [4]))]) {
    assert.deepEqual(decodeMedleyProfile(state), {
      name: "手动建库", server: 3, cards: [], areaItems: [], characterBonuses: [],
    });
  }
  assert.throws(() => edit(added, "add", [1, 4]), /已持有/);
  assert.throws(() => edit(p, "add", [1, 1]), /已持有/);
  assert.throws(() => edit(p, "add", [999999]), /国服/);
  assert.equal(decodeMedleyProfile(added).cards.length, 1);
});

test("batch growth respects training limits, preserved attributes and removal", () => {
  const added = edit(blank(), "add", [1, 4, 5], { maxLevel: true });
  added.cardAcquiredAt = { 4: 12345, 5: 12346 };
  const next = roundTrip(edit(added, "grow", [1, 4], {
    train: true, maxLevel: true, maxRank: true, maxSkill: true, stories: true,
  }));
  const get = id => decodeMedleyProfile(next).cards.find(c => c.cardId === id);
  assert.equal(get(1).isTrained, false);
  assert.equal(get(1).level, 20);
  assert.equal(get(4).level, 60);
  assert.equal(get(4).isTrained, true);
  assert.equal(get(4).masterRank, 4);
  assert.equal(get(4).episodeCount, data.cardsById[4].stat.episodes.length);
  assert.equal(get(4).skillLevel, 5);
  assert.equal(get(5).skillLevel, 1);
  assert.deepEqual(roundTrip(edit(next, "drop", [5])).cardAcquiredAt, {4: 12345});
});

test("manual cards require matching growth plus independent HHWX acquisition evidence", () => {
  const original = edit(blank(), "add", [1, 5, 9], { maxSkill: true });
  const view = { cards: decodeMedleyProfile(original).cards, pot: [], bonus: [], items: {} };
  const fresh = structuredClone(view);
  fresh.cards.forEach(c => c.createdAt = c.cardId + 100);
  assert.match(compareGrowth(view, fresh).reason, /获得时间/);
  for (const c of view.cards.slice(0, 2)) c.createdAt = c.cardId + 100;
  assert.equal(compareGrowth(view, fresh).reason, "");
  fresh.cards[2].skillLevel = 1;
  assert.match(compareGrowth(view, fresh).reason, /下降/);
  fresh.cards.pop();
  assert.match(compareGrowth(view, fresh).reason, /缺少/);
});

test("manual CN roster without items runs all four native objectives", () => {
  const p = edit(blank(), "add", [1, 5, 9, 13, 17], { maxLevel: true, maxSkill: true });
  const lib = importLibrary(exportBestdoriGameProfilePayload(p));
  const run = objective => native(prepare(data, lib, {
    objective, song: { songId: 1, difficulty: "expert" }, eventId: 1, perfectRate: "99.5",
    ...(objective === "control" && { currentPt: 0, targetPt: 121, maxLevelOnly: true }),
  }));
  for (const mode of ["power", "score", "pt"])
    assert.equal(run(mode).best.memberInstanceIds.length, 5);
  const route = run("control");
  assert.equal(route.segments[0].endPt, 121);
});
