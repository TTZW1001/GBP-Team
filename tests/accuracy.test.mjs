import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { load, read } from "../tools/snapshot.mjs";
import { native } from "../tools/native.mjs";
import { wasm } from "./wasm.mjs";
import {
  calculateMedleyEventPoint,
  importLibrary,
  prepare,
  present,
  createEventPointOptions,
} from "../dist/adapter.mjs";

const data = load("data/public"),
  library = importLibrary(read("examples/library.json"));
const song = { songId: 1, difficulty: "expert" };

// Slow per-note oracle for this fixture only: all members have the same
// constant skill, six non-overlapping windows and no fever.
function perNote(input, power) {
  const { notes, playLevel } = input.song;
  const edges = [20, 50, 100, 150, 200, 250, 300, 400, 500, 600, 700];
  const p = input.perfectRate.numerator / 10 ** input.perfectRate.decimalScale;
  const coefficient = (3 + 0.03 * (playLevel - 5)) / notes.length;
  let until = -1,
    total = 0;
  for (const [i, note] of notes.entries()) {
    const bonus = edges.filter((edge) => i >= edge).length;
    const base = Math.floor(
      power * coefficient * ((100 + bonus) / 100) * (1.1 * p + 0.8 * (1 - p)),
    );
    total += note.timeSeconds <= until ? Math.floor(base * 1.1) : base;
    if (note.isSkillTrigger) {
      assert.ok(note.timeSeconds > until);
      until = note.timeSeconds + 5;
    }
  }
  return total;
}
test("independent per-note score on the public chart at five accuracies", () => {
  for (const perfectRate of ["0", "50", "97", "99.5", "100"]) {
    const job = prepare(data, library, {
      song,
      objective: "score",
      perfectRate,
    });
    for (const c of job.input.cards) {
      const s = c.skillContexts.mixed;
      assert.equal(s.durationSeconds, 5);
      assert.equal(s.behavior.scoreUpPercent, 10);
    }
    const { best } = native(job);
    assert.equal(best.averageScore, perNote(job.input, best.totalPower));
  }
});
test("three-song model: all boost levels and each side of settlement thresholds", () => {
  for (const boost of [0, 1, 2, 3])
    for (const level of [1, 10, 500, 1000])
      for (const delta of [-1, 0, 1]) {
        const score = 18500 * level + delta;
        const expected =
          (100n + BigInt(score) / 18500n) * BigInt([3, 15, 30, 45][boost]);
        assert.equal(calculateMedleyEventPoint(score, boost), Number(expected));
      }
  assert.equal(calculateMedleyEventPoint(9250000, 3), 27000);
});
test(
  "medley Pt optimizer reuses exact three-song result",
  { skip: !existsSync("data/medley/manifest.json") },
  () => {
    const d = load("data/medley"),
      lib = importLibrary(read("examples/medley-library.json")),
      r = read("examples/medley-pt.json");
    const job = prepare(d, lib, r),
      out = native(job);
    assert.deepEqual(out.best, wasm(job).best);
    const best = present(d, r, job, out).best;
    assert.equal(
      best.settlement.eventPoint,
      (100 + Math.trunc(best.totalAverageScore / 18500)) * 45,
    );
    assert.equal(best.settlement.totalBoost, 9);
    assert.throws(
      () =>
        prepare(d, lib, {
          ...r,
          boost: undefined,
          objective: "control",
          currentPt: 0,
          targetPt: 1000,
        }),
      /Full medley/,
    );
  },
);
test("Bestdori modern VS, festival and CP tiers on both sides of score steps", () => {
  for (const score of [449, 450, 451, 6499, 6500, 6501, 2599999, 2600000]) {
    for (const eventType of ["versus", "festival", "challenge"]) {
      const { options } = createEventPointOptions(score, null, {
        eventType,
        eventFormula: 2,
        liveType: eventType === "challenge" ? "challenge" : "versus",
      });
      for (const o of options) {
        if (eventType === "challenge") {
          if (o.challengeCpCost <= 800)
            assert.equal(
              o.eventPoint,
              ((3250 + Math.trunc(score / 450)) * o.challengeCpCost) / 200,
            );
        } else {
          const tier =
            eventType === "versus"
              ? [200, 173, 146, 123, 100][o.placement - 1]
              : [175, 167, 160, 155, 150][o.placement - 1] +
                (o.festivalResult === "win" ? 125 : 0);
          assert.equal(
            o.eventPoint,
            (tier + Math.trunc(score / 6500)) *
              [1, 5, 10, 15][o.liveBoostCount],
          );
        }
      }
    }
  }
});
test("cooperative contribution, V1 cap, V2 soft cap and V3 support under each encore identity", () => {
  // Integer-only independent tier sums for the binary fractional inputs below.
  function tier(score, div, widths) {
    let ticks = 0n;
    for (const [index, width] of [...widths, Infinity].entries()) {
      const slice = Math.min(score, width);
      ticks += (100n * BigInt(slice * 1024)) / BigInt(div * (index + 1) * 1024);
      score -= slice;
      if (!score) break;
    }
    return Number(ticks / 100n);
  }
  for (const eventId of [1, 175, 330])
    for (const encoreSkillSource of [
      "self",
      "other1",
      "other2",
      "other3",
      "other4",
    ]) {
      const r = {
        song,
        eventId,
        objective: "pt",
        liveType: "multi",
        otherPlayersAveragePower: 380000,
        encoreSkillSource,
        otherPlayerSkills: [1, 2, 3, 4].map((skillId) => ({
          skillId,
          skillLevel: 1,
        })),
      };
      const job = prepare(data, library, r),
        result = native(job);
      assert.deepEqual(result.best, wasm(job).best);
      const {
        averageScore: s,
        roomScore: room,
        pointBonusRate: bonus,
        supportPower: support,
        eventPointBase: pt,
      } = result.best;
      assert.ok(Number.isSafeInteger(s * 1024));
      const base =
        eventId === 1
          ? 50 +
            Math.trunc(Math.min(s, 1500000) / 10000) +
            Math.trunc(
              (Math.min(room, 7500000) - Math.min(s, 1500000)) / 100000,
            )
          : eventId === 175
            ? 40 +
              tier(s, 10000, [1600000, 150000, 250000, 400000]) +
              tier(room - s, 100000, [6400000, 600000, 1000000, 1600000])
            : 120 + Math.trunc(s / 15000) + Math.trunc((room - s) / 150000);
      assert.equal(
        pt,
        base +
          Math.trunc((base * Math.round(bonus * 100)) / 100) +
          Math.trunc(support / 3000),
      );
    }
});
test("CP resource multiplier, unsupported assumptions and partial statuses", () => {
  for (const cp of [200, 400, 800]) {
    const r = {
      song,
      eventId: 329,
      objective: "pt",
      liveType: "challenge",
      cp,
    };
    const job = prepare(data, library, r),
      result = native(job);
    assert.deepEqual(result.best, wasm(job).best);
    assert.equal(
      present(data, r, job, result).best.settlement.eventPoint,
      (3250 + Math.trunc(result.best.averageScore / 450)) * (cp / 200),
    );
  }
  assert.throws(
    () =>
      prepare(data, library, {
        song,
        eventId: 329,
        objective: "pt",
        liveType: "challenge",
        cp: 1600,
      }),
    /not confirmed/,
  );
  assert.throws(
    () =>
      prepare(data, library, {
        song,
        eventId: 1,
        objective: "pt",
        encoreSkillSource: "other1",
      }),
    /encore/,
  );
  const empty = structuredClone(read("examples/library.json"));
  empty.data.cards.excludes = [7, 1];
  for (const objective of ["score", "pt", "power", "control"]) {
    const r = {
      objective,
      song,
      eventId: 330,
      currentPt: 10000,
      targetPt: 10252,
    };
    assert.equal(
      native(prepare(data, importLibrary(empty), r)).decision,
      "infeasible",
    );
    const stopped = native(prepare(data, library, { ...r, timeoutMs: 0 }));
    assert.equal(stopped.reason, "timed_out");
    assert.equal(stopped.decision, "undetermined");
  }
});
test("optimization preserves high-score V1 cap, bonus bins and equivalent teams vs frozen WASM", () => {
  for (const scale of [1, 20, 25, 27, 90, 130]) {
    const job = read("examples/pt.job.json");
    for (const [i, c] of job.input.cards.entries()) {
      c.characterParameter = c.characterParameter.map((p) => p * scale);
      job.input.pointBonusRates[i] = [0, 0.03, 0.07, 0.11, 0.2, 0.26, 0.7][i];
    }
    const result = native(job);
    assert.equal(result.decision, "optimal");
    assert.deepEqual(result.best, wasm(job).best);
  }
});
