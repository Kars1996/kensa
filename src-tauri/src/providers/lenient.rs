//! Readers for host answers that carry `null` where Kensa expects a value.
//!
//! `#[serde(default)]` covers a field that is missing. It does not cover a field that is present
//! and `null`, which GitLab, GitHub and Azure DevOps send for deleted users, forks and empty lists.

use serde::{Deserialize, Deserializer};

/// Read `null` as the default of the type. Use it with `#[serde(default, deserialize_with = ...)]`.
pub fn nullable<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de> + Default,
{
    Ok(Option::<T>::deserialize(deserializer)?.unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Deserialize)]
    struct Sample {
        #[serde(default, deserialize_with = "nullable")]
        name: String,
        #[serde(default, deserialize_with = "nullable")]
        items: Vec<i32>,
        #[serde(default, deserialize_with = "nullable")]
        flag: bool,
    }

    #[test]
    fn reads_null_and_missing_as_defaults() {
        let sample: Sample = serde_json::from_str(r#"{"name":null,"items":null,"flag":null}"#).unwrap();
        assert_eq!((sample.name.as_str(), sample.items.len(), sample.flag), ("", 0, false));
        let sample: Sample = serde_json::from_str("{}").unwrap();
        assert_eq!((sample.name.as_str(), sample.items.len(), sample.flag), ("", 0, false));
    }

    #[test]
    fn keeps_a_real_value() {
        let sample: Sample = serde_json::from_str(r#"{"name":"a","items":[1,2],"flag":true}"#).unwrap();
        assert_eq!((sample.name.as_str(), sample.items.len(), sample.flag), ("a", 2, true));
    }
}
