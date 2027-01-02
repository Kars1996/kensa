use serde_json::{Value, json};

use crate::providers::azure_markup::{html_to_markdown, markdown_to_html};
use crate::providers::issues::{IssueField, IssueFieldKind, IssueFieldPatch, IssueText};

pub const DESCRIPTION: &str = "System.Description";

/// Where the form of a bug keeps what other types put in the description.
const REPRO_STEPS: &str = "Microsoft.VSTS.TCM.ReproSteps";

/// The long texts of the standard processes that are worth a place on the page.
const TEXTS: &[&str] = &[
    REPRO_STEPS,
    "Microsoft.VSTS.Common.AcceptanceCriteria",
    "Microsoft.VSTS.TCM.SystemInfo",
];

/// The plain fields of the standard processes that people fill in by hand.
const PLAIN: &[&str] = &[
    "Microsoft.VSTS.Scheduling.RemainingWork",
    "Microsoft.VSTS.Scheduling.OriginalEstimate",
    "Microsoft.VSTS.Scheduling.CompletedWork",
    "Microsoft.VSTS.Common.Activity",
    "Microsoft.VSTS.Common.Severity",
    "Microsoft.VSTS.Common.Risk",
    "Microsoft.VSTS.Common.ValueArea",
    "Microsoft.VSTS.Common.BusinessValue",
    "Microsoft.VSTS.CMMI.Blocked",
    "Microsoft.VSTS.Scheduling.StartDate",
    "Microsoft.VSTS.Scheduling.TargetDate",
    "Microsoft.VSTS.Scheduling.FinishDate",
    "Microsoft.VSTS.Scheduling.DueDate",
];

/// One field a type of work item has.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FieldDef {
    /// The name the API uses, such as `Microsoft.VSTS.TCM.ReproSteps`.
    pub reference: String,
    /// The name people see.
    pub name: String,
    /// Azure's word for what it holds: `html`, `string`, `double` and so on.
    pub kind: String,
    /// The values it takes. Empty when it takes any.
    pub options: Vec<String>,
    /// It holds a person. Kensa shows no such field of its own.
    pub identity: bool,
    pub read_only: bool,
}

/// A field that an organisation added itself.
fn is_custom(reference: &str) -> bool {
    !reference.starts_with("System.") && !reference.starts_with("Microsoft.")
}

/// The fields of one type. The list of the type says which fields it has and the list of the
/// organisation says what each of them holds.
pub fn fields_from(of_type: &Value, of_org: &Value) -> Vec<FieldDef> {
    let list = |answer: &Value| answer["value"].as_array().cloned().unwrap_or_default();
    let all = list(of_org);
    list(of_type)
        .iter()
        .filter_map(|field| {
            let reference = field["referenceName"].as_str()?;
            let known = all.iter().find(|item| item["referenceName"].as_str() == Some(reference))?;
            Some(FieldDef {
                reference: reference.to_owned(),
                name: field["name"].as_str().unwrap_or(reference).to_owned(),
                kind: known["type"].as_str()?.to_owned(),
                options: field["allowedValues"].as_array().into_iter().flatten().filter_map(plain_text).collect(),
                identity: known["isIdentity"].as_bool().unwrap_or(false),
                read_only: known["readOnly"].as_bool().unwrap_or(false),
            })
        })
        .collect()
}

/// A plain value as text. A person or any other object has none.
fn plain_text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()).filter(|text| !text.is_empty()),
        Value::Number(number) => Some(number.to_string()),
        Value::Bool(flag) => Some(flag.to_string()),
        _ => None,
    }
}

/// What a plain field holds, or `None` for a kind Kensa has no editor for.
fn kind_of(field: &FieldDef) -> Option<IssueFieldKind> {
    match field.kind.as_str() {
        "string" | "picklistString" => Some(IssueFieldKind::Text),
        "integer" | "double" | "picklistInteger" | "picklistDouble" => Some(IssueFieldKind::Number),
        "dateTime" => Some(IssueFieldKind::Date),
        "boolean" => Some(IssueFieldKind::Flag),
        _ => None,
    }
}

/// The plain fields of a work item that have no place of their own in Kensa, the standard ones
/// first.
pub fn plain_fields_of(item: &Value, fields: &[FieldDef]) -> Vec<IssueField> {
    let standard =
        PLAIN.iter().filter_map(|reference| fields.iter().find(|field| field.reference == *reference));
    let custom = fields.iter().filter(|field| is_custom(&field.reference));
    standard
        .chain(custom)
        .filter(|field| !field.identity && !field.read_only)
        .filter_map(|field| {
            Some(IssueField {
                field: field.reference.clone(),
                name: field.name.clone(),
                kind: kind_of(field)?,
                value: plain_text(&item["fields"][&field.reference]),
                options: field.options.clone(),
            })
        })
        .collect()
}

/// The JSON value of a field change. `None` clears the field, and so does a number that is none.
pub fn field_value(change: &IssueFieldPatch) -> Option<Value> {
    let value = change.value.as_deref().map(str::trim).filter(|value| !value.is_empty())?;
    match change.kind {
        IssueFieldKind::Text | IssueFieldKind::Date => Some(json!(value)),
        IssueFieldKind::Flag => Some(json!(value == "true")),
        IssueFieldKind::Number => match value.parse::<i64>() {
            Ok(whole) => Some(json!(whole)),
            Err(_) => value.parse::<f64>().ok().filter(|number| number.is_finite()).map(|number| json!(number)),
        },
    }
}

/// Whether a long text of a work item is kept as Markdown. Azure keeps the others as HTML.
fn is_markdown(item: &Value, field: &str) -> bool {
    item["multilineFieldsFormat"][field].as_str().is_some_and(|format| format.eq_ignore_ascii_case("markdown"))
}

/// A long text of a work item, as Markdown.
pub fn text_of(item: &Value, field: &str) -> String {
    let text = item["fields"][field].as_str().unwrap_or_default();
    if is_markdown(item, field) { text.trim().to_owned() } else { html_to_markdown(text) }
}

/// The long texts a work item has beside its description, the standard ones first.
pub fn texts_of(item: &Value, fields: &[FieldDef]) -> Vec<IssueText> {
    let is_text = |field: &&FieldDef| field.kind == "html";
    let standard = TEXTS
        .iter()
        .filter_map(|reference| fields.iter().filter(is_text).find(|field| field.reference == *reference));
    let custom = fields.iter().filter(is_text).filter(|field| is_custom(&field.reference));
    standard
        .chain(custom)
        .map(|field| IssueText {
            field: field.reference.clone(),
            name: field.name.clone(),
            body: text_of(item, &field.reference),
            leads: field.reference == REPRO_STEPS,
        })
        .collect()
}

/// The field that takes the description of a new work item. The form of a bug shows repro steps and
/// no description.
pub fn description_field(fields: &[FieldDef]) -> &'static str {
    if fields.iter().any(|field| field.reference == REPRO_STEPS) { REPRO_STEPS } else { DESCRIPTION }
}

/// The operations that write a long text. A text that is Markdown stays Markdown: Azure cannot turn
/// it back to HTML. Any other is written as HTML, which every organisation can read.
pub fn text_operations(item: Option<&Value>, field: &str, markdown: &str) -> Vec<Value> {
    let keep = item.is_some_and(|item| is_markdown(item, field));
    let value = if keep { markdown.to_owned() } else { markdown_to_html(markdown) };
    let mut ops = vec![json!({ "op": "add", "path": format!("/fields/{field}"), "value": value })];
    if keep {
        ops.push(json!({ "op": "add", "path": format!("/multilineFieldsFormat/{field}"), "value": "Markdown" }));
    }
    ops
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bug_fields() -> Vec<FieldDef> {
        let of_type = json!({ "value": [
            { "referenceName": "Custom.Impact", "name": "Impact" },
            { "referenceName": "System.Description", "name": "Description" },
            { "referenceName": "Microsoft.VSTS.TCM.ReproSteps", "name": "Repro Steps" },
            { "referenceName": "Custom.Team", "name": "Team" },
            { "referenceName": "Custom.Gone", "name": "Gone" }
        ] });
        let of_org = json!({ "value": [
            { "referenceName": "Custom.Impact", "type": "html" },
            { "referenceName": "Custom.Team", "type": "string" },
            { "referenceName": "System.Description", "type": "html" },
            { "referenceName": "Microsoft.VSTS.TCM.ReproSteps", "type": "html" }
        ] });
        fields_from(&of_type, &of_org)
    }

    #[test]
    fn a_bug_shows_its_repro_steps_and_custom_texts() {
        let item = json!({
            "fields": { "Microsoft.VSTS.TCM.ReproSteps": "<b>Open</b> the app", "Custom.Impact": "*high*" },
            "multilineFieldsFormat": { "Custom.Impact": "markdown" }
        });
        let texts = texts_of(&item, &bug_fields());
        let shown: Vec<_> = texts.iter().map(|text| (text.name.as_str(), text.body.as_str(), text.leads)).collect();
        assert_eq!(shown, [("Repro Steps", "**Open** the app", true), ("Impact", "*high*", false)]);
    }

    #[test]
    fn plain_fields_leave_out_people_and_what_kensa_shows_elsewhere() {
        let named = |reference: &str, kind: &str| json!({ "referenceName": reference, "name": reference, "type": kind });
        let person = json!({ "referenceName": "Custom.Tester", "type": "string", "isIdentity": true });
        let of_org = json!({ "value": [
            named("Custom.Env", "string"), person, named("System.Title", "string"),
            named("Microsoft.VSTS.Scheduling.RemainingWork", "double")
        ] });
        let mut of_type = of_org.clone();
        of_type["value"][0]["allowedValues"] = json!(["Live", "Test"]);
        let item = json!({ "fields": { "Microsoft.VSTS.Scheduling.RemainingWork": 2.5 } });
        let fields = plain_fields_of(&item, &fields_from(&of_type, &of_org));
        assert_eq!(fields.len(), 2);
        assert_eq!(fields[0].value.as_deref(), Some("2.5"));
        assert_eq!(fields[1].options, ["Live", "Test"]);
    }

    #[test]
    fn a_field_change_keeps_the_type_of_the_field() {
        let change = |kind, value: &str| {
            field_value(&IssueFieldPatch { field: "F".to_owned(), kind, value: Some(value.to_owned()) })
        };
        assert_eq!(change(IssueFieldKind::Number, "3"), Some(json!(3)));
        assert_eq!(change(IssueFieldKind::Number, "3.5"), Some(json!(3.5)));
        assert_eq!(change(IssueFieldKind::Flag, "false"), Some(json!(false)));
        assert_eq!(change(IssueFieldKind::Text, " "), None);
    }

    #[test]
    fn a_new_bug_gets_its_text_where_its_form_shows_it() {
        assert_eq!(description_field(&bug_fields()), REPRO_STEPS);
        assert_eq!(description_field(&[]), DESCRIPTION);
    }

    #[test]
    fn markdown_stays_markdown_and_html_stays_html() {
        let item = json!({ "multilineFieldsFormat": { "System.Description": "markdown" } });
        let ops = text_operations(Some(&item), DESCRIPTION, "# Hi");
        assert_eq!(ops[0]["value"], "# Hi");
        assert_eq!(ops[1]["path"], "/multilineFieldsFormat/System.Description");
        let ops = text_operations(Some(&json!({})), DESCRIPTION, "**Hi**");
        assert_eq!(ops.len(), 1);
        assert!(ops[0]["value"].as_str().unwrap().contains("<strong>"));
    }
}
