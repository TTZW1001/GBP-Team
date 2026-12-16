import { Throttle, Batch } from "./resources";
import { inRange } from "./catalogue.mjs";
import {
  Layers,
  Users,
  Database,
  History,
  Settings,
  SlidersHorizontal,
  ChevronDown,
  Plus,
  Play,
  Square,
  RefreshCw,
  ArrowUpFromLine,
  Trash2,
  Check,
  Clock,
  Music2,
  Search,
  Target,
  Trophy,
  CircleQuestionMark,
  ChartNoAxesColumn,
  Star,
  ChevronRight,
  X,
  Image as Picture,
  FileUp,
  PanelTop,
  UserRound,
  Flame,
  RotateCcw,
  Pencil,
  ArrowLeft,
  HardDrive,
  Download,
  Info,
} from "lucide";
import { openDB, store } from "./storage";
type Bag = Record<string, any>;
const $ = (s: string) => document.querySelector(s) as any;
const $$ = (s: string) => Array.from(document.querySelectorAll(s)) as any[];
const esc = (s: any) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const icon = (shape: any, size = 17) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${shape
    .map(
      ([tag, props]) =>
        `<${tag} ${Object.entries(props)
          .map(([k, v]) => k + '="' + v + '"')
          .join(" ")}/>`,
    )
    .join("")}</svg>`;
const btn = (id: string, text: string, i?: any, cls = "", extra = "") =>
  `<button type="button" data-act="${esc(id)}" class="${cls}" ${extra}>${i ? icon(i) : ""}${esc(text)}</button>`;
const field = (label: string, body: string, cls = "") =>
  `<label class="field ${cls}"><span>${esc(label)}</span>${body}</label>`;
const input = (key: string, value: any, type = "text", more = "") =>
  `<input name="${key}" type="${type}" value="${esc(value)}" ${more}>`;
const num = (
  key: string,
  label: string,
  value: any,
  min = 0,
  max = 999999999,
  step = 1,
) =>
  field(
    label,
    input(
      key,
      value,
      "number",
      `min="${min}" max="${max}" step="${step}" required`,
    ),
  );
const select = (key: string, value: any, choices: Bag) =>
  `<select name="${key}">${Object.entries(choices)
    .map(
      ([v, l]) =>
        `<option value="${esc(v)}" ${String(value) === v ? "selected" : ""}>${esc(l)}</option>`,
    )
    .join("")}</select>`;
const choice = (
  key: string,
  label: string,
  value: any,
  choices: Bag,
  cls = "",
) => field(label, select(key, value, choices), cls);
const check = (key: string, label: string, state: boolean) =>
  `<label class="check"><input type="checkbox" name="${key}" ${state ? "checked" : ""}>${esc(label)}</label>`;
const numbers = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const fmt = (n: any) => n == null ? "—" : numbers.format(Number(n));
const time = (v: number) =>
  new Date(v).toLocaleString("zh-CN", { hour12: false });
const modes = {
  power: "最高综合力",
  score: "最高演出得分",
  pt: "最高活动 Pt",
  control: "精确控分",
} as Bag;
const types: Bag = {
  story: "普通",
  mission_live: "任务",
  challenge: "挑战",
  live_try: "试炼",
  versus: "竞演",
  festival: "团队",
  medley: "组曲",
};
const decisions: Bag = {
  optimal: "已证明最优",
  candidate: "当前最佳候选",
  undetermined: "暂未找到解",
  infeasible: "已证明无解",
  reachable: "目标可达",
  already_at_target: "已达目标",
  past_target: "已超过目标",
};
const attrs: Bag = {
  powerful: "Powerful",
  cool: "Cool",
  happy: "Happy",
  pure: "Pure",
};
const bands: Bag = {
  1: "Poppin'Party",
  2: "Afterglow",
  3: "Hello, Happy World!",
  4: "Pastel＊Palettes",
  5: "Roselia",
  18: "RAISE A SUILEN",
  21: "Morfonica",
  45: "MyGO!!!!!",
};
const diffs = ["easy", "normal", "hard", "expert", "special"];
const pages = ["配队计算", "个人卡库", "游戏数据", "历史记录", "设置"];
const invoke = (cmd: string, args?: Bag) =>
  (window as any).__TAURI__.core.invoke(cmd, args);
const worker = new Worker("worker.js");
let sequence = 0;
const pending = new Map<number, any>();
function work(op: string, payload?: any) {
  return new Promise<any>((resolve, reject) => {
    pending.set(++sequence, { resolve, reject });
    worker.postMessage({ id: sequence, op, payload });
  });
}
worker.onmessage = async ({ data: m }) => {
  if (m.pack) {
    notify("已导入 " + m.pack + " 张谱面");
    return;
  }
  if (m.compiled != null) {
    const msg = $("#calc footer .muted");
    if (msg && !cancelled)
      msg.textContent = "准备谱面 " + m.compiled + " / " + m.total;
    return;
  }
  if (m.batch) {
    try {
      await invoke("stage_charts", { batch: m.batch });
      worker.postMessage({ rid: m.rid });
    } catch (e) {
      worker.postMessage({ rid: m.rid, error: String(e) });
    }
    return;
  }
  if (m.rid) {
    if (prefs.offline) {
      worker.postMessage({ rid: m.rid, error: "离线模式" });
      return;
    }
    try {
      worker.postMessage({
        rid: m.rid,
        ...(await network.run<any>(() =>
          invoke("download", { url: m.url, headers: m.headers }),
        )),
      });
    } catch (e) {
      worker.postMessage({ rid: m.rid, error: String(e) });
    }
    return;
  }
  const call = pending.get(m.id);
  pending.delete(m.id);
  if (m.error) call.reject(Error(m.error));
  else call.resolve(m.value);
};
worker.onerror = (e) => {
  for (const p of pending.values()) p.reject(Error(e.message));
  pending.clear();
  notify(e.message);
};
const recall = (k: string) => JSON.parse(localStorage.getItem(k) || "{}");
let prefs: Bag = {
  auto: true,
  offline: false,
  art: true,
  theme: "light",
  limit: 30,
  rate: 99.5,
  keep: 100,
  ...recall("settings"),
};
let q: Bag = {
  mode: "power",
  event: 0,
  song: 1,
  diff: "expert",
  song2: 2,
  diff2: "expert",
  song3: 3,
  diff3: "expert",
  live: "free",
  boost: 0,
  cp: 200,
  place: 5,
  win: "lose",
  current: 0,
  target: 0,
  auto: 0,
  rate: prefs.rate,
  limit: prefs.limit,
  encore: "self",
  ...recall("query"),
};
let db: IDBDatabase,
  d: any,
  profiles: any[] = [],
  active: any,
  view: any,
  historyRows: any[] = [],
  page = 0,
  tab = 0,
  last: any,
  record: any,
  location = "",
  working = "",
  syncing = false,
  cancelled = false,
  advanced = false,
  busy = false,
  errorText = "",
  lastSync = "",
  filters: Bag = {},
  shown = 60;
let toast: any;
const remember = () => {
  localStorage.setItem("settings", JSON.stringify(prefs));
  localStorage.setItem("query", JSON.stringify(q));
};
function message(text: unknown) {
  const value = String(text).replace(/^(Error: )+/, "");
  if (/^HTTP [45]/.test(value)) return value.includes("429") ? "请求过于频繁，请稍后重试" : "资源暂时不可用，请稍后重试";
  if (/^Unexpected token|^Unexpected end of JSON/.test(value)) return "文件不完整或格式有误";
  if (/quotaexceeded/i.test(value)) return "本地存储空间不足，请先清理图片缓存";
  if (/timed? ?out|timeout/i.test(value)) return "请求超时，请稍后重试";
  if (/failed to fetch|networkerror|error sending request/i.test(value)) return "网络连接失败，请检查网络后重试";
  return value;
}
function notify(text: any) {
  $("output").textContent = message(text);
  clearTimeout(toast);
  toast = setTimeout(() => ($("output").textContent = ""), 2400);
}
function dialog(title: string, body: string, action?: string, save = "保存") {
  const node = $("dialog");
  node.innerHTML = `<form id="modal"><header><h2>${esc(title)}</h2>${btn("close", "", X, "plain", 'aria-label="关闭"')}</header>${body}${action ? `<footer>${btn("close", "取消")}<button class="primary" data-save="${action}">${save}</button></footer>` : ""}</form>`;
  if (!node.open) node.showModal();
  node.scrollTop = 0;
  observe();
}
function logo() {
  return `<div class="brand"><svg width="30" height="32" viewBox="0 0 32 32" fill="currentColor"><path d="M3 8 14 3l1 3L6 10l6 17-3 1z"/><rect x="11" y="5" width="19" height="23" rx="4"/><path fill="var(--bg)" d="m20.5 9 1.7 5 5.2.1-4.1 3.2 1.4 5-4.2-3-4.3 3 1.4-5-4-3.2 5.1-.1z"/></svg>GBP-Team</div>`;
}
function shell() {
  document.documentElement.dataset.theme = prefs.theme;
  $("aside").innerHTML =
    logo() +
    `<nav>${[Users, Layers, Database, History, Settings].map((i, k) => btn("page:" + k, pages[k], i, page === k ? "on" : "", page === k ? 'aria-current="page"' : "")).join("")}</nav><div class="bottom">${btn("page:2", prefs.offline ? "离线模式" : syncing ? "正在更新" : d?.issues.length ? "使用本地缓存" : "国服 · 本地数据", Database, "plain")}<small>GBP-Team　${"v" + __APP_VERSION__}</small></div>`;
}
function render(reset = false) {
  shell();
  let main = $("main"),
    y = reset ? 0 : main.scrollTop;
  if (!d) {
    main.innerHTML = `<div class="wrap"><p>${esc(errorText || (prefs.offline ? "正在校验本地数据…" : "正在读取本地数据，首次使用需联网下载国服数据…"))}</p>${errorText ? btn("retryData", prefs.offline ? "关闭离线模式并重试" : "重试", RefreshCw, "primary") : ""}</div>`;
    return;
  }
  main.innerHTML = `<div class="wrap"><header class="top"><h1>${pages[page]}</h1>${page < 2 ? `<div class="flex">${profiles.length ? `<label class="profile">${icon(UserRound)}${select("profile", active?.id, Object.fromEntries(profiles.map((p) => [p.id, p.title])))}</label>` : ""}${page === 1 ? btn("blank", "新建档案", Plus) + btn("paste", "粘贴档案", undefined, "", 'title="HHWX 导出后按 Ctrl+V"') + btn("import", "导入档案", FileUp, "primary") : ""}</div>` : ""}</header>${[calculator, library, game, historyPage, settings][page]()}</div>`;
  main.scrollTop = y;
  observe();
}
function picker(key: string, label: string, title: string, cls = "") {
  return field(label, btn("pick:" + key, title, undefined, "picker", `title="${esc(title)}"`), cls);
}
function songFields(suffix: string) {
  const id = q["song" + suffix],
    s = d.songs[id],
    diff = q["diff" + suffix];
  const levels = Object.fromEntries(
    diffs.flatMap((k, i) =>
      s?.levels[i] ? [[k, k.toUpperCase() + "  " + s.levels[i]]] : [],
    ),
  );
  return (
    picker("song" + suffix, "歌曲" + suffix, s?.name || "选择歌曲", "wide") +
    choice("diff" + suffix, "难度", diff, levels)
  );
}
function scope() {
  const type = d.events[q.event]?.type,
    rankedEvent = ["versus", "festival"].includes(type),
    medley = type === "medley",
    control = q.mode === "control",
    pt = q.mode === "pt",
    power = q.mode === "power";
  const canChoose = control && d.events[q.event]?.freeVersus;
  // Older saved queries used live=free even for ranked rooms.
  const vs = rankedEvent && !(canChoose && q.versusControl === "free");
  const live = rankedEvent
    ? (vs ? "versus" : "free")
    : medley
      ? "free"
      : q.live === "challenge" && type !== "challenge"
        ? "free"
        : q.live;
  const unsupported =
    (type && !Object.hasOwn(types, type)) ||
    (control && ["multi", "challenge"].includes(live));
  return { type, vs, canChoose, medley, control, pt, power, live, unsupported };
}
// See single_event.rs and score_control_teams.rs (points_at).
const controlRules = [
  ["普通 / 任务 Live", "普通基础 = 50 + ⌊得分 ÷ 10000⌋",
    "任务基础 = 120 + ⌊得分 ÷ 15000⌋",
    "单局 Pt = (⌊基础 × 加成倍率⌋ + 副队奖励) × 火倍率",
    "仅任务 Live 计入副队奖励，取副队综合力除以 3000 的整数部分。旧版任务用 40 和 10000。"],
  ["EX 试炼", "自由演出", "基础 = 130 + ⌊得分 ÷ 26000⌋",
    "单局 Pt = ⌊基础 × 加成倍率⌋ × 火倍率", "旧版试炼用 40 和 13000。"],
  ["挑战 Live（CP）", "自由演出", "基础 = 70 + ⌊得分 ÷ 50000⌋",
    "单局 Pt = ⌊基础 × 加成倍率⌋ × 火倍率", "旧版用 20 和 25000。消耗 CP 的挑战演出不支持精确控分。"],
  ["竞演 Live", "自由演出（仅新版）", "单局 Pt = (100 + ⌊活动分数 ÷ 9750⌋) × 火倍率",
    "无名次。通常得分按综合力比例换算，仅供估算。用火及 AUTO 待实测。",
    "竞演演出", "单局 Pt = (名次分 + ⌊得分 ÷ 6500⌋) × 火倍率",
    "仅按第 4 名（123）或第 5 名（100）规划。旧版分别为 37 和 30，得分奖励按 5500 分段递减。"],
  ["团队 LiveFes", "团队演出 · 败方第 5 名", "单局 Pt = (150 + ⌊得分 ÷ 6500⌋) × 火倍率",
    "仅按这一结果规划。旧版基础为 60，得分奖励按 5500 分段递减。"],
  ["组曲模式", "首曲提前结算", "单局 Pt = (30 + ⌊首曲得分 ÷ 18500⌋) × 火倍率",
    "仅用于首曲结束后提前结算。完整三曲暂不支持精确控分。"],
];
function ruleDetail(i: number) {
  return controlRules[i].slice(1).map(line =>
    line.includes(" = ") ? `<p class="equation">${line}</p>` : `<p>${line}</p>`
  ).join("");
}
function controlHelp() {
  return `<div id="help-tabs" class="tabs">${btn("helpTab:0", "使用提示", null, "selected", 'aria-pressed="true"')}${btn("helpTab:1", "计算公式", null, "", 'aria-pressed="false"')}</div>
  <section id="help-tips">
    <strong>控分结果仅供参考，实际得分和 Pt 以游戏结算为准。</strong>
    <ul>
      <li>更新当前档案，核对最新卡库、角色养成和区域道具。</li>
      <li>在「游戏数据」更新数据，确认所需歌曲的谱面已缓存完整。</li>
      <li>核对活动类型、演出模式、当前和目标 Pt、剩余火数及 AUTO 次数。</li>
    </ul>
    <p>手动容错仅考虑全连且 GREAT 不超过设定次数的情况。AUTO、竞演自由演出、组曲及特殊活动规则仍有模型限制。</p>
    <p>得分或 Pt 有偏差时，请用最新累计 Pt、剩余火数和 AUTO 次数重新规划。</p>
  </section>
  <section id="help-formulas" hidden>
    <strong>模型公式 · 待国服实机校准</strong>
    <p>⌊ ⌋ 表示向下取整。0 / 1 / 2 / 3 火对应 1 / 5 / 10 / 15 倍。加成倍率为 1 加成员 Pt 加成率。</p>
    <div class="rule-layout"><div id="help-rules">${controlRules.map(([name], i) => btn("helpRule:" + i, name, null, "plain", `aria-pressed="${i === 0}"`)).join("")}</div>
    <div id="help-detail" aria-live="polite">${ruleDetail(0)}</div></div>
    <small>主公式按新版规则展示。旧活动按活动开始时间选用对应规则，得分奖励可能封顶或分段递减。协力暂不支持控分。</small>
  </section>`;
}
function calculator() {
  const { type, vs, canChoose, medley, control, pt, power, live, unsupported } = scope();
  const e = d.events[q.event],
    need = (pt || control) && !e;
  const lives = canChoose
    ? { free: "自由演出", versus: "竞演演出" }
    : vs
      ? { versus: types[type] + "演出" }
      : medley
        ? {
            free: control
              ? "自由 · 首曲提前结算"
              : power
                ? "自由演出"
                : "自由组曲",
          }
        : {
            free: "自由演出",
            multi: "协力演出",
            ...(type === "challenge" ? { challenge: "挑战演出 · 消耗 CP" } : {}),
          };
  const automatic = control && q.selection === "auto";
  const label = unsupported
    ? "未支持此活动或场次"
    : need
      ? "请选择活动"
      : medley && control
        ? "仅首曲提前结算"
        : type === "versus" && control
          ? !vs
            ? "通常分换算、用火及 AUTO 待实测"
            : "按所选名次计算"
          : vs && control
            ? "团队活动的自由演出规则待核实"
            : live === "multi"
              ? "按指定队友条件估算"
              : "";
  const spots = control
    ? type === "festival"
      ? { 5: "第 5 名" }
      : { 4: "第 4 名", 5: "第 5 名" }
    : { 1: "第 1 名", 2: "第 2 名", 3: "第 3 名", 4: "第 4 名", 5: "第 5 名" };
  return `<div class="tabs modes">${Object.keys(modes)
    .map((k, i) =>
      btn(
        "mode:" + k,
        modes[k],
        [ChartNoAxesColumn, Music2, Trophy, Target][i],
        q.mode === k ? "selected" : "",
        working ? "disabled" : "",
      ),
    )
    .join("")}${control ? btn("controlHelp", "", CircleQuestionMark, "help-trigger", 'aria-label="精确控分说明" aria-haspopup="dialog" title="精确控分说明"') : ""}</div>
 <form id="calc"><fieldset ${working ? "disabled" : ""}><div class="grid">
 ${picker("event", "活动", e ? `#${q.event}　${e.name}` : need ? "选择活动" : "无活动", "wide")}
 ${choice(canChoose ? "versusControl" : "live", "演出模式", live, lives)}
 ${control ? choice("selection", "选曲方式", q.selection || "fixed", { fixed: "指定歌曲", auto: "自动选曲" }) : ""}
 ${!power && !automatic ? songFields("") + (medley && !control ? songFields("2") + songFields("3") : "") : ""}
 ${control ? num("current", "当前 Pt", q.current) + num("target", "目标 Pt", q.target) + (vs ? "" : num("auto", "剩余 AUTO 次数", q.auto, 0, 100)) : ""}
 ${(pt || control) && vs ? choice("place", "名次", Object.hasOwn(spots, q.place) ? q.place : 5, spots) + (type === "festival" ? choice("win", "团队结果", q.win, control ? { lose: "败方" } : { lose: "败方", win: "胜方" }) : "") : ""}
 ${pt ? (live === "challenge" ? choice("cp", "消耗 CP", q.cp, { 200: 200, 400: 400, 800: 800 }) : choice("boost", medley ? "每曲火数" : "火数", q.boost, { 0: "0 火", 1: "1 火", 2: "2 火", 3: "3 火" })) : ""}
 ${automatic ? autoFields(vs) : control ? choice("fire", "火数策略", q.fire || "plan", { plan: "自动规划", finish: "仅收尾阶段" }) + (vs ? "" : check("autoFire", "允许 AUTO 收尾用火", q.autoFire)) : ""}
 ${live === "multi" && !power && !unsupported ? num("room", "队友平均综合力", q.room, 1) + choice("encore", "安可来源", q.encore, { self: "自己", other1: "队友 1", other2: "队友 2", other3: "队友 3", other4: "队友 4" }) + `<div class="all room">${[1, 2, 3, 4].map((n) => `<div class="line">${picker("skill" + n, "队友 " + n, d.skills[q["skill" + n]] || "选择技能")}${num("sl" + n, "技能等级", q["sl" + n] || 1, 1, 5)}${check("cond" + n, "满足条件", q["cond" + n])}</div>`).join("")}</div>` : ""}
 ${control ? controlArea() + choice("greatBudget", "全连容错 · 仅手动", q.greatBudget || 0, {0:"按 PERFECT 率估算",1:"AP ～ 1 GREAT",3:"AP ～ 3 GREAT",5:"AP ～ 5 GREAT",10:"AP ～ 10 GREAT",20:"AP ～ 20 GREAT",30:"AP ～ 30 GREAT"}) : ""}
 ${automatic ? check("skipChords", "排除技能双押谱面", q.skipChords) : ""}
 ${control ? check("maxLevelOnly", "仅用满级主队", q.maxLevelOnly !== false) : ""}
 </div>
 <details id="advanced" ${advanced ? "open" : ""}><summary>${icon(SlidersHorizontal)}高级设置 ${icon(ChevronDown, 14)} <span>${esc(q.limit)} 秒</span></summary>
 <div class="grid">${automatic ? autoAdvanced(vs) : ""}${num("limit", "搜索时限（秒）", q.limit, 1, 3600)}${power || (control && +q.greatBudget) ? "" : num("rate", "PERFECT（%）", q.rate, 0, 100, 0.01)}${control ? "" : choice("area", "区域道具", q.area || "owned", { owned: "已拥有 · 自动优化", none: "不使用" })}${field("额外排除主队卡牌", input("exclude", q.exclude || "", "text", 'placeholder="卡牌 ID，以逗号分隔"'))}</div></details></fieldset>
 <footer><span class="muted">${esc(working || label || (view ? `可选 ${view.cards.filter((c) => !c.isExcluded).length} 张卡牌` : "未选择档案"))}</span>${working ? btn("cancel", cancelled ? "取消中…" : "取消计算", Square, "", cancelled ? "disabled" : "") : active ? `<button class="primary" ${unsupported || need || busy ? "disabled" : ""}>${icon(Play, 15)}开始计算</button>` : btn("import", "导入档案", FileUp, "primary")}</footer></form>
 ${errorText ? `<p role="alert">${esc(errorText)}</p>` : ""}
 <section class="results"><header><h2>${control ? "控分路线" : "配队结果"}</h2>${last ? `<small>${esc(time(last.when))}</small>` : ""}</header>
 ${last ? resultBox(last) : `<div class="empty">${working ? esc(working) : active ? "设置条件后开始计算" : "请先在个人卡库新建或导入档案"}</div>`}</section>`;
}
function makeRequest() {
  const { control, pt, vs, power, live, medley, type } = scope();
  const r: Bag = {
    objective: q.mode,
    eventId: +q.event || undefined,
    timeoutMs: q.limit * 1000,
    liveType: live,
  };
  if (!power) {
    r.perfectRate = String(q.rate);
    const songs = (medley && !control ? ["", "2", "3"] : [""]).map((s) => ({
      songId: +q["song" + s],
      difficulty: q["diff" + s],
    }));
    if (control && q.selection === "auto") {
    } else if (songs.length === 3) r.songs = songs;
    else r.song = songs[0];
    if (live === "multi") {
      r.otherPlayersAveragePower = q.room;
      r.encoreSkillSource = q.encore;
      r.otherPlayerSkills = [1, 2, 3, 4].map((n) => {
        if (!q["skill" + n]) throw Error("请选择四位队友技能");
        return {
          skillId: +q["skill" + n],
          skillLevel: q["sl" + n] || 1,
          conditionSatisfied: !!q["cond" + n],
        };
      });
    }
  }
  if (pt) {
    if (live === "challenge") r.cp = +q.cp;
    else r.boost = +q.boost;
  }
  if (control)
    Object.assign(r, {
      currentPt: q.current,
      maxLevelOnly: q.maxLevelOnly !== false,
      greatBudget: +q.greatBudget || 0,
      fixedItems: q.controlArea && !["owned", "none"].includes(q.controlArea)
        ? q.controlArea.split(",").map(Number) : undefined,
      targetPt: q.target,
      finishOnly: q.selection !== "auto" && q.fire === "finish",
      autoRemaining: vs ? 0 : q.auto,
      allowAutoFinishBoost: !vs && !!q.autoFire,
    });
  if ((control || pt) && vs) {
    r.placement = control
      ? type === "festival" || +q.place !== 4
        ? 5
        : 4
      : +q.place;
    if (type === "festival") r.festivalResult = control ? "lose" : q.win;
  }
  return r;
}

function char(id: number) {
  return d.characters[d.cards[id]?.character]?.name || "#" + id;
}
function thumb(c: any, full = false) {
  const meta = d.cards[c.cardId];
  return `<span class="thumb ${full ? "full" : ""}"><span>${esc(char(c.cardId).slice(-2))}</span>${meta ? `<img alt="" data-art="${c.cardId}:${+!!c.hasTrainedArt}:${+full}">` : ""}</span>`;
}
const imageQueue: HTMLImageElement[] = [];
let fetching = 0,
  epoch = 0;
const observer = new IntersectionObserver(
  (entries) => {
    for (const e of entries)
      if (e.isIntersecting) {
        observer.unobserve(e.target);
        imageQueue.push(e.target as HTMLImageElement);
      }
    pump();
  },
  { rootMargin: "80px" },
);
function observe() {
  observer.disconnect();
  for (const img of $$("img[data-art]:not([src])")) observer.observe(img);
}
function pump() {
  while (fetching < 5 && imageQueue.length) {
    const img = imageQueue.shift()!;
    if (!img.isConnected) continue;
    fetching++;
    loadArt(img)
      .catch(() => {})
      .finally(() => {
        fetching--;
        pump();
      });
  }
}
async function loadArt(img: HTMLImageElement) {
  const at = epoch;
  const src = await cachedArt(img.dataset.art!, prefs.art && img.isConnected);
  if (src && img.isConnected && at === epoch) {
    img.onload = () => img.classList.add("loaded");
    img.src = src;
  }
}
function metric(label: string, v: any) {
  return `<div><small>${label}</small><b>${esc(v)}</b></div>`;
}
function resultBox(rec: any) {
  const { result: r, cards, query } = rec;
  const ctrl = query.mode === "control",
    segments = r.segments || [],
    best = r.best || r.bestSoFar;
  const team = (t: any) =>
    `<div class="team">${t.cardIds
      .map((id, i) => {
        const c = cards[id],
          leader = i === 2 && query.mode !== "power";
        return `<button class="${leader ? "leader" : ""}" data-act="preview:${id}" type="button" title="${esc(d.cards[id]?.name)}">${thumb(c)}<strong>${esc(char(id))}</strong><small>${leader ? "<b>队长</b>" : i + 1 + " 号位"} · 技能 ${c.skillLevel}</small></button>`;
      })
      .join(
        "",
      )}</div>${t.supportCardIds?.length ? `<p>支援　${t.supportCardIds.map((id) => esc(char(id)) + " #" + id).join("　")}</p>` : ""}`;
  const items = (s: any) =>
    `<div class="items">区域道具　${s.areaItemIds?.map((id) => esc(d.items[id]?.name || "#" + id) + (rec.levels[id] ? " Lv." + rec.levels[id] : "")).join("　") || "无"}</div>`;
  const scoreRange = (s: any) => `${fmt(s.minScore)} – ${s.maxScore == null ? "不限" : fmt(s.maxScore)}`;
  const forecast = (s: any) => {
    const v = s.regular || s;
    if (v.modelScore == null || s.playMode !== "manual") return "";
    const low = v.greatFloor ?? v.modelScore;
    const range = v.greatFloor == null ? fmt(v.modelScore) : fmt(low) + " – " + fmt(v.modelScore);
    return `<p>${s.regular ? "通常得分（估算）" : "得分"}${v.greatFloor == null ? "预测" : (s.regular ? "换算范围（全连 0～" : "模型保守范围（全连 0～") + rec.request.greatBudget + " GREAT）"} ${range}　距下限 ${fmt(low - v.minScore)}${v.maxScore == null ? "" : "　距上限 " + fmt(v.maxScore - v.modelScore)}</p>`;
  };
  const stageScore = (s: any) => s.regular
    ? `<p><strong>通常得分目标（估算） ${scoreRange(s.regular)}</strong>　普通综合力 ${fmt(s.regular.power)}</p><p>活动分数 ${scoreRange(s)}　竞演综合力 ${fmt(s.totalPower)}</p>`
    : `<p>得分区间 ${scoreRange(s)}　综合力 ${fmt(s.totalPower)}</p>`;
  const growing = segments.some((s) => s.cardIds.some((id) => {
    const c = cards[id], m = d.cards[id];
    return m && c && c.level < m.max + (c.isTrained ? m.extra : 0);
  }));
  const end = segments.at(-1)?.endPt ?? query.current;
  return `<article><header><strong data-decision="${esc(r.decision)}">${esc(r.coverage && r.decision === "candidate" ? "已找到可行路线 · 未证明最优" : decisions[r.decision])}${r.reason === "timed_out" ? " · 超时" : r.reason === "cancelled" ? " · 已取消" : ""}</strong><small title="按给定条件计算，国服实机结算尚未校准">模型结果 · 实服待验证</small></header>${coverageText(r)}${rec.request.greatBudget ? "<small>全连模型仅覆盖 PERFECT / GREAT，排除连续判定依赖技能。断连后请重新规划。</small>" : ""}
 ${
   best
     ? `<div class="metrics">${best.totalPower != null ? metric("综合力", fmt(best.totalPower)) : ""}${best.averageScore != null || best.totalAverageScore != null ? metric(best.teams ? "三曲总期望分" : "演出期望分", fmt(best.totalAverageScore ?? best.averageScore)) : ""}${best.settlement ? metric("活动 Pt", fmt(best.settlement.eventPoint)) : ""}${best.pointBonusRate ? metric("活动加成", fmt(best.pointBonusRate * 100) + "%") : ""}</div>
 ${best.teams ? best.teams.map((t, i) => `<h3>第 ${i + 1} 曲　综合力 ${fmt(t.totalPower)}　期望分 ${fmt(t.averageScore)}</h3>` + team(t)).join("") : team(best)}${items(best)}`
     : ""
 }
 ${
   ctrl
     ? `<div class="metrics">${metric("累计 Pt", fmt(end))}${metric("剩余差值", fmt(query.target - end))}${metric("总局数", fmt(r.plays))}${metric("总火耗", fmt(r.fireUsed))}${metric("AUTO", fmt(r.autoUsed))}${rec.durationMs ? metric("预计演出", duration(rec.durationMs)) : ""}${metric("换队", fmt(r.changes))}</div>
 ${segments.map((s, i) => `<div class="segment"><header><strong>${i + 1} · ${esc(s.name || d.songs[s.songId || rec.request.song?.songId]?.name)}　${esc((s.difficulty || rec.request.song?.difficulty || "").toUpperCase())} Lv.${s.level || "—"}</strong><span>${s.phase === "route" ? "" : s.phase === "finish" ? "收尾" : "逼近"}　${s.playMode === "manual" ? "手动" : "AUTO"} · ${s.boost} 火</span></header><div class="yield">+${fmt(s.ptPerPlay)} Pt × ${s.plays} 局　→　累计 ${fmt(s.endPt)} Pt</div>${stageScore(s)}${forecast(s)}${s.skillChord && s.playMode === "manual" ? "<small>技能双押可能改变出分，实机触发顺序未核实。</small>" : ""}${team(s)}${i && String(s.areaItemIds) === String(segments[i-1].areaItemIds) ? `<div class="items">区域道具沿用上一阶段</div>` : items(s)}${!record && s.areaItemIds?.length && !rec.request.fixedItems ? btn("lockItems:" + i, "固定这套道具", null) : ""}</div>`).join("")}${record && !profiles.some((p) => p.id === record.profile) ? "" : `<div class="line replan">${num("actual", "实际累计 Pt", query.current)}${rec.request.liveType === "versus" ? "" : num("leftAuto", "当前剩余 AUTO", query.auto, 0, 100)}${r.coverage ? optional("leftFire", "当前剩余火数", query.fireLimit, 99999999) : ""}${btn("replan", "重新规划", RotateCcw, "", working ? "disabled" : "")}</div>`}`
     : ""
 }
 ${growing ? "<p>主队含未满级卡牌。升级后请更新卡牌等级，按实际累计 Pt 重新规划。</p>" : ""}
 ${r.reason && !["timed_out", "cancelled"].includes(r.reason) ? `<p>${esc(({ partial_cache: "仅覆盖已有缓存", bounded_search: "搜索未穷尽", memory_exhausted: "内存预算已用完" } as Bag)[r.reason] || r.reason)}</p>` : ""}</article>`;
}
let managing: "add" | "grow" | null = null;
const selectedCards = new Set<number>();
function resetSelection(mode: typeof managing = null) {
  managing = mode;
  selectedCards.clear();
  filters = {};
  shown = 60;
}
function cardActions() {
  if (!managing)
    return `<div class="line card-actions">${btn("manage:add", "添加卡牌", Plus)}
      ${view.cards.length ? btn("manage:grow", "批量养成", Pencil) : ""}</div>`;
  const add = managing === "add";
  return `<div class="line card-actions">
    <strong>${add ? "添加卡牌" : "批量养成"}</strong>
    <span class="muted">已选 ${selectedCards.size} 张</span>
    ${btn("selectPage", "选中本页", null, "plain")}
    ${btn("clearCards", "清空选择", null, "plain", selectedCards.size ? "" : "disabled")}
    ${btn("manage:cancel", "取消")}
    ${btn("applyCards", add ? "添加所选" : "设置养成", null, "primary", selectedCards.size ? "" : "disabled")}
  </div>`;
}
function library() {
  const hint = `<p class="import-hint">可新建档案手动录入。文件导入推荐 HHWX 完整国服 JSON，导入会新建档案。更新已有 HHWX 档案请用「粘贴档案」。</p>`;
  if (!view) return `${hint}<div class="empty">${icon(Layers, 32)}暂无个人档案</div>`;
  return `${hint}<div class="line spread"><span>${view.cards.length} 张卡牌　<small>${esc(active.source)}${active.refreshed ? " · " + esc(time(active.refreshed)) : ""}</small></span><div class="flex">${active.previous ? btn("undoProfile", "撤销更新", RotateCcw) : ""}${btn("rename", "重命名", Pencil)}${btn("export", "导出", ArrowUpFromLine)}${btn("remove", "删除", Trash2)}</div></div>
 <div class="tabs">${["卡牌", "区域道具", "角色养成"].map((v, i) => btn("tab:" + i, v, null, i === tab ? "selected" : "")).join("")}</div>
 ${
   tab === 0
     ? `<div id="card-actions">${cardActions()}</div><div class="filters">${input("search", filters.search, "search", 'placeholder="卡名 / 角色 / ID" aria-label="筛选卡牌"')}${select("character", filters.character, { "*": "全部角色", ...Object.fromEntries(Object.entries<any>(d.characters).map(([id, c]) => ["c" + id, c.name])) })}${select("band", filters.band, { "*": "全部乐队", ...Object.fromEntries(Object.entries(bands).map(([id, b]) => ["b" + id, b])) })}${select("attr", filters.attr, { "*": "属性", ...attrs })}${select("rarity", filters.rarity, { "*": "星级", ...Object.fromEntries([5, 4, 3, 2, 1].map((n) => ["s" + n, n + " 星"])) })}${managing === "add" ? "<small>仅显示未持有</small>" : select("status", filters.status, { "*": "养成状态", trained: "已特训", raw: "未特训", max: "技能满级", excluded: "已排除" })}</div><div id="list">${cardList()}</div>`
     : tab === 1
       ? d.groups
           .map(
             (g) =>
               `<h3>${esc(g.label)}</h3><div class="editgrid">${g.itemIds.map((id, i) => (d.items[id] ? btn("area:" + g.key + ":" + i, d.items[id].name + "　Lv." + (view.items[g.key]?.[i] || 0), Pencil) : "")).join("")}</div>`,
           )
           .join("")
       : `<div class="editgrid">${Object.entries<any>(d.characters)
           .map(([id, c]) => {
             const p = view.pot.find((v) => v.characterId === +id);
             return btn(
               "person:" + id,
               c.name +
                 "　" +
                 ["performance", "technique", "visual"]
                   .map((k) => p?.[k + "Level"] || 0)
                   .join(" / "),
               Pencil,
             );
           })
           .join("")}</div>`
 }`;
}
function cardList() {
  const f = filters,
    match = (key, value) => !f[key] || f[key] === "*" || f[key] === value;
  const term = (f.search || "").trim().toLowerCase().replace(/^#/, "");
  const owned = new Set(view.cards.map(c => c.cardId));
  const source: any[] = managing === "add"
    ? Object.keys(d.cards).map(Number).filter(id => !owned.has(id)).map(cardId => ({ cardId }))
    : view.cards;
  if (!source.length) return `<div class="empty">${managing === "add" ? "已持有全部国服卡牌" : "尚未添加卡牌"}</div>`;
  const rows = source
    .filter((c) => {
      const m = d.cards[c.cardId] || {};
      return (
        match("band", "b" + d.characters[m.character]?.band) &&
        match("character", "c" + m.character) &&
        match("attr", m.attr) &&
        match("rarity", "s" + m.rarity) &&
        (match("status", c.isTrained ? "trained" : "raw") ||
          (f.status === "max" && c.skillLevel === 5) ||
          (f.status === "excluded" && c.isExcluded)) &&
        (char(c.cardId) + " " + m.name + " " + c.cardId)
          .toLowerCase()
          .includes(term)
      );
    })
    .sort((a, b) => b.cardId - a.cardId);
  const filtered = Object.values(f).some((value) => value && value !== "*");
  const reset = filtered ? btn("clearFilters", "清除筛选", RotateCcw, "plain") : "";
  if (!rows.length) return `<div class="empty">没有符合条件的卡牌${reset}</div>`;
  const pages = Math.ceil(rows.length / 60);
  shown = Math.min(shown, pages * 60);
  return `<div class="spread line listhead"><small>${filtered ? "已筛选 " + rows.length + " 张" : ""}${pages > 1 ? "　" + shown / 60 + " / " + pages + " 页" : ""}</small>${reset}</div><div class="cards">${rows
    .slice(shown - 60, shown)
    .map((c) => {
      const m = d.cards[c.cardId] || {};
      if (managing) {
        const picked = selectedCards.has(c.cardId);
        return `<button type="button" data-act="mark:${c.cardId}" aria-pressed="${picked}" title="#${c.cardId} ${esc(m.name)}">${thumb(c)}
          <span><strong>${esc(char(c.cardId))}</strong><small>${esc(m.name)}</small><small>${m.rarity}★ · ${esc(attrs[m.attr])} · #${c.cardId}</small></span></button>`;
      }
      return `<button type="button" data-act="card:${c.cardId}" title="#${c.cardId} ${esc(m.name)}">${thumb(c)}<span><strong>${esc(char(c.cardId))}</strong><small>${m.rarity || "?"}★ · ${esc(attrs[m.attr])}</small><small>Lv.${c.level} · 技能 ${c.skillLevel}</small>${c.isExcluded ? "<small>已排除</small>" : ""}</span></button>`;
    })
    .join(
      "",
    )}</div>${rows.length > 60 ? `<footer>${btn("prev", "上一页", null, "", shown === 60 ? "disabled" : "")}${btn("next", "下一页", null, "", shown >= rows.length ? "disabled" : "")}</footer>` : ""}`;
}
function cardDialog(c: any, edit = false) {
  const m = d.cards[c.cardId];
  if (!m) throw Error("国服数据中没有这张卡牌");
  dialog(
    char(c.cardId) + "　#" + c.cardId,
    `<div class="art">${thumb(c, true)}</div><h3>${esc(m.name)}　${m.rarity}★ · ${esc(attrs[m.attr])}</h3><p>${esc(m.skill)}　技能 Lv.${c.skillLevel}</p>${edit ? `<div class="grid">${num("level", "等级", c.level, 1, m.max + m.extra)}${num("skillLevel", "技能等级", c.skillLevel, 1, 5)}${num("masterRank", "星光等级", c.masterRank, 0, 4)}${num("episodeCount", "剧情", c.episodeCount, 0, m.episodes)}${m.extra ? check("isTrained", "已特训", c.isTrained) + check("hasTrainedArt", "特训卡面", c.hasTrainedArt) : ""}${check("isExcluded", "排除主队", c.isExcluded)}</div>${btn("removeCard:" + c.cardId, "移除卡牌", Trash2, "plain remove-card")}` : `<p>等级 ${c.level}　星光等级 ${c.masterRank}　剧情 ${c.episodeCount}</p>`}`,
    edit ? "card:" + c.cardId : undefined,
  );
}
function person(id: number) {
  const pot = view.pot.find((v) => v.characterId === id);
  const fields = ["performance", "technique", "visual"];
  dialog(
    d.characters[id].name,
    ["潜能等级", "收藏奖励（千分比）", "培养奖励（千分比）"]
      .map((label, i) => {
        const bonus = view.bonus.find(
          (v) =>
            v.characterId === id &&
            v.bonusType === (i === 1 ? "COLLECTION" : "TRAINING"),
        );
        return `<h3>${label}</h3><div class="grid">${fields.map((k, n) => num(k + i, ["表现力", "技巧", "形象"][n], (i ? bonus?.[k] : pot?.[k + "Level"]) ?? 0, 0, i ? 100 : 50, i ? 0.01 : 1)).join("")}</div>`;
      })
      .join(""),
    "person:" + id,
  );
}
function game() {
  return `<article><header><h2>国服数据</h2>${btn("sync", syncing ? "更新中…" : "检查更新", RefreshCw, "primary", syncing || prefs.offline ? "disabled" : "")}</header>
 <div class="metrics">${[
   ["cards", "卡牌"],
   ["songs", "歌曲"],
   ["events", "活动"],
   ["items", "区域道具"],
 ]
   .map(([k, v]) => metric(v, fmt(Object.keys(d[k]).length)))
   .join("")}</div>
 ${row("当前版本", `<span title="数据校验值 ${esc(d.version)}">${esc(d.cn)}</span>`) + row("更新状态", esc(syncing ? "正在检查" : prefs.offline ? "离线模式" : lastSync || "已校验本地缓存")) + row("上次检查", d.checked ? time(d.checked) : "暂无记录") + row("区域差异", d.audited ? d.conflicts + " 张 · 采用国服数据" : "未取得对照数据")}
 ${d.issues.length ? `<details><summary>更新详情</summary><p>${esc(d.issues.join(" "))}</p></details>` : ""}</article>
 ${resourceBox()}`;
}
function row(label: string, value: string) {
  return `<div class="row"><span>${label}</span><div>${value}</div></div>`;
}
function settings() {
  return `<article><h2>常规</h2>${row("外观", select("theme", prefs.theme, { light: "浅色", dark: "深色", system: "跟随系统" }))}${row("启动时自动更新", check("auto", "启用", prefs.auto))}${row("离线模式", check("offline", "禁止网络访问", prefs.offline))}${row("按需加载卡图", check("art", "从 Bestdori 加载缺失图片", prefs.art))}</article>
 <article><h2>计算默认值</h2><form id="defaults" class="line">${num("limit", "搜索时限（秒）", prefs.limit, 1, 3600)}${num("rate", "PERFECT（%）", prefs.rate, 0, 100, 0.01)}<button class="primary">保存并应用</button></form></article>
 <article><h2>本地存储</h2>${row("保存目录", `<code title="${esc(location)}">${esc(location)}</code>`)}${row("历史记录上限", select("keep", prefs.keep, { 20: "20 条", 50: "50 条", 100: "100 条", 200: "200 条" }))}${row("开源许可", btn("license", "AGPL-3.0", Info))}</article>`;
}
function historyValue(r: any) {
  const best = r.result.best || r.result.bestSoFar;
  switch (r.query.mode) {
    case "power": return best ? "综合力 " + fmt(best.totalPower) : "";
    case "score": return best ? "期望分 " + fmt(best.totalAverageScore ?? best.averageScore) : "";
    case "pt": return best?.settlement ? fmt(best.settlement.eventPoint) + " Pt" : "";
    case "control": return fmt(r.query.current) + " → " + fmt(r.query.target) + " Pt";
    default: return "";
  }
}
function historyPage() {
  if (record) {
    const p = record.query;
    const available = profiles.some((item) => item.id === record.profile);
    return `<header>${btn("back", "返回", ArrowLeft)}${btn("restore", "恢复参数", RotateCcw, "primary", working || !available ? "disabled" : "")}</header><h3>历史结果 · ${modes[p.mode]}　${esc(record.title)}　${time(record.when)}</h3><p>${available ? "恢复参数后，按当前档案和游戏数据重新计算。" : "原档案已删除，仅可查看历史结果。"}</p><details><summary>当时的计算参数</summary><pre>${esc(JSON.stringify(record.request, null, 2))}</pre><p>数据 ${esc(record.version)}　排除 ${esc(p.exclude || "无")}　区域道具 ${p.area === "none" ? "无" : "已拥有"}</p></details>${resultBox(record)}`;
  }
  return historyRows.length
    ? historyRows
        .map(
          (r) =>
            `<div class="hist"><button class="plain" data-act="open:${r.when}"><span><strong>${modes[r.query.mode]}　${esc(d.events[r.query.event]?.name || "")}</strong><small>${time(r.when)}　${esc(r.title)}　${historyValue(r)}</small></span><span>${decisions[r.result.decision] || "状态未知"} ${icon(ChevronRight)}</span></button>${btn("delete:" + r.when, "", Trash2, "plain", 'aria-label="删除记录"')}</div>`,
        )
        .join("")
    : `<div class="empty">${icon(History, 30)}暂无计算记录</div>`;
}

async function sync(force = false, charts: string[] = [], localFirst = false) {
  if (syncing) return;
  syncing = true;
  if (d) {
    if (page === 2) render();
    else shell();
  }
  try {
    d = await work("sync", {
      offline: prefs.offline,
      localFirst,
      force,
      charts,
    });
    lastSync =
      d.state === "fallback"
        ? "更新失败 · 已回退"
        : d.state === "checked"
          ? "检查完成"
          : d.state === "fresh"
            ? "缓存有效"
            : "本地已校验";
    if (force) notify(lastSync);
  } finally {
    syncing = false;
    if (d) {
      if (page === 2) render();
      else shell();
    }
  }
}
async function selectProfile(id: string, v?: any) {
  const p = profiles.find((x) => x.id === id) ?? profiles[0];
  view = p ? v || (await work("view", p.raw)) : null;
  active = p;
  localStorage.setItem("active", p?.id || "");
  resetSelection();
  tab = 0;
  last = null;
  errorText = "";
}
async function persist(p: any, v: any) {
  await store(db, "profiles", (s) => s.put(p, p.id), true);
  profiles = profiles.filter((x) => x.id !== p.id);
  profiles.push(p);
  if (active?.id !== p.id) await selectProfile(p.id, v);
  else {
    active = p;
    view = v;
    last = null;
  }
}
function uniqueTitle(name: string) {
  let title = name, n = 2;
  while (profiles.some((p) => p.title === title)) title = name + " (" + n++ + ")";
  return title;
}
async function doImport(file: File) {
  if (file.size > 16777216) throw Error("档案超过 16 MiB");
  const v = await work("import", file);
  const title = file.name.replace(/\.json$/i, "") || "新档案";
  const p = {
    id: crypto.randomUUID(),
    raw: v.raw,
    title: uniqueTitle(title),
    source: v.raw.hhwx ? "HHWX" : "Bestdori",
  };
  await persist(p, v);
  notify("已导入 " + v.cards.length + " 张卡牌");
}
async function run() {
  if (working || busy || !active) return;
  if (new Set(view.cards.filter(c => !c.isExcluded).map(c => d.cards[c.cardId]?.character).filter(Boolean)).size < 5)
    throw Error("请先在个人卡库添加至少 5 名不同角色，并确认未排除主队");
  if (scope().unsupported) throw Error("未支持此活动或场次");
  const req = makeRequest(),
    query = structuredClone(q);
  last = null;
  errorText = "";
  cancelled = false;
  const stage = (msg: string) => {
    working = msg;
    if (page === 0) render();
  };
  stage("准备数据…");
  try {
    const charts = (req.songs ?? (req.song ? [req.song] : [])).map(
      (s) => s.songId + "/" + s.difficulty,
    );
    if (charts.some((k) => !d.charts.includes(k))) {
      if (prefs.offline) throw Error("离线缓存缺少该谱面，请联网加载");
      stage("获取谱面…");

      for (const key of charts) {
        if (cancelled) return;
        if (!d.charts.includes(key)) await resource("charts", key);
      }
      if (charts.some((k) => !d.charts.includes(k)))
        throw Error("谱面获取失败，请检查游戏数据");
    }
    if (cancelled) return;
    const exclude = (q.exclude || "")
      .split(/[ ,，]+/)
      .filter(Boolean)
      .map(Number);
    if (exclude.some((id) => !view.cards.some((c) => c.cardId === id)))
      throw Error("排除列表包含未持有的卡牌 ID");
    const automatic = query.mode === "control" && query.selection === "auto";
    const job = await work("prepare", {
      route: automatic
        ? { ...query, kinds: diffs.filter((k) => query["kind" + k]) }
        : null,
      request: req,
      raw: view.raw,
      noArea: (query.mode === "control" ? query.controlArea || query.area : query.area) === "none",
      exclude,
    });
    if (cancelled) return;
    stage("计算中…");
    const raw = automatic
      ? await invoke("plan_route", { request: job })
      : await invoke("compute", { job });
    const output = await work("present", raw);
    let durationMs = 0;
    for (const seg of output.result.segments || []) {
      const id = seg.songId || req.song.songId,
        diff = seg.difficulty || req.song.difficulty;
      const info = d.chartRows.find((c) => c.key === id + "/" + diff);
      seg.level ??= info?.level;
      seg.name = d.songs[id]?.name;
      durationMs += (seg.durationMs || info?.ms || 0) * seg.plays;
    }
    const levels = Object.fromEntries(
      d.groups.flatMap((g) =>
        g.itemIds.map((id, i) => [id, view.items[g.key]?.[i]]),
      ),
    );
    last = {
      ...output,
      durationMs,
      levels,
      query,
      request: req,
      profile: active.id,
      title: active.title,
      when: Date.now(),
    };
    await store(db, "history", (s) => s.put(last, last.when), true);
    historyRows.unshift(last);
    while (historyRows.length > prefs.keep) {
      const old = historyRows.at(-1);
      await store(db, "history", (s) => s.delete(old.when), true);
      historyRows.pop();
    }
    if (page === 0)
      requestAnimationFrame(() => {
        const r = $(".results");
        if (r && r.getBoundingClientRect().bottom > innerHeight)
          r.scrollIntoView({
            block: r.offsetHeight > innerHeight ? "start" : "nearest",
          });
      });
    else notify(decisions[output.result.decision]);
  } catch (e) {
    errorText = message(e);
    if (page !== 0) notify(errorText);
  } finally {
    working = "";
    if (cancelled && !last) notify("已取消");
    render();
  }
}
let picks: any[],
  pickKey = "";
function pick(k: string) {
  pickKey = k;
  const evt = k === "event",
    skill = k.startsWith("skill");
  picks = Object.entries<any>(evt ? d.events : skill ? d.skills : d.songs)
    .map(([id, item]) => [
      id,
      skill ? item : item.name,
      evt
        ? types[item.type] || "未支持"
        : skill
          ? ""
          : diffs
              .filter((_, i) => item.levels[i])
              .map((x) => x[0].toUpperCase() + item.levels[diffs.indexOf(x)])
              .join(" "),
      item.start || 0,
    ])
    .sort((a, b) => b[3] - a[3] || a[0] - b[0]);
  if (evt && !["pt", "control"].includes(q.mode))
    picks.unshift(["0", "无活动", ""]);
  dialog(
    evt ? "选择活动" : skill ? "选择技能" : "选择歌曲",
    input(
      "find",
      "",
      "search",
      'placeholder="搜索名称或 ID" autofocus autocomplete="off"',
    ) + '<div class="picks"></div>',
  );
  filterPicker("");
  $("[name=find]").focus();
}
function filterPicker(v: string) {
  v = v.trim().replace(/^#/, "").toLowerCase();
  $(".picks").scrollTop = 0;
  $(".picks").innerHTML =
    picks
      .filter(([id, name, type]) =>
        (id + " " + name + " " + type)
          .toLowerCase()
          .includes(v),
      )
      .sort(([a], [b]) => +(b === v) - +(a === v))
      .map(
        ([id, name, type]) =>
          `<button type="button" data-act="take:${id}" class="plain"><code>#${id}</code><span>${esc(name)}</span><small>${esc(type)}</small></button>`,
      )
      .join("") || "<p>没有匹配项</p>";
}
document.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing || event.target !== $('#modal [name="find"]')) return;
  event.preventDefault();
  const matches = $$(".picks button");
  if (matches.length === 1 || matches[0]?.dataset.act === "take:" + ($('[name="find"]').value.trim().replace(/^#/, "")))
    matches[0].click();
});
async function submit(key: string) {
  const [op, id, index] = key.split(":"),
    patch: Bag = {};
  const f = Object.fromEntries(
    $$("#modal input,#modal select").map((el) => [
      el.name,
      el.type === "checkbox"
        ? el.checked
        : el.type === "number"
          ? el.valueAsNumber
          : el.value,
    ]),
  );
  if (op === "blank") {
    const title = f.title.trim();
    if (!title || profiles.some(p => p.title === title)) throw Error("请填写未使用的档案名");
    const v = await work("blank", title);
    await persist({ id: crypto.randomUUID(), title, source: "手动", raw: v.raw }, v);
    notify("已新建档案");
  } else if (op === "savePaste") {
    const draft = pasteDraft;
    if (!draft || draft.target !== active?.id)
      throw Error("当前档案已切换，请重新粘贴");
    const { fresh, update } = draft;
    if (update) {
      await persist(
        {
          ...active,
          raw: fresh.raw,
          refreshed: Date.now(),
          previous: { raw: active.raw, refreshed: active.refreshed },
        },
        fresh,
      );
    } else {
      const title = f.title.trim();
      if (!title || profiles.some((x) => x.title === title))
        throw Error("请填写未使用的档案名");
      await persist(
        {
          id: crypto.randomUUID(),
          title,
          raw: fresh.raw,
          source: "HHWX · 粘贴",
          refreshed: Date.now(),
        },
        fresh,
      );
    }
    notify(update ? "已更新当前档案" : "已新建档案");
  } else if (op === "undoProfile") {
    if (!active?.previous) throw Error("无可恢复版本");
    const { previous, ...profile } = active;
    await persist(
      { ...profile, ...previous },
      await work("view", previous.raw),
    );
    notify("已恢复更新前的档案");
  } else if (op === "rename") {
    if (!f.title.trim()) throw Error("名称不能为空");
    if (profiles.some((p) => p.id !== active.id && p.title === f.title.trim()))
      throw Error("已有同名档案，请换个名称");
    await persist({ ...active, title: f.title.trim() }, view);
  } else if (op === "remove") {
    await store(db, "profiles", (s) => s.delete(active.id), true);
    profiles = profiles.filter((p) => p !== active);
    await selectProfile("");
  } else if (op === "delete") {
    await store(db, "history", (s) => s.delete(+id), true);
    historyRows = historyRows.filter((v) => v.when !== +id);
  } else if (op === "clean") {
    epoch++;
    await store(db, "images", (s) => s.clear(), true);
    await stats();
    notify("已清理图片");
  } else if (op === "export") {
    const content = await work("export", {
      raw: view.raw,
      hhwx: f.format === "hhwx",
      title: active.source === "手动" ? active.title : undefined,
    });
    if (await invoke("save_export", { content })) notify("档案已导出");
  } else {
    if (op === "selection") {
      if (!managing || !selectedCards.size) throw Error("请重新选择卡牌");
      if (managing === "grow" && !Object.values(f).some(Boolean)) throw Error("请选择养成项目");
      patch.selection = { action: managing, ids: [...selectedCards], ...f };
    } else if (op === "drop") {
      patch.selection = { action: "drop", ids: [+id] };
    } else if (op === "card") {
      const master = d.cards[id];
      if (!f.isTrained && f.level > master.max)
        throw Error("未特训等级上限为 " + master.max);
      if (!f.isTrained && f.hasTrainedArt) throw Error("请先选择已特训");
      patch.card = { ...view.cards.find((c) => c.cardId === +id), ...f };
    } else if (op === "area") {
      patch.items = structuredClone(view.items);
      const group = d.groups.find((g) => g.key === id);
      patch.items[id] ??= group.itemIds.map(() => null);
      patch.items[id][+index] = f.level || null;
    } else if (op === "person") {
      const fields = ["performance", "technique", "visual"];
      const row = (i: number) => ({
        characterId: +id,
        ...Object.fromEntries(
          fields.map((k) => [i ? k : k + "Level", f[k + i]]),
        ),
      });
      patch.pot = [...view.pot.filter((x) => x.characterId !== +id), row(0)];
      patch.bonus = [
        ...view.bonus.filter((x) => x.characterId !== +id),
        { ...row(1), bonusType: "COLLECTION" },
        { ...row(2), bonusType: "TRAINING" },
      ];
    }
    const v = await work("edit", { raw: view.raw, patch });
    await persist({ ...active, raw: v.raw }, v);
    if (op === "selection") {
      notify((managing === "add" ? "已添加 " : "已设置 ") + selectedCards.size + " 张卡牌");
      resetSelection();
    } else notify(op === "drop" ? "已移除卡牌" : "已保存");
  }
  $("dialog").close();
}
async function change(task: () => Promise<any>) {
  if (busy || working) {
    notify("请等待当前任务完成");
    return;
  }
  busy = true;
  try {
    await task();
  } finally {
    busy = false;
    render();
  }
}
async function click(key: string) {
  const [op, id, index] = key.split(":");
  if (op === "retryData" && !d) {
    if (prefs.offline) {
      prefs.offline = false;
      remember();
    }
    window.location.reload();
    return;
  }
  if (op === "lockItems" && last && !working) {
    q.controlArea = last.result.segments[+id].areaItemIds.join(",");
    remember();
    last = null;
    render(true);
    notify("已固定道具，请重新计算");
    return;
  }
  if (op === "page") {
    if (!d) return;
    if (managing) resetSelection();
    page = +id;
    if (page === 2) void stats().catch(notify);
    record = null;
    render(true);
    return;
  }
  if (op === "controlHelp") {
    dialog("精确控分说明", controlHelp());
    return;
  }
  if (op === "helpTab" || op === "helpRule") {
    const tabs = op === "helpTab";
    $$(tabs ? "#help-tabs button" : "#help-rules button").forEach((b, i) => {
      b.setAttribute("aria-pressed", String(i === +id));
      if (tabs) b.classList.toggle("selected", i === +id);
    });
    if (tabs) {
      $("#help-tips").hidden = id !== "0";
      $("#help-formulas").hidden = id !== "1";
    } else $("#help-detail").innerHTML = ruleDetail(+id);
    return;
  }
  if (op === "close") {
    $("dialog").close();
    return;
  }
  if (op === "cancel") {
    if (cancelled) return;
    cancelled = true;
    working = "正在取消…";
    render();
    void work("interrupt");
    await invoke("cancel");
    return;
  }
  if (op === "pack") {
    $("#pack").click();
    return;
  }
  if (op === "batch") {
    if (busy) throw Error("请等待当前任务完成");
    await startBatch(id);
    return;
  }
  if (op === "task") {
    await batch.control(id);
    await stats();
    return;
  }
  if (op === "sync") {
    if (working) throw Error("计算完成后再更新");
    await sync(true);
    return;
  }
  if (op === "charts") {
    dialog(
      "已缓存谱面",
      d.charts
        .map((k) => {
          const [id, diff] = k.split("/");
          return row(esc(d.songs[id]?.name), esc(diff.toUpperCase()));
        })
        .join(""),
    );
    return;
  }
  if (op === "license") {
    dialog(
      "开源许可",
      "<p>GBP-Team · GNU AGPL-3.0-only</p><p>HHWX © 2026 BluewaterAlnilamII</p><p>许可、来源及修改说明见随附 LICENSE 和 NOTICE.md。</p>",
    );
    return;
  }
  if (op === "clean") {
    dialog(
      "清理图片",
      `<p>清理 ${await store(db, "images", (s) => s.count())} 张缓存图片？保留档案和谱面。</p>`,
      "clean",
      "清理",
    );
    return;
  }
  if (op === "open") {
    record = historyRows.find((x) => x.when === +id);
    render(true);
    return;
  }
  if (op === "back") {
    record = null;
    render();
    return;
  }
  if (op === "delete") {
    dialog("删除记录", "<p>删除这条本地计算记录？</p>", key, "删除");
    return;
  }
  if (op === "preview") {
    cardDialog((record || last).cards[id]);
    return;
  }
  if (op === "clearFilters") {
    filters = {};
    shown = 60;
    render(true);
    return;
  }
  if (op === "tab") {
    if (managing) resetSelection();
    tab = +id;
    render();
    return;
  }
  if (["prev", "next"].includes(op)) {
    shown += op === "next" ? 60 : -60;
    render(true);
    return;
  }
  if (working || busy) throw Error("请等待当前任务完成");
  switch (op) {
    case "mode":
      q.mode = id;
      last = null;
      errorText = "";
      break;
    case "pick":
      pick(id);
      return;
    case "take":
      q[pickKey] = +id;
      if (pickKey === "event") {
        q.live = "free";
        if (q.mode === "control" && d.events[q.event]?.freeVersus)
          q.versusControl ??= "free";
      }
      if (pickKey.startsWith("song")) {
        const k = pickKey.replace("song", "diff"),
          levels = d.songs[id].levels;
        if (!levels[diffs.indexOf(q[k])])
          q[k] = levels[3] ? "expert" : diffs[+Object.keys(levels)[0]];
      }
      last = null;
      errorText = "";
      $("dialog").close();
      break;
    case "blank":
      dialog("新建档案", field("档案名称", input("title", "", "text", 'maxlength="48" required placeholder="输入名称"')), "blank", "新建");
      $('#modal [name="title"]').focus();
      return;
    case "manage":
      resetSelection(id === "add" || id === "grow" ? id : null);
      render(true);
      return;
    case "mark":
    case "selectPage":
    case "clearCards": {
      if (!managing) return;
      const cards = $$('.cards [data-act^="mark:"]');
      if (op === "mark") {
        if (selectedCards.has(+id)) selectedCards.delete(+id);
        else selectedCards.add(+id);
      } else if (op === "clearCards") selectedCards.clear();
      else for (const card of cards) selectedCards.add(+card.dataset.act.split(":")[1]);
      for (const card of cards)
        card.setAttribute("aria-pressed", String(selectedCards.has(+card.dataset.act.split(":")[1])));
      $("#card-actions").innerHTML = cardActions();
      return;
    }
    case "applyCards": {
      const add = managing === "add";
      dialog((add ? "添加 " : "设置 ") + selectedCards.size + " 张卡牌",
        `<p>${add ? "默认等级和技能为 1，未特训、无星光、未解锁剧情。" : "仅提高勾选项目，其他养成保持不变。"}</p>
        <div class="growth">${check("train", "特训（仅可特训卡牌，至少达到特训前满级）", false)}
        ${check("maxLevel", "升至当前特训状态的最高等级", false)}
        ${check("maxSkill", "技能等级 5", false)}
        ${check("maxRank", "星光等级 4", false)}
        ${check("stories", "解锁全部剧情", false)}</div>`,
        "selection", add ? "确认添加" : "确认设置");
      return;
    }
    case "removeCard":
      dialog("移除卡牌", `<p>从「${esc(active.title)}」移除 ${esc(char(+id))} · ${esc(d.cards[id].name)} #${id}？该卡的养成和获得时间将一并移除。</p>`,
        "drop:" + id, "移除");
      return;
    case "paste":
      dialog(
        "粘贴 HHWX 档案",
        '<input id="pasteTarget" autocomplete="off" maxlength="0" placeholder="在 HHWX 点击导出，回到这里按 Ctrl+V" aria-label="粘贴档案">',
      );
      $("#pasteTarget").focus();
      return;
    case "undoProfile":
      if (active?.previous)
        dialog(
          "恢复上次更新前的档案",
          "<p>" + esc(active.title) + " · 将放弃本次更新及之后的手动编辑。</p>",
          "undoProfile",
          "恢复",
        );
      return;
    case "import": {
      $("#import").click();
      return;
    }
    case "rename":
      dialog(
        "重命名档案",
        field(
          "档案名称",
          input("title", active.title, "text", 'maxlength="48" required'),
        ),
        "rename",
      );
      return;
    case "remove":
      dialog(
        "删除档案",
        "<p>删除本地副本 " +
          esc(active.title) +
          "？本地编辑和撤销备份将一并删除，原文件与历史结果保留。</p>",
        "remove",
        "删除",
      );
      return;
    case "export":
      dialog(
        "导出档案",
        choice("format", "档案格式", "hhwx", { hhwx: "HHWX", bd: "Bestdori" }) +
          "<p>Bestdori 格式不保留 HHWX 的分项养成与获得时间。</p>",
        "export",
        "导出",
      );
      return;
    case "card":
      cardDialog(
        view.cards.find((c) => c.cardId === +id),
        true,
      );
      return;
    case "area": {
      const g = d.groups.find((g) => g.key === id);
      const m = d.items[g.itemIds[index]];
      dialog(
        m.name,
        num(
          "level",
          "等级 · 0 表示未持有",
          view.items[id]?.[index] || 0,
          0,
          m.max,
        ),
        key,
      );
      return;
    }
    case "person":
      person(+id);
      return;
    case "restore":
    case "replan": {
      const h = record || last;
      if (!profiles.some((p) => p.id === h.profile))
        throw Error("原档案已删除");
      const actual = $("[name=actual]");
      const leftAuto = $("[name=leftAuto]");
      const leftFire = $("[name=leftFire]");
      if (leftFire && !leftFire.reportValidity()) return;
      if (
        op === "replan" &&
        (!actual.reportValidity() || (leftAuto && !leftAuto.reportValidity()))
      )
        return;
      await change(async () => {
        await selectProfile(h.profile);
        q = structuredClone(h.query);
        if (op === "replan") {
          q.current = actual.valueAsNumber;
          if (leftFire) q.fireLimit = leftFire.value;
          q.auto = leftAuto?.valueAsNumber ?? 0;
        }
        record = null;
        page = 0;
        remember();
      });
      render(true);
      if (op === "replan") await run();
      return;
    }
  }
  remember();
  render();
}
document.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLElement>("[data-act]");
  if (b) click(b.dataset.act!).catch(notify);
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  if (form.id === "calc") run().catch(notify);
  if (form.id === "modal") {
    const key = (e.submitter as HTMLElement)?.dataset.save;
    if (key)
      change(() => submit(key)).catch((e) => {
        const node = $("#modal");
        if (!node) return;
        node.querySelector("p[role=alert]")?.remove();
        const p = document.createElement("p");
        p.role = "alert";
        p.textContent = message(e);
        node.querySelector("footer")?.before(p);
        if (!p.isConnected) node.append(p);
        p.scrollIntoView({ block: "nearest" });
      });
  }
  if (form.id === "defaults") {
    if (working) {
      notify("请等待计算完成");
      return;
    }
    prefs.rate = q.rate = form.elements["rate"].valueAsNumber;
    prefs.limit = q.limit = form.elements["limit"].valueAsNumber;
    remember();
    last = null;
    render();
    notify("已应用默认值");
  }
});
document.addEventListener(
  "toggle",
  (e) => {
    if ((e.target as any).id === "advanced") advanced = (e.target as any).open;
  },
  true,
);
document.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement,
    k = el.name;
  if (k === "find") filterPicker(el.value);
  if (el.closest(".filters")) {
    filters[k] = el.value;
    shown = 60;
    $("#list").innerHTML = cardList();
    observe();
  }
  if (el.closest("#calc")) {
    q[k] =
      el.type === "checkbox"
        ? el.checked
        : el.type === "number"
          ? el.value === ""
            ? ""
            : el.valueAsNumber
          : el.value;
    if (!el.closest("form")!.querySelector(":invalid")) remember();
    if (last) {
      last = null;
      $(".results").innerHTML = "<h2>条件已变更，请重新计算</h2>";
    }
    errorText = "";
    $("#calc + [role=alert]")?.remove();
    if (k === "limit")
      $("#advanced summary span").textContent = el.value + " 秒";
    if (el.tagName === "SELECT" || k === "split") render();
  }
});
document.addEventListener("change", (e) => {
  const el = e.target as HTMLInputElement,
    k = el.name;
  if (el.id === "pack") {
    const file = el.files?.[0];
    el.value = "";
    if (file)
      change(async () => {
        if (batch.task?.status === "running") throw Error("请先暂停下载");
        notify("正在校验谱面包");
        try {
          const n = await work("pack", file);
          notify("已补全 " + n + " 张谱面");
        } finally {
          d.charts = await work("keys");
          await stats();
        }
      }).catch(notify);
    return;
  }
  if (k === "profile" && (working || busy)) {
    el.value = active?.id || "";
    notify("请等待当前任务完成");
    return;
  }
  if (k === "profile") change(() => selectProfile(el.value)).catch(notify);
  if (page === 4 && el.closest("article") && !el.closest("form")) {
    if (k === "keep" && Number(el.value) < historyRows.length &&
        !window.confirm("下次计算将只保留最近 " + el.value + " 条记录，继续吗？")) {
      el.value = String(prefs.keep);
      return;
    }
    prefs[k] = el.type === "checkbox" ? el.checked : el.value;
    remember();
    render();
  }
});
$("#import").onchange = () => {
  const el = $("#import"),
    file = el.files[0];
  el.value = "";
  if (file) change(() => doImport(file)).catch(notify);
};
async function init() {
  shell();
  render();
  db = await openDB();
  batch = new Batch(db, resource, updateProgress, () => !prefs.offline);
  await batch.restore();
  location = await invoke("location");
  profiles = await store(db, "profiles", (s) => s.getAll());
  historyRows = (await store(db, "history", (s) => s.getAll())).reverse();
  await sync(false, [], true);
  await selectProfile(localStorage.getItem("active") || "");
  render();
  if (
    batch.task?.status === "paused" &&
    !prefs.offline &&
    batch.task.error === ""
  )
    notify("有暂停的下载，可在游戏数据中继续");
  if (prefs.auto && !prefs.offline && d.state === "offline") await sync();
}
init().catch((e) => {
  errorText = /No valid offline snapshot/.test(String(e))
    ? "没有可用的国服数据，请联网下载。"
    : message(e);
  notify(e);
  render();
});

const network = new Throttle(() => !prefs.offline);
let batch: Batch,
  usage = 0,
  imageCount = 0;
const imagePending = new Map<string, Promise<string>>();
async function cachedArt(key: string, online: boolean) {
  const [id, trained, full] = key.split(":").map(Number);
  const resource = d.cards[id].resource,
    name = resource + ":" + key;
  const cached = await store(db, "images", (s) => s.get(name));
  if (cached) return cached;
  if (!online || prefs.offline) return "";
  if (!imagePending.has(name)) {
    const at = epoch;
    const task = network
      .run<string>(() =>
        invoke("art", { id, resource, trained: !!trained, full: !!full }),
      )
      .then(async (src) => {
        if (at === epoch) {
          await store(db, "images", (s) => s.put(src, name), true);
          imageCount++;
        }
        return src;
      })
      .finally(() => imagePending.delete(name));
    imagePending.set(name, task);
  }
  return imagePending.get(name);
}
async function resource(kind: string, key: string) {
  if (kind === "thumb" || kind === "full") {
    await cachedArt(key, true);
    return;
  }
  await work("ensure", { key, refresh: kind === "refresh" });
  if (!d.charts.includes(key)) d.charts.push(key);
}
async function stats() {
  const estimate = await navigator.storage.estimate();
  usage = estimate.usage || 0;
  imageCount = await store(db, "images", (s) => s.count());
  updateProgress();
}
function updateProgress() {
  const el = $("#progress");
  if (!el) return;
  el.innerHTML = progress();
  for (const button of $$('[data-act^="batch:"]'))
    button.disabled = prefs.offline || ["running", "paused"].includes(batch.task?.status || "");
  const pack = $('[data-act="pack"]');
  if (pack) pack.disabled = busy || !!working || batch.task?.status === "running";

}
function progress() {
  const t = batch?.task,
    covered = d.charts.length,
    n = d.chartRows.length;
  const label: Bag = {
    charts: "补全谱面",
    refresh: "校验更新",
    thumb: "缩略图",
    full: "卡面",
  };
  const status: Bag = {
    running: "下载中",
    paused: "已暂停",
    done: "已结束",
    cancelled: "已取消",
  };
  return `<div class="row"><span>谱面 ${covered} / ${n} · ${n && covered < n ? Math.floor(10000 * covered / n) / 100 : n ? 100 : 0}%</span><small>图片 ${imageCount} 张　磁盘约 ${fmt(Math.round(usage / 104857.6) / 10)} MB　资源请求 ${network.requests} 次</small></div>${t ? `<div class="row"><span>${label[t.kind]} · ${status[t.status]}　${t.cursor} / ${t.keys.length}　失败 ${t.failed.length}</span><div class="flex">${t.status === "running" ? btn("task:pause", "暂停") : t.status === "paused" ? btn("task:resume", "继续", null, "", prefs.offline ? "disabled" : "") : ""}${["paused", "running"].includes(t.status) ? btn("task:cancel", "取消") : t.failed.length ? btn("task:retry", "重试失败项", null, "", prefs.offline ? "disabled" : "") : ""}</div></div><progress value="${t.cursor}" max="${t.keys.length}"></progress>${t.error ? `<small role="alert">${t.error.includes("429") ? "请求过于频繁，请稍后继续" : "部分资源获取失败，请检查网络后重试"}</small>` : ""}` : ""}`;
}
function optional(k: string, label: string, value: any, max = 99) {
  return field(
    label,
    input(
      k,
      value ?? "",
      "number",
      `min="0" max="${max}" step="1" placeholder="不限"`,
    ),
  );
}
function resourceBox() {
  const locked = prefs.offline || ["running", "paused"].includes(batch.task?.status || "");
  const disabled = locked ? "disabled" : "";
  return `<article><header><h2>资源缓存</h2><div class="flex"><input hidden type="file" id="pack" accept=".gbpcharts">${btn("pack", "导入谱面包", null, "", busy || working || batch.task?.status === "running" ? "disabled" : "")}${btn("charts", "查看谱面", Music2)}</div></header><div id="progress">${progress()}</div>
 <div class="line">${optional("fromLv", "最低等级", "")}${optional("toLv", "最高等级", "")}${btn("batch:charts", "下载缺失谱面", Download, "", disabled)}${btn("batch:refresh", "检查已有谱面", RefreshCw, "", disabled)}</div>
 <p>${prefs.offline ? "离线模式下仅使用本地缓存，可导入谱面包。" : "等级留空表示全曲库，未完成的下载可在重启后继续。"}</p>
 <details><summary>${icon(Picture)}批量卡图 ${icon(ChevronDown)}</summary>
 <div class="line">${choice("artRange", "卡牌范围", "owned", { owned: "当前档案", all: "国服全部" })}${btn("batch:thumb", "补全缩略图", null, "", disabled)}${btn("batch:full", "补全卡面", null, "", disabled)}${btn("clean", "清理图片", Trash2)}</div></details></article>`;
}
async function startBatch(kind: string) {
  if (prefs.offline) throw Error("请先关闭离线模式");
  if (kind === "charts" || kind === "refresh") {
    const lo = $("[name=fromLv]"),
      hi = $("[name=toLv]");
    if (!lo.reportValidity() || !hi.reportValidity()) return;
    if (+hi.value && +lo.value > +hi.value) throw Error("等级区间无效");
    const have = new Set(d.charts);
    const keys = d.chartRows
      .filter(
        (r) =>
          inRange(r.level, lo.value, hi.value) &&
          (kind === "refresh" ? have.has(r.key) : !have.has(r.key)),
      )
      .map((r) => r.key);
    if (!keys.length) throw Error(kind === "refresh" ? "该范围暂无已缓存谱面" : "该范围没有缺失的谱面");
    await batch.start(kind, keys);
  } else {
    const all = $("[name=artRange]").value === "all";
    if (!all && !view) throw Error("请先选择档案");
    const cards = all
      ? Object.keys(d.cards).map((cardId) => ({ cardId }))
      : view.cards;
    const keys = cards.flatMap((c) =>
      !d.cards[c.cardId]
        ? []
        : (d.cards[c.cardId].extra ? [0, 1] : [0]).map((t) =>
            [c.cardId, t, +(kind === "full")].join(":"),
          ),
    );
    await batch.start(kind, keys);
  }
  await stats();
}
function controlArea() {
  const options: Bag = { owned: "自动优化 · 可换道具", none: "不使用" };
  for (const { selectedAreaItemIds: ids } of view?.loadouts || []) {
    if (!ids.length) continue;
    const names = ids.map(id => d.items[id]?.name || "#" + id);
    options[ids.join(",")] = "固定 · " + [names[0], ...names.slice(Math.max(1, names.length - 3))].join(" / ");
  }
  const value = q.controlArea || q.area || "owned";
  if (!Object.hasOwn(options, value)) options[value] = "请重选道具组合";
  return choice("controlArea", "区域道具", value, options, "wide");
}
function autoFields(vs: boolean) {
  return (
    choice("scope", "歌曲范围", q.scope || "all", {
      all: "全曲库",
      cached: "已缓存曲库",
      custom: "自选歌曲",
    }) +
    optional("low", "手打最低等级", q.low) +
    optional("high", "手打最高等级", q.high) +
    (q.scope === "custom"
      ? field(
          "自选歌曲 ID",
          input(
            "include",
            q.include || "",
            "text",
            'placeholder="以逗号分隔" required',
          ),
          "wide",
        )
      : "") +
    choice("goal", "优先目标", q.goal || "plays", {
      plays: "最少演出局数",
      time: "最短演出总时长",
      fire: "最少总火耗",
      changes: "最少换队次数",
    }) +
    choice("maxBoost", "单局用火上限", q.maxBoost ?? 3, {
      0: "0 火",
      1: "1 火",
      2: "2 火",
      3: "3 火",
    }) +
    optional("fireLimit", "剩余总火数", q.fireLimit, 99999999) +
    (vs ? "" : check("autoFire", "允许 AUTO 用火", q.autoFire))
  );
}
function autoAdvanced(vs: boolean) {
  return (
    field(
      "排除歌曲 ID",
      input("skip", q.skip || "", "text", 'placeholder="以逗号分隔"'),
    ) +
    (vs
      ? ""
      : check("split", "单独设置 AUTO 等级", q.split) +
        (q.split
          ? optional("autoLow", "AUTO 最低等级", q.autoLow) +
            optional("autoHigh", "AUTO 最高等级", q.autoHigh)
          : "")) +
    `<div class="all kinds">难度类型　${diffs.map((k) => check("kind" + k, k.toUpperCase(), !!q["kind" + k])).join("")}<small>不选为不限</small></div>`
  );
}
function coverageText(r: any) {
  const c = r.coverage;
  if (!c) return "";
  return `<p>符合 ${c.eligible} 张　已缓存 ${c.cached} 张　已搜索 ${c.visited} 张${c.skippedChords ? " · 已排除技能双押 " + c.skippedChords + " 张" : ""}${c.cached < c.eligible ? " · 缓存不完整" : ""}${r.minPlaysProven ? " · 已证明最少局数" : ""}</p>`;
}
function duration(ms: number) {
  return (
    Math.floor(ms / 60000) +
    " 分 " +
    String(Math.floor(ms / 1000) % 60).padStart(2, "0") +
    " 秒"
  );
}

declare const __APP_VERSION__: string;
// Only handle deliberate paste events in the library. Never poll the system clipboard.
let pasteDraft: { target?: string; fresh: any; update: boolean } | undefined;
$("dialog").addEventListener("close", () => {
  if (!$("dialog").open) pasteDraft = undefined;
});
document.addEventListener("paste", (event) => {
  if (page !== 1 || !d) return;
  const modal = $("dialog");
  const waiting = modal.open && !!$("#pasteTarget");
  if (
    !waiting &&
    (modal.open ||
      (event.target as Element)?.closest?.("input,textarea,[contenteditable]"))
  )
    return;
  event.preventDefault();
  if (busy || working) {
    notify("请等待当前任务完成");
    return;
  }
  const text = event.clipboardData?.getData("text/plain") || "";
  if (!text || text.length > 4194304 || !text.trimStart().startsWith("{")) {
    if (waiting) dialog("粘贴失败", "<p role=alert>请复制完整的 HHWX 国服档案（最多 4M 字符）</p>");
    else notify("请粘贴 HHWX 导出的 JSON（最多 4M 字符）");
    return;
  }
  const target = active?.id;
  void change(async () => {
    const { fresh, delta, unchanged, error } = await work("pasteProfile", {
      text,
      current: active?.raw,
    });
    if (page !== 1 || active?.id !== target || (waiting && !modal.open)) return;
    if (error) {
      dialog("粘贴失败", "<p role=alert>" + esc(error) + "</p>");
      return;
    }
    if (unchanged) {
      modal.close();
      notify("档案没有变化");
      return;
    }
    const update = !!delta && !delta.reason;
    pasteDraft = { target, fresh, update };
    const name = fresh.raw.name.trim() || "HHWX";
    const title = uniqueTitle(name);
    const label = `<p>${esc(name)} · ${fresh.cards.length} 张卡牌</p>`;
    dialog(
      update ? "更新「" + esc(active.title) + "」" : "新建 HHWX 档案",
      label +
        (update
          ? `<p>新增 ${delta.added} 张　卡牌变化 ${delta.changed} 张　道具 ${delta.items} 项　潜能 ${delta.pot} 项　加成 ${delta.bonus} 项</p><small>获得时间吻合，请核对角色。更新后可撤销一次。</small>`
          : (delta?.reason ? `<p>${esc(delta.reason)}，仅可新建。</p>` : "") +
            field(
              "档案名",
              input("title", title, "text", 'required maxlength="150"'),
            )),
      "savePaste",
      update ? "确认更新" : "新建",
    );
  }).catch(notify);
});
