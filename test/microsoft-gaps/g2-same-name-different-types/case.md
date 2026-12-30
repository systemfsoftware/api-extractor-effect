# G2 same export name in two entries

Fault: two entries export different declarations named `Options`; a shared file declaring both merges them.

Proof: `./` exports `Options { a: 1 }`; `./b` exports `Options { b: 1 }` and `Use = Options`.

Expected: the two declarations are named `Options_2` and `Options_3` in the shared file and report; the thin `./b` file exports `Options_3` as `Options`.
