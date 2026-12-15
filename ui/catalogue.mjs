export function skillChord(notes) {
  return notes.some((n, i) => n.isSkillTrigger &&
    [notes[i-1], notes[i+1]].some(m => m && m.timeSeconds === n.timeSeconds));
}
export const difficulties = ["easy", "normal", "hard", "expert", "special"];
export function chartsOf(songs, now = Date.now()) {
  const rows = [];
  for (const [id, s] of Object.entries(songs)) {
    const open = Number(s.publishedAt?.[3]),
      end = Number(s.closedAt?.[3]);
    if (!open || open > now || (end && end <= now)) continue;
    for (const [i, x] of Object.entries(s.difficulty)) {
      if (
        !difficulties[i] ||
        !x.playLevel ||
        (x.publishedAt && (!x.publishedAt[3] || Number(x.publishedAt[3]) > now))
      )
        continue;
      rows.push({
        key: id + "/" + difficulties[i],
        songId: +id,
        difficulty: difficulties[i],
        level: x.playLevel,
        ms: Math.round(s.length * 1000) || 0,
      });
    }
  }
  return rows.sort((a, b) => a.ms - b.ms || a.songId - b.songId);
}
export function checkChart(key, body, validate) {
  const data = body?.data;
  if (
    !body?.success ||
    data?.songId + "/" + data?.difficulty !== key ||
    !Array.isArray(data.chart)
  )
    throw Error("谱面身份不符");
  validate(data.chart);
  return data.chart;
}
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
export function inRange(level, min, max) {
  return (!min || level >= +min) && (!max || level <= +max);
}
export function filterCharts(rows, cached, settings, allowAuto) {
  const ids = (list = "") =>
    new Set(
      list
        .trim()
        .split(/[,，\s]+/)
        .filter(Boolean)
        .map((id) => {
          if (!/^\d+$/.test(id)) throw Error("歌曲 ID 请用逗号分隔");
          return Number(id);
        }),
    );
  const include = ids(settings.include),
    skip = ids(settings.skip);
  if (settings.scope === "custom" && !include.size)
    throw Error("请填写自选歌曲 ID");
  const valid = (lo, hi) => {
    if (lo && hi && +lo > +hi) throw Error("最低等级不能超过最高等级");
  };
  valid(settings.low, settings.high);
  if (settings.split && allowAuto) valid(settings.autoLow, settings.autoHigh);
  const eligible = [];
  for (const r of rows) {
    if (
      skip.has(r.songId) ||
      (settings.scope === "custom" && !include.has(r.songId)) ||
      (settings.scope === "cached" && !cached.has(r.key)) ||
      (settings.kinds?.length && !settings.kinds.includes(r.difficulty))
    )
      continue;
    const manual = inRange(r.level, settings.low, settings.high);
    const auto =
      allowAuto &&
      (settings.split
        ? inRange(r.level, settings.autoLow, settings.autoHigh)
        : manual);
    if (manual || auto) eligible.push({ ...r, manual, auto });
  }
  return {
    eligible: eligible.length,
    rows: eligible.filter((r) => cached.has(r.key)),
  };
}
