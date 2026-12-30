# G2 same export name in two entries

Fault: two entries export different declarations named `Options`; a shared file declaring both merges them.

Proof: `./` exports `Options { a: 1 }`; `./b` exports `Options { b: 1 }` and `Use = Options`.

Expected: the second declaration is named `Options_2` in the shared file and report; the thin `./b` file exports it as `Options`.
