# G9 report warning location

Fault: the API report embeds a source location in an analysis warning, making report text change when unrelated lines move.

Proof: `microsoft/report.api.md` footer says `// index.d.ts:5:3 - (ae-forgotten-export) ...`; the report text should not depend on line 5.

Issue: microsoft/rushstack#4419.

Expected: omit `index.d.ts:5:3 - ` and keep the warning text; the warning remains and the report is stable.

Input change: inserting one blank line before the private method moves the location to `6:3`; a correct report stays byte-identical.
