import { compareGrowth } from "./profile-update.mjs";
import { buildAreaConfigurations } from "@/lib/bandori/medley-foundation/search-source";
import { decodeMedleyProfile } from "../adapter";
import { skillChord } from "./catalogue.mjs";
import { ChartCache } from "./charts";
import { load } from "../tools/snapshot.mjs";

let skippedChords = 0;
let charts: ChartCache,
  interrupted = false,
  embedded: any;
async function stage(batch: any) {
  const rid = ++seq;
  const reply = await new Promise<any>((resolve) => {
    wait.set(rid, resolve);
    postMessage({ rid, batch });
  });
  if (reply.error) throw Error(reply.error);
}
import { update } from "../tools/update.mjs";
import { manifest, commit, mount } from "./cache";
import { openDB } from "./storage";
import {
  buildSearchRoster,
  getEventPointFormula,
  calculateFixedTeamParameters,
  toBandoriEventSummary,
  importLibrary,
  blankProfile,
  editSelection,
  prepare,
  present,
  BANDORI_AREA_ITEM_GROUPS as groups,
  exportBestdoriGameProfilePayload,
} from "../adapter";
import {
  decodeBestdoriProfile,
  encodeBestdoriProfile,
} from "@/lib/bestdori-profile-codec";
import {
  getGameProfileCards,
  getGameProfileCharacterPotentials,
  getGameProfileCharacterMissionBonuses,
  compactPotentialRecords,
  compactMissionBonusRecords,
  replaceGameProfileCards,
} from "@/lib/user-game-profile-payload";
let fixed: any,
  version: string,
  jobVersion: string,
  jobData: any,
  data: any,
  db: IDBDatabase,
  job: any,
  request: any,
  details: any;
const wait = new Map<number, (obj: any) => void>();
let seq = 0;
async function fetcher(url: string, { headers }: any) {
  const rid = ++seq;
  const reply = await new Promise<any>((resolve) => {
    wait.set(rid, resolve);
    postMessage({ rid, url, headers });
  });
  if (reply.error) throw Error(reply.error);
  return new Response(reply.status === 304 ? null : reply.text, reply);
}
const cn = (a: any) => String(a?.[3] || a?.[0] || "");
function summary(sync: any, m: any) {
  const map = (obj: any, make: (v: any, id: number) => any) =>
    Object.fromEntries(
      Object.entries(obj)
        .map(([id, v]) => [id, make(v, +id)])
        .filter(([, v]) => v),
    );
  return {
    version: sync.contentVersion || sync.version,
    checked: m.checked,
    conflicts: m.conflicts?.length,
    audited: !!m.auditDigest,
    state: sync.state,
    issues: sync.issues,
    cn: Object.values(m.masterVersions)[0],
    charts: charts.keys(),
    chartRows: charts.rows,
    events: map(
      data.events,
      (e, id) =>
        e.startAt[3] && {
          freeVersus:
            e.eventType === "versus" &&
            getEventPointFormula(toBandoriEventSummary(String(id), e), 3) === 2,
          name: cn(e.eventName),
          type: e.eventType,
          start: +e.startAt[3],
        },
    ),
    songs: map(
      data.songsById,
      (s) =>
        s.publishedAt[3] && {
          name: cn(s.musicTitle),
          levels: Object.fromEntries(
            Object.entries<any>(s.difficulty).map(([k, v]) => [k, v.playLevel]),
          ),
        },
    ),
    characters: map(data.charactersById, (c) => ({
      name: cn(c.characterName),
      band: c.bandId,
    })),
    cards: map(data.cardsById, (c) => ({
      name: cn(c.prefix),
      resource: c.resourceSetName,
      character: c.characterId,
      attr: c.attribute,
      rarity: c.rarity,
      max: c.levelLimit,
      extra: c.stat.training?.levelLimit || 0,
      episodes: c.stat.episodes?.length || 0,
      skill: cn(data.skillsById[c.skillId]?.simpleDescription),
    })),
    items: map(
      data.areaItemsById,
      (i) => i.level[3] && { name: cn(i.areaItemName), max: i.level[3] },
    ),
    groups,
    skills: map(
      data.skillsById,
      (s) => cn(s.simpleDescription) || cn(s.description),
    ),
  };
}
function view(raw: any) {
  const { payload } = importLibrary(raw, true);
  return {
    raw,
    cards: getGameProfileCards(payload),
    loadouts: buildAreaConfigurations(new Set(decodeMedleyProfile(payload).areaItems.map(i => i.areaItemId))),
    items: decodeBestdoriProfile(payload.bestdoriProfile).items,
    pot: getGameProfileCharacterPotentials(payload),
    bonus: getGameProfileCharacterMissionBonuses(payload),
  };
}
function modify({ raw, patch }: any) {
  let { payload } = importLibrary(raw, true);
  if (patch.selection) payload = editSelection(payload, data.cardsById, patch.selection);
  if (patch.card)
    payload = replaceGameProfileCards(
      payload,
      getGameProfileCards(payload).map((c) =>
        c.cardId === patch.card.cardId ? patch.card : c,
      ),
    );
  if (patch.items) {
    const p = decodeBestdoriProfile(payload.bestdoriProfile);
    p.items = patch.items;
    payload.bestdoriProfile = encodeBestdoriProfile(p);
  }
  if (patch.pot) {
    payload.characterPotentials = compactPotentialRecords(patch.pot);
    payload.characterMissionBonuses = compactMissionBonusRecords(patch.bonus);
  }
  return view(exportBestdoriGameProfilePayload(payload));
}
async function dispatch(op: string, p: any) {
  switch (op) {
    case "sync": {
      if (!db) {
        db = await openDB();
        await mount(db);
        embedded = load("seed").charts;
        charts = new ChartCache(db, fetcher, stage);
      }
      const sync = await update({
        dir: "live",
        seed: "seed",
        fetcher,
        mastersOnly: true,
        ...p,
      });
      if (sync.state === "checked") await commit(db);
      const m = manifest(sync.contentVersion ? sync.version : "");
      data = sync.data;
      await charts.init(data, embedded);
      version = sync.contentVersion || sync.version;
      return summary(sync, m);
    }
    case "pack":
      return charts.importPack(p);
    case "keys":
      return charts.keys();
    case "ensure":
      await charts.ensure(p.key, p.refresh);
      return p.key;
    case "interrupt":
      interrupted = true;
      return true;
    case "pasteProfile": {
      try {
        const file = JSON.parse(p.text.trim());
        if (
          typeof file.name !== "string" ||
          file.name.length > 128 ||
          !file.hhwx?.characterPotentials ||
          !file.hhwx?.characterMissionBonuses
        )
          throw Error();
        const { payload } = importLibrary(file);
        const raw = exportBestdoriGameProfilePayload(payload);
        const fresh = view(raw);
        if (fresh.cards.some((c) => !data.cardsById[c.cardId]))
          return { error: "档案含未知卡牌，请先更新游戏数据" };
        if (!p.current) return { fresh };
        const old = view(p.current);
        const prior = JSON.stringify(
          exportBestdoriGameProfilePayload(importLibrary(p.current, true).payload),
        );
        if (JSON.stringify(raw) === prior) return { unchanged: true };
        const delta = compareGrowth(old, fresh);
        if (delta.reason) return { fresh, delta };
        const excluded = new Set(
          old.cards.filter((c) => c.isExcluded).map((c) => c.cardId),
        );
        const cards = fresh.cards.map((c) =>
          excluded.has(c.cardId) ? { ...c, isExcluded: true } : c,
        );
        const updated = view(
          exportBestdoriGameProfilePayload(
            replaceGameProfileCards(payload, cards),
          ),
        );
        return {
          fresh: updated,
          delta,
          unchanged: JSON.stringify(updated.raw) === prior,
        };
      } catch {
        // Do not pass parser diagnostics or clipboard fragments to the UI.
        return { error: "无法识别，请复制完整的 HHWX 国服档案" };
      }
    }
    case "import":
      {
        const text = await p.text();
        try {
          return view(JSON.parse(text.replace(/^\uFEFF/, "")));
        } catch {
          throw Error("无法读取档案，请选择完整的国服 HHWX 或 Bestdori JSON 文件");
        }
      }
    case "blank":
      return view(blankProfile(p));
    case "view":
      return view(p);
    case "edit":
      return modify(p);
    case "export": {
      const file: any = exportBestdoriGameProfilePayload(
        importLibrary(p.raw, true).payload,
      );
      if (p.title) file.name = p.title;
      if (!p.hhwx) delete file.hhwx;
      return JSON.stringify(file);
    }
    case "prepare": {
      const lib = importLibrary(p.raw);
      request = p.request;
      skippedChords = 0;
      const norm = decodeBestdoriProfile(lib.payload.bestdoriProfile);
      if (p.noArea) norm.items = {};
      if (p.exclude?.length)
        for (const c of norm.cards)
          if (p.exclude.includes(c.cardId)) c.isExcluded = true;
      if (p.noArea || p.exclude?.length)
        lib.payload.bestdoriProfile = encodeBestdoriProfile(norm);
      details = Object.fromEntries(norm.cards.map((c) => [c.cardId, c]));
      interrupted = false;
      jobData = data;
      jobVersion = version;
      const localCharts: Record<string, any> = {};
      if (p.route) {
        const choice = await charts.select(
          p.route,
          !!request.autoRemaining,
          () => interrupted,
        );
        const { first, rows, eligible } = choice;
        skippedChords = choice.skipped;
        request = { ...request, song: first.song };
        localCharts[first.key] = first.chart;
        job = prepare({ ...jobData, charts: localCharts }, lib, request);
        return {
          control: job.input,
          rows,
          eligible,
          goal: p.route.goal ?? "plays",
          fireLimit:
            p.route.fireLimit === "" || p.route.fireLimit == null
              ? null
              : +p.route.fireLimit,
          maxBoost: +(p.route.maxBoost ?? 3),
          timeoutMs: request.timeoutMs,
        };
      }
      for (const song of request.songs ??
        (request.song ? [request.song] : [])) {
        const key = song.songId + "/" + song.difficulty;
        localCharts[key] = await charts.get(key);
      }
      job = prepare({ ...jobData, charts: localCharts }, lib, request);
      fixed = null;
      if (job.mode === "medley") {
        const eventBonus = toBandoriEventSummary(
          String(request.eventId),
          jobData.events[request.eventId],
        ).bonus;
        const roster = buildSearchRoster(
          { ...jobData, profilePayload: lib.payload, eventBonus },
          "medley",
        );
        const profileAreaItems = new Map(
          roster.profile.areaItems.map((i) => [i.areaItemId, i]),
        );
        fixed = (t: any, selectedAreaItemIds: number[]) =>
          calculateFixedTeamParameters({
            server: 3,
            areaItemsById: jobData.areaItemsById,
            eventBonus,
            profileAreaItems,
            selectedAreaItemIds,
            cards: t.memberInstanceIds.map((i) => roster.calculatedCards[i]),
          }).deckTotalParameter;
      }
      return job;
    }
    case "present": {
      const result = present(jobData, request, job, p);
      if (result.coverage) result.coverage.skippedChords = skippedChords;
      const cards: any = {};
      function annotate(s: any) {
        if (!s) return;
        if (s.teams)
          for (const t of s.teams) t.totalPower = fixed(t, s.areaItemIds);
        for (const t of s.teams || [s])
          for (const id of [...t.cardIds, ...(t.supportCardIds || [])])
            cards[id] = details[id];
      }
      annotate(result.best);
      annotate(result.bestSoFar);
      result.segments?.forEach((s) => {
        annotate(s);
        s.skillChord = s.songId && result.coverage
          ? charts.hasChord(s.songId + "/" + s.difficulty)
          : skillChord(job.input.single.song.notes);
      });
      job = null;
      fixed = null;
      jobData = null;
      return { result, cards, version: jobVersion };
    }
  }
}
onmessage = async ({ data: msg }) => {
  if (msg.rid) {
    wait.get(msg.rid)?.(msg);
    wait.delete(msg.rid);
    return;
  }
  try {
    postMessage({ id: msg.id, value: await dispatch(msg.op, msg.payload) });
  } catch (e) {
    postMessage({ id: msg.id, error: String(e) });
  }
};
