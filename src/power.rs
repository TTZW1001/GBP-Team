use bandori_medley_search::{
    AreaItemConfigurationV1, SearchAreaItemV1, SearchCardV1, calculate_team_parameters,
    validate_roster,
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::error::Error;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Roster {
    pub cards: Vec<SearchCardV1>,
    pub area_items: Vec<SearchAreaItemV1>,
    pub area_configurations: Vec<AreaItemConfigurationV1>,
}

// Fixed-point ranking makes ties independent of summation order. Retain the
// upstream floating-point breakdown for the selected team.
fn contribution(card: &SearchCardV1, items: &[&SearchAreaItemV1]) -> Result<i64, Box<dyn Error>> {
    let mut power = card
        .character_parameter
        .iter()
        .chain(&card.event_parameter)
        .sum::<f64>();
    for item in items {
        if item.target_band_ids.contains(&card.band_id)
            && item.target_attributes.contains(&card.attribute)
        {
            for (p, r) in card.character_parameter.iter().zip(item.parameter_rates) {
                power += p * r;
            }
        }
    }
    let units = (power * 1_000_000.).round();
    if !units.is_finite() || units >= (i64::MAX / 5) as f64 {
        return Err("power overflow".into());
    }
    Ok(units as i64)
}

pub fn search(
    input: &Roster,
    mut stop: impl FnMut() -> Option<bandori_medley_search::SearchStopReason>,
) -> Result<Value, Box<dyn Error>> {
    validate_roster(&input.cards, &input.area_items, &input.area_configurations)?;
    let by_id: BTreeMap<_, _> = input
        .area_items
        .iter()
        .map(|item| (item.area_item_id, item))
        .collect();
    let mut optimum = None;
    let mut best = Value::Null;
    for (index, config) in input.area_configurations.iter().enumerate() {
        let items: Vec<_> = config
            .selected_area_item_ids
            .iter()
            .map(|id| by_id[id])
            .collect();
        let mut leaders = BTreeMap::new();
        for card in &input.cards {
            if card.instance_id % 128 == 0
                && let Some(stop_reason) = stop()
            {
                let reason = match stop_reason {
                    bandori_medley_search::SearchStopReason::TimedOut => "timed_out",
                    bandori_medley_search::SearchStopReason::Cancelled => "cancelled",
                };
                return Ok(json!({"status":"incomplete","reason":reason,"bestSoFar":best}));
            }
            if card.is_excluded {
                continue;
            }
            // Ascending tuple picks highest contribution then lowest instance ID.
            let candidate = (-contribution(card, &items)?, card.instance_id);
            let slot = leaders.entry(card.character_id).or_insert(candidate);
            *slot = (*slot).min(candidate);
        }
        if leaders.len() < 5 {
            continue;
        }
        let mut choices: Vec<_> = leaders.into_values().collect();
        choices.sort_unstable();
        let total: i64 = choices[..5].iter().map(|x| -x.0).sum();
        let mut ids: [u32; 5] = std::array::from_fn(|i| choices[i].1);
        ids.sort_unstable();
        let rank = (-total, ids, index);
        if optimum.is_none_or(|prev| rank < prev) {
            let trace = calculate_team_parameters(&input.cards, &input.area_items, config, ids)
                .map_err(|_| "invalid team parameters")?;
            optimum = Some(rank);
            best = json!({"memberInstanceIds":ids,"configurationIndex":index,"totalPower":trace.deck_total_parameter,
       "rankingMicroPower":total,"cardPower":trace.card_power,"areaItemPower":trace.area_item_power,"eventPower":trace.event_power});
        }
    }
    Ok(json!({"status":"exact","best":best}))
}
