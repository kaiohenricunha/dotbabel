# Changelog

All notable changes to `@dotbabel/dotbabel` land here. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versioning follows
[SemVer](https://semver.org/spec/v2.0.0.html).

Historical entries below v2.0.0 reference the legacy package name
`@dotclaude/dotclaude` and the legacy `plugins/dotclaude/` path — these are
preserved verbatim because they describe state at the time of release.

## Unreleased

### Added

- Support Antigravity CLI (`agy`) sessions in `dotbabel handoff`: `pull`, `push`, `fetch`, `list`,
  `search`, and `prune` accept `--from antigravity`, and a run inside `agy` selects its own latest
  session. `latest`, `list`, and `search` skip subagent conversations.

### Changed

- Prefer Antigravity CLI for new Google runtime installations. New project fan-out defaults
  exclude Gemini CLI, which remains supported through explicit configuration. Existing explicit
  lists, Gemini artifacts, bootstrap detection, and Model Intelligence activation remain unchanged.
- Let a live `/yolo` grant approve a branch deletion, local or remote. The dialog stays for
  `main`, `master`, the default branch of `origin`, and a deletion whose target the text does not
  show plainly. The gate now also sees a deletion inside a quoted wrapper such as `bash -c`,
  which it approved before. Skill `yolo` 1.6.0.
- Let the owner pre-approve spec edits in a `/yolo` grant with a repeatable
  `--allow-path docs/specs/<id>/`. Inside an allowed directory, an edit passes; elsewhere under
  `docs/specs/`, the dialog stays. The gate resolves the path first, so a `..` or a symlink cannot
  escape. The gate now also keeps the dialog for a Bash command that names `docs/specs` and
  writes (`sed -i`, a redirect, `tee`, an inline script, `cp`, `mv`, `rm`, `git mv`, `git rm`,
  `git checkout`, `git restore`, `git apply`), which it approved before. Skill `yolo` 1.7.0.

## [4.7.0](https://github.com/kaiohenricunha/dotbabel/compare/v4.6.0...v4.7.0) (2026-12-29)


### Added

* **handoff:** support Antigravity CLI sessions ([#612](https://github.com/kaiohenricunha/dotbabel/issues/612)) ([1a0e130](https://github.com/kaiohenricunha/dotbabel/commit/1a0e1300c9e7de1c882746ff5f46c513b4f99a2e))
* **local-attest:** warn when a dependency change meets an older environment ([#602](https://github.com/kaiohenricunha/dotbabel/issues/602)) ([06f6fcb](https://github.com/kaiohenricunha/dotbabel/commit/06f6fcb740622c067d3517bd3935d2f6a43195a0))
* **skills:** add status-report skill ([#611](https://github.com/kaiohenricunha/dotbabel/issues/611)) ([10196de](https://github.com/kaiohenricunha/dotbabel/commit/10196de2bb01c0bc8d447ff7d4719a734725e90d))
* **skills:** add two Tigris object storage skills ([#610](https://github.com/kaiohenricunha/dotbabel/issues/610)) ([da3c7ef](https://github.com/kaiohenricunha/dotbabel/commit/da3c7efff0b4c42228d8e736c3b83dd39e645da5))
* **yolo:** let the owner pre-approve docs/specs edits with --allow-path ([#597](https://github.com/kaiohenricunha/dotbabel/issues/597)) ([9af1c08](https://github.com/kaiohenricunha/dotbabel/commit/9af1c083be82f33fcd715f85b22113ed13941b44))


### Fixed

* **yolo:** keep the spec dialog for a script run and a cd into docs or specs ([#601](https://github.com/kaiohenricunha/dotbabel/issues/601)) ([bb27f46](https://github.com/kaiohenricunha/dotbabel/commit/bb27f46fe5e974aeed12fae1b1b49791bd4e6e6d))
* **yolo:** name --allow-path as Claude Code only in the Codex launcher ([#599](https://github.com/kaiohenricunha/dotbabel/issues/599)) ([c1e07a0](https://github.com/kaiohenricunha/dotbabel/commit/c1e07a01fad5735e6bd2d027f788fbff9e1ac26d))


### Documentation

* **graph-engineering:** pin the OpenTelemetry agent spans link ([#613](https://github.com/kaiohenricunha/dotbabel/issues/613)) ([6eb323b](https://github.com/kaiohenricunha/dotbabel/commit/6eb323baf23b0e6c252ff52ee85d55edef1cd701))
* **rules:** add the WSL mirrored-networking loopback fact to the rule floor ([#606](https://github.com/kaiohenricunha/dotbabel/issues/606)) ([93bde95](https://github.com/kaiohenricunha/dotbabel/commit/93bde95715b499ae7832ec3baf6151b51f0e10ba))

## [4.6.0](https://github.com/kaiohenricunha/dotbabel/compare/v4.5.0...v4.6.0) (2026-12-09)


### Added

* **yolo:** let a live grant delete feature branches ([#584](https://github.com/kaiohenricunha/dotbabel/issues/584)) ([41eeb9d](https://github.com/kaiohenricunha/dotbabel/commit/41eeb9d43246ccc2797070bb98dccb7ceea5ea70))


### Fixed

* **pr-stack:** read the attestation policy at the base branch tip too ([#595](https://github.com/kaiohenricunha/dotbabel/issues/595)) ([ef96e3b](https://github.com/kaiohenricunha/dotbabel/commit/ef96e3b0b29dc7473aa4564633835f0e66a472e6))
* **yolo:** keep the grant until /yolo off or its expiry, and show when it ends ([#593](https://github.com/kaiohenricunha/dotbabel/issues/593)) ([cac86aa](https://github.com/kaiohenricunha/dotbabel/commit/cac86aa2b9ce3ba251f36c597e09eaebf0d6c09c))

## [4.5.0](https://github.com/kaiohenricunha/dotbabel/compare/v4.4.0...v4.5.0) (2026-12-08)


### Added

* **fleet:** phase-aware token TTL, priority attest lanes, and single-file test exemption ([#588](https://github.com/kaiohenricunha/dotbabel/issues/588)) ([9cf2936](https://github.com/kaiohenricunha/dotbabel/commit/9cf2936ed90e540e87cf7059c83fbb27331f23ef))
* **models:** consolidate the dotbabel models CLI (P-23) ([#573](https://github.com/kaiohenricunha/dotbabel/issues/573)) ([959e1f2](https://github.com/kaiohenricunha/dotbabel/commit/959e1f23051bd38177b5dce7d313f1733c65911a))
* **peer:** opt-in Heads Up relay watcher ([#580](https://github.com/kaiohenricunha/dotbabel/issues/580)) ([a8bce3b](https://github.com/kaiohenricunha/dotbabel/commit/a8bce3b95ad6890cff9bdc85c4a87a9c5feda8a0))
* **routing:** accept the measured Claude Code 2.1.309 MAIN contract ([#574](https://github.com/kaiohenricunha/dotbabel/issues/574)) ([74e87a2](https://github.com/kaiohenricunha/dotbabel/commit/74e87a242b90cfc54d0e96b9c5f7c7de232acce1))
* **routing:** add the stdin route transport and session catalog cache for the persistent Claude plugin ([#579](https://github.com/kaiohenricunha/dotbabel/issues/579)) ([fa5ebee](https://github.com/kaiohenricunha/dotbabel/commit/fa5ebee0e0241e6da07985897e2a0713e9f91189))


### Fixed

* **fleet:** free the merge token while a local-attest waits for a lane ([#587](https://github.com/kaiohenricunha/dotbabel/issues/587)) ([61cf1c1](https://github.com/kaiohenricunha/dotbabel/commit/61cf1c1a1ababb2e3de36805bdd90d981b0d806e))
* **models:** show each verb's accepted flags in the models help ([#581](https://github.com/kaiohenricunha/dotbabel/issues/581)) ([19dc585](https://github.com/kaiohenricunha/dotbabel/commit/19dc5850b6b61762212c713ad45a3797918c3a65))


### Documentation

* **routing:** list Claude Code 2.1.309 among the measured builds ([#578](https://github.com/kaiohenricunha/dotbabel/issues/578)) ([7d7ec4b](https://github.com/kaiohenricunha/dotbabel/commit/7d7ec4b18b5c9d1dfa62edfb455d2cf4aead8190))
* **routing:** measure the Claude turn.step effort override; list 2.1.307 ([#572](https://github.com/kaiohenricunha/dotbabel/issues/572)) ([df0b25e](https://github.com/kaiohenricunha/dotbabel/commit/df0b25ef2c3d8de6aa2328f87d9a748b559f5521))
* **routing:** specify the opt-in persistent Claude plugin ([#577](https://github.com/kaiohenricunha/dotbabel/issues/577)) ([5828748](https://github.com/kaiohenricunha/dotbabel/commit/5828748f1acbd511a6a0f9b8bd78cc1b85556b23))

## [4.4.0](https://github.com/kaiohenricunha/dotbabel/compare/v4.3.0...v4.4.0) (2026-10-23)


### Added

* **models:** add the Antigravity runtime source adapter (P-22c) ([#569](https://github.com/kaiohenricunha/dotbabel/issues/569)) ([47062f6](https://github.com/kaiohenricunha/dotbabel/commit/47062f6d5e0ab857a67630bb0456e6af3f594bd7))
* **models:** add the GitHub Copilot runtime source adapter (P-22b) ([#571](https://github.com/kaiohenricunha/dotbabel/issues/571)) ([b1034f7](https://github.com/kaiohenricunha/dotbabel/commit/b1034f783e44b979c6a3c94f2744a6a32353f2d8))
* **models:** add the OpenCode runtime source adapter (P-22d) ([#567](https://github.com/kaiohenricunha/dotbabel/issues/567)) ([f12afcd](https://github.com/kaiohenricunha/dotbabel/commit/f12afcd2a54213770fe9a497ec704897a1f068a7))
* **peer:** forward a Claude Code Heads Up note to the Advisor once ([#570](https://github.com/kaiohenricunha/dotbabel/issues/570)) ([fa20a49](https://github.com/kaiohenricunha/dotbabel/commit/fa20a49f3c1b5f1d62e2a91edf6e21c73f893d28))

## [4.3.0](https://github.com/kaiohenricunha/dotbabel/compare/v4.2.0...v4.3.0) (2026-10-23)


### Added

* **fleet:** add a Codex host adapter ([#555](https://github.com/kaiohenricunha/dotbabel/issues/555)) ([a435dd3](https://github.com/kaiohenricunha/dotbabel/commit/a435dd3cf638df13532a5638dac72e2f590d587b))
* **fleet:** let blocked sessions ask claim owners across hosts ([#560](https://github.com/kaiohenricunha/dotbabel/issues/560)) ([8950fa3](https://github.com/kaiohenricunha/dotbabel/commit/8950fa3fcb6197731d382fef558e3f836fbb5490))
* **handoff:** consume bounded shared runtime observations ([e1a97c3](https://github.com/kaiohenricunha/dotbabel/commit/e1a97c3d384448f76be6000b29d3055f36d97861))
* **models:** add Claude projections and owned baseline bootstrap ([c4cbf77](https://github.com/kaiohenricunha/dotbabel/commit/c4cbf774f791fbc149fd1e81bd5010d6fd0794bf))
* **models:** add deterministic pure materialization and provenance ([#504](https://github.com/kaiohenricunha/dotbabel/issues/504)) ([d6c99c9](https://github.com/kaiohenricunha/dotbabel/commit/d6c99c971c249996bded90fda1a3d3867a508ae9))
* **models:** add deterministic release snapshots ([176f534](https://github.com/kaiohenricunha/dotbabel/commit/176f5340f272a7ddc453ba157d60c99856ad9695))
* **models:** add official Anthropic capability source ([6e62abe](https://github.com/kaiohenricunha/dotbabel/commit/6e62abedbc4c02e9162485e85988438939765512))
* **models:** add owned projection transactions and drift checks ([b69faa4](https://github.com/kaiohenricunha/dotbabel/commit/b69faa45fbbd43075b785eab25689143c0829b69))
* **models:** add project opt-in and linked adaptive routing specification ([#496](https://github.com/kaiohenricunha/dotbabel/issues/496)) ([ac27cdd](https://github.com/kaiohenricunha/dotbabel/commit/ac27cdd52ed1cd5c1f6619a737ee27f085e541d5))
* **models:** add read-only model recommendations ([#511](https://github.com/kaiohenricunha/dotbabel/issues/511)) ([0a5ba9d](https://github.com/kaiohenricunha/dotbabel/commit/0a5ba9d5bc12c1bf386bfacfa087a6611da58df4))
* **models:** add reviewed migrations and exact artifact floors ([ad1635f](https://github.com/kaiohenricunha/dotbabel/commit/ad1635f41dfeefeb2bb9ee73d890a62db919b02f))
* **models:** add shared compute resolution and cached diagnostics ([#499](https://github.com/kaiohenricunha/dotbabel/issues/499)) ([774d769](https://github.com/kaiohenricunha/dotbabel/commit/774d7699cee5a893e5ae666489c01ca4d85e530e))
* **models:** add the Gemini runtime source adapter (P-22a) ([#566](https://github.com/kaiohenricunha/dotbabel/issues/566)) ([6cfe66c](https://github.com/kaiohenricunha/dotbabel/commit/6cfe66cc630f259b97cb9eb4f0f13c0c242f6af7))
* **models:** apply approved audit-role compute floors ([8827df1](https://github.com/kaiohenricunha/dotbabel/commit/8827df12b990a3aa7cd9e61232a8003f3dcab037))
* **models:** apply approved skill compute decisions ([cd52038](https://github.com/kaiohenricunha/dotbabel/commit/cd52038a7b37cd756472c9bd92b14c05244c005b))
* **models:** build offline Claude plugin baselines ([bca26f2](https://github.com/kaiohenricunha/dotbabel/commit/bca26f246b25e07ea0c70c2fbef3be0f63f08007))
* **models:** generate the Claude review workflow offline ([#510](https://github.com/kaiohenricunha/dotbabel/issues/510)) ([56a7f66](https://github.com/kaiohenricunha/dotbabel/commit/56a7f66c4d228396f753133b3b7670b8d82c3921))
* **models:** migrate dynamic command requirements (P-19c commands) ([#534](https://github.com/kaiohenricunha/dotbabel/issues/534)) ([05af776](https://github.com/kaiohenricunha/dotbabel/commit/05af776a3c0e7f948f41957d16d3ab32017a1b3e))
* **models:** migrate dynamic skill requirements ([#524](https://github.com/kaiohenricunha/dotbabel/issues/524)) ([b64eecb](https://github.com/kaiohenricunha/dotbabel/commit/b64eecb8a9dc3d0932850bc8ae417a24af90e369))
* **models:** migrate P-19e skill requirements ([#553](https://github.com/kaiohenricunha/dotbabel/issues/553)) ([6a4232b](https://github.com/kaiohenricunha/dotbabel/commit/6a4232bc8774da646cfb3b5c0069b799ef837a6f))
* **models:** migrate prerequisite skills and specialist agents ([bb5a5a1](https://github.com/kaiohenricunha/dotbabel/commit/bb5a5a1cb308f73d5d62112a441f16938ea7bcc6))
* **models:** preserve security floors and protected pins ([#523](https://github.com/kaiohenricunha/dotbabel/issues/523)) ([6303cc8](https://github.com/kaiohenricunha/dotbabel/commit/6303cc8831c9877bb962f273dc11a81febc239be))
* **models:** require reviewed class evidence for Frontier and Exceptional ([#557](https://github.com/kaiohenricunha/dotbabel/issues/557)) ([66b5718](https://github.com/kaiohenricunha/dotbabel/commit/66b57185bd4972e2ed2d2d4eb2bd747e18eef252))
* **models:** route ordinary prompts through a managed Codex session ([957e685](https://github.com/kaiohenricunha/dotbabel/commit/957e685ec0823ffb1e74a917d163029451eca743))
* **peer:** mirror ledger messages as native Claude messages ([#542](https://github.com/kaiohenricunha/dotbabel/issues/542)) ([6923047](https://github.com/kaiohenricunha/dotbabel/commit/6923047afbda8a992143f37da8767c36c0bab5eb))
* **peer:** mirror message text into codex queue pushes ([#552](https://github.com/kaiohenricunha/dotbabel/issues/552)) ([e6874ba](https://github.com/kaiohenricunha/dotbabel/commit/e6874bab86cc5766fcf1cb5d1d9027f9abcb3b67))
* **peer:** remind Main about unread Advisor messages in its own hooks ([#537](https://github.com/kaiohenricunha/dotbabel/issues/537)) ([763cdfa](https://github.com/kaiohenricunha/dotbabel/commit/763cdfae21efbfe4cb612fbfa319f6f82307fd92))
* **peer:** support OpenCode, Copilot, and Antigravity ([#517](https://github.com/kaiohenricunha/dotbabel/issues/517)) ([2ac8a7b](https://github.com/kaiohenricunha/dotbabel/commit/2ac8a7b2a6c8f8b33f8895c510e40774dfc23c47))
* **routing:** accept the measured Claude Code 2.1.307 MAIN contract ([#562](https://github.com/kaiohenricunha/dotbabel/issues/562)) ([7043748](https://github.com/kaiohenricunha/dotbabel/commit/7043748d09667576cc80759aa78b3037fcd874f8))
* **routing:** classify bounded local engineering tasks with explicit uncertainty ([#501](https://github.com/kaiohenricunha/dotbabel/issues/501)) ([f5f9b93](https://github.com/kaiohenricunha/dotbabel/commit/f5f9b9315ee909657cef93fc78a535b03ecfc2bc))
* **routing:** prepare project-gated main-session decisions ([#502](https://github.com/kaiohenricunha/dotbabel/issues/502)) ([6e53b38](https://github.com/kaiohenricunha/dotbabel/commit/6e53b38b74eb24dbab2f458a9387d83e69108e36))
* **routing:** preserve native Codex turns through an exactly-once boundary ([#503](https://github.com/kaiohenricunha/dotbabel/issues/503)) ([31ec1ed](https://github.com/kaiohenricunha/dotbabel/commit/31ec1ed23278be4c29a838c027dccb5bbe3d1e38))
* **routing:** route the native Claude MAIN session model on measured 2.1.302 and 2.1.304 ([#532](https://github.com/kaiohenricunha/dotbabel/issues/532)) ([3c244b3](https://github.com/kaiohenricunha/dotbabel/commit/3c244b3161eafca89c23453dfa652fae3146744b))
* **runtime:** prefer Antigravity for new Google integrations ([#515](https://github.com/kaiohenricunha/dotbabel/issues/515)) ([328f93b](https://github.com/kaiohenricunha/dotbabel/commit/328f93baca11bdfb8e5d55603414632c10c46565))
* **schema:** record owner decisions and apply metadata compatibility ([10cdb9d](https://github.com/kaiohenricunha/dotbabel/commit/10cdb9d35b5a7e5d9a54521fd33fa7f21c9b293a))
* **yolo:** add Codex Full-access launcher and standing task approval (1.5.0) ([#543](https://github.com/kaiohenricunha/dotbabel/issues/543)) ([913a77e](https://github.com/kaiohenricunha/dotbabel/commit/913a77eb5614a9abb3f422f6afefb065d21410a6))


### Fixed

* **graph:** order only freeze, labels, and seal in the v4 retry inspector ([#530](https://github.com/kaiohenricunha/dotbabel/issues/530)) ([f88b479](https://github.com/kaiohenricunha/dotbabel/commit/f88b479eab4981fd179d81f7de69bad9de57b608))
* **models:** pin agents-search and align validate-spec with its Frontier floor ([#565](https://github.com/kaiohenricunha/dotbabel/issues/565)) ([32dfcd7](https://github.com/kaiohenricunha/dotbabel/commit/32dfcd7b55737004fc71a910a8d742e596b45643))
* **models:** retain command migration compatibility ([#525](https://github.com/kaiohenricunha/dotbabel/issues/525)) ([e002c91](https://github.com/kaiohenricunha/dotbabel/commit/e002c91e47e425046c5679d64bd7e38866352051))
* **peer:** document unpair in the skill and stop a false error after it ([#549](https://github.com/kaiohenricunha/dotbabel/issues/549)) ([5b9e968](https://github.com/kaiohenricunha/dotbabel/commit/5b9e968cf56f31e492576e9106bc81fe689242cf))
* **peer:** follow a member into its current worktree ([#536](https://github.com/kaiohenricunha/dotbabel/issues/536)) ([0479807](https://github.com/kaiohenricunha/dotbabel/commit/04798077f85e900b4b957db2a92ac2029cee6a5b))
* **peer:** guard an Advisor's subagent through the process tree ([#548](https://github.com/kaiohenricunha/dotbabel/issues/548)) ([7da9743](https://github.com/kaiohenricunha/dotbabel/commit/7da9743dcc7dfd16f83de60cffec0982c5010dcc))
* **peer:** let the Advisor search with read-only shell tools and Explore ([#544](https://github.com/kaiohenricunha/dotbabel/issues/544)) ([79db995](https://github.com/kaiohenricunha/dotbabel/commit/79db9954e9b8d3a9a1966af85d16c574f5602a1a))
* **peer:** limit Advisor reads to the pair and refuse secret files ([#556](https://github.com/kaiohenricunha/dotbabel/issues/556)) ([96898aa](https://github.com/kaiohenricunha/dotbabel/commit/96898aaf3a22c8d3dcd912e49023d2dce3b6196e))
* **peer:** one relay wake-up per unread burst, and an Advisor unread reminder ([#540](https://github.com/kaiohenricunha/dotbabel/issues/540)) ([7937136](https://github.com/kaiohenricunha/dotbabel/commit/79371362780ba565c1c43aa97ff3c55a84a52e14))
* **peer:** refuse Advisor searches that would read a secret file ([#563](https://github.com/kaiohenricunha/dotbabel/issues/563)) ([09058df](https://github.com/kaiohenricunha/dotbabel/commit/09058df7b5b590cf831e593f9715cbb589570c69))
* **peer:** refuse unpair from the Advisor's own tools ([#550](https://github.com/kaiohenricunha/dotbabel/issues/550)) ([2271a89](https://github.com/kaiohenricunha/dotbabel/commit/2271a890143363f294f109563ad4e859d0c1a6a5))
* **peer:** reserve recovery capacity and archive closed history ([#526](https://github.com/kaiohenricunha/dotbabel/issues/526)) ([3bfba0f](https://github.com/kaiohenricunha/dotbabel/commit/3bfba0f8ac8ff8241ada2a978bcf9fcb91b85b58))
* **peer:** skip the hook for unpaired sessions and survive a removed folder ([#539](https://github.com/kaiohenricunha/dotbabel/issues/539)) ([5ad5df2](https://github.com/kaiohenricunha/dotbabel/commit/5ad5df29a90a3fcf94c8173835217d5d8a2420b9))
* **release:** regenerate the example consumer after a version bump ([#564](https://github.com/kaiohenricunha/dotbabel/issues/564)) ([c723992](https://github.com/kaiohenricunha/dotbabel/commit/c7239925c6d91f080512e7c7dedec1adeabc54aa))


### Documentation

* **graph:** record the dispatch Jev result under protocol v3 — REJECT ([#528](https://github.com/kaiohenricunha/dotbabel/issues/528)) ([620e791](https://github.com/kaiohenricunha/dotbabel/commit/620e791772ff3232ebf3ff9f820a4950f0d75cfa))
* **graph:** record the retry result under protocol v4 — INCONCLUSIVE ([#531](https://github.com/kaiohenricunha/dotbabel/issues/531)) ([b8bffed](https://github.com/kaiohenricunha/dotbabel/commit/b8bffed0e17b2c3cdcce482717a2e5cbab0eb627))
* **models:** activate four verified historical acceptance criteria ([5d388d2](https://github.com/kaiohenricunha/dotbabel/commit/5d388d23c02dc5debae5c5c1d851e6ab653341d0))
* **peer:** let an Advisor under a yolo grant work without asking ([#554](https://github.com/kaiohenricunha/dotbabel/issues/554)) ([90c8238](https://github.com/kaiohenricunha/dotbabel/commit/90c823849e8b82f9558b8ee4255c682b5c0a1695))
* **peer:** say that new Advisor read folders need a session restart ([#559](https://github.com/kaiohenricunha/dotbabel/issues/559)) ([c132593](https://github.com/kaiohenricunha/dotbabel/commit/c132593b0202e766cd1e440bd8f4ae5ffbdc7483))
* **peer:** tell users how to end a pairing after Main has closed ([#551](https://github.com/kaiohenricunha/dotbabel/issues/551)) ([2f90cb3](https://github.com/kaiohenricunha/dotbabel/commit/2f90cb3d12427be1660940b652e174e8de54b403))
* **spec:** close graph-engineering as done after the Unit 3e results ([#533](https://github.com/kaiohenricunha/dotbabel/issues/533)) ([8a3a6ed](https://github.com/kaiohenricunha/dotbabel/commit/8a3a6edd3e1b2c4d1b0c35915d7fd349bfc46e29))
* **spec:** resolve the graph-engineering audit INFO items ([#541](https://github.com/kaiohenricunha/dotbabel/issues/541)) ([2627a7d](https://github.com/kaiohenricunha/dotbabel/commit/2627a7d4c7d11b3f3e477f26fcae991eb8a3db43))

## [4.2.0](https://github.com/kaiohenricunha/dotbabel/compare/v4.1.0...v4.2.0) (2026-10-17)


### Added

* **peer:** add persistent Claude and Codex collaboration ([#493](https://github.com/kaiohenricunha/dotbabel/issues/493)) ([ecf8293](https://github.com/kaiohenricunha/dotbabel/commit/ecf82931cb50e741a6b796a027c5388abffb9814))


### Fixed

* **tests:** pin TAP reporter for Node 24 adoption checks ([#494](https://github.com/kaiohenricunha/dotbabel/issues/494)) ([4f95a97](https://github.com/kaiohenricunha/dotbabel/commit/4f95a976d0208f03efb9e04205ecb7fa930125b4))

## [4.1.0](https://github.com/kaiohenricunha/dotbabel/compare/v4.0.1...v4.1.0) (2026-10-17)


### Added

* **graph:** add coordination, bounded decisions, and offline exports ([#492](https://github.com/kaiohenricunha/dotbabel/issues/492)) ([7ef7831](https://github.com/kaiohenricunha/dotbabel/commit/7ef78317f0a45aefa3e2f33e2715cfb19ecb70e7))
* **skills:** add language-review, a read-only multilingual editorial review skill ([#489](https://github.com/kaiohenricunha/dotbabel/issues/489)) ([c55d4f9](https://github.com/kaiohenricunha/dotbabel/commit/c55d4f91a95681d858ca651c8483c3dd4ebef7b9))
* **yolo:** require duration and make scope optional ([#491](https://github.com/kaiohenricunha/dotbabel/issues/491)) ([0e766b5](https://github.com/kaiohenricunha/dotbabel/commit/0e766b5445f3d14708018b24932045cd452dcf15))

## [4.0.1](https://github.com/kaiohenricunha/dotbabel/compare/v4.0.0...v4.0.1) (2026-10-15)


### Fixed

* **security-audit:** pin the node --test reporter in the upstream suite check ([#487](https://github.com/kaiohenricunha/dotbabel/issues/487)) ([bb74ad6](https://github.com/kaiohenricunha/dotbabel/commit/bb74ad6e2136b16bbe89e2c33f896fb5ad30b026))

## [4.0.0](https://github.com/kaiohenricunha/dotbabel/compare/v3.4.0...v4.0.0) (2026-10-14)


### ⚠ BREAKING CHANGES

* **criteria:** derive merge-gate scope from the diff, not the body ([#376](https://github.com/kaiohenricunha/dotbabel/issues/376))

### Added

* **attestation:** merge verification — spot checks, main-CI contradiction alarm, billing-aware CI status ([#465](https://github.com/kaiohenricunha/dotbabel/issues/465)) ([94b2797](https://github.com/kaiohenricunha/dotbabel/commit/94b27973bfb10ac88c3ae61671f6b50f71ccbe24))
* **ci:** adopt the criteria gate, critical_paths and the pre-push hook ([#394](https://github.com/kaiohenricunha/dotbabel/issues/394)) ([2fde317](https://github.com/kaiohenricunha/dotbabel/commit/2fde317c748f06bfdb9840c4766394b1ef973fa6))
* **conductor:** narrow the preflight and derive the entry phase (P-G2) ([#401](https://github.com/kaiohenricunha/dotbabel/issues/401)) ([ab91b1d](https://github.com/kaiohenricunha/dotbabel/commit/ab91b1d96ba1b7fbfee70995500860a015d1e58a))
* **conductor:** skip a finished review on re-entry and let a consumer adopt attestation (P-G5, P-G6) ([#403](https://github.com/kaiohenricunha/dotbabel/issues/403)) ([79c61d8](https://github.com/kaiohenricunha/dotbabel/commit/79c61d89535a5c04b6311763061e481be689033e))
* **consumer:** ship CI templates, a pre-push hook, and related tests (P-D1..P-D3) ([#382](https://github.com/kaiohenricunha/dotbabel/issues/382)) ([89d42bf](https://github.com/kaiohenricunha/dotbabel/commit/89d42bfe9cd98f50c8abe928a217987e40ae6aa7))
* **criteria:** verify criteria in review-pr and guard the evidence marker (P-B4) ([#379](https://github.com/kaiohenricunha/dotbabel/issues/379)) ([b84ba63](https://github.com/kaiohenricunha/dotbabel/commit/b84ba639d4e12448d2eba69e21858c59deb3e3cc))
* **deploy:** add smoke checks to the deploy helper (P-E1) ([#383](https://github.com/kaiohenricunha/dotbabel/issues/383)) ([04cbd14](https://github.com/kaiohenricunha/dotbabel/commit/04cbd14991b23372587e62d4ff24883b2402ff22))
* **doctor:** report which shipped hooks are registered ([#450](https://github.com/kaiohenricunha/dotbabel/issues/450)) ([a22b813](https://github.com/kaiohenricunha/dotbabel/commit/a22b813510fe4f536883832f44626799b9fdaa9c))
* **fleet:** 2 lanes of about 7 CPUs by default, and session-aware lending ([#443](https://github.com/kaiohenricunha/dotbabel/issues/443)) ([04f496b](https://github.com/kaiohenricunha/dotbabel/commit/04f496b957b0a0278e21a42b3e5893f0e60c52c4))
* **fleet:** CPU lanes for heavy test runs through CLAUDE_CODE_SHELL_PREFIX ([#426](https://github.com/kaiohenricunha/dotbabel/issues/426)) ([39b7127](https://github.com/kaiohenricunha/dotbabel/commit/39b71272b8b1458fc8a411ced57d1fc1efce09d8))
* **fleet:** cross-session file claims with a deny-on-conflict edit guard ([#424](https://github.com/kaiohenricunha/dotbabel/issues/424)) ([3cc3408](https://github.com/kaiohenricunha/dotbabel/commit/3cc34080452f258b3f00edf293bd72ffd31a89a5))
* **fleet:** fair CPU share, an equal CPU weight for each session's scope ([#445](https://github.com/kaiohenricunha/dotbabel/issues/445)) ([bea14a1](https://github.com/kaiohenricunha/dotbabel/commit/bea14a1ba1e7f3012ea0eefccdd09f91abf3fd98))
* **fleet:** lane lending and a lane width setting, both off by default ([#441](https://github.com/kaiohenricunha/dotbabel/issues/441)) ([d7cb53d](https://github.com/kaiohenricunha/dotbabel/commit/d7cb53dea61c0a3e9ad5326e7910e5be8cb90e30))
* **fleet:** merge event feed so peers learn when the base moved under their claims ([#427](https://github.com/kaiohenricunha/dotbabel/issues/427)) ([c37e803](https://github.com/kaiohenricunha/dotbabel/commit/c37e803fc02a7d5f92857938931fc2beb2049946))
* **fleet:** merge token so one session at a time rebases, attests, and merges a repo ([#429](https://github.com/kaiohenricunha/dotbabel/issues/429)) ([2bc2de8](https://github.com/kaiohenricunha/dotbabel/commit/2bc2de8a8217da9135752991d0b65f723e721d90))
* **fleet:** repositories name their own heavy commands in fleet.heavy ([#444](https://github.com/kaiohenricunha/dotbabel/issues/444)) ([36c8d92](https://github.com/kaiohenricunha/dotbabel/commit/36c8d92fd03f0ad1ad5f5d9996d33d1c921eb5a2))
* **gates:** make CI the merge evidence and add /deliver; review and attest run on demand ([#469](https://github.com/kaiohenricunha/dotbabel/issues/469)) ([5ff38d2](https://github.com/kaiohenricunha/dotbabel/commit/5ff38d24480040916c6075ec65de09f332684ae8))
* **gates:** reuse SHA-pinned attestation evidence at merge time (P-G1) ([#400](https://github.com/kaiohenricunha/dotbabel/issues/400)) ([9fab044](https://github.com/kaiohenricunha/dotbabel/commit/9fab0442d962b5e404d92e3ec1df6cab498e9c08))
* harness follow-ups — doctor run receipts, task state in /git pr and pr-conductor, merge-verification done ([#478](https://github.com/kaiohenricunha/dotbabel/issues/478)) ([4115a0b](https://github.com/kaiohenricunha/dotbabel/commit/4115a0b3d4f6d07f134b1e6e2fd5122c3143721e))
* **hooks:** ask before destructive git calls instead of hard-blocking ([#420](https://github.com/kaiohenricunha/dotbabel/issues/420)) ([d58baca](https://github.com/kaiohenricunha/dotbabel/commit/d58baca7987c1e515d83995917ad69a3dcd112d7))
* **local-attest:** scope every attestation to the PR's changes; the full suite runs on demand ([#447](https://github.com/kaiohenricunha/dotbabel/issues/447)) ([6c24355](https://github.com/kaiohenricunha/dotbabel/commit/6c24355fbaa1b5ea9ffc02f7e60908f543e4fc9c))
* **models:** add the Claude and Codex source adapters (P-6, P-7) ([#414](https://github.com/kaiohenricunha/dotbabel/issues/414)) ([1936712](https://github.com/kaiohenricunha/dotbabel/commit/1936712a76dc6f53cf1524f5f2b10eeabbf66729))
* **models:** add the dotbabel.compute schema and requirement parser (P-2) ([#389](https://github.com/kaiohenricunha/dotbabel/issues/389)) ([79d8884](https://github.com/kaiohenricunha/dotbabel/commit/79d8884e0b6fa50bf0b73860ff1b3537df693a26))
* **models:** add the Model Intelligence domain vocabulary (P-1) ([#387](https://github.com/kaiohenricunha/dotbabel/issues/387)) ([4ab850e](https://github.com/kaiohenricunha/dotbabel/commit/4ab850ed2ad9edd6c54a9ad7787f52b7d3065c64))
* **models:** add the Model Intelligence policy layers (P-4) ([#396](https://github.com/kaiohenricunha/dotbabel/issues/396)) ([d73aac1](https://github.com/kaiohenricunha/dotbabel/commit/d73aac18d91382b8f3d783738e3f3712a7badbc6))
* **models:** add the Models.dev knowledge-source adapter and close RQ-1 for its license (P-8a) ([#436](https://github.com/kaiohenricunha/dotbabel/issues/436)) ([d99883c](https://github.com/kaiohenricunha/dotbabel/commit/d99883c8fb8eb74f325d64c291c4b930de7fc846))
* **models:** add the source adapter contract and its fixtures (P-5) ([#407](https://github.com/kaiohenricunha/dotbabel/issues/407)) ([7b0c379](https://github.com/kaiohenricunha/dotbabel/commit/7b0c3790e1dfabb5d46275b02feb3b2356632b42))
* **models:** align the adapters with the §5 contract decisions (P-8c) ([#473](https://github.com/kaiohenricunha/dotbabel/issues/473)) ([f554af5](https://github.com/kaiohenricunha/dotbabel/commit/f554af5ad0e1c36fb789fe2e5fc91b972f8fe00d))
* **models:** capability cache, refresh lock, catalog normalization, and the refresh and status verbs (P-9) ([#479](https://github.com/kaiohenricunha/dotbabel/issues/479)) ([108bd8e](https://github.com/kaiohenricunha/dotbabel/commit/108bd8ed9375af9c861497f000fafe98a621e162))
* **models:** evidence-trust preferences are monotonic after the user layer (P-4b) ([#481](https://github.com/kaiohenricunha/dotbabel/issues/481)) ([5ef27cd](https://github.com/kaiohenricunha/dotbabel/commit/5ef27cd2381fc95f246eb3599a8d9efc9f94f495))
* **models:** harden the source-adapter contract before P-9 persists evidence (PR-05b) ([#425](https://github.com/kaiohenricunha/dotbabel/issues/425)) ([78f3796](https://github.com/kaiohenricunha/dotbabel/commit/78f3796d040e78828348ce7c0c92bfa67727712c))
* **models:** read legacy model/effort and report migration (P-3) ([#393](https://github.com/kaiohenricunha/dotbabel/issues/393)) ([10ab937](https://github.com/kaiohenricunha/dotbabel/commit/10ab93789ff8a0fdece3b70f03e347ba201cff37))
* **pr-conductor:** let agents start the pipeline behind an ask prompt ([#418](https://github.com/kaiohenricunha/dotbabel/issues/418)) ([b5ace20](https://github.com/kaiohenricunha/dotbabel/commit/b5ace205d3d621bf16841d01096e6faca3488832))
* **pr-stack:** attempt cap, the conductor stops after N failed attempts of one phase ([#455](https://github.com/kaiohenricunha/dotbabel/issues/455)) ([993d3b7](https://github.com/kaiohenricunha/dotbabel/commit/993d3b7612065e9abd2df5e4f49ce5bd1496da45))
* **pr-stack:** run receipt, an append-only record of each conductor phase attempt ([#451](https://github.com/kaiohenricunha/dotbabel/issues/451)) ([4ee7665](https://github.com/kaiohenricunha/dotbabel/commit/4ee7665d58305d344ff481cdfc1dd71b7c618759))
* **quality:** declare the Stryker mutation tool and repair its sandbox (P-F1) ([#391](https://github.com/kaiohenricunha/dotbabel/issues/391)) ([f42eb1b](https://github.com/kaiohenricunha/dotbabel/commit/f42eb1b974e8275356cf6549b114b74b401fa0a4))
* **quality:** reuse matrix results and unblock governed-file PRs (P-G3, P-G4) ([#402](https://github.com/kaiohenricunha/dotbabel/issues/402)) ([a234ff3](https://github.com/kaiohenricunha/dotbabel/commit/a234ff3c7abab621738d905654e7d260826d488a))
* **quality:** score mutation on changed lines only (P-C4) ([#380](https://github.com/kaiohenricunha/dotbabel/issues/380)) ([86efe05](https://github.com/kaiohenricunha/dotbabel/commit/86efe056e48ccfebfa2c40a9b9b8f9c0c8ef05a9))
* **security-audit:** add the parent-side artifact promoter ([#422](https://github.com/kaiohenricunha/dotbabel/issues/422)) ([3566db5](https://github.com/kaiohenricunha/dotbabel/commit/3566db5e24f8554336970783a815a54059c37900))
* **skills:** add security-audit skill from cloudflare/security-audit-skill ([#416](https://github.com/kaiohenricunha/dotbabel/issues/416)) ([7f576ba](https://github.com/kaiohenricunha/dotbabel/commit/7f576ba08a9d016c42e1d3896e5981e741c5a283))
* **smoke:** add the smoke-test skill and extend release verification (P-E2) ([#386](https://github.com/kaiohenricunha/dotbabel/issues/386)) ([bab0e23](https://github.com/kaiohenricunha/dotbabel/commit/bab0e23096001dc27c1046f82bd6ca9a50e615fe))
* **spec:** scaffold spec.json and wire criteria into the authoring skills (P-A2) ([#388](https://github.com/kaiohenricunha/dotbabel/issues/388)) ([9872f11](https://github.com/kaiohenricunha/dotbabel/commit/9872f118bd15b4790f54a342fbd7eb55e3aaf258))
* **task:** a contract and durable state for work without a spec ([#454](https://github.com/kaiohenricunha/dotbabel/issues/454)) ([fda2c99](https://github.com/kaiohenricunha/dotbabel/commit/fda2c991d46ed187544523eafd675e0b2133d33d))
* **task:** task graph and task next, and ready or blocked tasks at session start (graph-engineering 1b) ([#476](https://github.com/kaiohenricunha/dotbabel/issues/476)) ([5eb0244](https://github.com/kaiohenricunha/dotbabel/commit/5eb0244ada294689e5b71e719d48815f073f072a))
* **task:** task schema version 2 with depends_on, clone-unique slugs, and cycle refusal (graph-engineering 1a) ([#475](https://github.com/kaiohenricunha/dotbabel/issues/475)) ([9daecb6](https://github.com/kaiohenricunha/dotbabel/commit/9daecb61e86283d7a4db2a50ae141f9c2c2cad87))
* **task:** the clone registry, cross-repo task references, and --online pull request and issue references (graph-engineering 1c) ([#482](https://github.com/kaiohenricunha/dotbabel/issues/482)) ([a897557](https://github.com/kaiohenricunha/dotbabel/commit/a897557b05e5587b70ab1b79d6a2ce2a9e02355f))
* **trust:** inherit repository trust in git worktrees ([#409](https://github.com/kaiohenricunha/dotbabel/issues/409)) ([45ca1d9](https://github.com/kaiohenricunha/dotbabel/commit/45ca1d921ee789b15bd64e18baddc5d23c5727ef))
* **yolo:** a per-session autonomy grant that reverts by itself ([#464](https://github.com/kaiohenricunha/dotbabel/issues/464)) ([a4d15cc](https://github.com/kaiohenricunha/dotbabel/commit/a4d15ccca98292048b8c6c7c25e10663a5658993))


### Fixed

* **cli:** stop truncating --json output on a slow pipe reader ([#404](https://github.com/kaiohenricunha/dotbabel/issues/404)) ([2ef2186](https://github.com/kaiohenricunha/dotbabel/commit/2ef218678bb7e056679dd4fd2bcc28099226ae77))
* **criteria:** compress the evidence payload line to fit the comment cap ([#468](https://github.com/kaiohenricunha/dotbabel/issues/468)) ([6cacf50](https://github.com/kaiohenricunha/dotbabel/commit/6cacf508e7f2832ae0183a75189c9e7a33ff8144))
* **criteria:** derive merge-gate scope from the diff, not the body ([#376](https://github.com/kaiohenricunha/dotbabel/issues/376)) ([0db0221](https://github.com/kaiohenricunha/dotbabel/commit/0db0221b1e11a982a9ffe6a0382f3781d3846d1a))
* **criteria:** verify --pr runs the specs the diff implicates, as the gate does ([#449](https://github.com/kaiohenricunha/dotbabel/issues/449)) ([73e297f](https://github.com/kaiohenricunha/dotbabel/commit/73e297f9bcf9a612ff04e7e40a7d3dd2ade84ac2))
* **fleet:** deliver merges a session lived through on its first check ([#428](https://github.com/kaiohenricunha/dotbabel/issues/428)) ([114b73a](https://github.com/kaiohenricunha/dotbabel/commit/114b73a9bf909446a5178be21329ab59bdfb34a6))
* **fleet:** write a waiting command's record, so lanes and lending see it ([#446](https://github.com/kaiohenricunha/dotbabel/issues/446)) ([d12a962](https://github.com/kaiohenricunha/dotbabel/commit/d12a962f0bd2213f1c16746498621fd758c9d440))
* **mutation:** resolve the five orphan units against measurement ([#399](https://github.com/kaiohenricunha/dotbabel/issues/399)) ([a0158f0](https://github.com/kaiohenricunha/dotbabel/commit/a0158f00619f6e7e9a1e490d1d3cf6878bc18757))
* **mutation:** scope Stryker to all of TEST-1, not just the criteria tree ([#398](https://github.com/kaiohenricunha/dotbabel/issues/398)) ([c6009e8](https://github.com/kaiohenricunha/dotbabel/commit/c6009e896349bd76ff227174ec4ef9e70ca9b8e9))
* **quality:** keep a path-scoped coverage tool not_triggered on a diff outside its paths ([#471](https://github.com/kaiohenricunha/dotbabel/issues/471)) ([3bc9f36](https://github.com/kaiohenricunha/dotbabel/commit/3bc9f3656d531b4a8d064f066f19b89ace137ff8))
* **tests:** make example-parity ignore scaffolder date stamps ([#417](https://github.com/kaiohenricunha/dotbabel/issues/417)) ([3c8ab42](https://github.com/kaiohenricunha/dotbabel/commit/3c8ab425bf8772ff24b79794f7f98ed154d9a959))
* **yolo:** let a merge in the scope delete its own pull request branch ([#470](https://github.com/kaiohenricunha/dotbabel/issues/470)) ([fad7303](https://github.com/kaiohenricunha/dotbabel/commit/fad73032229780326e8c9f9f763639c565f95891))


### Documentation

* **changelog:** note the fan_out upgrade caveat for 3.4.0 ([#377](https://github.com/kaiohenricunha/dotbabel/issues/377)) ([c9a2182](https://github.com/kaiohenricunha/dotbabel/commit/c9a218284e09c328decae3380489d68f97a5d88c))
* **experiments:** CPU lane size benchmark, 2026-09-27 ([#430](https://github.com/kaiohenricunha/dotbabel/issues/430)) ([3702e5e](https://github.com/kaiohenricunha/dotbabel/commit/3702e5e066117761622f29eb16b98f00ffacfd45))
* **experiments:** CPU lane size test 1 (jobs arrive over time) and foreign-load check ([#440](https://github.com/kaiohenricunha/dotbabel/issues/440)) ([6e6e876](https://github.com/kaiohenricunha/dotbabel/commit/6e6e876852f80cd4557149f14046da64c91e0f0e))
* **experiments:** offline harness for a Jev triage gate on review findings ([#453](https://github.com/kaiohenricunha/dotbabel/issues/453)) ([33f66a8](https://github.com/kaiohenricunha/dotbabel/commit/33f66a883128b05732cecc0cc3a837fbeb29b100))
* **experiments:** record the Jev triage results — REJECT ([#477](https://github.com/kaiohenricunha/dotbabel/issues/477)) ([1a90179](https://github.com/kaiohenricunha/dotbabel/commit/1a9017983de08c9c10fc7a3507757f354a1ced3d))
* **rule-floor:** require a completion status report at the end of each work unit ([#421](https://github.com/kaiohenricunha/dotbabel/issues/421)) ([74faeef](https://github.com/kaiohenricunha/dotbabel/commit/74faeefb8b7a08b417d654be2326094cef59e665))
* **rules:** a /deliver task or task contract is the approval for readings and bug audits ([#474](https://github.com/kaiohenricunha/dotbabel/issues/474)) ([646bb60](https://github.com/kaiohenricunha/dotbabel/commit/646bb609fe1d2188d9388d612385d6366daba25a))
* **rules:** correct the Disk hygiene facts for this host ([#480](https://github.com/kaiohenricunha/dotbabel/issues/480)) ([fabcb76](https://github.com/kaiohenricunha/dotbabel/commit/fabcb764a8a65d51836498b2559d80261f0cc4e5))
* **spec:** draft graph-engineering — a work graph, host-neutral coordination, and an opt-in decider ([#467](https://github.com/kaiohenricunha/dotbabel/issues/467)) ([1304a5d](https://github.com/kaiohenricunha/dotbabel/commit/1304a5d80bfd1e763425a5edd96e389b76626ef9))
* **spec:** draft unforgeable-evidence — gate on evidence an agent cannot sign alone ([#452](https://github.com/kaiohenricunha/dotbabel/issues/452)) ([797ae9d](https://github.com/kaiohenricunha/dotbabel/commit/797ae9d1cf990deb2058ab7615b6e689aabe2f8a))
* **spec:** move qa-verification-harness to done ([#433](https://github.com/kaiohenricunha/dotbabel/issues/433)) ([5434d39](https://github.com/kaiohenricunha/dotbabel/commit/5434d39050890a4c2785eed3af0d20e8310dcfab))
* **spec:** park unforgeable-evidence and record the E-1 and A-6 runs ([#463](https://github.com/kaiohenricunha/dotbabel/issues/463)) ([f392a78](https://github.com/kaiohenricunha/dotbabel/commit/f392a78b9a3ac653145ebad8a781498c0d2886dd))
* **spec:** reconcile qa-verification-harness with what shipped, and fix the TEST-4 timeout test ([#406](https://github.com/kaiohenricunha/dotbabel/issues/406)) ([9357b52](https://github.com/kaiohenricunha/dotbabel/commit/9357b525382d26d6be7649c01ebe6f90a2f2a1eb))
* **specs:** add the Model Intelligence Phase 0 findings ([#385](https://github.com/kaiohenricunha/dotbabel/issues/385)) ([b6c0ecb](https://github.com/kaiohenricunha/dotbabel/commit/b6c0ecb2a06a58562c90a3d47700f59a2eb2472e))
* **specs:** add the Model Intelligence PR sequence and landing pipeline ([#392](https://github.com/kaiohenricunha/dotbabel/issues/392)) ([99db64b](https://github.com/kaiohenricunha/dotbabel/commit/99db64bbc7aa6228b80fbcdef4322122820cedf5))
* **specs:** add the Model Intelligence spec ([#384](https://github.com/kaiohenricunha/dotbabel/issues/384)) ([ed91bcc](https://github.com/kaiohenricunha/dotbabel/commit/ed91bcc8cabdac68a90461cdd6d18448b944b68a))
* **spec:** settle seven Model Intelligence contract decisions ([#466](https://github.com/kaiohenricunha/dotbabel/issues/466)) ([7426e8d](https://github.com/kaiohenricunha/dotbabel/commit/7426e8d1a7d4ddcba811057ac5c7f64f280f30d6))
* **specs:** record the dual-spec-id landing obligation as IMPL-19 ([#397](https://github.com/kaiohenricunha/dotbabel/issues/397)) ([a842839](https://github.com/kaiohenricunha/dotbabel/commit/a842839aba6a58b0d3c9bdb16446626a25ab32ef))

## [3.4.0](https://github.com/kaiohenricunha/dotbabel/compare/v3.3.0...v3.4.0) (2026-09-16)


### Added

* **agents:** add Antigravity CLI support ([#365](https://github.com/kaiohenricunha/dotbabel/issues/365)) ([56896e3](https://github.com/kaiohenricunha/dotbabel/commit/56896e35a61fb1edd824f364f655e49ed6b5b6a6))
* **agents:** add OpenCode CLI support ([#374](https://github.com/kaiohenricunha/dotbabel/issues/374)) ([4c6a5b6](https://github.com/kaiohenricunha/dotbabel/commit/4c6a5b67684d17fefbd32065038d8048733f389d))
* **commands:** add /pr-tldr for plain-language PR summaries ([#352](https://github.com/kaiohenricunha/dotbabel/issues/352)) ([abf1426](https://github.com/kaiohenricunha/dotbabel/commit/abf1426ddc5cd7858bac570e2312bf5df9bcbb10))
* **commands:** add generic /tldr command ([#361](https://github.com/kaiohenricunha/dotbabel/issues/361)) ([9780073](https://github.com/kaiohenricunha/dotbabel/commit/978007318de2af49b0f9b8fa50b3527b7b4845a1))
* **criteria:** add the criteria core library (P-B1) ([#351](https://github.com/kaiohenricunha/dotbabel/issues/351)) ([d7c4d1d](https://github.com/kaiohenricunha/dotbabel/commit/d7c4d1de932442ebe336848befc00c3959cfc814))
* **criteria:** add the dotbabel criteria command (P-B2) ([#353](https://github.com/kaiohenricunha/dotbabel/issues/353)) ([c4e3319](https://github.com/kaiohenricunha/dotbabel/commit/c4e33190c3fbd49313a2043584271f7b12262c09))
* **criteria:** enforce acceptance-criteria evidence in the merge gate (P-B3) ([#366](https://github.com/kaiohenricunha/dotbabel/issues/366)) ([2b4d078](https://github.com/kaiohenricunha/dotbabel/commit/2b4d07862d13737a4283bab18c7c00f2d0282738))
* **quality:** add path-triggered verification ([#355](https://github.com/kaiohenricunha/dotbabel/issues/355)) ([3212914](https://github.com/kaiohenricunha/dotbabel/commit/3212914691ef85d5b6431502800918ad04ff6f8f))
* **quality:** plan pytest and Node coverage for declared tools (P-C2, P-C3) ([#369](https://github.com/kaiohenricunha/dotbabel/issues/369)) ([a1c8bca](https://github.com/kaiohenricunha/dotbabel/commit/a1c8bca7abf62a43d36a5513e0d93770c864e598))
* **quality:** remove regression_paths and verification_commands (P-C5) ([#364](https://github.com/kaiohenricunha/dotbabel/issues/364)) ([64703c3](https://github.com/kaiohenricunha/dotbabel/commit/64703c375df0e77930480e6e5fee9c4902aac2e2))
* **specs:** add the acceptance_criteria shape check (P-A1) ([#350](https://github.com/kaiohenricunha/dotbabel/issues/350)) ([9c45cd9](https://github.com/kaiohenricunha/dotbabel/commit/9c45cd9f167e76904e9156cfbe002a3d5113bbcd))


### Upgrade notes

* **agents:** the default `fan_out` widened to include `antigravity` and `opencode`. A repo with no `fan_out` key in `.dotbabel.json`, synced before this release, will see `check-project-sync` fail with missing `.agents/` and `.opencode/` entries until it re-runs `dotbabel project-sync`. A repo with an explicit `fan_out` array is unaffected — that list is never widened automatically.


### Fixed

* **handoff:** resolve sessions through a symlinked session root ([#345](https://github.com/kaiohenricunha/dotbabel/issues/345)) ([db08ece](https://github.com/kaiohenricunha/dotbabel/commit/db08ece2d88c85250153c708cff18c1fd6fd75b3))
* **hooks:** catch git global options, honor a per-call bypass, and let merge-pr accept a No-spec rationale ([#348](https://github.com/kaiohenricunha/dotbabel/issues/348)) ([60a4815](https://github.com/kaiohenricunha/dotbabel/commit/60a481542441f98c06c968f71a6066165cf15b6f))
* **hooks:** stop the destructive-git guard blocking single-file dotfile restores ([#344](https://github.com/kaiohenricunha/dotbabel/issues/344)) ([8c5ac4a](https://github.com/kaiohenricunha/dotbabel/commit/8c5ac4afd7d4d40ff67c6173880c87f4a87255bf))
* **quality:** align AC-8 test name ([#357](https://github.com/kaiohenricunha/dotbabel/issues/357)) ([b84f7a3](https://github.com/kaiohenricunha/dotbabel/commit/b84f7a38d08e2c925303bd6e34a2e5f2c8467aca))
* **quality:** fail loudly when Git cannot determine the change scope ([#343](https://github.com/kaiohenricunha/dotbabel/issues/343)) ([4dcaada](https://github.com/kaiohenricunha/dotbabel/commit/4dcaadaccb8ee987e51238f88b92135c242b05d1))
* **tests:** make bats isolate_path hermetic instead of exposing /usr/bin:/bin ([#360](https://github.com/kaiohenricunha/dotbabel/issues/360)) ([619a231](https://github.com/kaiohenricunha/dotbabel/commit/619a231e4a951dba64d8a757bf909e9258438b9a))
* **tests:** remove test tempdirs in teardown ([#358](https://github.com/kaiohenricunha/dotbabel/issues/358)) ([8c4a0c9](https://github.com/kaiohenricunha/dotbabel/commit/8c4a0c9fc889e1aa6d9851056b1c99b9e1ad61ff))


### Changed

* **agents:** introduce single-source-of-truth agent registry ([#363](https://github.com/kaiohenricunha/dotbabel/issues/363)) ([578bd8b](https://github.com/kaiohenricunha/dotbabel/commit/578bd8b5b70023b000a6b4f8c3114ab510145656))


### Documentation

* **quality:** present the quality floor across README, docs, and the rule floor ([#341](https://github.com/kaiohenricunha/dotbabel/issues/341)) ([1f3c17d](https://github.com/kaiohenricunha/dotbabel/commit/1f3c17dacca3cde285235c05542adc9588b94c3a))
* **rules:** add disk-hygiene section to the global rule floor ([#359](https://github.com/kaiohenricunha/dotbabel/issues/359)) ([6c1661b](https://github.com/kaiohenricunha/dotbabel/commit/6c1661bb7493a9c4b901d8042dad5cede9e874a0))
* **spec:** let related work units share one pull request (IMPL-1) ([#368](https://github.com/kaiohenricunha/dotbabel/issues/368)) ([5bb432b](https://github.com/kaiohenricunha/dotbabel/commit/5bb432b863f84c5632ce0d9c96ec03d2186d5920))
* **specs:** add the QA verification harness spec ([#346](https://github.com/kaiohenricunha/dotbabel/issues/346)) ([3c171de](https://github.com/kaiohenricunha/dotbabel/commit/3c171dec09925017b0de05a892c33249ae139bb1))
* **specs:** approve the QA verification harness spec ([#349](https://github.com/kaiohenricunha/dotbabel/issues/349)) ([9ee9581](https://github.com/kaiohenricunha/dotbabel/commit/9ee95810441e1dfbfef1bc9e7fd2f6c678b4edfd))
* **specs:** record owner confirmation of the QA harness key decisions ([#347](https://github.com/kaiohenricunha/dotbabel/issues/347)) ([0abf40f](https://github.com/kaiohenricunha/dotbabel/commit/0abf40f6fd40d16d546f00101e75104b1fee5110))

## [3.3.0](https://github.com/kaiohenricunha/dotbabel/compare/v3.2.1...v3.3.0) (2026-09-08)


### Added

* **quality:** add --path and --all run scoping ([#339](https://github.com/kaiohenricunha/dotbabel/issues/339)) ([181db74](https://github.com/kaiohenricunha/dotbabel/commit/181db7466d5a19931fdc07cc481af456bab99801))


### Fixed

* **quality:** stop a markerless component claiming repository Make targets ([#338](https://github.com/kaiohenricunha/dotbabel/issues/338)) ([d5a202c](https://github.com/kaiohenricunha/dotbabel/commit/d5a202cca0426e4405105f739e45c3e1249bf207))
* **tests:** raise vitest timeouts for subprocess-spawning tests ([#332](https://github.com/kaiohenricunha/dotbabel/issues/332)) ([f11b4b0](https://github.com/kaiohenricunha/dotbabel/commit/f11b4b09865398c8b6e3d1b6f78456a26d9cfeb1))

## [3.2.1](https://github.com/kaiohenricunha/dotbabel/compare/v3.2.0...v3.2.1) (2026-09-06)


### Fixed

* **local-attest:** restore seeded files on interrupt, and diagnose a poisoned tree ([#330](https://github.com/kaiohenricunha/dotbabel/issues/330)) ([7767b2e](https://github.com/kaiohenricunha/dotbabel/commit/7767b2e81dcd0f44150ada9f0e70910489b80090))

## [3.2.0](https://github.com/kaiohenricunha/dotbabel/compare/v3.1.0...v3.2.0) (2026-09-05)


### Added

* **project-sync:** map Copilot frontmatter instead of symlinking verbatim ([#326](https://github.com/kaiohenricunha/dotbabel/issues/326)) ([40d7322](https://github.com/kaiohenricunha/dotbabel/commit/40d7322e756b43dd37dfe40aaadc2e23fa73c767))
* **quality:** add language-aware code quality floor ([#328](https://github.com/kaiohenricunha/dotbabel/issues/328)) ([3d49807](https://github.com/kaiohenricunha/dotbabel/commit/3d49807c240d017bd659cfcabc58439a477731a0))


### Fixed

* **schemas:** correct allowed-tools key and add disable-model-invocation ([#325](https://github.com/kaiohenricunha/dotbabel/issues/325)) ([cb19a73](https://github.com/kaiohenricunha/dotbabel/commit/cb19a730bc1cbe49c78f6bee0f69cfa17d7538a5))

## [3.1.0](https://github.com/kaiohenricunha/dotbabel/compare/v3.0.0...v3.1.0) (2026-09-04)


### Added

* **project-sync:** add cli_excluded, a per-CLI command and skill allowlist ([#219](https://github.com/kaiohenricunha/dotbabel/issues/219) A) ([#323](https://github.com/kaiohenricunha/dotbabel/issues/323)) ([7ebed08](https://github.com/kaiohenricunha/dotbabel/commit/7ebed08e1427d7a0794f6335da17773113a9870a))


### Documentation

* **project-sync:** document the verbatim-symlink fan-out limitation ([#219](https://github.com/kaiohenricunha/dotbabel/issues/219) B-3) ([#321](https://github.com/kaiohenricunha/dotbabel/issues/321)) ([5b5c127](https://github.com/kaiohenricunha/dotbabel/commit/5b5c1279f8f9a56a02a401a61b30ba1cc345e4b6))

## [3.0.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.18.2...v3.0.0) (2026-09-03)


### ⚠ BREAKING CHANGES

* the `dotclaude` read-fallback layer is removed. Users still on `~/.config/dotclaude/`, `~/.cache/dotclaude/`, or any `DOTCLAUDE_*` environment variable must migrate before upgrading — those names are now ignored silently, with no deprecation warning. The `DOTBABEL_LEGACY_CONFIG`, `DOTBABEL_LEGACY_CACHE`, and `DOTBABEL_LEGACY_ENV` warning codes no longer exist. See the "2.x -> 3.0.0" section of docs/upgrade-guide.md.

### Added

* remove dotclaude compat shims ([#317](https://github.com/kaiohenricunha/dotbabel/issues/317)) ([388f7ba](https://github.com/kaiohenricunha/dotbabel/commit/388f7ba4469bd6ed13c9a0f719304527f704eb7b))

## [2.18.2](https://github.com/kaiohenricunha/dotbabel/compare/v2.18.1...v2.18.2) (2026-08-15)


### Fixed

* **release:** regen the plugin manifest after the version bump ([#315](https://github.com/kaiohenricunha/dotbabel/issues/315)) ([3d8c8ce](https://github.com/kaiohenricunha/dotbabel/commit/3d8c8ce611284032aefa0556b6bac9032c2e9fca))

## [2.18.1](https://github.com/kaiohenricunha/dotbabel/compare/v2.18.0...v2.18.1) (2026-08-15)


### Fixed

* **plugin:** make the plugin installable and add a marketplace manifest ([#311](https://github.com/kaiohenricunha/dotbabel/issues/311)) ([c962087](https://github.com/kaiohenricunha/dotbabel/commit/c96208776abbfa71517fc8cf36a5ee2de6b29720))


### Documentation

* lead with verification discipline, not CI cost ([#313](https://github.com/kaiohenricunha/dotbabel/issues/313)) ([6efec10](https://github.com/kaiohenricunha/dotbabel/commit/6efec10bbc8e0d30e50da0cc74acd56612c3a3d7))
* **rule-floor:** require agents to clean up their own worktrees ([#314](https://github.com/kaiohenricunha/dotbabel/issues/314)) ([5fa5911](https://github.com/kaiohenricunha/dotbabel/commit/5fa5911d0030d4b254166e4c0ab8cad9e4e6c1e9))

## [2.18.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.17.1...v2.18.0) (2026-08-14)


### Added

* **local-attest:** --init drafts a matrix from .github/workflows ([#309](https://github.com/kaiohenricunha/dotbabel/issues/309)) ([541b82e](https://github.com/kaiohenricunha/dotbabel/commit/541b82eeba84ff78ad163ee970222fb4c1ed65da))

## [2.17.1](https://github.com/kaiohenricunha/dotbabel/compare/v2.17.0...v2.17.1) (2026-08-14)


### Fixed

* **tests:** drop fs.globSync — Node 20 leg red on main ([#306](https://github.com/kaiohenricunha/dotbabel/issues/306)) ([1ee3225](https://github.com/kaiohenricunha/dotbabel/commit/1ee322500d0c9f464e177e5578ef5b8ec9cddc32))

## [2.17.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.16.0...v2.17.0) (2026-08-14)


### Added

* **local-attest:** diagnostic modes, failure-complete audit log, toolchain pins ([#300](https://github.com/kaiohenricunha/dotbabel/issues/300)) ([20deb8c](https://github.com/kaiohenricunha/dotbabel/commit/20deb8c3d7a5bb7524bc0b4a4e0133735e687831))
* **local-attest:** lanes, diff-gated legs, worktree restore, PR-body env ([#301](https://github.com/kaiohenricunha/dotbabel/issues/301)) ([34f77b3](https://github.com/kaiohenricunha/dotbabel/commit/34f77b34fc95b4da6c81425925f385308d6d3b7d))


### Fixed

* **bin:** resolve argv[1] symlinks in the run-direct guard ([#302](https://github.com/kaiohenricunha/dotbabel/issues/302)) ([584e11a](https://github.com/kaiohenricunha/dotbabel/commit/584e11ace08592bd9e39589321520c482d4a6234))
* **pr-conductor:** close the four deferred review findings ([#299](https://github.com/kaiohenricunha/dotbabel/issues/299)) ([98c1a98](https://github.com/kaiohenricunha/dotbabel/commit/98c1a980aaf699db44e9044a8d2f979964a66596))
* **release:** stop squash merges from suppressing release-please [skip ci] ([#303](https://github.com/kaiohenricunha/dotbabel/issues/303)) ([8a1f64a](https://github.com/kaiohenricunha/dotbabel/commit/8a1f64aa34e840a9a44be1171fa2300fea75dee0))


### Performance

* **pr-conductor:** cut redundant passes and parallelise the bats suite ([#298](https://github.com/kaiohenricunha/dotbabel/issues/298)) ([4488f54](https://github.com/kaiohenricunha/dotbabel/commit/4488f547bfba83e3fabb18f620c0d6ae5a30e478))


### Documentation

* **merge-pr:** clean the squash subject too — single-commit PRs inherit it ([#305](https://github.com/kaiohenricunha/dotbabel/issues/305)) ([5bfbc61](https://github.com/kaiohenricunha/dotbabel/commit/5bfbc61862efed5bcc2f857f51b99ffaaa5822a5))

## [2.16.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.15.0...v2.16.0) (2026-08-13)


### Added

* **project-sync:** add fan_out_layout, sharing one skills tree across CLIs ([#296](https://github.com/kaiohenricunha/dotbabel/issues/296)) ([a397d41](https://github.com/kaiohenricunha/dotbabel/commit/a397d41da62f7cf065128194f1c926a6f5b5c889))

## [2.15.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.14.0...v2.15.0) (2026-08-12)


* release as 2.15.0 ([#294](https://github.com/kaiohenricunha/dotbabel/issues/294)) ([95d7558](https://github.com/kaiohenricunha/dotbabel/commit/95d7558f403a6b49d7a971485e88ef15e3d94744))


### Fixed

* **hooks:** filter toolchain noise per line, and match it case-insensitively ([#293](https://github.com/kaiohenricunha/dotbabel/issues/293)) ([0ab3222](https://github.com/kaiohenricunha/dotbabel/commit/0ab322299f977cb6fbdb148c3cc917d9956599b3))
* **project-sync:** gate the drift check on CLI presence, validate fan_out ([#292](https://github.com/kaiohenricunha/dotbabel/issues/292)) ([a4e8cf7](https://github.com/kaiohenricunha/dotbabel/commit/a4e8cf79a71ef9d908ef09603e29ed40e02ac851))


### Documentation

* document check-on-write, check-on-stop, and the trust model ([#290](https://github.com/kaiohenricunha/dotbabel/issues/290)) ([bd2b196](https://github.com/kaiohenricunha/dotbabel/commit/bd2b196c396f59eac2c0ce83645f047b92a101aa))

## [2.14.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.13.0...v2.14.0) (2026-08-12)


### Added

* **hooks:** add check-on-stop Stop-event project gate ([#281](https://github.com/kaiohenricunha/dotbabel/issues/281)) ([fee0f32](https://github.com/kaiohenricunha/dotbabel/commit/fee0f320e592d6f8dee49486a7a5049a587e6fac))
* **hooks:** add check-on-write PostToolUse syntax gate ([#280](https://github.com/kaiohenricunha/dotbabel/issues/280)) ([4695622](https://github.com/kaiohenricunha/dotbabel/commit/4695622de8770ef2085504a43f121dce7f590a16))
* **project-init:** add --trust to grant check-on-stop trust ([#289](https://github.com/kaiohenricunha/dotbabel/issues/289)) ([2dbe867](https://github.com/kaiohenricunha/dotbabel/commit/2dbe8673969142178bda72860b4dbefe20ceb841))


### Fixed

* **check-on-stop:** find project markers per sub-project, not at the root ([#287](https://github.com/kaiohenricunha/dotbabel/issues/287)) ([5ba6772](https://github.com/kaiohenricunha/dotbabel/commit/5ba677291a6066019abac7af5e0bdacfe66ed29d))
* **check-on-stop:** parse porcelain with -z and --untracked-files=all ([#283](https://github.com/kaiohenricunha/dotbabel/issues/283)) ([d3fc8dc](https://github.com/kaiohenricunha/dotbabel/commit/d3fc8dcc9dcf5fa406af6c61fa6d6ba17182554c))
* **local-attest:** re-check HEAD after the matrix before publishing ([#286](https://github.com/kaiohenricunha/dotbabel/issues/286)) ([61aa474](https://github.com/kaiohenricunha/dotbabel/commit/61aa474e6050843eb8f2242ca96c54f26e5690ff))
* **release-conductor:** fetch tags before deriving LAST_TAG [skip ci] ([#282](https://github.com/kaiohenricunha/dotbabel/issues/282)) ([465a26b](https://github.com/kaiohenricunha/dotbabel/commit/465a26b4059e55ef4e118a6a30d9d94250652a81))
* **security:** bump js-yaml to 4.3.1 and harden argv-built subprocesses ([#288](https://github.com/kaiohenricunha/dotbabel/issues/288)) ([5db4e72](https://github.com/kaiohenricunha/dotbabel/commit/5db4e72e37fced75817ec0d0dac6eeb8eb245961))


### Documentation

* **rules:** add ASD-STE100 Simplified Technical English to rule floor ([#284](https://github.com/kaiohenricunha/dotbabel/issues/284)) ([b08527c](https://github.com/kaiohenricunha/dotbabel/commit/b08527c64c525266024a0a8404b64bbda0f681f8))

## [2.13.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.12.0...v2.13.0) (2026-08-08)


### Added

* **skills:** add /pr-conductor with a tested stacked-PR core ([#278](https://github.com/kaiohenricunha/dotbabel/issues/278)) ([60304bd](https://github.com/kaiohenricunha/dotbabel/commit/60304bde040b0d7ac4082cce2ba3d9fac7db1f69))
* **skills:** add /release-conductor as a skill ([#276](https://github.com/kaiohenricunha/dotbabel/issues/276)) ([1a14a56](https://github.com/kaiohenricunha/dotbabel/commit/1a14a56895fc8212c9c875699f9e630ded0873de))


### Fixed

* **post-pr-review:** resolve.sh requested a gh field that does not exist ([#279](https://github.com/kaiohenricunha/dotbabel/issues/279)) ([a53bb52](https://github.com/kaiohenricunha/dotbabel/commit/a53bb52701a09141053f96d5b49d6097766a7fee))

## [2.12.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.11.1...v2.12.0) (2026-08-07)


### Added

* **validate-specs:** fail unquantified NFR constraints ([#274](https://github.com/kaiohenricunha/dotbabel/issues/274)) ([5c4e31b](https://github.com/kaiohenricunha/dotbabel/commit/5c4e31b0397345bf432fe26f72108d1121bad434))


### Documentation

* **rule-floor:** enforce hard caps on response length and shape ([#273](https://github.com/kaiohenricunha/dotbabel/issues/273)) ([8782497](https://github.com/kaiohenricunha/dotbabel/commit/8782497cac57f7ab2684aee2a35d23efee2998f1))

## [2.11.1](https://github.com/kaiohenricunha/dotbabel/compare/v2.11.0...v2.11.1) (2026-08-07)


### Fixed

* **ci:** re-fire body-gated checks on edit, document the Spec ID rule ([#271](https://github.com/kaiohenricunha/dotbabel/issues/271)) ([cb67f33](https://github.com/kaiohenricunha/dotbabel/commit/cb67f33de4bf57118fdfd5b86d74d49b51d28185))

## [2.11.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.10.0...v2.11.0) (2026-08-07)


### Added

* **spec:** harden scaffolds against unverifiable specs ([#265](https://github.com/kaiohenricunha/dotbabel/issues/265)) ([c1f6853](https://github.com/kaiohenricunha/dotbabel/commit/c1f68532a58ddfb578c2fee2ba288b044ce29553))

## [2.10.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.9.0...v2.10.0) (2026-06-14)


### Added

* **skills:** add /reproduce-bug skill for isolated bug reproduction ([#243](https://github.com/kaiohenricunha/dotbabel/issues/243)) ([d0d487e](https://github.com/kaiohenricunha/dotbabel/commit/d0d487e75455ab9144f682925f3a9597ed607ea0))

## [2.9.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.8.0...v2.9.0) (2026-06-05)


### Added

* **build-plugin:** generate plugin.json skills + agents from the index ([#239](https://github.com/kaiohenricunha/dotbabel/issues/239)) ([beeb44a](https://github.com/kaiohenricunha/dotbabel/commit/beeb44a9d011a7ce11066c54c33eeff387421897))
* **skills,agents:** add allowed-tools guardrails and agent skill inheritance ([#238](https://github.com/kaiohenricunha/dotbabel/issues/238)) ([55b921c](https://github.com/kaiohenricunha/dotbabel/commit/55b921ce0da1692d55d987e2371ec9a21ff6785a))

## [2.8.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.7.0...v2.8.0) (2026-05-23)


### Added

* add code-simplifier skill (cross-agent portable) ([#232](https://github.com/kaiohenricunha/dotbabel/issues/232)) ([6541e6e](https://github.com/kaiohenricunha/dotbabel/commit/6541e6eaaf70d22b88a2655f02ca062cbc0ddbb3))
* add portable /local-attest skill for local CI attestation ([#236](https://github.com/kaiohenricunha/dotbabel/issues/236)) ([a643850](https://github.com/kaiohenricunha/dotbabel/commit/a643850b8e1eb611edeec2d2e9c676bf46faf0f5))
* **skills:** add portable /flyctl skill for fly.io ops ([#231](https://github.com/kaiohenricunha/dotbabel/issues/231)) ([89a29a7](https://github.com/kaiohenricunha/dotbabel/commit/89a29a7bf9fef02dfcfefa0c7842af41cc6ea981))


### Documentation

* **contributing:** add skill-scaffolding section using /flyctl as worked example ([#234](https://github.com/kaiohenricunha/dotbabel/issues/234)) ([776db89](https://github.com/kaiohenricunha/dotbabel/commit/776db89e7f8e0430aedcffada362a5fb8dc7ebe4))

## [2.7.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.6.1...v2.7.0) (2026-05-10)


### Added

* **bootstrap:** add user-scope rule-floor overlay (closes [#228](https://github.com/kaiohenricunha/dotbabel/issues/228)) ([#229](https://github.com/kaiohenricunha/dotbabel/issues/229)) ([0efe030](https://github.com/kaiohenricunha/dotbabel/commit/0efe030057ec108d4c9c557b9fba074b8e4e84a4))

## [2.6.1](https://github.com/kaiohenricunha/dotbabel/compare/v2.6.0...v2.6.1) (2026-05-09)


### Fixed

* **index:** emit prettier-compatible JSON from writer (closes [#224](https://github.com/kaiohenricunha/dotbabel/issues/224)) ([#226](https://github.com/kaiohenricunha/dotbabel/issues/226)) ([2121f7d](https://github.com/kaiohenricunha/dotbabel/commit/2121f7df435ff5c0fd9bc2b5183a5c3a5dbb536c))

## [2.6.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.5.0...v2.6.0) (2026-05-09)


### Added

* **project-sync:** dogfood per-repo cross-CLI fan-out on dotbabel itself ([#221](https://github.com/kaiohenricunha/dotbabel/issues/221)) ([252f475](https://github.com/kaiohenricunha/dotbabel/commit/252f475041510d360c693968c5eb635c864f11e7))

## [2.5.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.4.0...v2.5.0) (2026-05-09)


### Added

* **project-sync:** add cross-CLI repo-local fan-out (closes [#205](https://github.com/kaiohenricunha/dotbabel/issues/205)) ([#216](https://github.com/kaiohenricunha/dotbabel/issues/216)) ([9c24184](https://github.com/kaiohenricunha/dotbabel/commit/9c2418497c77d895927c5863a79e3fbba070bbea))


### Fixed

* **project-sync:** write relative symlink targets (closes [#218](https://github.com/kaiohenricunha/dotbabel/issues/218)) ([#220](https://github.com/kaiohenricunha/dotbabel/issues/220)) ([f8bcb75](https://github.com/kaiohenricunha/dotbabel/commit/f8bcb75a438d3a260be95f8ab696ac35dcaef0d8))

## [2.4.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.3.0...v2.4.0) (2026-05-09)


### Added

* **bootstrap:** honor GEMINI_HOME for parity with CODEX_HOME ([#207](https://github.com/kaiohenricunha/dotbabel/issues/207)) ([0f1efbf](https://github.com/kaiohenricunha/dotbabel/commit/0f1efbf3ce2db861c478a94aee7cf8f6ce114864))
* **doctor:** validate codex/gemini skill fan-out symlinks ([#210](https://github.com/kaiohenricunha/dotbabel/issues/210)) ([27b1302](https://github.com/kaiohenricunha/dotbabel/commit/27b13023c3efa8cc364473033d0d18d7f4822d50))


### Documentation

* **bootstrap:** document codex/gemini skill fan-out paths ([#211](https://github.com/kaiohenricunha/dotbabel/issues/211)) ([52df8a7](https://github.com/kaiohenricunha/dotbabel/commit/52df8a759b5b1e1519d3a9123093fa14d469af16))
* **handoff:** SKILL.md flags + layered-fidelity section + cli enum ([#208](https://github.com/kaiohenricunha/dotbabel/issues/208)) ([b481995](https://github.com/kaiohenricunha/dotbabel/commit/b481995241935b704d8c55a96f6b47f6518b8975))

## [2.3.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.2.0...v2.3.0) (2026-05-08)


### Added

* **bootstrap:** fan out skills/ + commands/ into ~/.codex/skills ([0dddedf](https://github.com/kaiohenricunha/dotbabel/commit/0dddedf81a96eac3f3f3512aedeeed2173d26f3f))
* **bootstrap:** fan out skills/ + commands/ into ~/.gemini/skills ([6590709](https://github.com/kaiohenricunha/dotbabel/commit/6590709b225ad2685700f0cafa4583d4deffb228))
* **handoff:** layered fidelity — B-floor extraction + A state-block opt-in ([#203](https://github.com/kaiohenricunha/dotbabel/issues/203)) ([ebee76d](https://github.com/kaiohenricunha/dotbabel/commit/ebee76dc929e18b1089f3368b7538355377c510b))

## [2.2.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.1.0...v2.2.0) (2026-05-08)


### Added

* **instructions:** cross-CLI rule-floor parity gates ([#200](https://github.com/kaiohenricunha/dotbabel/issues/200)) ([21b5a29](https://github.com/kaiohenricunha/dotbabel/commit/21b5a2900cc6ad51de7f1285558e18c74c586835))
* **skills:** add post-pr-review for Copilot-style PR commenting ([#198](https://github.com/kaiohenricunha/dotbabel/issues/198)) ([94646db](https://github.com/kaiohenricunha/dotbabel/commit/94646db38f8a079452e2334fbd93ed830143bf05))

## [2.1.0](https://github.com/kaiohenricunha/dotbabel/compare/v2.0.1...v2.1.0) (2026-05-07)

### Added

- **plan-grader:** add reusable plan grader skill ([#194](https://github.com/kaiohenricunha/dotbabel/issues/194)) ([78bd8cc](https://github.com/kaiohenricunha/dotbabel/commit/78bd8cc76286eb731bf4c44b8f82088c8c48ddc2))

## [2.0.1](https://github.com/kaiohenricunha/dotbabel/compare/v2.0.0...v2.0.1) (2026-05-07)

### Fixed

- **readme:** align lead description with model-agnostic positioning ([#192](https://github.com/kaiohenricunha/dotbabel/issues/192)) ([270a394](https://github.com/kaiohenricunha/dotbabel/commit/270a39400b08fa92a49c5d763d38aa7bed8915d0))

## [2.0.0](https://github.com/kaiohenricunha/dotbabel/compare/v1.3.0...v2.0.0) (2026-05-06)

### ⚠ BREAKING CHANGES

- rename project from dotclaude to dotbabel ([#186](https://github.com/kaiohenricunha/dotbabel/issues/186))

### Added

- **core:** migrate complex commands to skills ([#177](https://github.com/kaiohenricunha/dotbabel/issues/177)) ([13c105e](https://github.com/kaiohenricunha/dotbabel/commit/13c105e644be6f20bb446c0cd37a857dfaa2f7a9))
- **handoff:** implement Gemini support ([#185](https://github.com/kaiohenricunha/dotbabel/issues/185)) ([1234b60](https://github.com/kaiohenricunha/dotbabel/commit/1234b6013109deba2075c6c8ff830e9cd44c1cff))
- rename project from dotclaude to dotbabel ([#186](https://github.com/kaiohenricunha/dotbabel/issues/186)) ([5136140](https://github.com/kaiohenricunha/dotbabel/commit/51361409e3c75628c1cf54b8a8624ce79fdb44f3))
- **skills:** add deploy status and rollback workflows ([#182](https://github.com/kaiohenricunha/dotbabel/issues/182)) ([28120b4](https://github.com/kaiohenricunha/dotbabel/commit/28120b40c2d90f58aff19b20ef2684df8ddf8fc2))

### Fixed

- **handoff:** partition push --delete stderr for accurate prune reporting ([#183](https://github.com/kaiohenricunha/dotbabel/issues/183)) ([7fa6b7f](https://github.com/kaiohenricunha/dotbabel/commit/7fa6b7f16c99d3477a26d23c63823d8652f01139))
- **handoff:** seed main as transport repo default during bootstrap ([#184](https://github.com/kaiohenricunha/dotbabel/issues/184)) ([6c3dabf](https://github.com/kaiohenricunha/dotbabel/commit/6c3dabffd974df94035306f9630dbb8bb368fcd5))

### Documentation

- clarify skills and command inventory ([#175](https://github.com/kaiohenricunha/dotbabel/issues/175)) ([42e1b5f](https://github.com/kaiohenricunha/dotbabel/commit/42e1b5f465d95462b9c684e24c172b058759b8bb))

## [2.0.0] - YYYY-MM-DD

### BREAKING CHANGES

- **rebrand:** project renamed from `dotclaude` to `dotbabel` to position the
  toolkit as model-agnostic governance for any agentic CLI (Claude Code,
  Codex, Gemini, Copilot).
  - npm package: `@dotclaude/dotclaude` → `@dotbabel/dotbabel`
  - all 15 CLI binaries renamed: `dotclaude-*` → `dotbabel-*`
  - schema `$id` host: `dotclaude.dev` → `dotbabel.dev`
  - directory: `plugins/dotclaude/` → `plugins/dotbabel/`
  - spec IDs: `dotclaude-core` → `dotbabel-core`, `dotclaude-agents` → `dotbabel-agents`
  - canonical config dir: `~/.config/dotbabel/`
  - canonical cache dir: `~/.cache/dotbabel/`
  - canonical env-var prefix: `DOTBABEL_*` (12 vars; see Migration below)

### Migration

A read-fallback compatibility layer keeps v1.x setups working through the
2.x release window. **All compat shims are removed in 3.0.0.**

- `~/.config/dotclaude/` and `~/.cache/dotclaude/` are still honored when
  the canonical paths are absent. A one-time `process.emitWarning` with code
  `DOTBABEL_LEGACY_CONFIG` (or `_CACHE`) fires per process on fallback.
- All 12 `DOTCLAUDE_*` env vars fall back when the corresponding `DOTBABEL_*`
  is unset. A one-time warning with code `DOTBABEL_LEGACY_ENV` fires per
  process per variable.
- Writes always target canonical paths; legacy files are never mutated.
- The persisted handoff env file (`<configDir>/handoff.env`) is now written
  with `export DOTBABEL_HANDOFF_REPO=...`.

To migrate cleanly:

1. `npm install -g @dotbabel/dotbabel` (uninstall `@dotclaude/dotclaude` if needed).
2. `dotbabel bootstrap` to update `~/.claude/` symlinks.
3. Rename `DOTCLAUDE_*` env vars in your shell rc files to `DOTBABEL_*`.
4. (Optional) `mv ~/.config/dotclaude ~/.config/dotbabel` to silence the
   `DOTBABEL_LEGACY_CONFIG` warning.

See `docs/upgrade-guide.md` for the full migration walkthrough.

## [1.3.0](https://github.com/kaiohenricunha/dotbabel/compare/v1.2.1...v1.3.0) (2026-05-04)

### Added

- **handoff:** support deliberate-label aliases in pull/fetch resolution ([#158](https://github.com/kaiohenricunha/dotbabel/issues/158)) ([81c9a15](https://github.com/kaiohenricunha/dotbabel/commit/81c9a15b8e8c7d83a601e8c71acb3cc9f43a0bd1))

### Fixed

- **audits:** fix markdownlint + prettier violations in alias-resolver memo ([5ac4541](https://github.com/kaiohenricunha/dotbabel/commit/5ac4541e3e983cc90aa29b016dd73368a7787d6f))
- **handoff:** unify claude alias scans + case-fold wrapper latest dispatch ([e7be150](https://github.com/kaiohenricunha/dotbabel/commit/e7be1502ccaaeed6129601d08d6959e6f8e68570))

### Documentation

- **audits:** bank [#158](https://github.com/kaiohenricunha/dotbabel/issues/158) alias-resolver investigation memo (deliberate-label scope) ([cd153b6](https://github.com/kaiohenricunha/dotbabel/commit/cd153b6b03f29fa567cea957418fad36ac116c1d))

## [1.2.1](https://github.com/kaiohenricunha/dotbabel/compare/v1.2.0...v1.2.1) (2026-05-01)

### Fixed

- **handoff:** tighten cell-27 test to lock first-arg-wins ([#155](https://github.com/kaiohenricunha/dotbabel/issues/155)) ([250c7d2](https://github.com/kaiohenricunha/dotbabel/commit/250c7d2c30f11435a4b9247dec67e8fb00ee6b98))

### Documentation

- **contributing:** document PR merge strategy convention ([#165](https://github.com/kaiohenricunha/dotbabel/issues/165)) ([897cb02](https://github.com/kaiohenricunha/dotbabel/commit/897cb02a256f971a25ca962e48450de92c03bdb2))
- **handoff:** document latest host-scoping precedence ([1f175fc](https://github.com/kaiohenricunha/dotbabel/commit/1f175fc7ce6548048d62a056257329cfe32fdad1))

## [1.2.0](https://github.com/kaiohenricunha/dotbabel/compare/v1.1.1...v1.2.0) (2026-05-01)

### Added

- **handoff:** forbid fabrication when binary execution fails ([#157](https://github.com/kaiohenricunha/dotbabel/issues/157)) ([85d927d](https://github.com/kaiohenricunha/dotbabel/commit/85d927dd68db8dda481bf48b49c59d8ddf5546ac))

### Fixed

- **drift-test:** loosen report heuristic to match cross-word phrasing ([9efb93c](https://github.com/kaiohenricunha/dotbabel/commit/9efb93cb7ae503392c028bec8dae433e776de0b2))

## [1.1.1](https://github.com/kaiohenricunha/dotbabel/compare/v1.1.0...v1.1.1) (2026-04-30)

### Fixed

- **handoff:** harmonize empty-state placeholder wording ([#159](https://github.com/kaiohenricunha/dotbabel/issues/159)) ([#161](https://github.com/kaiohenricunha/dotbabel/issues/161)) ([c871fc2](https://github.com/kaiohenricunha/dotbabel/commit/c871fc21506623093c7111b836b5a80db150cb7e))
- **ci:** make post-bump regen output prettier-compliant ([#156](https://github.com/kaiohenricunha/dotbabel/issues/156)) ([#161](https://github.com/kaiohenricunha/dotbabel/issues/161)) ([c871fc2](https://github.com/kaiohenricunha/dotbabel/commit/c871fc21506623093c7111b836b5a80db150cb7e))
- **handoff:** add codex rollout format-drift bats coverage ([#160](https://github.com/kaiohenricunha/dotbabel/issues/160)) ([#161](https://github.com/kaiohenricunha/dotbabel/issues/161)) ([c871fc2](https://github.com/kaiohenricunha/dotbabel/commit/c871fc21506623093c7111b836b5a80db150cb7e))

## [1.1.0](https://github.com/kaiohenricunha/dotbabel/compare/v1.0.1...v1.1.0) (2026-04-30)

### Added

- **commands:** add /create-experiment sandboxed exploration skill ([#150](https://github.com/kaiohenricunha/dotbabel/issues/150)) ([4bbf8a2](https://github.com/kaiohenricunha/dotbabel/commit/4bbf8a209630a6e21b2f864b6756b055189974cc))

### Fixed

- **handoff:** reject empty `--from` value ([#147](https://github.com/kaiohenricunha/dotbabel/issues/147)) ([#154](https://github.com/kaiohenricunha/dotbabel/issues/154)) ([c02c13e](https://github.com/kaiohenricunha/dotbabel/commit/c02c13ef810066d5f1756b7767138da04e13ae96))
- **handoff:** `pull -o <path>` stdout contract per §5.5.1 OPS-2 ([#148](https://github.com/kaiohenricunha/dotbabel/issues/148)) ([#154](https://github.com/kaiohenricunha/dotbabel/issues/154)) ([c02c13e](https://github.com/kaiohenricunha/dotbabel/commit/c02c13ef810066d5f1756b7767138da04e13ae96))
- **handoff:** document resolver session-validity rules in spec §4.1.1 ([#149](https://github.com/kaiohenricunha/dotbabel/issues/149)) ([#154](https://github.com/kaiohenricunha/dotbabel/issues/154)) ([c02c13e](https://github.com/kaiohenricunha/dotbabel/commit/c02c13ef810066d5f1756b7767138da04e13ae96))
- **handoff:** `pull` requires explicit `<query>` per spec §5.2.1. Previous versions silently defaulted to `latest` when the positional was omitted, which contradicted the spec. The fix removes the implicit default; users who relied on bare `dotclaude handoff pull` as shorthand must now type `dotclaude handoff pull latest`. Narrowing behavior of `pull latest` (host detection via env vars + `--from`) is unchanged. ([#152](https://github.com/kaiohenricunha/dotbabel/issues/152)) ([#154](https://github.com/kaiohenricunha/dotbabel/issues/154)) ([c02c13e](https://github.com/kaiohenricunha/dotbabel/commit/c02c13ef810066d5f1756b7767138da04e13ae96))

### Documentation

- **audit:** append Pair B engagement-depth note to Phase 4 result block ([#153](https://github.com/kaiohenricunha/dotbabel/issues/153)) ([42c1fae](https://github.com/kaiohenricunha/dotbabel/commit/42c1faee15b59e012c70be47aa0d9bfa9f1501a3))

## [1.0.1](https://github.com/kaiohenricunha/dotbabel/compare/v1.0.0...v1.0.1) (2026-04-29)

### Fixed

- re-baseline release-please at v1.0.0 ([#142](https://github.com/kaiohenricunha/dotbabel/issues/142)) ([78e2619](https://github.com/kaiohenricunha/dotbabel/commit/78e2619235619ad727513f6e3681530d039563cc))

## [1.0.0](https://github.com/kaiohenricunha/dotbabel/compare/v0.11.0...v1.0.0) (2026-04-29)

The v1.0 stable cut of `@dotclaude/dotclaude`. Locks the handoff v2
surface, fixes the busybox/Alpine substrate crash, formalizes spec
templates that the v0.11.0 binary already implemented, and adds a CI
gate that prevents the release-pipeline drift behind #133/#134.

See [docs/migrations/v1.0.md](./docs/migrations/v1.0.md) for the full
verb-rename mapping and migration examples.

### ⚠ BREAKING CHANGES

- **handoff:** verb-rename surface redesign (#87, lands in this release). The pre-v1 `pull` verb (which fetched from the remote) and `--to <cli>` flag are gone. `--from <cli>` is now mandatory whenever the verb cannot infer the producing CLI from the input. Per spec §6.5 migration table:

  | Before (≤0.10.x)                          | After (v1.0)                                                |
  | ----------------------------------------- | ----------------------------------------------------------- |
  | `dotclaude handoff pull <id>`             | `dotclaude handoff fetch <id>`                              |
  | `dotclaude handoff pull <id> --to claude` | `dotclaude handoff fetch <id>` (consumer CLI is implicit)   |
  | `dotclaude handoff push <id>`             | `dotclaude handoff push <id>` (unchanged when `<id>` given) |
  | `dotclaude handoff push --from <cli>`     | unchanged; `--from` required when `<id>` is omitted         |
  | (no equivalent)                           | `dotclaude handoff pull <id>` — render a **local** session  |

  `pull` is now strictly local — it renders a local session as a
  `<handoff>` block, summary markdown (`--summary`), or a file
  (`-o <path>`). `fetch` is the remote-transport verb. `--to` is
  removed; the consumer CLI is always implicit (it's the one running
  the binary).

### Added

- **handoff:** `pull <id>` local rendering with `--summary` and `-o <path|auto|->` modes (#87). Stream isolation per spec §5.5.1 OPS-2: `<handoff>`/summary/path on stdout, progress on stderr.
- **handoff:** `prune --older-than <30d|6m|1y|YYYY-MM-DD>` for transport cleanup, with `--dry-run` and `--yes`.
- **handoff:** `--tag <label>` (multi-valued on push, single-value filter on `list --remote --tag`) and `list --remote --tags` histogram.
- **handoff:** push/fetch auto-run preflight on first use within a 5-minute window; `--verify` forces re-run. `doctor` verb unchanged.
- **handoff:** `<handoff>` block surfaces source CLI's customTitle / thread_name when present; resolver accepts named aliases on codex.
- **release:** `.github/workflows/release-gate.yml` enforces version-tag alignment on every PR to main and runs the published-tarball-vs-source diff on release PRs (#134).
- **docs:** `docs/migrations/v1.0.md` migration guide; spec §5.3.2 amended to formalize the narrowed `no <cli> session matches` form when `--from` is set.

### Fixed

- **handoff #129:** `pick_newest()` no longer crashes on busybox/Alpine. The runtime `||` fallback chain (find -printf → stat -f → stat -c) is replaced by a single probe at script init that detects GNU/BSD/posix substrates and selects one deterministic path. Fixed in #139.
- **handoff #135:** pull no-match stderr no longer double-prefixes `dotclaude-handoff: handoff-resolve: ...`. Fixed in #140 — the resolver script's prefix is stripped before the binary's own prefix is added.
- **handoff #130:** `js-yaml` is now lazy-loaded inside `build-index.mjs`. `dotclaude handoff --help` and other handoff commands no longer require `js-yaml` to be installed. Fixed in #140.

### Documentation

- **handoff #131 — system requirements (out of scope: sh-only environments).** The handoff toolchain requires `bash` 4+, `jq` 1.6+, `perl` 5.x, `git` 2.x, and GNU coreutils on the path. POSIX `sh`-only environments (e.g. minimal Alpine without bash installed) are unsupported. Substrate detection at script init handles GNU vs BSD vs busybox coreutils transparently as long as bash is present. See [docs/handoff-guide.md](./docs/handoff-guide.md#system-requirements).

- **handoff #132 — known property: branch namespace is host-agnostic.** Handoff branches are named `handoff/<project>/<cli>/<YYYY-MM>/<short-uuid>` (no hostname segment). If you fetch a session on machine A, edit it locally, then push from machine B against the same short-uuid, the second push **overwrites** the first. The short-uuid collision check (`metadata.json:hostname`) detects cross-host overwrites and exits 2 unless `--force-collision` is set, but the branch namespace itself is host-agnostic by design. See [docs/handoff-guide.md](./docs/handoff-guide.md#cross-host-collision-semantics).

- **handoff CP-1 — Copilot slash-handler does not pass `--summary` / `-o` flags through.** `/handoff pull latest --summary` and `/handoff pull latest -o <path>` exit 64 inside the Copilot CLI before the binary is invoked (the Copilot slash parser strips flag-prefixed arguments). Mitigation: invoke the bare binary, e.g. `!dotclaude handoff pull latest --summary`. The Claude Code and Codex slash paths are unaffected.

- **handoff CX-1 — progress messages go to stderr per spec §5.5.1 OPS-2.** When capturing the first line of `pull <id>` output (e.g. inside the Codex `!`-shell which displays the interleaved combined stream), redirect stderr explicitly: `dotclaude handoff pull <id> 2>/dev/null | head -1`. The `<handoff>` block, summary markdown, and `-o`-target path are stdout; the `latest <cli> session: <id>` and `using --from <cli> override` lines are stderr.

## [0.11.0](https://github.com/kaiohenricunha/dotbabel/compare/v0.10.0...v0.11.0) (2026-04-20)

### ⚠ BREAKING CHANGES

- **handoff:** self-bootstrap push — drop init ceremony and schema pin ([#80](https://github.com/kaiohenricunha/dotbabel/issues/80))

### Added

- **handoff:** self-bootstrap push — drop init ceremony and schema pin ([#80](https://github.com/kaiohenricunha/dotbabel/issues/80)) ([ab02686](https://github.com/kaiohenricunha/dotbabel/commit/ab026867a2b3665d413961cb1f9faf6ae8cecc85))

## [0.10.0](https://github.com/kaiohenricunha/dotbabel/compare/v0.9.0...v0.10.0) (2026-04-20)

### ⚠ BREAKING CHANGES

- **handoff:** every `dotclaude handoff push` now requires a one-time `dotclaude handoff init` against $DOTCLAUDE_HANDOFF_REPO. Existing v1 branches remain readable; writes always emit the new v2 shape. Migrate script lands as a follow-up (plan PR C). Migration is one command: `dotclaude handoff init`.

### Added

- **handoff:** v2 store taxonomy + schema enforcement + init ([#73](https://github.com/kaiohenricunha/dotbabel/issues/73)) ([6da64bb](https://github.com/kaiohenricunha/dotbabel/commit/6da64bb80f7e25d489d1ee92bef2416d3a1674a2))

## [0.9.0](https://github.com/kaiohenricunha/dotbabel/compare/v0.8.0...v0.9.0) (2026-04-20)

### ⚠ BREAKING CHANGES

- **handoff:** `--via github`, `--via gist-token`, `--via git-fallback`, `DOTCLAUDE_GH_TOKEN`, and the `references/transport-github.md` file are removed. Migration is `s/ --via git-fallback//g` across any script that called `dotclaude handoff push|pull --via git-fallback`; gist users move to a private git repo (`gh repo create handoff-store --private` + `export DOTCLAUDE_HANDOFF_REPO=git@github.com:<user>/handoff-store.git`) and delete leftover gists with `gh gist list` + `gh gist delete <id>`.

### Added

- **handoff:** promote doctor, remote-list, search into the binary ([#71](https://github.com/kaiohenricunha/dotbabel/issues/71)) ([7ea0883](https://github.com/kaiohenricunha/dotbabel/commit/7ea08833104ebe89292e4b280468670fbb08bff0))
- **handoff:** remove gist transports, drop --via flag ([#68](https://github.com/kaiohenricunha/dotbabel/issues/68)) ([9aec0dc](https://github.com/kaiohenricunha/dotbabel/commit/9aec0dc0902a58831898ad34ccda97be06250b3f))

### Changed

- **handoff:** rename git-fallback internals to remote ([#70](https://github.com/kaiohenricunha/dotbabel/issues/70)) ([fc8fbf7](https://github.com/kaiohenricunha/dotbabel/commit/fc8fbf773d2e2380d4b9e7097d41a47c53f86b9f))

### Documentation

- **handoff:** slim SKILL.md to a thin wrapper around the binary ([#72](https://github.com/kaiohenricunha/dotbabel/issues/72)) ([fee18d7](https://github.com/kaiohenricunha/dotbabel/commit/fee18d7d3ed86e3ced9c6257ff38791c4a74c135))

## [0.8.0](https://github.com/kaiohenricunha/dotbabel/compare/v0.7.0...v0.8.0) (2026-04-19)

### ⚠ BREAKING CHANGES

- **handoff:** `push <cli> <query>` and `pull <cli> <handle>` now exit 64 with a migration message pointing at `--from`. Power-user subs (resolve/describe/digest/file) keep their explicit `<cli> <id>`.

### Added

- **handoff:** drop &lt;cli&gt; positional from push/pull ([#66](https://github.com/kaiohenricunha/dotbabel/issues/66)) ([a172e0e](https://github.com/kaiohenricunha/dotbabel/commit/a172e0e3b736094c43b80047ed2e217ed30a8301))

### Fixed

- **test:** avoid bats $output capture for 10k-session stress test ([#63](https://github.com/kaiohenricunha/dotbabel/issues/63)) ([e1145b0](https://github.com/kaiohenricunha/dotbabel/commit/e1145b016e7a7266f133178084d13d04126d86b0))

### Documentation

- add Copilot instructions, review config, and AGENTS.md ([#65](https://github.com/kaiohenricunha/dotbabel/issues/65)) ([eb1aca4](https://github.com/kaiohenricunha/dotbabel/commit/eb1aca425b46467b64162c3b5c8ab1d4dcb9280c))

## [0.7.0](https://github.com/kaiohenricunha/dotbabel/compare/v0.6.0...v0.7.0) (2026-04-19)

### Added

- **handoff:** shell-scripts-first refactor + dotclaude-handoff binary ([#58](https://github.com/kaiohenricunha/dotbabel/issues/58)) ([176cb9d](https://github.com/kaiohenricunha/dotbabel/commit/176cb9dd9a0c1ba5362bd783604343aaa4815b19))

## [0.6.0](https://github.com/kaiohenricunha/dotbabel/compare/v0.5.0...v0.6.0) (2026-04-18)

### Added

- /pre-pr and /review-prs commands + CLAUDE.md rule refinements ([#51](https://github.com/kaiohenricunha/dotbabel/issues/51)) ([4e300ca](https://github.com/kaiohenricunha/dotbabel/commit/4e300ca399555d9b2fc8f018d30fe55fcbe977f4))
- **ci:** automate semantic versioning with release-please ([#52](https://github.com/kaiohenricunha/dotbabel/issues/52)) ([67e7949](https://github.com/kaiohenricunha/dotbabel/commit/67e79491a190c6dfa51188de55daf80169be7436))

### Fixed

- **ci:** allow release-please CHANGELOG formatting in lint checks ([#55](https://github.com/kaiohenricunha/dotbabel/issues/55)) ([7b0c048](https://github.com/kaiohenricunha/dotbabel/commit/7b0c0484425b508d0e15373725f3710963adadca))
- **ci:** fix release-please config — drop ### prefix, add include-component-in-tag: false ([#54](https://github.com/kaiohenricunha/dotbabel/issues/54)) ([e7ae3e3](https://github.com/kaiohenricunha/dotbabel/commit/e7ae3e3495f8fd76dedd47213d46458bc6211d28))
- remove squadranks vocabulary from project-agnostic surface ([#57](https://github.com/kaiohenricunha/dotbabel/issues/57)) ([59b5c63](https://github.com/kaiohenricunha/dotbabel/commit/59b5c6314861ad45150f5fa1c9087c057fc39175))

### Documentation

- close v0.4-v0.5 coverage gaps + automate version stamps ([#56](https://github.com/kaiohenricunha/dotbabel/issues/56)) ([6e121c7](https://github.com/kaiohenricunha/dotbabel/commit/6e121c7721b5a504fe84cf65ea0539c2cf0f3f4e))

## [Unreleased]

### BREAKING

- **`handoff push`/`pull`**: the `<cli>` positional is removed. The
  resolver already auto-detects across all three roots (claude,
  copilot, codex); forcing the user to state the source CLI was
  busywork. Migration:
  - `dotclaude-handoff push claude <q>` → `dotclaude-handoff push <q>`
    (or `... push <q> --from claude` to force a root).
  - `dotclaude-handoff pull claude <h>` → `dotclaude-handoff pull <h>`
    (or `... pull <h> --from claude`).
  - Power-user subs (`resolve`, `describe`, `digest`, `file`) keep
    their explicit `<cli> <id>` — scripting entry points unchanged.

  The binary now exits 64 on the removed form with an actionable
  message pointing at `--from` and this CHANGELOG. Bare
  `dotclaude-handoff` (no positionals) now executes `push` (host's
  latest session), aligning the binary with SKILL.md's five-form
  surface. Help still lives behind `--help`.

### Added

- **`--from <cli>` flag** on `push` / `pull` / bare `<query>`.
  Narrows auto-detection to a single root. Useful for scripting and
  for resolving short-UUID collisions across roots.
- **`detectHost()` env-probe routing.** The binary best-effort
  identifies the agentic CLI it is running inside via `CLAUDECODE`,
  `CLAUDE_CODE_SSE_PORT`, and `CODEX_*` / `COPILOT_*` / `GITHUB_COPILOT_*`
  prefix scans. All signals are labelled UNCONFIRMED in the source —
  false positives are cheap (a narrower resolve) and false negatives
  fall back to the union resolver.
- **Honest stderr fallback notes.** Bare `push` (no query) now prints
  one stderr line naming which fallback fired:
  - `no current-session signal in <cli>, using latest <cli> session: <short>`
    — host was detected, narrowed to its root.
  - `using --from <cli> override, latest session: <short>` — `--from`
    was explicit, host was not detected or differed.
  - `host not detected, using latest across all clis: <short>` —
    union-resolver fallback.
- **`--to` default is the detected host.** Previously hardcoded to
  `claude`; now matches whichever CLI the binary is running inside
  (falling back to `claude` when undetected).

## [0.5.0] — 2026-04-18

No breaking changes. This release adds cross-machine session handoff via GitHub
Gists, a `docker-engineer` agent, a curl-pipe-bash installer, and a refactored
agent build pipeline.

### Added

- **Cross-machine handoff transport** — `/handoff push`, `pull`, `remote-list`,
  and `doctor` sub-commands let a session started on one machine (Windows/WSL)
  be resumed on another (PopOS / macOS / CI). Default transport uses
  `gh gist`; `--via gist-token` (curl + PAT) and `--via git-fallback` (raw
  git) are documented workarounds for hosts where `gh` is unavailable or
  blocked. Includes a push-side secret-scrubbing pass covering eight token
  patterns, a `handoff-doctor.sh` preflight with per-transport remediation
  blocks, and 80 bats unit tests plus an e2e gist round-trip harness (#46,
  #49).
- **`docker-engineer` agent** — Compose orchestration and runtime ops; covers
  multi-service health, volume binding, network bridge configuration, and
  registry operations (#47).
- **curl-pipe-bash installer** — `curl -sSL .../install.sh | bash` path for
  users who prefer not to use npm. Idempotent; respects `NO_COLOR` (#44).

### Changed

- **Agent build pipeline alignment** — all agents consistently use the
  build-plugin script for template generation; scale-foundation tooling
  refactored to be purely generic (no project-specific references) (#48).

### Documentation

- README surfaces the skills catalog, a quick-taste section, and a revised
  persona framing (quality score raised from 6.1 → 9.6/10 per the README
  assessment) (#45).

## [0.4.0] — 2026-04-17

No breaking changes. This release adds the global-lifecycle CLI
(`dotclaude bootstrap`, `dotclaude sync`), first-class agents, the
taxonomy pipeline (schemas → backfill → search/list/show → build-plugin),
and a broad set of provider and IaC agents.

### Added

- **Global lifecycle CLI** — `dotclaude bootstrap` (set up or refresh
  `~/.claude/`) and `dotclaude sync <pull|status|push>` (update an
  installation). Both are idempotent, support `--json` / `--quiet`
  / `--no-color`, and are registered as subcommands of the umbrella
  `dotclaude` dispatcher alongside the taxonomy commands (#29).
- **First-class agent support** — agents directory, model routing,
  and discovery wired into the plugin (#28). Ships with 21 agents
  across generalist, specialist, and veracity tiers (#40):
  - Kubernetes ecosystem agents + `kubernetes-specialist` skill (#31).
  - AWS, Azure, GCP provider agents + `*-specialist` skills (#32).
  - IaC tool agents (Terraform, Terragrunt, Pulumi, Crossplane) +
    `*-specialist` skills (#33).
  - Generic veracity harness: `data-scientist`, `compliance-auditor`,
    and the `veracity-audit` skill (#41).
- **Taxonomy pipeline** — a four-phase buildout that formalizes the
  skill/agent metadata layer:
  - Phase 1: schemas + index builder + non-breaking CLI (#34).
  - Phase 2: frontmatter backfill + schema tightening (#36).
  - Phase 3: `dotclaude search`, `dotclaude list`, `dotclaude show`
    - governance docs + CI gate (#37).
  - Phase 4: `build-plugin` script + generated plugin templates (#38).
- **Slash commands** — generic `/review-pr` (#22) and `/create-inspection`
  (#23), plus strengthened branch-health gates and mandatory test plans
  in `/review-pr` (#25).
- **Lint pipeline** — `npm run lint` now wires `prettier` and
  `markdownlint-cli2` (#18).

### Changed

- README and CLAUDE.md document the two-path usage model
  (bootstrap vs npm plugin) (#24) and the new `bootstrap` / `sync`
  subcommands (#30).
- CLAUDE.md absorbs the Karpathy behavioral guidelines (#26).
- `dotclaude-agents` spec registered; `.gitignore` cleaned up (#39).
- Agent spec text updated with tier rationale from audit findings (#42).
- CI bumps `actions/upload-artifact` 4.6.2 → 7.0.1 (#13).

### Fixed

- `bootstrap` now links `hooks/` into `~/.claude/hooks/` so
  guard-destructive-git and friends apply globally (#35).
- Patched `js-yaml` prototype pollution (GHSA-mh29-5h37-fv8m) (#27).
- Closed 12 open CodeQL alerts around workflow permissions and
  security (#19).
- Dogfood workflow now uses `PR_ACTOR` (derived from PR author)
  instead of the `GITHUB_ACTOR` builtin, restoring correct bot
  detection (#20, #21).

## [0.3.0] — 2026-04-14

### Breaking

- **Package renamed** from `@kaiohenricunha/harness` → `@dotclaude/dotclaude`.
  Update your `package.json` dependency and all imports.
- **All CLI bins renamed**: `harness-*` → `dotclaude-*` (e.g. `harness-doctor`
  → `dotclaude-doctor`). Update CI workflows, pre-commit hooks, and any scripts
  that invoke them directly.
- **Three env vars renamed**: `HARNESS_DEBUG` → `DOTCLAUDE_DEBUG`,
  `HARNESS_JSON` → `DOTCLAUDE_JSON`, `HARNESS_REPO_ROOT` → `DOTCLAUDE_REPO_ROOT`.
  Note: `HARNESS_CHANGED_FILES` (CI diff input) and `HARNESS_SYNC_SKIP_SECRET_SCAN`
  (sync.sh bypass) are **not** renamed — they remain `HARNESS_*`.
- **Plugin directory** moved from `plugins/harness/` → `plugins/dotclaude/`
  (affects deep imports — use the public barrel `@dotclaude/dotclaude` instead).
- **Spec ID** `harness-core` → `dotclaude-core` (update `Spec ID:` lines in PR
  bodies and any `depends_on_specs` references).

### Changed

- npm scope changed from `@kaiohenricunha` to `@dotclaude` — published under
  the public `dotclaude` npm org.
- Prose and docs de-personalized for a public audience.

## [0.2.0] — 2026-04-14

First public release targeting `npm publish --provenance --access public`.
Productizes the plugin: public Node API barrel, structured-error contract,
umbrella CLI, shell hardening, full bats + vitest coverage, dogfood wiring,
and the docs set consumers need to adopt.

### Added

- **Node API barrel** at `plugins/dotclaude/src/index.mjs` — 24+ named exports
  covering every validator + `ValidationError` + `EXIT_CODES` + `version`.
- **Structured error taxonomy** (`plugins/dotclaude/src/lib/errors.mjs`): every
  validator emits `ValidationError` instances with stable `.code`, `.file`,
  `.pointer`, `.expected`, `.got`, `.hint`, `.category`. Enumerated codes
  (`SPEC_STATUS_INVALID`, `MANIFEST_CHECKSUM_MISMATCH`,
  `COVERAGE_UNCOVERED`, `DRIFT_TEAM_COUNT`, …) are a stable contract —
  renames are breaking.
- **Named `EXIT_CODES`** (`{OK:0, VALIDATION:1, ENV:2, USAGE:64}`) consumed
  by every bin. `64` mirrors BSD `sysexits.h EX_USAGE`.
- **Umbrella `dotclaude` CLI** that dispatches to subcommands:
  `harness validate-specs|validate-skills|check-spec-coverage|check-instruction-drift|detect-drift|doctor|init`.
  Every bin also exists as a standalone — `dotclaude-doctor`, `dotclaude-init`,
  etc.
- **`dotclaude-doctor`** — runs through env, repo, facts, manifest, specs,
  drift, and hook checks and reports `✓/✗/⚠` with exit 0/1/2.
- **`dotclaude-detect-drift`** — wraps `plugins/dotclaude/scripts/detect-branch-drift.mjs`
  so `npx dotclaude-detect-drift` resolves. Fixes the broken
  `plugins/dotclaude/templates/workflows/detect-drift.yml:15` invocation.
- **Universal CLI flags** across every bin: `--help`, `--version`, `--json`,
  `--verbose`, `--no-color`, plus bin-specific flags (`--update`,
  `--project-name`, `--force`, `--target-dir`, …).
- **`--json` output** on every bin and on `validate-settings.sh`, suitable
  for `jq -r '.events[] | …'` CI pipelines.
- **`set -euo pipefail`** across every shipped shell script; ✓/✗/⚠ helpers
  factored into `plugins/dotclaude/scripts/lib/output.sh` and mirrored in
  `src/lib/output.mjs`.
- **Hardened `guard-destructive-git.sh`** — normalizes tab whitespace,
  boundary-anchors `git` tokens, adds blocks for `git branch -D` and
  `git worktree remove --force`, and exposes `BYPASS_DESTRUCTIVE_GIT=1`
  bypass. Exit 2 preserved per Claude Code PreToolUse protocol.
- **`bootstrap.sh --quiet` + `--help`** plus a trailing
  `run 'dotclaude-doctor' to verify install` hint when the bin is on PATH.
- **`sync.sh` secret scan** — literal `_KEY` / `_TOKEN` / `_SECRET` + AWS
  keys + bearer tokens are refused at push time.
  `HARNESS_SYNC_SKIP_SECRET_SCAN=1` is the documented escape hatch.
- **bats suite** at `plugins/dotclaude/tests/bats/` (34 tests) covering every
  hardened shell surface.
- **Coverage gate** — `vitest run --coverage` enforces lines 85 /
  functions 85 / branches 80 / statements 85 via `vitest.config.mjs`.
- **`examples/minimal-consumer/`** — committed post-`dotclaude-init` scaffold.
- **Dogfood**: root `.claude/{settings,skills-manifest}.json`,
  `docs/repo-facts.json`, `docs/specs/dotclaude-core/{spec.json,spec.md}`.
  Every validator exits 0 against the root (see `npm run dogfood`).
- **Docs set**: `LICENSE`, `CHANGELOG.md` (this file), `CONTRIBUTING.md`,
  `CODE_OF_CONDUCT.md`, `docs/{index,quickstart,cli-reference,api-reference,architecture,personas,troubleshooting,upgrade-guide}.md`,
  `docs/adr/`, `plugins/dotclaude/templates/README.md`. README.md and
  `plugins/dotclaude/README.md` rewritten for consumer clarity.
- **Commands** (`.claude/commands/*.md`) get YAML frontmatter matching the
  `skills/*/SKILL.md` schema.

### Changed

- **Public surface** — deep imports from `plugins/dotclaude/src/*.mjs` are no
  longer a supported contract. Use the barrel import.
- **`package.json`** — `"main"` now points at the real barrel; `"exports"`
  field added; three new `"bin"` entries; `"files"` covers
  `plugins/dotclaude/scripts/` so `refresh-worktrees.sh`,
  `detect-branch-drift.mjs`, and `auto-update-manifest.mjs` ship in the
  tarball; version bumped to `0.2.0`.

### Breaking changes (for early adopters of 0.1.x)

- Validator errors are `ValidationError` instances, not strings. Existing
  CI pipelines that `grep` stderr continue to work because
  `ValidationError.prototype.toString()` preserves the
  `"<file>: <message>"` format; pipelines that consume `--json` get the
  structured payload.
- Deep imports (`import { … } from "@dotclaude/dotclaude/src/validate-specs.mjs"`)
  are no longer a supported contract — use the barrel.

## [0.1.0] — 2026-04-13

Retroactive entry. Initial plugin skeleton: spec-harness library, five
validators, template tree, hook, and `test_validate_settings.sh`. Never
published to npm — the first published version is 0.2.0.

## Roadmap

- Marketplace submission for the Claude Code plugin listing.
- `dotclaude upgrade` subcommand to migrate consumer repos across versions.
- `.d.ts` shipping for stronger type inference (via hand-authored declarations
  — TypeScript migration is out of scope per ADR-0002).
