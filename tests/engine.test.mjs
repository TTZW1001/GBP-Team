import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { read, load } from "../tools/snapshot.mjs";
import { native } from "../tools/native.mjs";
import { wasm } from "./wasm.mjs";
import {
  toBandoriEventSummary,
  importLibrary,
  prepare,
  present,
  decodeMedleyProfile,
  encodeBestdoriProfile,
  exportBestdoriGameProfilePayload,
  calculateFixedTeamParameters,
  buildSearchRoster,
} from "../dist/adapter.mjs";

const withoutDecision = ({ decision, ...raw }) => raw;
const data = load("data/public");
const file = read("examples/library.json");
const library = importLibrary(file);
const song = { songId: 1, difficulty: "expert" };
const solve = (r) => {
  const job = prepare(data, library, r);
  const raw = native(job);
  if (job.mode !== "power") {
    const expected = wasm(job);
    if (job.mode === "control")
      assert.deepEqual(withoutDecision(raw), expected);
    else {
      assert.equal(raw.status, expected.status);
      assert.deepEqual(raw.best, expected.best);
    }
  }
  return present(data, r, job, raw);
};
test("HHWX extension round trip and alternative sources", () => {
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(exportBestdoriGameProfilePayload(library.payload)),
    ),
    file,
  );
  for (const path of ["examples/bestdori.json", "tests/fixtures/maa.json"]) {
    const other = importLibrary(read(path));
    assert.equal(other.source, "bestdori");
    assert.deepEqual(
      decodeMedleyProfile(other.payload).cards,
      decodeMedleyProfile(library.payload).cards,
    );
  }
  assert.equal(data.cardsById[10001].characterId, 22);
  assert.equal(data.cardsById[10001].skillId, 8);
});
test("malformed exports fail before allocation", () => {
  for (const change of [
    (x) => (x.server = 1),
    (x) => (x.compression = "1"),
    (x) => (x.hhwx.format = "future"),
    (x) => (x.data.cards.levels = [999999999, 1]),
    (x) => (x.data.cards.ids = "???"),
    (x) => (x.data.items.potentials = [1e9, 0]),
    (x) => (x.data.cards.skills = [7, 5]),
  ]) {
    const x = structuredClone(file);
    change(x);
    assert.throws(() => importLibrary(x));
  }
});
test("invalid and unsupported requests are rejected", () => {
  for (const req of [
    { objective: "pt" },
    { objective: "pt", eventId: 323 },
    { objective: "pt", eventId: 326 },
    { objective: "score", eventId: 99999 },
    { objective: "score", song: { songId: 1, difficulty: "easy" } },
    { objective: "control", liveType: "multi", eventId: 1 },
    { objective: "control", eventId: 329, liveType: "challenge" },
    { objective: "control", eventId: 324, placement: 1 },
    { objective: "control", eventId: 1, targetPt: 2 ** 53 },
    { objective: "control", eventId: 1, autoRemaining: 101 },
    { objective: "pt", eventId: 1, boost: 4 },
    { objective: "score", perfectRate: "101" },
    { objective: "power", timeoutMs: -1 },
    { objective: "weird" },
  ]) {
    assert.throws(
      () => prepare(data, library, { song, currentPt: 0, targetPt: 1, ...req }),
      JSON.stringify(req),
    );
  }
});
test("control filters by current training cap without modifying the library or exclusions", () => {
  const request = {
    objective: "control", song, eventId: 332, liveType: "free",
    currentPt: 0, targetPt: 200, maxLevelOnly: true,
  };
  assert.throws(() => prepare(data, library, request), /可用满级成员不足/);
  const template = decodeMedleyProfile(library.payload).cards[0];
  const cards = [3, 4, 5, 9, 13, 17, 21, 25].map((cardId) => ({
    ...template, cardId, level: data.cardsById[cardId].levelLimit,
    isTrained: cardId === 4, isExcluded: cardId === 25,
  }));
  const sample = importLibrary(encodeBestdoriProfile({
    server: 3, name: "level", cards, potentials: [], items: {},
  }));
  const excluded = (maxLevelOnly) =>
    prepare(data, sample, { ...request, maxLevelOnly }).input.single.cards
      .filter((c) => c.isExcluded).map((c) => c.masterCardId).sort((a,b) => a-b);
  assert.deepEqual(excluded(true), [4, 25]);
  assert.deepEqual(excluded(false), [25]);
});
test("small independent exhaustive power reference including duplicate characters, area and events", () => {
  const template = decodeMedleyProfile(library.payload).cards[0];
  const cards = [1, 2, 5, 9, 13, 17, 21, 25, 29, 33].map((cardId, i) => ({
    ...template,
    cardId,
    level: i + 1,
    isExcluded: i === 4,
  }));
  const sample = importLibrary(
    encodeBestdoriProfile({
      server: 3,
      name: "crosscheck",
      cards,
      potentials: [],
      items: {
        PoppinParty: [2, 1, 0, null, null, null, null],
        Afterglow: [1, 2, 0, null, null, null, null],
        Plaza: [0, 1, 2, 1],
      },
    }),
  );
  for (const eventId of [undefined, 326, 324, 323]) {
    const job = prepare(data, sample, { objective: "power", eventId });
    const { areaConfigurations } = job.input;
    assert.ok(areaConfigurations.length > 1);
    const eventBonus = eventId
      ? toBandoriEventSummary(String(eventId), data.events[eventId]).bonus
      : null;
    const source = { ...data, eventBonus, profilePayload: sample.payload };
    const roster = buildSearchRoster(source, "test");
    const profileAreaItems = new Map(
      roster.profile.areaItems.map((i) => [i.areaItemId, i]),
    );
    let best = 0;
    for (let mask = 0; mask < 2 ** cards.length; mask++) {
      const team = roster.calculatedCards.filter(
        (c, i) => !c.isExcluded && mask & (1 << i),
      );
      if (
        team.length !== 5 ||
        new Set(team.map((c) => c.characterId)).size !== 5
      )
        continue;
      for (const { selectedAreaItemIds } of areaConfigurations) {
        const trace = calculateFixedTeamParameters({
          ...source,
          profileAreaItems,
          selectedAreaItemIds,
          cards: team,
          server: 3,
        });
        best = Math.max(best, trace.deckTotalParameter);
      }
    }
    const actual = native(job).best;
    assert.ok(Math.abs(best - actual.totalPower) < 1e-6);
    assert.equal(
      new Set(
        actual.memberInstanceIds.map((i) => job.input.cards[i].characterId),
      ).size,
      5,
    );
    assert.ok(!actual.memberInstanceIds.includes(4));
  }
});
test("baseline numerical anchors and historical score/Pt separation", () => {
  const score = solve(read("examples/score.json"));
  const pt = solve(read("examples/pt.json"));
  assert.equal(score.best.averageScore, 60794);
  assert.equal(pt.best.settlement.eventPoint, 117);
  assert.equal(pt.formula, 1);
  assert.ok(pt.best.averageScore < score.best.averageScore);
  assert.notDeepEqual(pt.best.cardIds, score.best.cardIds);
});
const gaps = {
  1: 132,
  329: 142,
  326: 264,
  331: 264,
  330: 252,
  324: 318,
  323: 66,
};
for (const [key, gap] of Object.entries(gaps)) {
  const eventId = Number(key);
  const request = {
    objective: "control",
    eventId,
    song,
    currentPt: 10000,
    targetPt: 10000 + gap,
    finishOnly: true,
    placement: eventId === 326 ? 4 : undefined,
  };
  test("CN event " + key + " reachable / impossible + WASM", () => {
    const route = solve(request);
    assert.equal(route.status, "found");
    let pt = request.currentPt;
    for (const s of route.segments) {
      pt += s.ptPerPlay * s.plays;
      assert.equal(pt, s.endPt);
      assert.equal(s.cardIds.length, 5);
      assert.ok(
        s.modelScore >= s.minScore &&
          (s.maxScore === null || s.modelScore <= s.maxScore),
      );
    }
    assert.equal(pt, request.targetPt);
    const impossible = solve({ ...request, targetPt: 10001 });
    assert.equal(impossible.status, "impossible");
    assert.equal(impossible.proof.kind, "belowMinimum");
  });
  if (eventId !== 323)
    test("CN event " + key + " maximization + WASM", () => {
      const result = solve({
        objective: "pt",
        eventId,
        song,
        boost: 1,
        placement: 3,
        festivalResult: "win",
      });
      assert.equal(result.status, "exact");
      assert.equal(
        result.best.settlement.eventPoint,
        result.best.settlement.eventPointBase * 5,
      );
    });
}
test("control equality, past, infeasible gap above lower bound and no eligible team", () => {
  const r = read("examples/control.json");
  for (const [delta, status] of [
    [0, "alreadyAtTarget"],
    [-1, "pastTarget"],
    [246, "impossible"],
  ]) {
    const result = solve({ ...r, targetPt: r.currentPt + delta });
    assert.equal(result.status, status);
    if (delta === 246) assert.equal(result.proof.kind, "exhaustive");
  }
  const empty = structuredClone(file);
  empty.data.cards.excludes = [7, 1];
  assert.equal(
    native(prepare(data, importLibrary(empty), r)).status,
    "noEligibleTeam",
  );
});
test("CP and cooperative room", () => {
  const cp = solve({
    objective: "pt",
    eventId: 329,
    song,
    liveType: "challenge",
    cp: 400,
  });
  assert.equal(
    cp.best.settlement.eventPoint,
    2 * cp.best.settlement.eventPointBase,
  );
  const multi = solve({
    objective: "pt",
    eventId: 1,
    song,
    liveType: "multi",
    otherPlayerSkills: Array(4).fill({ skillId: 1, skillLevel: 1 }),
    otherPlayersAveragePower: 50000,
  });
  assert.ok(multi.best.roomScore > multi.best.averageScore);
});
test("baseline mixed AUTO + manual, exact cumulative route", () => {
  const c = read("tests/fixtures/cases.json").story;
  const job = {
    version: 1,
    timeoutMs: 5000,
    mode: "control",
    input: {
      ...JSON.parse(c.request),
      finishOnly: false,
      targetPt: 10612,
      autoRemaining: 2,
      allowAutoFinishBoost: true,
    },
  };
  const route = native(job);
  assert.deepEqual(withoutDecision(route), wasm(job));
  assert.deepEqual(
    route.segments.map((s) => [s.playMode, s.endPt]),
    [
      ["manual", 10560],
      ["auto", 10612],
    ],
  );
});
test("all baseline normalized single inputs retain the original best", () => {
  for (const c of Object.values(read("tests/fixtures/cases.json"))) {
    const input = JSON.parse(c.single);
    const result = native({
      version: 1,
      timeoutMs: 5000,
      mode: input.target === "score" ? "score" : "pt",
      input,
    });
    assert.deepEqual(result.best, c.best);
  }
});
test(
  "three song endpoint with public charts",
  { skip: !existsSync("data/medley/manifest.json") },
  () => {
    const d = load("data/medley");
    const l = importLibrary(read("examples/medley-library.json"));
    const job = prepare(d, l, read("examples/medley.json"));
    const actual = native(job);
    assert.equal(actual.status, "exact");
    assert.deepEqual(actual.best, wasm(job).best);
    assert.equal(
      new Set(actual.best.teams.flatMap((t) => t.memberInstanceIds)).size,
      15,
    );
  },
);

import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("snapshot checksums and master versions fail closed", () => {
  const temp = mkdtempSync(join(tmpdir(), "gbp-test-"));
  try {
    const manifest = read("data/public/manifest.json");
    const first = Object.values(manifest.files)[0];
    writeFileSync(join(temp, first + ".json"), "{}");
    writeFileSync(join(temp, "manifest.json"), JSON.stringify(manifest));
    assert.throws(() => load(temp), /checksum/);
    manifest.masterVersions.skills = "invalid";
    writeFileSync(join(temp, "manifest.json"), JSON.stringify(manifest));
    assert.throws(() => load(temp), /Mixed/);
  } finally {
    rmSync(temp, { recursive: true });
  }
});
test("standalone example jobs match the adapter and support offline replay", () => {
  for (const mode of ["power", "score", "pt", "control"]) {
    const job = read("examples/" + mode + ".job.json");
    assert.deepEqual(
      job,
      JSON.parse(
        JSON.stringify(
          prepare(data, library, read("examples/" + mode + ".json")),
        ),
      ),
    );
    const result = native(job);
    assert.equal(result.status, mode === "control" ? "found" : "exact");
  }
});
test("invalid normalized input cannot silently fall back to score", () => {
  const j = prepare(data, library, read("examples/pt.json"));
  j.input.eventRule = { kind: "none" };
  assert.throws(() => native(j), /Pt rule missing/);
});
test("CN event selections reject contradictory resources and unknown cards", () => {
  for (const req of [
    { eventId: 329, cp: 200 },
    { eventId: 329, liveType: "challenge", cp: 200, boost: 1 },
  ]) {
    assert.throws(
      () => prepare(data, library, { objective: "pt", song, ...req }),
      /CP/,
    );
  }
  const modified = structuredClone(data);
  delete modified.cardsById[1];
  assert.throws(
    () => prepare(modified, library, { objective: "power" }),
    /cardsById/,
  );
});
test("event point displayed for a fixed placement and result", () => {
  const win = solve({
    objective: "pt",
    song,
    eventId: 324,
    placement: 1,
    festivalResult: "win",
  });
  const lose = solve({
    objective: "pt",
    song,
    eventId: 324,
    placement: 5,
    festivalResult: "lose",
  });
  assert.deepEqual(win.best.cardIds, lose.best.cardIds);
  assert.ok(win.best.settlement.eventPoint > lose.best.settlement.eventPoint);
});

const freeVs = {
  objective: "control",
  eventId: 332,
  liveType: "free",
  song,
  currentPt: 0,
};

test("manual GREAT budget uses AP baseline and accepts only a single Pt band", () => {
  const r = { ...freeVs, targetPt: 107, finishOnly: true, perfectRate: "97", greatBudget: 10 };
  const job = prepare(data, library, r);
  assert.deepEqual(job.input.single.perfectRate, { numerator: 1, decimalScale: 0 });
  const [s] = present(data, r, job, native(job)).segments;
  assert.ok(s.greatFloor >= s.minScore && s.modelScore <= s.maxScore);
  assert.ok(s.regular.greatFloor < s.regular.modelScore);
  assert.throws(() => prepare(data, library, { ...r, autoRemaining: 1 }), /AUTO/);
  assert.throws(() => prepare(data, library, { ...r, fixedItems: [999999] }), /道具/);
  const pinned = prepare(data, library, { ...r, fixedItems: s.areaItemIds });
  assert.equal(pinned.input.single.areaConfigurations.length, 1);
  assert.equal(present(data, r, job, native(job)).assumptions.perfectRate, "100");
  for (const c of pinned.input.single.cards) {
    c.characterParameter = c.characterParameter.map(x => x * 0.92);
    c.eventParameter = c.eventParameter.map(x => x * 0.92);
  }
  pinned.input.single.greatBudget = 100;
  const rejected = native(pinned);
  assert.equal(rejected.segments.length, 0);
  assert.equal(rejected.decision, "undetermined");
  assert.equal(rejected.proof, undefined);
  pinned.input.autoRemaining = 1;
  assert.throws(() => native(pinned), /manual play/);
  pinned.input.autoRemaining = 0;
  delete pinned.input.single.greatBudget;
  assert.equal(native(pinned).segments.length, 1);
});
test("chord filtering works on scoring points after slide/hold normalization", async () => {
  const { normalizeBestdoriScoringChart } = await import("../dist/adapter.mjs");
  const { skillChord } = await import("../ui/catalogue.mjs");
  const notes = [{ type: "BPM", beat: 0, bpm: 120 },
    ...Array.from({length: 6}, (_, i) => ({ type: "Single", beat: i * 4 + 1, skill: true }))];
  const chord = (entity) => skillChord(normalizeBestdoriScoringChart([...notes, entity]));
  assert.equal(chord({ type: "Long", connections: [{beat: 0}, {beat: 1}] }), true);
  assert.equal(chord({ type: "Slide", connections: [{beat: 0}, {beat: 1, hidden: true}, {beat: 2}] }), false);
  assert.equal(chord({ type: "Slide", connections: [{beat: 0}, {beat: 1}, {beat: 2}] }), true);
  assert.equal(chord({ type: "Directional", beat: 1.000001 }), false);
  assert.equal(chord({ type: "BPM", beat: 1, bpm: 150 }), false);
});
test("CN versus Free LIVE uses event power once and exact regular-score bounds", () => {
  const request = { ...freeVs, targetPt: 107, finishOnly: true };
  const { single, versusFormula } = prepare(data, library, request).input;
  assert.equal(versusFormula, null);
  assert.deepEqual(single.eventRule, {
    kind: "normal",
    base: 100,
    divisor: 9750,
    formula: 2,
  });
  assert.ok(single.pointBonusRates.every((x) => x === 0));
  const [s] = solve(request).segments;
  assert.deepEqual([s.minScore, s.maxScore, s.endPt], [68250, 77999, 107]);
  assert.ok(s.totalPower > s.regular.power);
  const pts = (score) =>
    100 + Math.floor((score * s.totalPower) / (9750 * s.regular.power));
  const { minScore, maxScore } = s.regular;
  assert.deepEqual(
    [minScore - 1, minScore, maxScore, maxScore + 1].map(pts),
    [106, 107, 107, 108],
  );
  assert.equal(solve({ ...request, targetPt: 99 }).status, "impossible");
});

test("Free LIVE does not leak ranking, old rules, or unearned bonuses", () => {
  const request = { ...freeVs, targetPt: 107 };
  for (const overrides of [
    { placement: 4 },
    { eventId: 324 },
    { objective: "pt" },
  ])
    assert.throws(() => prepare(data, library, { ...request, ...overrides }));
  const old = structuredClone(data.events[332]);
  old.startAt[3] = data.events[1].startAt[3];
  assert.throws(
    () =>
      prepare(
        { ...data, events: { ...data.events, 332: old } },
        library,
        request,
      ),
    /旧版/,
  );
  const job = prepare(data, library, request);
  for (const card of job.input.single.cards) card.eventParameter = [0, 0, 0];
  const s = {
    memberInstanceIds: [0, 1, 2, 3, 4],
    configurationIndex: 0,
    totalPower: 15000,
    minScore: 9750,
    maxScore: 19499,
  };
  present(data, request, job, { segments: [s] });
  assert.deepEqual(s.regular, {
    power: 15000,
    minScore: 9750,
    maxScore: 19499,
  });
});

test("versus Free LIVE retains optional CN AUTO and boost models", () => {
  const auto = solve({ ...freeVs, targetPt: 103, autoRemaining: 1 });
  assert.equal(auto.segments[0].playMode, "auto");
  assert.equal(auto.autoUsed, 1);
  assert.equal(solve({ ...freeVs, targetPt: 103 }).status, "impossible");
  const [boosted] = solve({ ...freeVs, targetPt: 540 }).segments;
  assert.equal(boosted.boost, 1);
  assert.equal(boosted.ptPerPlay, 540);
});
