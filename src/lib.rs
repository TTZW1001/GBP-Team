pub mod power;
pub mod route;
use bandori_medley_search::*;
use serde::Deserialize;
use serde_json::Value;
use std::{
    error::Error,
    time::{Duration, Instant},
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Job {
    pub version: u8,
    pub mode: Mode,
    pub timeout_ms: u64,
    pub input: Value,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    Power,
    Score,
    Pt,
    Control,
    Medley,
}

pub fn run(job: Job) -> Result<Value, Box<dyn Error>> {
    run_with_cancel(job, || false)
}

/// Cancellation is checked at engine safe points, independently of timeout.
pub fn run_with_cancel(
    job: Job,
    mut cancelled: impl FnMut() -> bool,
) -> Result<Value, Box<dyn Error>> {
    if job.version != 1 {
        return Err("unsupported job version".into());
    }
    let start = Instant::now();
    let limit = Duration::from_millis(job.timeout_ms);
    let mut poll = || {
        if cancelled() {
            Some(SearchStopReason::Cancelled)
        } else {
            (start.elapsed() >= limit).then_some(SearchStopReason::TimedOut)
        }
    };
    let budget = 128 << 20;
    let mut output = match job.mode {
        Mode::Power => power::search(&serde_json::from_value(job.input)?, &mut poll),
        Mode::Score | Mode::Pt => {
            let input: SingleSearchInputV1 = serde_json::from_value(job.input)?;
            if matches!(job.mode, Mode::Pt) != (input.target == SingleTargetV1::EventPoint) {
                return Err("mode/target mismatch".into());
            }
            if input.target == SingleTargetV1::EventPoint
                && matches!(input.event_rule, SingleEventRuleV1::None)
            {
                return Err("Pt rule missing".into());
            }
            input.validate()?;
            Ok(serde_json::to_value(search_single(
                &input,
                &mut SearchControl::new(budget, &mut poll),
            ))?)
        }
        Mode::Control => {
            let input = decode_score_control_input(&job.input.to_string())?;
            let mut result = serde_json::to_value(search_score_control(&input, &mut poll))?;
            if !job.input["single"]["greatBudget"].is_null()
                && matches!(result["status"].as_str(), Some("impossible" | "noEligibleTeam"))
            {
                result["status"] = "incomplete".into();
                result.as_object_mut().unwrap().remove("proof");
            }
            Ok(result)
        }
        Mode::Medley => {
            let input: MedleySearchInputV1 = serde_json::from_value(job.input)?;
            input.validate()?;
            Ok(serde_json::to_value(search_medley(
                &input,
                &mut SearchControl::new(budget, &mut poll),
            ))?)
        }
    }?;
    let decision = match output["status"].as_str() {
        Some("exact") if output["best"].is_null() => "infeasible",
        Some("exact") => "optimal",
        Some("incomplete") if !output["bestSoFar"].is_null() => "candidate",
        Some("incomplete") => "undetermined",
        Some("found") => "reachable",
        Some("impossible" | "noEligibleTeam") => "infeasible",
        Some("alreadyAtTarget") => "already_at_target",
        Some("pastTarget") => "past_target",
        _ => return Err("unexpected search status".into()),
    };
    output["decision"] = Value::from(decision);
    Ok(output)
}
