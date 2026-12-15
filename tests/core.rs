use gbp_team::run;
use serde_json::{Value, json};
fn sample() -> Value {
    serde_json::from_str(include_str!("../examples/power.job.json")).unwrap()
}
fn solve(job: Value) -> Value {
    run(serde_json::from_value(job).unwrap()).unwrap()
}
#[test]
fn p0_known_power() {
    let result = solve(sample());
    assert_eq!(result["best"]["totalPower"], 14736.5);
    assert_eq!(result["best"]["memberInstanceIds"], json!([0, 1, 3, 4, 6]));
}
#[test]
fn deterministic_tie_and_exclusion() {
    let mut j = sample();
    for c in j["input"]["cards"].as_array_mut().unwrap() {
        c["characterParameter"] = json!([100, 100, 100]);
    }
    j["input"]["areaConfigurations"] = json!([{"selectedAreaItemIds":[]}]);
    j["input"]["cards"][0]["isExcluded"] = json!(true);
    j["input"]["cards"][1]["characterId"] = json!(3);
    assert_eq!(
        solve(j.clone())["best"]["memberInstanceIds"],
        json!([1, 3, 4, 5, 6])
    );
    j["input"]["cards"][3]["isExcluded"] = json!(true);
    let result = solve(j);
    assert_eq!(result["status"], "exact");
    assert!(result["best"].is_null());
}
#[test]
fn timeout_is_not_infeasibility() {
    let mut job = sample();
    job["timeoutMs"] = json!(0);
    let out = solve(job);
    assert_eq!(out["status"], "incomplete");
    assert_eq!(out["reason"], "timed_out");
}
#[test]
fn rejects_bad_version_references_and_non_dense_ids() {
    for path in [
        "/version",
        "/input/areaConfigurations/0/selectedAreaItemIds/0",
        "/input/cards/0/instanceId",
    ] {
        let mut job = sample();
        *job.pointer_mut(path).unwrap() = json!(99);
        assert!(run(serde_json::from_value(job).unwrap()).is_err());
    }
}
#[test]
fn unknown_job_fields_fail() {
    let mut job = sample();
    job["surprise"] = json!(true);
    assert!(serde_json::from_value::<gbp_team::Job>(job).is_err());
}

#[test]
fn cancellation_preserves_candidate_and_never_proves_infeasibility() {
    let mut job = sample();
    job["input"]["areaConfigurations"]
        .as_array_mut()
        .unwrap()
        .push(json!({"selectedAreaItemIds":[]}));
    let mut polls = 0;
    let out = gbp_team::run_with_cancel(serde_json::from_value(job).unwrap(), || {
        polls += 1;
        polls > 1
    })
    .unwrap();
    assert_eq!(out["decision"], "candidate");
    assert_eq!(out["reason"], "cancelled");
    assert_eq!(out["bestSoFar"]["totalPower"], 14736.5);
}
#[test]
fn cancellation_before_start_across_modes() {
    for text in [
        include_str!("../examples/power.job.json"),
        include_str!("../examples/pt.job.json"),
        include_str!("../examples/score.job.json"),
        include_str!("../examples/control.job.json"),
    ] {
        let job = serde_json::from_str(text).unwrap();
        let out = gbp_team::run_with_cancel(job, || true).unwrap();
        assert_eq!(out["decision"], "undetermined", "{out}");
        assert_eq!(out["reason"], "cancelled");
    }
}
