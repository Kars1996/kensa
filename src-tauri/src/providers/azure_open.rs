//! What a person types to open an Azure DevOps pull request: its web address, or its number.

use crate::providers::azure;

/// A pull request named by the user.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Named {
    /// A web address, which names the organisation, the project and the repository.
    Link { org_url: String, project: String, repo: String, number: i32 },
    /// Only a number. Azure finds the repository from it inside one organisation.
    Number(i32),
}

fn decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%'
            && let Some(hex) = text.get(index + 1..index + 3)
            && let Ok(byte) = u8::from_str_radix(hex, 16)
        {
            out.push(byte);
            index += 3;
            continue;
        }
        out.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Read `https://dev.azure.com/org/Project/_git/repo/pullrequest/42`, the same address on an
/// older `org.visualstudio.com` host, or a bare number such as `42`, `!42` or `#42`.
pub fn parse(input: &str) -> Option<Named> {
    let text = input.trim();
    if let Ok(number) = text.trim_start_matches(['!', '#']).parse::<i32>() {
        return (number > 0).then_some(Named::Number(number));
    }
    let bare = text.trim_start_matches("https://").trim_start_matches("http://");
    let host_and_path = bare.split(['?', '#']).next().unwrap_or_default();
    let (host, path) = host_and_path.split_once('/')?;
    let on_azure = host == azure::HOST || host.ends_with(".visualstudio.com");
    if !on_azure {
        return None;
    }
    let segments: Vec<&str> = path.split('/').filter(|part| !part.is_empty()).collect();
    let git = segments.iter().position(|part| *part == "_git")?;
    let repo = decode(segments.get(git + 1)?);
    if *segments.get(git + 2)? != "pullrequest" {
        return None;
    }
    let number: i32 = segments.get(git + 3)?.parse().ok().filter(|number| *number > 0)?;
    // On dev.azure.com the organisation is the first part of the path. On the older host it is
    // the host name. A project is named before `_git`, unless it has the name of the repository.
    let before: Vec<&str> = segments[..git].to_vec();
    let project_part = if host == azure::HOST { before.get(1) } else { before.last() };
    let project = project_part.map_or_else(|| repo.clone(), |part| decode(part));
    let org_url = if host == azure::HOST {
        azure::organisation_url(&format!("https://{host_and_path}")).ok()?
    } else {
        azure::organisation_url(host).ok()?
    };
    Some(Named::Link { org_url, project, repo, number })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_web_address() {
        assert_eq!(
            parse("https://dev.azure.com/contoso/Shop%20Front/_git/web%20app/pullrequest/42?_a=files"),
            Some(Named::Link {
                org_url: "https://dev.azure.com/contoso".to_owned(),
                project: "Shop Front".to_owned(),
                repo: "web app".to_owned(),
                number: 42,
            })
        );
    }

    #[test]
    fn reads_an_address_without_a_project_name() {
        let named = parse("https://dev.azure.com/contoso/_git/web/pullrequest/7").unwrap();
        assert_eq!(
            named,
            Named::Link {
                org_url: "https://dev.azure.com/contoso".to_owned(),
                project: "web".to_owned(),
                repo: "web".to_owned(),
                number: 7,
            }
        );
    }

    #[test]
    fn reads_the_older_host() {
        assert_eq!(
            parse("https://contoso.visualstudio.com/Shop/_git/web/pullrequest/9"),
            Some(Named::Link {
                org_url: "https://dev.azure.com/contoso".to_owned(),
                project: "Shop".to_owned(),
                repo: "web".to_owned(),
                number: 9,
            })
        );
    }

    #[test]
    fn reads_a_number() {
        assert_eq!(parse(" 42 "), Some(Named::Number(42)));
        assert_eq!(parse("!42"), Some(Named::Number(42)));
        assert_eq!(parse("#7"), Some(Named::Number(7)));
        assert_eq!(parse("0"), None);
    }

    #[test]
    fn refuses_other_text() {
        assert_eq!(parse("https://github.com/a/b/pull/3"), None);
        assert_eq!(parse("https://dev.azure.com/contoso/Shop/_git/web"), None);
        assert_eq!(parse("hello"), None);
    }
}
