//! GBP-Team P4. Combine real HHWX chart/team score bins, never whole song routes.
use bandori_medley_search::{MedleySongV1, ScoreControlTeamV1 as Team, decode_score_control_input};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    cmp::Reverse,
    collections::{BTreeMap, BinaryHeap, HashMap},
    sync::Arc,
    time::{Duration, Instant},
};

pub type Charts = HashMap<String, Arc<MedleySongV1>>;
#[derive(Deserialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
enum Goal {
    Plays,
    Time,
    Fire,
    Changes,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Request {
    control: Value,
    rows: Vec<Row>,
    eligible: usize,
    goal: Goal,
    max_boost: u8,
    fire_limit: Option<u64>,
    timeout_ms: u64,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Row {
    key: String,
    ms: u64,
    manual: bool,
    auto: bool,
}
#[derive(Clone, Copy, Default, PartialEq, Eq, Debug)]
struct Cost {
    plays: u64,
    ms: u64,
    fire: u64,
    changes: u64,
    auto: u64,
}
impl Cost {
    fn rank(self, goal: Goal) -> [u64; 4] {
        let Self {
            plays,
            ms,
            fire,
            changes,
            ..
        } = self;
        match goal {
            Goal::Plays => [plays, ms, changes, 0],
            Goal::Time => [ms, plays, changes, 0],
            Goal::Fire => [fire, plays, ms, changes],
            Goal::Changes => [changes, plays, ms, fire],
        }
    }
}
type Key = (usize, [u32; 5]);
#[derive(Clone)]
struct Action {
    row: usize,
    ms: u64,
    pt: u64,
    auto: bool,
    fire: u64,
    team: Arc<Team>,
}
impl Action {
    fn key(&self) -> Key {
        (self.team.configuration_index, self.team.member_instance_ids)
    }
}
#[derive(Clone, Default)]
struct Route {
    cost: Cost,
    legs: Vec<(usize, u64)>,
}
struct Planner {
    gap: u64,
    auto: u64,
    fire: u64,
    goal: Goal,
    actions: Vec<Action>,
    best: Option<Route>,
}
impl Planner {
    fn add(&self, r: &Route, i: usize, n: u64) -> Option<Cost> {
        let a = &self.actions[i];
        let mut c = r.cost;
        c.fire += a.fire * n;
        c.auto += n * u64::from(a.auto);
        if c.auto > self.auto || c.fire > self.fire {
            return None;
        }
        c.plays += n;
        c.ms = c.ms.checked_add(n.checked_mul(a.ms)?)?;
        if let Some(&(j, _)) = r.legs.last() {
            c.changes += u64::from(self.actions[j].key() != a.key())
        }
        Some(c)
    }
    fn improves(&self, c: Cost) -> bool {
        self.best
            .as_ref()
            .is_none_or(|r| c.rank(self.goal) < r.cost.rank(self.goal))
    }
    fn consider(&mut self, legs: &[(usize, u64)]) {
        let mut r = Route::default();
        let mut point = 0;
        for &(i, n) in legs {
            if n == 0 {
                continue;
            }
            let Some(c) = self.add(&r, i, n) else { return };
            point += self.actions[i].pt * n;
            r.cost = c;
            r.legs.push((i, n));
        }
        if point == self.gap && self.improves(r.cost) {
            self.best = Some(r)
        }
    }
    // Cheap divisibility and complement lookups give an incumbent before the general integer search.
    fn seed(&mut self, start: usize, index: &mut BTreeMap<u64, Vec<usize>>) {
        for i in start..self.actions.len() {
            let a = &self.actions[i];
            let p = a.pt;
            let n = self.gap / p;
            if self.gap.is_multiple_of(p) {
                self.consider(&[(i, n)])
            }
            for count in [1, n, n.saturating_sub(1)] {
                if count == 0 {
                    continue;
                }
                if let Some(others) = index.get(&(self.gap - count * p)) {
                    for &j in others {
                        self.consider(&[(i, count), (j, 1)])
                    }
                }
            }
            let list = index.entry(p).or_default();
            if list.len() < 8 {
                list.push(i)
            }
        }
    }
    // Long routes rarely fit a play-by-play frontier. Try a repeated high-yield
    // manual action and two exact remainder tiers, without expanding the prefix.
    fn long_seed(&mut self, index: &BTreeMap<u64, Vec<usize>>, stop: &impl Fn() -> bool) {
        let mut candidates: Vec<_> = (0..self.actions.len())
            .filter(|&i| !self.actions[i].auto)
            .collect();
        candidates.sort_by_key(|&i| {
            let a = &self.actions[i];
            (
                if matches!(self.goal, Goal::Fire) {
                    a.fire
                } else {
                    0
                },
                Reverse(a.pt),
                a.ms,
            )
        });
        candidates.dedup_by_key(|i| self.actions[*i].pt);
        for i in candidates.into_iter().take(32) {
            let a = &self.actions[i];
            let max = (self.gap / a.pt).min(self.fire.checked_div(a.fire).unwrap_or(u64::MAX));
            if max < 3 {
                continue;
            }
            for count in [max, max - 1, max - 2] {
                if stop() {
                    return;
                }
                let rem = self.gap - count * self.actions[i].pt;
                if rem == 0 {
                    self.consider(&[(i, count)]);
                    continue;
                }
                if let Some(js) = index.get(&rem) {
                    for &j in js {
                        self.consider(&[(i, count), (j, 1)])
                    }
                }
                for (&pt, js) in index.range(..=rem / 2) {
                    if let Some(ks) = index.get(&(rem - pt)) {
                        for &j in js.iter().take(2) {
                            for &k in ks.iter().take(2) {
                                self.consider(&[(i, count), (j, 1), (k, 1)]);
                            }
                        }
                    }
                }
            }
        }
    }
    // A* on exact integer Pt. Future costs depend on the last loadout and remaining budgets.
    fn search(&mut self, stop: &impl Fn() -> bool) -> bool {
        if self.actions.is_empty() {
            return true;
        }
        let max = self.actions.iter().map(|a| a.pt).max().unwrap();
        let min_ms = self.actions.iter().map(|a| a.ms).min().unwrap();
        let min_pt = self.actions.iter().map(|a| a.pt).min().unwrap();
        let mut queue = BinaryHeap::new();
        let mut nodes = vec![(0u64, Route::default())];
        let mut seen = HashMap::new();
        queue.push(Reverse(([0; 4], 0)));
        let mut count = 0;
        while let Some(Reverse((bound, id))) = queue.pop() {
            if self
                .best
                .as_ref()
                .is_some_and(|b| b.cost.rank(self.goal) <= bound)
            {
                return true;
            }
            let (at, r) = nodes[id].clone();
            for i in 0..self.actions.len() {
                count += 1usize;
                if count > 16_000_000 || count % 1024 == 0 && stop() {
                    return false;
                }
                let a = &self.actions[i];
                if a.pt > self.gap - at {
                    continue;
                }
                let Some(cost) = self.add(&r, i, 1) else {
                    continue;
                };
                let point = at + a.pt;
                let rem = self.gap - point;
                if rem != 0 && rem < min_pt {
                    continue;
                }
                let mut optimistic = cost;
                let needed = rem.div_ceil(max);
                optimistic.plays += needed;
                optimistic.ms = optimistic.ms.saturating_add(needed.saturating_mul(min_ms));
                if !self.improves(optimistic) {
                    continue;
                }
                let key = (
                    point,
                    cost.auto,
                    if self.fire >= self.gap.saturating_mul(3) {
                        0
                    } else {
                        cost.fire
                    },
                    a.key(),
                );
                let rank = cost.rank(self.goal);
                if seen.get(&key).is_some_and(|&prior| prior <= rank) {
                    continue;
                }
                if nodes.len() > 60000 || r.legs.len() >= 80 {
                    return false;
                }
                seen.insert(key, rank);
                let mut next = Route {
                    cost,
                    legs: r.legs.clone(),
                };
                if let Some(last) = next.legs.last_mut().filter(|x| x.0 == i) {
                    last.1 += 1
                } else {
                    next.legs.push((i, 1))
                }
                if rem == 0 {
                    self.best = Some(next)
                } else {
                    queue.push(Reverse((optimistic.rank(self.goal), nodes.len())));
                    nodes.push((point, next));
                }
            }
        }
        true
    }
}
fn stage(a: &Action, n: u64, end: u64, song: &MedleySongV1) -> Value {
    let t = &a.team;
    let (model, min, max) = if a.auto {
        let x = t.auto.as_ref().unwrap();
        (x.model_score, x.score_min, x.score_max)
    } else {
        (t.model_score, t.score_min, t.score_max)
    };
    json!({"songId":song.song_id,"difficulty":song.difficulty,"level":song.play_level,"durationMs":a.ms,
 "phase":"route","memberInstanceIds":t.member_instance_ids,"configurationIndex":t.configuration_index,
 "greatFloor":if a.auto { None } else { t.great_floor }, "totalPower":t.total_power,"pointBonusRate":t.point_bonus_rate,"modelScore":model,"minScore":min,"maxScore":max,
 "playMode":if a.auto{"auto"}else{"manual"},"boost":a.fire,"plays":n,"ptPerPlay":a.pt,"endPt":end,
 "supportInstanceIds":t.support_instance_ids,"supportPower":t.support_power})
}
pub fn plan(
    mut req: Request,
    charts: &Charts,
    cancel: &(impl Fn() -> bool + Sync),
) -> Result<Value, String> {
    let now = Instant::now();
    let expired = || now.elapsed() >= Duration::from_millis(req.timeout_ms);
    let stop = || expired() || cancel();
    let input = decode_score_control_input(&req.control.to_string()).map_err(|e| e.to_string())?;
    let (current, target, auto, finish, auto_fire) = input.route_parameters();
    if req.max_boost > 3
        || req.rows.len() > req.eligible
        || req.rows.is_empty()
        || req.rows.iter().any(|r| {
            r.ms == 0 || r.ms > 86_400_000 || (!r.auto && !r.manual) || !charts.contains_key(&r.key)
        })
    {
        return Err("无可用谱面或搜索条件错误".into());
    }
    if target <= current {
        return Ok(if current == target {
            json!({"status":"alreadyAtTarget","decision":"already_at_target"})
        } else {
            json!({"status":"pastTarget","decision":"past_target"})
        });
    }
    req.rows.sort_by_key(|r| r.ms);
    // A conservative filter may discard viable teams and sequence skills.
    let full = req.rows.len() == req.eligible && req.control["single"]["greatBudget"].is_null();
    let gap = target - current;
    let mut p = Planner {
        gap,
        goal: req.goal,
        fire: req.fire_limit.unwrap_or(u64::MAX),
        auto: auto as u64,
        actions: vec![],
        best: None,
    };
    let mut index = BTreeMap::new();
    let mut visited = 0;
    let mut complete = 0;
    let mut limited = false;
    let mut truncated = false;
    let mut tiers: HashMap<_, Vec<(Key, u64)>> = HashMap::new();
    let mut done = vec![false; req.rows.len()];
    let mut cert = false;
    // Two CPU workers, deterministic merge in duration order. Widen only unfinished charts.
    let mut copies = [input.clone(), input];
    'passes: for cap in [48, 512, 4096] {
        for start in (0..req.rows.len()).step_by(24) {
            if stop() {
                break 'passes;
            }
            let end = (start + 24).min(req.rows.len());
            let mut block = std::thread::scope(|scope| {
                let handles = copies
                    .iter_mut()
                    .enumerate()
                    .map(|(offset, source)| {
                        let rows = &req.rows;
                        let done = &done;
                        let stop = &stop;
                        scope.spawn(move || {
                            let mut part = vec![];
                            for i in (start + offset..end).step_by(2) {
                                if done[i] {
                                    continue;
                                }
                                if stop() {
                                    break;
                                }
                                let row = &rows[i];
                                let mut ticks = 0;
                                let cap = if cap == 48 && row.ms == rows[0].ms {
                                    384
                                } else {
                                    cap
                                };
                                // Bound work even if a tight gap causes all evaluated teams to be rejected.
                                let bins =
                                    source.chart_bins(&charts[&row.key], row.auto, cap, || {
                                        ticks += 1;
                                        stop() || ticks > cap / 4 + 8
                                    })?;
                                part.push((i, bins))
                            }
                            Ok::<_, String>(part)
                        })
                    })
                    .collect::<Vec<_>>();
                let mut results = vec![];
                for h in handles {
                    results.extend(h.join().map_err(|_| "谱面计算异常")??)
                }
                Ok::<_, String>(results)
            })?;
            block.sort_by_key(|x| x.0);
            let base = p.actions.len();
            for (i, (teams, exhausted)) in block {
                if cap == 48 {
                    visited += 1
                }
                if exhausted {
                    done[i] = true;
                    complete += 1
                }
                let row = &req.rows[i];
                for team in teams {
                    let team = Arc::new(team);
                    for mode in [false, true] {
                        let (points, max_boost) = if mode {
                            if !row.auto || auto == 0 {
                                continue;
                            }
                            let Some(a) = &team.auto else { continue };
                            (a.points, if auto_fire { req.max_boost } else { 0 })
                        } else {
                            if !row.manual {
                                continue;
                            }
                            (team.points, if finish { 0 } else { req.max_boost })
                        };
                        for (boost, mult) in [1, 5, 10, 15]
                            .into_iter()
                            .enumerate()
                            .take(max_boost as usize + 1)
                        {
                            let Some(pt) = points.checked_mul(mult) else {
                                continue;
                            };
                            if pt == 0 || pt > gap || boost as u64 > p.fire {
                                continue;
                            }
                            let a = Action {
                                row: i,
                                ms: row.ms,
                                pt,
                                fire: boost as u64,
                                auto: mode,
                                team: team.clone(),
                            };
                            let keys = tiers.entry((pt, mode, boost)).or_default();
                            if let Some(pair) = keys.iter_mut().find(|k| k.0 == a.key()) {
                                if pair.1 <= a.ms {
                                    continue;
                                }
                                pair.1 = a.ms;
                            } else if keys.len() >= 8 {
                                limited = true;
                                let slowest = keys.iter_mut().max_by_key(|k| k.1).unwrap();
                                if slowest.1 <= a.ms {
                                    continue;
                                }
                                *slowest = (a.key(), a.ms)
                            } else {
                                keys.push((a.key(), a.ms))
                            }
                            if p.actions.len() >= 32000 {
                                truncated = true;
                                limited = true;
                                continue;
                            }
                            p.actions.push(a)
                        }
                    }
                }
            }
            p.seed(base, &mut index);
            if let Some(best) = &p.best {
                let c = best.cost;
                // No route can beat one play on the fastest chart, with no change or mandatory fire.
                if c.plays == 1
                    && c.ms == req.rows[0].ms
                    && (!matches!(p.goal, Goal::Fire | Goal::Changes) || c.fire == 0)
                {
                    cert = true;
                    break 'passes;
                }
            }
            if cap == 48 && start == 0 && p.best.is_none() {
                let until = now.elapsed() + Duration::from_millis(100);
                p.search(&|| stop() || now.elapsed() >= until);
            }
        }
        if complete == req.rows.len() || p.actions.len() >= 32000 {
            break;
        }
        let budget = now.elapsed() + Duration::from_millis(350);
        if !stop() && p.actions.iter().all(|a| gap / a.pt >= 3) {
            p.long_seed(&index, &stop);
        }
        p.search(&|| stop() || now.elapsed() >= budget);
        if cap == 48 && req.rows.len() > 8 && p.best.is_some() {
            break;
        }
    }
    // Dropping alternative teams for a retained (Pt, mode, boost) can affect switches,
    // but cannot remove reachability. No switch limit is imposed.
    let all_tiers = complete == req.rows.len() && !truncated;
    let searched = !cert && !stop() && p.search(&stop);
    let exact = cert || (searched && all_tiers && (!limited || p.best.is_none()));
    let mut end = current;
    let mut segments = vec![];
    let c = if let Some(route) = &p.best {
        for &(i, n) in &route.legs {
            let a = &p.actions[i];
            end += a.pt * n;
            segments.push(stage(a, n, end, &charts[&req.rows[a.row].key]))
        }
        if end != target {
            return Err("路线校验失败".into());
        }
        route.cost
    } else {
        Cost::default()
    };
    // HHWX coalesces equivalent formations. Never infer a positive minimum of changes from these witnesses.
    // Even if we dropped alternative lineups, the attainable one-play ceiling is
    // retained after exhaustive generation. Equality in every independent bound
    // certifies an optimum without assuming that all tie lineups were visited.
    let plays_bound = if all_tiers {
        p.actions
            .iter()
            .map(|a| a.pt)
            .max()
            .map(|m| gap.div_ceil(m))
            .unwrap_or(1)
    } else {
        1
    };
    let at_bound = c.plays == plays_bound
        && c.ms == c.plays.saturating_mul(req.rows[0].ms)
        && (!matches!(p.goal, Goal::Fire | Goal::Changes) || c.fire == 0);
    let proof = full && (at_bound || exact) && c.changes == 0;
    let (decision, status) = match (p.best.is_some(), proof) {
        (true, true) => ("optimal", "found"),
        (true, false) => ("candidate", "found"),
        (false, true) => ("infeasible", "impossible"),
        (false, false) => ("undetermined", "incomplete"),
    };
    Ok(
        json!({"decision":decision,"status":status,"segments":segments,"plays":c.plays,"estimatedMs":c.ms,"fireUsed":c.fire,
 "changes":c.changes,"autoUsed":c.auto,"endPt":end,"minPlaysProven":full&&(c.plays==plays_bound||searched&&all_tiers&&c.plays>0&&matches!(p.goal,Goal::Plays)),
 "coverage":{"eligible":req.eligible,"cached":req.rows.len(),"visited":visited,"exhausted":complete,"tiers":tiers.len()},
 "reason":if proof{None}else if cancel(){Some("cancelled")}else if expired(){Some("timed_out")}else if req.rows.len() != req.eligible{Some("partial_cache")}else{Some("bounded_search")}}),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn proof_depends_on_coverage_and_completion() {
        let mut input = serde_json::from_str::<Value>(include_str!("../examples/control.job.json"))
            .unwrap()["input"]
            .clone();
        let song = serde_json::from_value(input["single"]["song"].clone()).unwrap();
        let charts = Charts::from([("a".to_owned(), Arc::new(song))]);
        for (eligible, timeout, target, expected) in [
            (1, 3000, 10252, "optimal"),
            (2, 3000, 10252, "candidate"),
            (1, 0, 10252, "undetermined"),
            (1, 3000, 10001, "infeasible"),
        ] {
            input["targetPt"] = json!(target);
            let req=serde_json::from_value(json!({"control":input,"rows":[{"key":"a","ms":100,"manual":true,"auto":false}],"eligible":eligible,"timeoutMs":timeout,"fireLimit":0,"maxBoost":0,"goal":"plays"})).unwrap();
            let r = plan(req, &charts, &|| false).unwrap();
            assert_eq!(r["decision"], expected, "{r}");
        }
    }
    #[test]
    fn cross_chart_constraints_survive_replacing_the_song() {
        let mut control = serde_json::from_str::<Value>(include_str!("../examples/control.job.json"))
            .unwrap()["input"].clone();
        control["single"]["greatBudget"] = json!(1);
        control["single"]["pointBonusRates"] = json!([0,0,0,0,0,0,0]);
        control["single"]["eventRule"] = json!({"kind":"normal","base":100,"divisor":9750,"formula":2});
        for i in 5..7 {
            control["single"]["cards"][i]["isExcluded"] = json!(true);
        }
        let a: MedleySongV1 = serde_json::from_value(control["single"]["song"].clone()).unwrap();
        let mut b = a.clone();
        b.song_id = 2;
        b.play_level = 5;
        let mut engine = decode_score_control_input(&control.to_string()).unwrap();
        let mut pts = |chart| engine.chart_bins(chart, false, 100, || false).unwrap().0[0].points;
        let (x, y) = (pts(&a), pts(&b));
        assert_ne!(x, y);
        let charts = Charts::from([("a".into(), Arc::new(a)), ("b".into(), Arc::new(b))]);
        control["finishOnly"] = json!(false);
        for (gap, fire, boost, plays, used) in [
            (x+y,0,1,2,0), (5*x+y,1,1,2,1), (5*x+y,0,1,6,0), (5*x+y,1,0,6,0), (1,0,0,0,0)
        ] {
            control["targetPt"] = json!(10000 + gap);
            let request = serde_json::from_value(json!({"control":control,"rows":[
                {"key":"a","ms":100,"manual":true,"auto":false},
                {"key":"b","ms":150,"manual":true,"auto":false}],
                "eligible":2,"timeoutMs":3000,"fireLimit":fire,"maxBoost":boost,"goal":"plays"})).unwrap();
            let r = plan(request, &charts, &||false).unwrap();
            let ok = plays > 0;
            assert_eq!(r["decision"], if ok {"candidate"} else {"undetermined"}, "{r}");
            if !ok {continue}
            assert_eq!(r["endPt"],10000+gap);
            assert_eq!(r["changes"],0);
            assert_eq!(r["plays"],plays);
            assert_eq!(r["fireUsed"],used);
            let legs = r["segments"].as_array().unwrap();
            assert_eq!(legs.len(),2);
            assert_ne!(legs[0]["songId"],legs[1]["songId"]);
            for s in legs {
                assert!(s["boost"].as_u64().unwrap() <= boost);
                assert_eq!(s["configurationIndex"],0);
                assert!(s["memberInstanceIds"].as_array().unwrap().iter().all(|v|v.as_u64().unwrap()<5));
                assert!(s["greatFloor"].as_u64().unwrap() >= s["minScore"].as_u64().unwrap());
            }
        }
    }

    #[test]
    fn joint_integer_search() {
        for (goal, fire, auto, want) in [
            (Goal::Plays, 1, 1, (2, 20, 1, 1)),
            (Goal::Time, 1, 1, (3, 15, 0, 0)),
            (Goal::Changes, 1, 1, (3, 15, 0, 0)),
            (Goal::Fire, 1, 1, (3, 15, 0, 0)),
            (Goal::Plays, 0, 1, (3, 15, 0, 0)),
            (Goal::Plays, 1, 0, (3, 15, 0, 0)),
        ] {
            let actions = [(7, 10, 1, false), (8, 10, 0, true), (5, 5, 0, false)]
                .into_iter()
                .enumerate()
                .map(|(row, (pt, ms, fire, auto))| Action {
                    row,
                    ms,
                    pt,
                    auto,
                    fire,
                    team: Arc::new(Team {
                        configuration_index: row,
                        member_instance_ids: [1, 2, 3, 4, 5],
                        total_power: 1.,
                        point_bonus_rate: 0.,
                        model_score: 0,
                        great_floor: None,
                        score_min: 0,
                        score_max: None,
                        points: pt,
                        auto: None,
                        support_instance_ids: vec![],
                        support_power: 0.,
                    }),
                })
                .collect();
            let mut p = Planner {
                gap: 15,
                auto,
                fire,
                goal,
                actions,
                best: None,
            };
            assert!(p.search(&|| false));
            let c = p.best.take().unwrap().cost;
            assert_eq!((c.plays, c.ms, c.fire, c.changes), want);
            p.gap = 500_014;
            p.fire = 2;
            p.auto = 0;
            let mut index = BTreeMap::new();
            p.seed(0, &mut index);
            p.long_seed(&index, &|| false);
            assert_eq!(p.best.unwrap().cost.plays, 100_002);
        }
    }
}
