import { calculateMedleyEventPoint } from "@/lib/bandori/medley-foundation/event-point";
import { decodeMedleyProfile } from "./upstream";
import {
  buildMedleySearchInput,
  buildSearchRoster,
  buildSingleSearchInput,
  createEventPointOptions,
  getEventPointFormula,
  resolveBandoriTeamSearchEventMode,
  toBandoriEventSummary,
} from "./upstream";
import type { Library, catalog } from "./library";
import type { SingleSettings } from "@/lib/bandori/team-builder/single-source";

type Song = {
  songId: number;
  difficulty: "easy" | "normal" | "hard" | "expert" | "special";
};
export type Request = {
  objective: "score" | "pt" | "power" | "control";
  eventId?: number;
  liveType?: "free" | "multi" | "versus" | "challenge";
  song?: Song;
  songs?: Song[];
  perfectRate?: string;
  timeoutMs?: number;
  boost?: 0 | 1 | 2 | 3;
  cp?: 200 | 400 | 800 | 1600;
  placement?: number;
  festivalResult?: "win" | "lose";
  encoreSkillSource?: SingleSettings["encoreSkillSource"];
  otherPlayerSkills?: SingleSettings["otherPlayerSkills"];
  otherPlayersAveragePower?: number;
  currentPt?: number;
  targetPt?: number;
  finishOnly?: boolean;
  maxLevelOnly?: boolean;
  greatBudget?: number;
  fixedItems?: number[];
  autoRemaining?: number;
  allowAutoFinishBoost?: boolean;
};
function integer(value: unknown, label: string, max = Number.MAX_SAFE_INTEGER) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > max
  )
    throw Error("Invalid " + label);
  return value;
}
const supported = [
  "story",
  "challenge",
  "live_try",
  "mission_live",
  "festival",
  "versus",
  "medley",
];
export function prepare(
  data: ReturnType<typeof catalog>,
  library: Library,
  r: Request,
) {
  const { objective, eventId } = r;
  if (library.version !== 1 || library.payload.bestdoriProfile.server !== 3)
    throw Error("Unsupported library");
  if (r.cp !== undefined && r.liveType !== "challenge")
    throw Error("CP requires challenge live");
  if (r.liveType === "challenge" && r.boost !== undefined)
    throw Error("CP live cannot use boosts");
  if (!["power", "score", "pt", "control"].includes(objective))
    throw Error("Unknown objective");
  if (
    eventId !== undefined &&
    !supported.includes(data.events[integer(eventId, "eventId")]?.eventType)
  )
    throw Error("Unknown CN event");
  const event =
    eventId === undefined
      ? null
      : toBandoriEventSummary(String(eventId), data.events[eventId]);
  if (
    event &&
    (!event.timeline.cn.startAt || !supported.includes(event.eventType))
  )
    throw Error("Unknown or unavailable CN event");
  const type = event?.eventType ?? "none",
    vs = type === "versus" || type === "festival",
    medley = type === "medley";
  const live = r.liveType ?? (vs ? "versus" : "free");
  const control = objective === "control",
    points = objective === "pt";
  const freeVersus = control && type === "versus" && live === "free";
  const ranked = vs && !freeVersus;
  if (freeVersus && r.placement !== undefined)
    throw Error("自由演出不使用名次");
  if (control && r.boost !== undefined)
    throw Error("Use finishOnly and allowAutoFinishBoost to control boosts");
  if ((control || points) && !event) throw Error("Event required");
  if (!["free", "multi", "versus", "challenge"].includes(live))
    throw Error("Unknown live type");
  if (
    ranked !== (live === "versus") ||
    (live === "challenge" && type !== "challenge") ||
    (medley && live !== "free")
  )
    throw Error("Unsupported live type");
  if (control && ["multi", "challenge"].includes(live))
    throw Error("Control unsupported for multi/CP");
  if (medley && control && r.songs)
    throw Error(
      "Full medley control unsupported; explicitly supply first song only",
    );
  if (points && live === "challenge" && r.cp === 1600)
    throw Error("1600 CP not confirmed for CN");
  if (
    r.encoreSkillSource !== undefined &&
    (live !== "multi" ||
      !["self", "other1", "other2", "other3", "other4"].includes(
        r.encoreSkillSource,
      ))
  )
    throw Error("Invalid encore source");
  if (
    live === "multi" &&
    objective !== "power" &&
    (!r.otherPlayerSkills ||
      r.otherPlayerSkills.length !== 4 ||
      !Number.isSafeInteger(r.otherPlayersAveragePower))
  )
    throw Error("Four skills and average power required");
  if (live === "challenge" && points && ![200, 400, 800, 1600].includes(r.cp!))
    throw Error("Specify CP cost");
  if (points && vs && ![1, 2, 3, 4, 5].includes(r.placement!))
    throw Error("Specify placement");
  if (
    points &&
    type === "festival" &&
    !["win", "lose"].includes(r.festivalResult!)
  )
    throw Error("Specify festival result");
  if (control && type === "versus" && ranked && ![4, 5].includes(r.placement!))
    throw Error("Control requires placement 4 or 5");
  if (
    control &&
    type === "festival" &&
    ((r.placement ?? 5) !== 5 || (r.festivalResult ?? "lose") !== "lose")
  )
    throw Error("Festival control: loss in fifth only");
  if (control && ranked && (r.autoRemaining || r.allowAutoFinishBoost))
    throw Error("AUTO unavailable");
  integer(r.boost ?? 0, "boost", 3);
  const formula = getEventPointFormula(event, 3);
  if (freeVersus && formula !== 2)
    throw Error("旧版竞演活动暂不支持自由演出控分");
  const settings: SingleSettings = {
    eventType: type as SingleSettings["eventType"],
    liveType: live,
    eventFormula: formula,
    target: (points || control) && !ranked && !medley ? "eventPoint" : "score",
    resultLimit: 1,
    liveBoostCount: r.boost ?? 0,
    challengeCpCost: r.cp,
    encoreSkillSource: r.encoreSkillSource,
    otherPlayerSkills: r.otherPlayerSkills,
    otherPlayersAveragePower: r.otherPlayersAveragePower,
  };
  const { cardsById, charactersById, skillsById, areaItemsById, songsById } =
    data;
  const profile = decodeMedleyProfile(library.payload);
  for (const item of profile.areaItems) {
    if (item.level > areaItemsById[item.areaItemId]?.level?.[3])
      throw Error("Area level exceeds CN master");
  }
  const budget = control ? integer(r.greatBudget ?? 0, "greatBudget", 100) : 0;
  if (budget && r.autoRemaining) throw Error("全连容错仅支持手动演出，请将剩余 AUTO 设为 0");
  const source = {
    profilePayload: library.payload,
    cardsById,
    charactersById,
    skillsById,
    areaItemsById,
    songsById,
    eventBonus: event?.bonus ?? null,
    perfectRatePercentText: budget ? "100" : r.perfectRate ?? "100",
  };
  const song = (s?: Song) => {
    if (!s || !songsById[integer(s.songId, "songId")]?.publishedAt?.[3])
      throw Error("Missing CN song");
    const chart = data.charts[s.songId + "/" + s.difficulty];
    if (!chart) throw Error("Chart not cached");
    return { songIdText: String(s.songId), difficulty: s.difficulty, chart };
  };
  const job = (mode: string, input: any) => ({
    version: 1,
    mode,
    timeoutMs: integer(r.timeoutMs ?? 30000, "timeoutMs"),
    input,
  });
  if (objective === "power") {
    if (
      resolveBandoriTeamSearchEventMode(settings.eventType, live) !==
      "parameterPower"
    )
      source.eventBonus = null;
    const { cards, areaItems, areaConfigurations } = buildSearchRoster(
      source,
      "roster",
    );
    return job("power", { cards, areaItems, areaConfigurations });
  }
  if (medley && !control) {
    if (r.songs?.length !== 3) throw Error("Medley requires three songs");
    return job(
      "medley",
      buildMedleySearchInput({
        ...source,
        schemaVersion: "hhwx-medley-search-source-v1",
        songs: r.songs.map(song),
      }),
    );
  }
  const { input } = buildSingleSearchInput({
    ...source,
    song: song(r.song),
    settings,
    scoreControl: control,
  });
  // Versus cards already carry their event power. Search in event-score
  // units so the native planner can reuse its ordinary integer Pt bins.
  if (freeVersus)
    input.eventRule = { kind: "normal", base: 100, divisor: 9750, formula };
  if (!control) return job(settings.target === "score" ? "score" : "pt", input);
  if (r.fixedItems) {
    const fixed = r.fixedItems;
    input.areaConfigurations = input.areaConfigurations.filter(({ selectedAreaItemIds: ids }) =>
      ids.length === fixed.length && ids.every((id) => fixed.includes(id)),
    );
    if (!input.areaConfigurations.length)
      throw Error("当前档案无法使用这套道具，请重新选择区域道具");
  }
  if (r.maxLevelOnly) {
    const capped = new Set<number>();
    for (const c of profile.cards) {
      const m = cardsById[c.cardId];
      const cap = m.levelLimit + (c.isTrained ? m.stat.training?.levelLimit ?? 0 : 0);
      if (c.level === cap) capped.add(c.cardId);
    }
    // Keep instance indices and support members intact.
    const members = new Set<number>();
    for (const c of input.cards) {
      if (!capped.has(c.masterCardId)) c.isExcluded = true;
      if (!c.isExcluded) members.add(c.characterId);
    }
    if (members.size < 5)
      throw Error("可用满级成员不足 5 位，请取消「仅用满级主队」或调整排除条件");
  }
  return job("control", {
    single: budget ? { ...input, greatBudget: budget } : input,
    currentPt: integer(r.currentPt, "currentPt"),
    targetPt: integer(r.targetPt, "targetPt"),
    finishOnly: r.finishOnly ?? false,
    allowAutoFinishBoost: r.allowAutoFinishBoost ?? false,
    autoRemaining: integer(r.autoRemaining ?? 0, "autoRemaining", 100),
    server: "cn",
    versusFormula: type === "versus" && ranked ? formula : null,
    versusPlacement: type === "versus" && ranked ? r.placement : undefined,
    festivalFormula: type === "festival" ? formula : undefined,
    medleyFirstSong: medley,
  });
}

// Invert the inclusive event-score window for the player's regular score.
// Use integer micro-power (same precision as power search) to avoid losing
// one point when the lower endpoint is exactly divisible.
function regularWindow(segment: any, cards: any[]) {
  const extra = segment.memberInstanceIds.reduce(
    (sum: number, id: number) =>
      sum + cards[id].eventParameter.reduce((a: number, b: number) => a + b, 0),
    0,
  );
  const event = BigInt(Math.round(segment.totalPower * 1e6));
  const normal = BigInt(Math.round((segment.totalPower - extra) * 1e6));
  if (normal <= 0n || event < normal) throw Error("无法核对队伍综合力");
  const first = (score: number) =>
    Number((BigInt(score) * normal + event - 1n) / event);
  return {
    power: Number(normal) / 1e6,
    ...(segment.modelScore == null ? {} : { modelScore: first(segment.modelScore) }),
    ...(segment.greatFloor == null ? {} : { greatFloor: first(segment.greatFloor) }),
    minScore: first(segment.minScore),
    maxScore: segment.maxScore == null ? null : first(segment.maxScore + 1) - 1,
  };
}

export function present(
  data: ReturnType<typeof catalog>,
  r: Request,
  job: ReturnType<typeof prepare>,
  out: any,
) {
  const event =
    r.eventId === undefined
      ? null
      : toBandoriEventSummary(String(r.eventId), data.events[r.eventId]);
  const formula = getEventPointFormula(event, 3);
  const input = job.input.single ?? job.input;
  const ids = (list: number[]) => list.map((i) => input.cards[i].masterCardId);
  function annotate(s: any) {
    if (!s) return;
    s.areaItemIds =
      input.areaConfigurations[s.configurationIndex]?.selectedAreaItemIds ??
      s.selectedAreaItemIds;
    if (s.teams) {
      if (r.objective === "pt") {
        const boost = r.boost ?? 0;
        s.settlement = {
          boostPerSong: boost,
          totalBoost: 3 * boost,
          eventPoint: calculateMedleyEventPoint(s.totalAverageScore, boost),
        };
      }
      for (const team of s.teams) team.cardIds = ids(team.memberInstanceIds);
      return;
    }
    if (
      r.objective === "control" &&
      event?.eventType === "versus" &&
      r.liveType === "free"
    )
      s.regular = regularWindow(s, input.cards);
    s.cardIds = ids(s.memberInstanceIds);
    if (s.supportInstanceIds) s.supportCardIds = ids(s.supportInstanceIds);
    if (r.objective === "pt") {
      const options = createEventPointOptions(
        s.averageScore,
        s.eventPointBase,
        {
          eventType: event!.eventType as SingleSettings["eventType"],
          liveType: r.liveType ?? "free",
          eventFormula: formula,
          liveBoostCount: r.boost ?? 0,
          challengeCpCost: r.cp,
        },
      );
      const selected = options.options.find((o) =>
        o.placement === undefined
          ? o.key === options.defaultKey
          : o.placement === r.placement &&
            o.liveBoostCount === (r.boost ?? 0) &&
            (!o.festivalResult || o.festivalResult === r.festivalResult),
      );
      if (!selected) throw Error("Missing event conversion");
      s.settlement = selected;
    }
  }
  annotate(out.best);
  annotate(out.bestSoFar);
  for (const segment of out.segments ?? []) annotate(segment);
  const { discovered, ...result } = out;
  return {
    objective: r.objective,
    assumptions: {
      liveType:
        r.liveType ??
        (event && ["versus", "festival"].includes(event.eventType)
          ? "versus"
          : "free"),
      perfectRate:
        r.objective === "power" ? undefined : job.input.single?.greatBudget ? "100" : (r.perfectRate ?? "100"),
      greatBudget: job.input.single?.greatBudget,
      placement:
        r.placement ??
        (event?.eventType === "festival" && r.objective === "control"
          ? 5
          : undefined),
      festivalResult:
        r.festivalResult ??
        (event?.eventType === "festival" && r.objective === "control"
          ? "lose"
          : undefined),
      medleyFirstSong: job.input.medleyFirstSong,
      encoreSkillSource:
        r.liveType === "multi" ? (r.encoreSkillSource ?? "self") : undefined,
    },
    eventType: event?.eventType ?? "none",
    formula:
      event?.eventType === "medley"
        ? r.objective === "control"
          ? "firstSong"
          : "threeSongs"
        : event
          ? formula + 1
          : null,
    validation: "model_only",
    mode: job.mode,
    ...result,
  };
}
