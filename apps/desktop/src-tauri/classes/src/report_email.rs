//! The Prompter's "Report this reply" email (spec 04 section 4.6, spec 05 section 7b): the
//! `mailto:` address the apps open for "Email it to StoryStage". The recipient is fixed here, so
//! nothing from the webview chooses where a report goes. The subject and body are checked and
//! percent-encoded, so neither can add a field, a recipient or a header.

/// Where reports go. The only address the apps ever write a message to.
pub const REPORT_ADDRESS: &str = "feedback@storystage.org";

/// The longest subject, in characters before encoding.
pub const SUBJECT_LIMIT: usize = 200;

/// The longest body, in characters before encoding. `packages/prompter` cuts the reply so the
/// whole address stays within 2,000 characters once encoded (`REPORT_MAILTO_MAX`).
pub const BODY_LIMIT: usize = 2000;

/// Why a report can't be written.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refused {
    /// The subject or the body is empty, or only spaces.
    Empty,
    /// The subject or the body is over its limit.
    TooLong,
    /// A control character: any in the subject, any but a line break or a tab in the body.
    NotAllowed,
}

/// The `mailto:` address for a report, or why there can't be one.
pub fn mailto(subject: &str, body: &str) -> Result<String, Refused> {
    check(subject, SUBJECT_LIMIT, false)?;
    check(body, BODY_LIMIT, true)?;
    // RFC 6068: a line break in the body is CRLF.
    let body = body.replace("\r\n", "\n").replace('\r', "\n").replace('\n', "\r\n");
    Ok(format!(
        "mailto:{REPORT_ADDRESS}?subject={}&body={}",
        encode(subject),
        encode(&body)
    ))
}

fn check(text: &str, limit: usize, lines: bool) -> Result<(), Refused> {
    if text.trim().is_empty() {
        return Err(Refused::Empty);
    }
    if text.chars().count() > limit {
        return Err(Refused::TooLong);
    }
    let allowed = |c: char| lines && (c == '\n' || c == '\r' || c == '\t');
    if text.chars().any(|c| c.is_control() && !allowed(c)) {
        return Err(Refused::NotAllowed);
    }
    Ok(())
}

/// Percent-encodes everything but RFC 3986's unreserved characters, as UTF-8.
fn encode(text: &str) -> String {
    let mut out = String::with_capacity(text.len() * 3);
    for byte in text.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                out.push(byte as char)
            }
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_to_storystage_only() {
        let address = mailto("A Prompter reply", "It said something odd.").unwrap();
        assert_eq!(
            address,
            "mailto:feedback@storystage.org?subject=A%20Prompter%20reply&body=It%20said%20something%20odd."
        );
    }

    #[test]
    fn nothing_in_the_text_adds_a_field_or_a_recipient() {
        let address = mailto("x&to=someone@example.com", "y?cc=a@b.c#z=1&bcc=d@e.f").unwrap();
        let query = address.strip_prefix("mailto:feedback@storystage.org?").unwrap();
        let fields: Vec<&str> = query.split('&').collect();
        assert_eq!(fields.len(), 2);
        assert!(fields[0].starts_with("subject="));
        assert!(fields[1].starts_with("body="));
        assert!(!query.contains('#') && !query.contains('?') && !query.contains('@'));
        assert_eq!(query.matches('=').count(), 2);
    }

    #[test]
    fn line_breaks_in_the_body_become_crlf() {
        let address = mailto("Report", "one\ntwo\r\nthree\rfour").unwrap();
        assert!(address.ends_with("body=one%0D%0Atwo%0D%0Athree%0D%0Afour"));
    }

    #[test]
    fn letters_beyond_ascii_are_encoded_as_utf8() {
        let address = mailto("Café", "naïve “quotes” 🙂").unwrap();
        assert!(address.contains("subject=Caf%C3%A9"));
        assert!(address.contains("%F0%9F%99%82"));
    }

    #[test]
    fn an_empty_subject_or_body_is_refused() {
        assert_eq!(mailto("", "body"), Err(Refused::Empty));
        assert_eq!(mailto("subject", "  \n "), Err(Refused::Empty));
    }

    #[test]
    fn the_limits_count_characters_before_encoding() {
        let subject = "é".repeat(SUBJECT_LIMIT);
        let body = "🙂".repeat(BODY_LIMIT);
        assert!(mailto(&subject, &body).is_ok());
        assert_eq!(mailto(&format!("{subject}x"), "b"), Err(Refused::TooLong));
        assert_eq!(mailto("s", &format!("{body}x")), Err(Refused::TooLong));
    }

    #[test]
    fn control_characters_are_refused() {
        assert_eq!(mailto("a\nBcc: x@y.z", "b"), Err(Refused::NotAllowed));
        assert_eq!(mailto("a", "b\u{0}c"), Err(Refused::NotAllowed));
        assert_eq!(mailto("a\tb", "c"), Err(Refused::NotAllowed));
        // A reply may hold a tab.
        assert!(mailto("a", "b\tc").unwrap().ends_with("body=b%09c"));
    }
}
