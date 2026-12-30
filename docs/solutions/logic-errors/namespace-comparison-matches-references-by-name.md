---
title: Namespace comparison matches references by name, not by stripped suffix
date: 2026-12-30
category: logic-errors
module: "published-packages"
problem_type: logic_error
component: tests
symptoms:
  - "A namespace member that references the wrong same-named type still matches Microsoft's report"
  - "A real identifier ending in _1 or $1 is collapsed with another type"
  - "A reachability read failure silently removes namespace members from the comparison"
root_cause: logic_error
resolution_type: code_fix
severity: high
tags: [namespace-members, differential-testing, reference-matching]
---

# Namespace comparison matches references by name, not by stripped suffix

## The wrong assumption

Stripping `_1`, `_2` and `$1` before comparing Microsoft's aliased namespace member declarations makes two reports with the same shape look equal even when our declaration points at the wrong same-named type. The stripped text is only a candidate index: a consistent one-to-one renaming is valid, but Foo, Foo_2 and Foo$1 cannot all become one name. A reference in one matched block constrains every matched block in the package. Member and property names are declarations, not renamed references, so they must match exactly.

Two adjacent faults hid missing members. `namespaceMatchedDifferencesOf` checked only blocks our report printed, leaving Microsoft-only blocks silently dropped. `exportsOf` caught checker failures and returned an empty list, so a failed namespace reachability query also vanished from the comparison. Both failures turned a missing member into a shorter, passing list.

## How to spot it

- Swap one reference between two same-named types in our report text; a passing comparison means only the stripped suffix was compared.
- A package lists fewer namespace declarations than Microsoft's namespaced export entry reaches.
- Checker errors appear as an empty namespace export list instead of a failing comparison.

## What would have caught it

- Walk identifiers of our raw block and Microsoft's normalized block side by side, collect name pairs over all matched blocks and imports, and report any pair that maps one name to two names in either direction.
- Choose among blocks sharing one stripped text using pairs already fixed, never the first candidate.
- Keep member and property names exact.
- Report every unmatched Microsoft block as a missing difference after plain matching removes blocks our report prints as ordinary exports.
- Let `exportsOf` propagate checker failures.

A comparison passes only when every namespace member and import reference has a consistent one-to-one name mapping across both reports, every reachable member is accounted for, and no read failure is converted into an empty member list.
