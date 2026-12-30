---
"@systemfsoftware/api-extractor": major
---

Rewrite @systemfsoftware/api-extractor as a beta on the TypeScript 7.1 checker. The package now provides the api-extractor check and update commands and its library: they read raw declarations a bundler writes to a folder of their own and write the API report at etc/<package>.api.md and the public declaration files package.json exports names. It handles several entry points, keeps declare module and declare global blocks, and fails on a missing export. It requires Node.js 26 or later. Not yet included: the doc model, tsdoc-metadata.json, the semver verdict and api-extractor.json.
