# G8 exported var stops the run

Fault: `export declare var __name__: string;` stops API Extractor with an internal error.

Proof: `microsoft/messages.txt` ends with `ERROR: Internal Error: Unable to analyze the export "__name__" in <projectFolder>/index.d.ts`.

Issue: microsoft/rushstack#5507.

Expected: extract the declaration; report and rollup keep the exported `var`.

Input change: none; `export declare var` is valid declaration output.

Note: `microsoft/messages.txt` replaces the temporary project folder path with `<projectFolder>`.
