/**
 * local-attest-runner — orchestration with injectable I/O.
 *
 * Every external call (shell, gh, fs) is routed through a `deps` object so
 * the test suite can stub them without touching the real environment. The
 * runner is otherwise a thin shell that wires `local-attest-lib` helpers
 * together in the right order:
 *
 *   1. checkPreconditions — clean tree, branch, PR, head SHA, gh, docker
 *   2. runMatrix          — execute each leg sequentially, capture tails
 *   3. push (optional)    — only after hard legs pass; before posting
 *   4. postAttestComment  — POST a new attestation comment, minimize older ones
 *   5. applyLabel         — best-effort decoration
 *   6. appendAuditLog     — best-effort jsonl line
 *
 * NEVER interpolate untrusted strings (PR titles, branch names, commit bodies)
 * into a shell command. JSON payloads go through `--input -` (stdin) so shell
 * quoting can never break a multiline markdown body.
 *
 * @typedef {object} Deps
 * @property {(cmd: string, opts?: { cwd?: string, env?: Record<string,string>, capture?: boolean }) => { status: number, stdout: string, stderr: string }} run
 * @property {(cmd: string, payload: object) => string} ghApiWithInput
 * @property {(path: string, line: string) => void} appendLog
 * @property {(path: string) => Buffer|string|null} [readFile]  raw read (Buffer in
 *   realDeps; test stubs may return strings), null on any error
 * @property {(path: string, content: string) => void} [writeFile]  utf8 write; used by
 *   the restoreFiles snapshot/restore and to hand scope legs the changed-file list
 * @property {() => string} [makeTempDir]  a fresh private directory for the scope legs'
 *   changed-file list and skip files; absent in a stub, scope legs run in full
 * @property {(dir: string) => void} [removeTempDir]  best-effort removal of that directory
 * @property {(leg: Leg) => Promise<import("./local-attest-lib.mjs").LegResult>} [runLeg]
 *   async leg executor enabling concurrent lanes; absent in a stub, runMatrix
 *   falls back to a promise-wrapped `run`, preserving fully synchronous tests
 * @property {(manifest: import("./attest-run.mjs").RunManifest) => void} [writeRunManifest]  persist the run
 *   manifest; absent in a stub, in which case the run simply records nothing
 * @property {(repoRelativePath: string) => string} [hashFile]  `sha256:<hex>` of a report a leg produced;
 *   throws when unreadable
 * @property {(path: string) => number|null} [mtimeMs]  last-modified time of a
 *   repository path (symlinks followed), null when it does not exist; absent in a
 *   stub, the stale-environment warning is skipped
 * @property {(path: string) => string[]|null} [listDir]  entries of a directory,
 *   null when it cannot be read
 * @property {() => string} hostname
 * @property {(msg: string) => void} log
 * @property {(msg: string) => void} warn
 *
 * @typedef {import("./local-attest-config.mjs").Config} Config
 * @typedef {import("./local-attest-config.mjs").Leg} Leg
 * @typedef {import("./local-attest-lib.mjs").LegResult} LegResult
 * @typedef {import("./local-attest-lib.mjs").Comment} Comment
 *
 * @typedef {object} Preconditions
 * @property {string} branch
 * @property {string} repo
 * @property {string} pr
 * @property {string} headSha
 * @property {string|null} [baseRefName]  the branch this PR targets
 * @property {string|null} [mergeBase]  fork point with the base branch; what the
 *   quality leg's diff was graded against, and null when the base is unfetched
 * @property {string} [configHash]  hash of the governance files at this commit;
 *   the merge gate recomputes it from the base ref, so a pull request that edits
 *   one cannot attest itself
 * @property {{ node?: string, go?: string }|null} [toolchain]  versions measured
 *   against the config pins; null when no pins are configured
 */

import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import { dirname, join } from "node:path";

import {
  ATTEST_MARKER_PREFIX,
  DEFAULT_GOVERNANCE_FILES,
  hashGovernanceFiles,
  isGovernablePath,
} from "./attestation.mjs";
import { warnStaleEnvironments } from "./attest-env-staleness.mjs";
import { createRunManifest, recordLeg, sha256File, writeRunManifest } from "./attest-run.mjs";
import { CHANGED_FILES_ENV, SKIP_FILE_ENV } from "./attest-scope.mjs";
import {
  buildAuditEntry,
  filterMatrix,
  goMajorMinorFromVersion,
  legStatus,
  markSkips,
  renderComment,
  shouldAttest,
  summarizeResults,
  tail,
  toolchainProblems,
} from "./local-attest-lib.mjs";
import { GIT_MAX_BUFFER } from "./lib/limits.mjs";
import { PERM_TO_ASSOC } from "./lib/perm-to-assoc.mjs";

/**
 * Read the governance-file list the merge gate will judge this run against.
 *
 * Deliberately read from `.dotbabel.json` rather than from the local-attest
 * config: `.dotbabel.json` is plain JSON, so the gate can read the base ref's
 * copy with `git show` instead of executing a pull request's JavaScript. The
 * two sides must agree or the hashes differ and the gate blocks — which is the
 * fail-closed direction.
 *
 * @param {Deps} deps
 * @returns {string[]}
 */
/**
 * A plain git ref name: letters, digits, dot, underscore, slash, hyphen.
 *
 * `git check-ref-format` is far more permissive than this — it rejects only
 * spaces, control characters and a short reserved set, so `;`, `&`, `|`, `$`
 * and backticks are all legal in a branch name. Anything reaching a shell here
 * is narrowed to the characters a real branch actually uses.
 */
const REF_NAME_RE = /^[A-Za-z0-9._][A-Za-z0-9._\/-]*$/;

function governanceFileList(deps, rev) {
  try {
    const raw = showAtRev(deps, rev, ".dotbabel.json");
    const parsed = raw === null ? null : JSON.parse(raw);
    const list = parsed?.attestation?.governance_files;
    if (Array.isArray(list) && list.length > 0) return list.map(String);
  } catch {
    // No `.dotbabel.json`, or not parseable: fall back to the default list.
    // A repository with no policy at all still records a hash, which simply
    // never gets compared because the gate is not enforcing.
  }
  return [...DEFAULT_GOVERNANCE_FILES];
}

/**
 * A file's contents at a revision, or null when it does not exist there.
 *
 * `git show`, not the working tree: the merge gate reads the base ref the same
 * way, and hashing committed bytes on both sides is what makes the two hashes
 * comparable at all. It also keeps this off `deps.readFile`, which the
 * `restoreFiles` snapshot owns.
 *
 * @param {Deps} deps
 * @param {string} rev
 * @param {string} path
 * @returns {string|null}
 */
function showAtRev(deps, rev, path) {
  // `deps.run` takes a shell string, and the path comes from `.dotbabel.json` at
  // the revision being attested. An entry the shared predicate refuses is never
  // handed to a shell; it reads as absent, exactly as the gate treats it.
  if (!isGovernablePath(path)) return null;
  const r = deps.run(`git show ${rev}:${path}`, { capture: true });
  return r.status === 0 ? r.stdout : null;
}

/**
 * Hash the governance files as committed at a revision.
 *
 * This is what makes the attestation say which matrix ran, not just that a
 * matrix ran. The gate recomputes the same hash from the BASE ref: if the
 * pull request rewrote a leg's command, or lowered a quality threshold, the
 * two hashes differ and the run cannot authorize its own change.
 *
 * @param {Deps} deps
 * @param {string} rev
 * @returns {string}
 */
function computeConfigHash(deps, rev) {
  return hashGovernanceFiles(
    governanceFileList(deps, rev).map((path) => ({ path, bytes: showAtRev(deps, rev, path) })),
  );
}

/**
 * Build a `Deps` bundle wired to the real environment. Tests construct their
 * own with in-memory recorders instead.
 *
 * @returns {Deps}
 */
export function realDeps() {
  return {
    run(cmd, { cwd, env, capture = false } = {}) {
      const r = spawnSync(cmd, {
        shell: true,
        cwd,
        env: { ...process.env, ...env },
        encoding: "utf8",
        stdio: capture ? "pipe" : ["inherit", "pipe", "pipe"],
        maxBuffer: GIT_MAX_BUFFER,
      });
      return { status: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
    },
    ghApiWithInput(cmd, payload) {
      const r = spawnSync(cmd, {
        shell: true,
        input: JSON.stringify(payload),
        encoding: "utf8",
        stdio: ["pipe", "pipe", "pipe"],
      });
      if (r.status !== 0) {
        throw new Error(`command failed (${r.status}): ${cmd}\n${r.stderr || ""}`);
      }
      return r.stdout;
    },
    appendLog(path, line) {
      appendFileSync(path, line);
    },
    readFile(path) {
      // No encoding: returns a Buffer so restoreFiles round-trips binaries
      // byte-exact. Text consumers (gatherToolchain) coerce with String().
      try {
        return readFileSync(path);
      } catch {
        return null;
      }
    },
    writeFile(path, content) {
      writeFileSync(path, content);
    },
    makeTempDir() {
      return mkdtempSync(join(os.tmpdir(), "local-attest-scope-"));
    },
    removeTempDir(dir) {
      rmSync(dir, { recursive: true, force: true });
    },
    writeRunManifest(manifest) {
      writeRunManifest(process.cwd(), manifest);
    },
    hashFile(repoRelativePath) {
      return sha256File(repoRelativePath);
    },
    // Async leg executor for concurrent lanes. Differences from the sync
    // `run` are deliberate: stdin is "ignore" because two concurrent children
    // cannot share one terminal (a prompting leg should EOF-fail fast, not
    // hang); output is decoded with setEncoding so a UTF-8 sequence straddling
    // a chunk boundary cannot corrupt the failure tail; buffers are bounded
    // 256 KB rolling windows since only tail() output is ever rendered; and
    // the "error" event settles too — Node does not guarantee "close" after a
    // failed spawn (ENOENT cwd, EMFILE), and without it a lane awaits forever.
    runLeg(leg) {
      return new Promise((resolve) => {
        const started = Date.now();
        let settled = false;
        const child = spawn(leg.command, {
          shell: true,
          cwd: leg.cwd,
          env: { ...process.env, ...leg.env },
          stdio: ["ignore", "pipe", "pipe"],
        });
        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");
        const CAP = 256 * 1024;
        let stdout = "";
        let stderr = "";
        const append = (buf, d) => {
          const next = buf + d;
          return next.length > CAP ? next.slice(-CAP) : next;
        };
        const settle = (code) => {
          if (settled) return;
          settled = true;
          resolve({
            name: leg.name,
            mode: leg.mode,
            passed: code === 0,
            durationS: Math.round((Date.now() - started) / 1000),
            tail: tail(`${stdout}\n${stderr}`),
          });
        };
        child.stdout.on("data", (d) => {
          stdout = append(stdout, d);
        });
        child.stderr.on("data", (d) => {
          stderr = append(stderr, d);
        });
        child.on("error", (err) => {
          stderr = append(stderr, `\nspawn failed: ${err.message}\n`);
          settle(-1);
        });
        child.on("close", settle);
      });
    },
    mtimeMs(path) {
      try {
        return statSync(path).mtimeMs;
      } catch {
        return null;
      }
    },
    listDir(path) {
      try {
        return readdirSync(path);
      } catch {
        return null;
      }
    },
    hostname() {
      return os.hostname();
    },
    log(msg) {
      process.stdout.write(msg + "\n");
    },
    warn(msg) {
      process.stderr.write(msg + "\n");
    },
  };
}

/**
 * Run a captured shell command; throws on non-zero with stderr in the message.
 *
 * @param {Deps} deps
 * @param {string} cmd
 * @returns {string}
 */
function capture(deps, cmd) {
  const r = deps.run(cmd, { capture: true });
  if (r.status !== 0) {
    throw new Error(`command failed (${r.status}): ${cmd}\n${r.stderr || ""}`);
  }
  return (r.stdout || "").trim();
}

/**
 * Thrown by {@link checkPreconditions} when the worktree, gh auth, PR
 * resolution, head-SHA match, or Docker check fails. The CLI maps this to
 * exit code 1 ("attestation failure") so callers can distinguish it from
 * environment errors (exit 2).
 */
export class PreconditionError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = "PreconditionError";
    this.code = "LOCAL_ATTEST_PRECONDITION";
  }
}

/**
 * Compare the running toolchain against the config's pins, gathering versions
 * through `deps.run`/`deps.readFile` so tests can stub them.
 *
 * @param {Deps} deps
 * @param {Config} cfg
 * @returns {{ problems: string[], seen: { node?: string, go?: string }|null }}
 *   `problems` — one entry per mismatch or unparseable version;
 *   `seen` — the versions actually measured, recorded in the audit line and
 *   the attestation comment so the certified toolchain is auditable later.
 */
function gatherToolchain(deps, cfg) {
  const pin = cfg.toolchain;
  if (!pin) return { problems: [], seen: null };
  /** @type {Parameters<typeof toolchainProblems>[0]} */
  const inputs = { pin };
  /** @type {{ node?: string, go?: string }} */
  const seen = {};
  if (pin.node !== undefined) {
    const r = deps.run("node --version", { capture: true });
    inputs.nodeVersion = r.status === 0 ? r.stdout.trim().replace(/^v/, "") : "";
    if (inputs.nodeVersion) seen.node = inputs.nodeVersion;
  }
  if (pin.goMod !== undefined) {
    // Probe from the pinned module's directory, not the repo root: with
    // GOTOOLCHAIN=auto the go command answers with the toolchain the module
    // will actually use — the same one the Go legs get via leg.cwd. From the
    // root, an auto-downloaded newer toolchain reads as a false mismatch.
    const rv = deps.run("go version", { capture: true, cwd: dirname(pin.goMod) });
    inputs.goVersionOutput = rv.status === 0 ? rv.stdout : "";
    const parsed = goMajorMinorFromVersion(inputs.goVersionOutput);
    if (parsed) seen.go = parsed;
    // A direct file read, not a shell cat: this module forbids interpolating
    // strings into shell commands, and validateConfig constrains the path the
    // same way auditLogPath is constrained.
    const goModRaw = deps.readFile ? deps.readFile(pin.goMod) : null;
    inputs.goModText = goModRaw === null ? "" : String(goModRaw);
  }
  return { problems: toolchainProblems(inputs), seen };
}

/**
 * The slim precondition set for a diagnostic (`--only`/`--from`) run. A dirty
 * tree, a missing PR, and a diverged HEAD are all fine — iterating on a fix is
 * the entire point, and a diagnostic run is structurally unable to attest
 * (see shouldAttest). Docker and toolchain problems warn instead of failing:
 * the selected legs will say so loudly if they actually needed them.
 *
 * @param {Deps} deps
 * @param {Config} cfg
 */
export function checkDiagnosticPreconditions(deps, cfg) {
  try {
    capture(deps, "git rev-parse --git-dir");
  } catch {
    throw new PreconditionError("not inside a git repository.");
  }
  if (cfg.requireDocker && deps.run("docker info", { capture: true }).status !== 0) {
    deps.warn(
      "WARNING: Docker is not available — legs that need it will fail. " +
        "(config.requireDocker is true; diagnostic runs continue anyway.)",
    );
  }
  for (const p of gatherToolchain(deps, cfg).problems) {
    deps.warn(`WARNING: ${p} (diagnostic run — continuing; an attest run stops here)`);
  }
}

/**
 * Re-assert, after the matrix has run, that the tree still holds exactly what
 * was tested. Preconditions are checked once up front, but the matrix takes
 * minutes — long enough for another agent session, another worktree, or the
 * user in a second terminal to commit onto the same branch.
 *
 * Without this, `execute` would attest the pre-matrix SHA and then
 * `git push` whatever HEAD had become: publishing commits that were never
 * tested, and labelling the PR `ci/local-verified` on a head nobody verified.
 * Observed in practice — a matrix attested one SHA and pushed a different one
 * that had landed during its 441-second test leg.
 *
 * @param {Deps} deps
 * @param {Preconditions} pre
 * @returns {void}
 * @throws {PreconditionError} when HEAD moved or the tree became dirty
 */
export function verifyHeadUnchanged(deps, pre) {
  const headNow = capture(deps, "git rev-parse HEAD");
  if (headNow !== pre.headSha) {
    throw new PreconditionError(
      `HEAD moved while the matrix was running: tested ${pre.headSha.slice(0, 8)}, ` +
        `now ${headNow.slice(0, 8)}.\n` +
        "Nothing was posted, pushed, or labelled — the results describe a commit that is no " +
        "longer checked out. Another writer touched this branch; re-run to attest the new head.",
    );
  }

  const dirty = capture(deps, "git status --porcelain");
  if (dirty !== "") {
    throw new PreconditionError(
      "The working tree became dirty while the matrix was running:\n" +
        `${dirty}\n` +
        "Nothing was posted, pushed, or labelled — the matrix tested a tree that does not " +
        "match the commit it would attest. Clean the tree and re-run.",
    );
  }
}

/**
 * POSIX single-quote a path so copy-pasted advice survives spaces and shell
 * metacharacters. `validateConfig` constrains restoreFiles to relative, `..`-free
 * paths and nothing else, so a space makes the printed command silently wrong and
 * a `;` makes it actively dangerous when pasted.
 *
 * @param {string} f
 * @returns {string}
 */
const shQuote = (f) => (/^[A-Za-z0-9._/-]+$/.test(f) ? f : `'${f.replaceAll("'", `'\\''`)}'`);

/**
 * Explain a dirty tree, and name the one cause the operator cannot otherwise
 * diagnose.
 *
 * requireClean runs BEFORE the restoreFiles snapshot, which creates a trap: if a
 * previous run died between seeding and restoring — Ctrl-C, a crash, a killed
 * terminal — the seeded files are still in the tree, and every subsequent run
 * aborts here without ever reaching the code that would put them back. The
 * generic "commit or stash your changes" is actively misleading then: these are
 * machine-written fixture stubs, and committing them is the failure mode the
 * whole restore mechanism exists to prevent.
 *
 * Interrupts are handled now (see installInterruptRestore), so this should only
 * be reachable after a SIGKILL or a power loss. It stays because "should only"
 * is not "cannot".
 *
 * @param {string} dirty  `git status --porcelain` output
 * @param {string[]} restoreFiles
 * @returns {string}
 */
export function dirtyTreeMessage(dirty, restoreFiles) {
  const base =
    "worktree is not clean — commit or stash your changes before attesting.\n" +
    "The attestation must certify the exact tree that gets pushed.\n\n" +
    dirty;
  if (restoreFiles.length === 0) return base;

  // Porcelain v1 is "XY <path>", but capture() trims, so the FIRST line arrives
  // with its leading status column already stripped (" M f" -> "M f"). Strip the
  // status by pattern, never by column index: a fixed slice(3) mis-parses that
  // first line into "rc/matches.js" and the check silently degrades to generic.
  //
  // The rename split is GATED on an R/C status. Splitting on " -> " for every
  // line lets a file whose NAME contains " -> " parse to its own suffix, and a
  // suffix equal to a restoreFiles entry would fire this check on a tree it does
  // not manage — the one direction a gate that prints a destructive command must
  // never fail in. An unparseable line is kept verbatim so it cannot compare
  // equal to a managed path.
  const entries = dirty
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const m = /^\s*([A-Z?!ADMRCU ]{1,2})\s+/.exec(line);
      if (!m) return { status: "", path: line };
      const rest = line.slice(m[0].length);
      const renamed = m[1].includes("R") || m[1].includes("C");
      const arrow = renamed ? rest.indexOf(" -> ") : -1;
      return {
        status: m[1],
        path: (arrow === -1 ? rest : rest.slice(arrow + 4)).replace(/^"|"$/g, ""),
      };
    });

  const managed = new Set(restoreFiles);
  if (entries.length === 0 || !entries.every((e) => managed.has(e.path))) return base;

  // Only the paths actually dirty, never the whole managed list — a destructive
  // command must not reach past the evidence for it.
  const tracked = entries.filter((e) => !e.status.includes("?")).map((e) => e.path);
  const untracked = entries.filter((e) => e.status.includes("?")).map((e) => e.path);

  // restoreRestoreFiles never recreates an absent file, so a leg that CREATES a
  // managed path leaves it untracked — and `git restore` cannot remove that.
  const lines = [];
  if (tracked.length > 0) {
    lines.push(`    git restore -- ${tracked.map(shQuote).join(" ")}`);
  }
  if (untracked.length > 0) {
    lines.push(`    git clean -f -- ${untracked.map(shQuote).join(" ")}`);
  }

  return (
    base +
    "\n\nEvery dirty path above is one this config's `restoreFiles` manages, so a\n" +
    "previous run may have died before it could restore them. If you did not edit\n" +
    "these yourself they are machine-written fixture stubs — do not commit them.\n\n" +
    "Check before you discard; neither command is undoable:\n\n" +
    `    git diff -- ${tracked.concat(untracked).map(shQuote).join(" ")}\n` +
    lines.join("\n") +
    "\n"
  );
}

/**
 * @param {Deps} deps
 * @param {Config} cfg
 * @param {{ prOverride?: string|null }} [opts]
 * @returns {Preconditions}
 */
export function checkPreconditions(deps, cfg, opts = {}) {
  let branch;
  try {
    branch = capture(deps, "git rev-parse --abbrev-ref HEAD");
  } catch {
    throw new PreconditionError("not inside a git repository.");
  }
  if (branch === "HEAD") {
    throw new PreconditionError("detached HEAD — check out the PR branch before attesting.");
  }

  if (cfg.requireClean) {
    const dirty = capture(deps, "git status --porcelain");
    if (dirty !== "") {
      throw new PreconditionError(dirtyTreeMessage(dirty, cfg.restoreFiles ?? []));
    }
  }

  if (deps.run("gh auth status", { capture: true }).status !== 0) {
    throw new PreconditionError("gh is not authenticated — run `gh auth login`.");
  }

  const repo = capture(deps, "gh repo view --json nameWithOwner --jq .nameWithOwner");

  let pr = opts.prOverride ?? null;
  if (!pr) {
    try {
      pr = capture(deps, "gh pr view --json number --jq .number");
      if (!pr) throw new Error("no PR number");
    } catch {
      throw new PreconditionError(`no open PR for branch ${branch} — pass --pr <N> explicitly.`);
    }
  }

  const headSha = capture(deps, "git rev-parse HEAD");
  const prHeadSha = capture(deps, `gh pr view ${pr} --json headRefOid --jq .headRefOid`);
  if (headSha !== prHeadSha) {
    throw new PreconditionError(
      `local HEAD (${headSha.slice(0, 8)}) differs from PR #${pr} head (${prHeadSha.slice(0, 8)}).\n` +
        "Push or pull so they match before attesting.",
    );
  }

  if (cfg.requireDocker && deps.run("docker info", { capture: true }).status !== 0) {
    throw new PreconditionError(
      "Docker is not available — config.requireDocker is true. Start Docker and retry.",
    );
  }

  // Toolchain pins are fail-closed on an attest run: the attestation claims
  // "CI would pass", and a matrix run on a different Node or Go than CI uses
  // certifies a run CI would never perform. Diagnostic runs warn instead
  // (checkDiagnosticPreconditions) — iterating on the wrong toolchain is the
  // operator's business until they try to attest with it.
  const toolchain = gatherToolchain(deps, cfg);
  if (toolchain.problems.length > 0) {
    throw new PreconditionError(
      "toolchain mismatch — the attestation must certify the toolchain CI runs on:\n  " +
        toolchain.problems.join("\n  "),
    );
  }

  // Trust list mismatch is a warning, not a failure: a non-trusted user can
  // still iterate; their attestation just won't skip CI. The skill prints
  // the warning once at the start of the run so it's loud.
  try {
    const me = capture(deps, "gh api user --jq .login");
    const ownerAssoc = capture(
      deps,
      `gh api repos/${repo}/collaborators/${me}/permission --jq .permission`,
    ).toUpperCase();
    const mapped = PERM_TO_ASSOC[ownerAssoc] ?? ownerAssoc;
    if (!cfg.trustedAssociations.includes(mapped)) {
      deps.warn(
        `WARNING: you (${me}) have permission ${ownerAssoc} on ${repo}, which is not in the configured trust list (${cfg.trustedAssociations.join(", ")}). The CI gate will not honor this attestation.`,
      );
    }
  } catch {
    // Permission probe is a courtesy — never block on it.
  }

  // What the merge gate needs to judge this run later, captured now so the
  // payload names the same tree the matrix is about to grade.
  //
  // The merge base, not the base branch tip: the quality profile grades a
  // diff, and the fork point is what defines that diff. It does not move when
  // the trunk gains commits, so recording it cannot invalidate an attestation
  // every time something else merges. Best-effort — an unfetched base leaves
  // it null, and the gate simply has one fewer thing to check.
  const baseRefName = (() => {
    try {
      return capture(deps, `gh pr view ${pr} --json baseRefName --jq .baseRefName`);
    } catch {
      return "";
    }
  })();
  let mergeBase = null;
  // Validate before interpolating: `baseRefName` is remote data from the API,
  // `deps.run` executes with a shell, and git ref names permit `;`, `&`, `|`,
  // `$` and backticks. This file's own header rule forbids exactly this.
  if (REF_NAME_RE.test(baseRefName)) {
    const r = deps.run(`git merge-base HEAD origin/${baseRefName}`, { capture: true });
    if (r.status === 0) mergeBase = r.stdout.trim() || null;
  } else if (baseRefName) {
    deps.warn(`WARNING: refusing to use base ref name ${JSON.stringify(baseRefName)} — not a plain ref name.`);
  }

  return {
    branch,
    repo,
    pr,
    headSha,
    baseRefName: baseRefName || null,
    mergeBase,
    configHash: computeConfigHash(deps, headSha),
    toolchain: toolchain.seen,
  };
}

/**
 * Begin the run manifest for a full attest run and return the per-leg recorder.
 *
 * Returns null when the caller supplied no way to persist one (a stub, or a
 * third-party Deps that predates this) — absence is a no-op, never an error.
 *
 * Everything here is best-effort BY DESIGN. The manifest is an optimisation:
 * losing it costs a later leg a re-run. A failed write must therefore never
 * turn a green matrix red, so it warns and carries on. Correctness lives on the
 * reading side, which refuses anything it cannot prove is about this exact tree.
 *
 * A leg's declared reports are hashed only if it PASSED. A failed leg's output
 * describes a run nobody should build on, and recording its hash would let a
 * later leg "verify" a report from a broken run.
 *
 * @param {Deps} deps
 * @param {Preconditions} pre
 * @returns {{ onLeg: (leg: Leg, result: LegResult) => void }|null}
 */
function startRunManifest(deps, pre) {
  if (typeof deps.writeRunManifest !== "function") return null;
  let manifest = createRunManifest({ headSha: pre.headSha });
  const persist = () => {
    try {
      deps.writeRunManifest(manifest);
    } catch (err) {
      deps.warn(`WARNING: could not write the run manifest (later legs will re-run instead of reusing): ${err?.message ?? err}`);
    }
  };
  // Written empty first, so a manifest left over from an earlier run at the
  // same commit cannot survive into this one and vouch for legs that have not
  // run yet.
  persist();
  return {
    onLeg(leg, result) {
      const status = legStatus(result);
      const produces = [];
      if (status === "pass" && Array.isArray(leg.produces) && typeof deps.hashFile === "function") {
        for (const path of leg.produces) {
          try {
            produces.push({ path, sha256: deps.hashFile(path) });
          } catch {
            // Unhashable: leave it out. The reader then finds the report was
            // never produced and runs the tool itself.
          }
        }
      }
      manifest = recordLeg(manifest, { name: leg.name, mode: leg.mode, status, produces });
      persist();
    },
  };
}

/**
 * The one-line reason a scope leg wrote to its skip file, or "" when it wrote
 * none (no file, unreadable, or blank).
 *
 * @param {Deps} deps
 * @param {string} path
 * @returns {string}
 */
function readSkipReason(deps, path) {
  const raw = deps.readFile ? deps.readFile(path) : null;
  return raw === null || raw === undefined ? "" : String(raw).trim().split("\n")[0];
}

/**
 * The PR's changed files from the paginated Files API, renamed-from paths
 * included, or null when the list is unknown.
 *
 * One call serves every diff decision: `when`/`skipWhenDiffOnly` and the
 * `scope: true` legs (the paginated endpoint, not `gh pr view --json files`,
 * which caps at 100 files and would silently mis-classify a large PR).
 * Fail-open: null runs everything — running too much is safe, an attested PR
 * skipping too much is not.
 *
 * @param {Deps} deps
 * @param {Preconditions} pre
 * @returns {string[]|null}
 */
function fetchChangedFiles(deps, pre) {
  // JSON output (not newline-splitting, which would fragment a legal
  // newline-bearing path into non-matching pieces) plus a count cross-check
  // against the PR's own changedFiles total: the Files endpoint silently caps
  // at 3000 files, and a truncated list would bias every diff rule toward
  // skipping \u2014 the one direction this design must never fail in.
  try {
    const raw = capture(
      deps,
      `gh api repos/${pre.repo}/pulls/${pre.pr}/files --paginate --jq '[.[] | [.filename, .previous_filename]]'`,
    );
    // One entry per changed file: [filename, previous_filename|null]. A plain
    // string entry is accepted too.
    const entries = raw
      .split("\n")
      .filter(Boolean)
      .flatMap((page) => JSON.parse(page));
    const declared = Number(capture(deps, `gh pr view ${pre.pr} --json changedFiles --jq .changedFiles`));
    if (!Number.isFinite(declared) || declared !== entries.length || declared >= 3000) {
      deps.warn(
        `WARNING: PR file list looks incomplete (parsed ${entries.length}, PR declares ${declared}) \u2014 running every leg to be safe.`,
      );
      return null;
    }
    // A renamed file's old path is part of the change too: a leg that tests
    // the old module, or a rule that matches it, must still see it.
    const paths = entries.flatMap((e) => (Array.isArray(e) ? e : [e])).filter((p) => typeof p === "string" && p !== "");
    return [...new Set(paths)];
  } catch {
    deps.warn("WARNING: could not read the PR file list \u2014 running every leg to be safe.");
    return null;
  }
}

/**
 * Hand every `scope: true` leg the PR's changed-file list and its own skip
 * file. Without a list, or without a place to write it, the legs get neither
 * and run in full (fail-open). Legs a diff rule already skipped are left alone.
 *
 * @param {Deps} deps
 * @param {Leg[]} matrix
 * @param {string[]|null} changedFiles
 * @returns {{ matrix: Leg[], dir: string|null }}
 */
function attachScope(deps, matrix, changedFiles) {
  if (changedFiles === null || changedFiles.length === 0 || typeof deps.makeTempDir !== "function") {
    return { matrix, dir: null };
  }
  let dir;
  try {
    dir = deps.makeTempDir();
    const list = join(dir, "changed-files.json");
    deps.writeFile(list, JSON.stringify(changedFiles));
    return {
      dir,
      matrix: matrix.map((leg, i) => {
        if (leg.scope !== true || leg.skipped) return leg;
        const skipFile = join(dir, `skip-${i}`);
        return { ...leg, scopeSkipFile: skipFile, env: { ...leg.env, [CHANGED_FILES_ENV]: list, [SKIP_FILE_ENV]: skipFile } };
      }),
    };
  } catch (err) {
    deps.warn(`WARNING: could not hand scope legs the changed-file list \u2014 they run in full: ${err?.message ?? err}`);
    if (dir) removeScopeDir(deps, dir);
    return { matrix, dir: null };
  }
}

/**
 * Best-effort removal of the scope directory.
 *
 * @param {Deps} deps
 * @param {string|null} dir
 */
function removeScopeDir(deps, dir) {
  if (!dir || typeof deps.removeTempDir !== "function") return;
  try {
    deps.removeTempDir(dir);
  } catch {
    // A leftover temp directory is untidy, never wrong.
  }
}

/**
 * Execute the matrix as concurrent lanes: legs sharing a `lane` run serially
 * in matrix order; distinct lanes run in parallel; legs without a lane share
 * one default lane, so a lane-less matrix is fully sequential. Results are
 * preallocated by matrix index — the summary, comment table, and audit line
 * keep config order regardless of completion order. Output is tailed at 10
 * lines so large logs don't bloat the result struct.
 *
 * With `failFast`, a hard failure stops launching further legs; the remainder
 * are recorded as `{ notRun: true, passed: false }` — fail-closed for any
 * consumer that forgets to check `notRun`, and never mistakable for a pass.
 * Advisory failures never trip the abort: they cannot block an attestation,
 * so stopping the run on one would only cost information.
 *
 * @param {Deps} deps
 * @param {Leg[]} matrix
 * @param {{ failFast?: boolean, onLeg?: (leg: Leg, result: LegResult) => void }} [opts]
 *   `onLeg` is called as each leg SETTLES, not after the whole matrix, so a later
 *   leg in the same run can read what an earlier one produced.
 * @returns {LegResult[]}
 */
export async function runMatrix(deps, matrix, { failFast = false, onLeg } = {}) {
  /** @type {import("./local-attest-lib.mjs").LegResult[]} */
  const results = new Array(matrix.length);
  let aborted = false;
  // Stubs without an async executor fall back to the sync run, promise-wrapped
  // — a lane-less matrix then behaves byte-for-byte like the sequential runner.
  const runLeg =
    deps.runLeg ??
    (async (leg) => {
      const started = Date.now();
      const r = deps.run(leg.command, { cwd: leg.cwd, env: leg.env });
      return {
        name: leg.name,
        mode: leg.mode,
        passed: r.status === 0,
        durationS: Math.round((Date.now() - started) / 1000),
        tail: tail(`${r.stdout || ""}\n${r.stderr || ""}`),
      };
    });

  const lanes = [...new Set(matrix.map((l) => l.lane ?? ""))];
  const runLane = async (lane) => {
    for (let i = 0; i < matrix.length; i += 1) {
      const leg = matrix[i];
      if ((leg.lane ?? "") !== lane) continue;
      // Skipped before aborted: a diff-skipped leg stays honestly "skipped"
      // even after a fail-fast trip — it was never going to run.
      if (leg.skipped) {
        results[i] = {
          name: leg.name,
          mode: leg.mode,
          passed: true,
          skipped: true,
          durationS: 0,
          tail: "",
        };
        deps.log(`--- ${leg.name}: SKIPPED (diff-scoped; the matching CI job skips too)`);
        onLeg?.(leg, results[i]);
        continue;
      }
      if (aborted) {
        results[i] = {
          name: leg.name,
          mode: leg.mode,
          passed: false,
          notRun: true,
          durationS: 0,
          tail: "",
        };
        deps.log(`--- ${leg.name}: NOT RUN (fail-fast)`);
        onLeg?.(leg, results[i]);
        continue;
      }
      deps.log(`\n=== ${leg.name} (${leg.mode}) ===`);
      const r = await runLeg(leg);
      // A scope leg that exited 0 after writing a reason found nothing of the
      // PR in its scope. A non-zero exit stays a failure whatever it wrote.
      const scopeReason = r.passed && leg.scopeSkipFile ? readSkipReason(deps, leg.scopeSkipFile) : "";
      if (scopeReason) {
        results[i] = { ...r, skipped: true };
        deps.log(`--- ${leg.name}: SKIPPED (out of scope: ${scopeReason})`);
        onLeg?.(leg, results[i]);
        continue;
      }
      results[i] = r;
      deps.log(`--- ${leg.name}: ${r.passed ? "PASS" : "FAIL"} (${r.durationS}s)`);
      if (!r.passed) deps.log(r.tail);
      onLeg?.(leg, r);
      if (failFast && !r.passed && leg.mode === "hard") {
        aborted = true;
        deps.log(`fail-fast: ${leg.name} failed \u2014 remaining legs will not run.`);
      }
    }
  };

  // allSettled, not all: a rejecting consumer-supplied runLeg must not unwind
  // the caller while sibling lanes still have live children — the matrix must
  // be quiescent before execute's restore runs. A rejected lane's unfilled
  // slots become hard-failed records, which shouldAttest rejects.
  const settled = await Promise.allSettled(lanes.map(runLane));
  for (const outcome of settled) {
    if (outcome.status === "rejected") {
      deps.warn(`WARNING: a lane rejected: ${outcome.reason?.message ?? outcome.reason}`);
    }
  }
  for (let i = 0; i < matrix.length; i += 1) {
    if (!results[i]) {
      results[i] = {
        name: matrix[i].name,
        mode: matrix[i].mode,
        passed: false,
        durationS: 0,
        tail: "lane rejected before this leg settled",
      };
    }
  }
  return results;
}

/**
 * Post the attestation comment and minimize this tool's older ones.
 *
 * Deliberately post-then-minimize rather than the PATCH-in-place upsert this
 * used to do (OPS-4, extended to attestation evidence). The merge gate now
 * treats an attestation as authorization to skip verification, and it refuses
 * an edited comment — a comment whose text is not the text the tool wrote is
 * not evidence. Under the old behaviour every attestation after a pull
 * request's first one was an edit, so the trust rule and the publication
 * model contradicted each other and the second attestation on any pull
 * request would have been refused.
 *
 * Only this tool's own comments are minimized: the author filter is the
 * authenticated login, so a collaborator's attestation is left alone rather
 * than hidden by someone else's run.
 *
 * Always sends the body via stdin (`gh api --input -`) so multiline markdown
 * cannot be mangled by shell quoting.
 *
 * @param {Deps} deps
 * @param {{ repo: string, pr: string|number, body: string }} args
 * @returns {{ kind: "post", minimized: number }}
 */
export function postAttestComment(deps, { repo, pr, body }) {
  let mine = "";
  try {
    mine = capture(deps, "gh api user --jq .login");
  } catch {
    // Without a login the minimize step is skipped rather than guessed at.
    // A stale visible comment is untidy; hiding someone else's is worse.
  }

  const raw = capture(deps, `gh api repos/${repo}/issues/${pr}/comments --paginate`);
  /** @type {Comment[]} */
  const comments = JSON.parse(raw || "[]");
  const older = mine
    ? comments.filter(
        (c) => c && c.user?.login === mine && typeof c.body === "string" && c.body.includes(ATTEST_MARKER_PREFIX),
      )
    : [];

  deps.ghApiWithInput(`gh api --method POST repos/${repo}/issues/${pr}/comments --input -`, {
    body,
  });

  let minimized = 0;
  for (const comment of older) {
    if (!comment.node_id) continue;
    // Best-effort: a failed minimize leaves a superseded comment visible, and
    // that is cosmetic. The gate matches on the head SHA, so an older comment
    // can never be mistaken for current evidence.
    const r = deps.run(
      "gh api graphql -f " +
        "'query=mutation($id: ID!) { minimizeComment(input: {subjectId: $id, classifier: OUTDATED}) " +
        "{ minimizedComment { isMinimized } } }' " +
        `-F id=${comment.node_id}`,
      { capture: true },
    );
    if (r.status === 0) minimized += 1;
  }

  deps.log(`Posted a new attestation comment and minimized ${minimized} older one(s).`);
  return { kind: "post", minimized };
}

/**
 * Create the label if it does not exist, then attach it to the PR. Both
 * sub-steps are best-effort: label-already-exists is ignored, and attach
 * failure warns but does not abort.
 *
 * @param {Deps} deps
 * @param {{ repo: string, pr: string|number, label: string }} args
 */
export function applyLabel(deps, { repo, pr, label }) {
  deps.run(
    `gh label create ${label} --repo ${repo} --color BFD4F2 ` +
      `--description "Local CI attestation posted; remote CI jobs may skip"`,
    { capture: true },
  );
  const r = deps.run(`gh pr edit ${pr} --add-label ${label}`, { capture: true });
  if (r.status !== 0) {
    deps.warn(`WARNING: could not apply ${label} label (non-fatal): ${r.stderr || ""}`);
  } else {
    deps.log(`Applied ${label} label.`);
  }
}

/**
 * Append one JSONL line to the audit log. Best-effort: an unwritable log must
 * never flip a green attest into a crash, nor mask the real exit code on a
 * failure path — but it warns, because once the log is the failure record,
 * silence is a bug.
 *
 * Everything besides `auditLogPath` flows through to `buildAuditEntry`.
 *
 * @param {Deps} deps
 * @param {{ auditLogPath: string } & Parameters<typeof buildAuditEntry>[0]} args
 */
export function appendAuditLog(deps, { auditLogPath, ...entryInput }) {
  try {
    const entry = buildAuditEntry(entryInput);
    deps.appendLog(auditLogPath, JSON.stringify(entry) + "\n");
  } catch (err) {
    deps.warn(`WARNING: audit log append failed (non-fatal): ${err.message || err}`);
  }
}

/**
 * Snapshot the config's restoreFiles through deps.readFile. A null entry means
 * the file was absent — restore will not create it.
 *
 * @param {Deps} deps
 * @param {string[]} paths
 * @returns {Map<string, string|null>}
 */
export function snapshotRestoreFiles(deps, paths) {
  const snap = new Map();
  for (const rel of paths) {
    snap.set(rel, deps.readFile ? deps.readFile(rel) : null);
  }
  return snap;
}

/**
 * Put the snapshot back, byte for byte, through deps.writeFile. Restores only
 * files a leg actually changed, never creates an absent file, and never
 * touches anything outside the snapshot. Runs in execute's finally BEFORE the
 * post-matrix head recheck — otherwise the recheck aborts every run on the
 * matrix's own writes.
 *
 * @param {Deps} deps
 * @param {Map<string, string|null>} snap
 * @returns {string[]} the paths actually restored
 */
export function restoreRestoreFiles(deps, snap) {
  const same = (a, b) => {
    if (a === null || b === null) return false;
    if (typeof a === "string" || typeof b === "string") return String(a) === String(b);
    return a.equals(b);
  };
  const restored = [];
  for (const [rel, before] of snap) {
    // A null SNAPSHOT means the file did not exist before the matrix — never
    // create it. A null CURRENT read means a leg deleted it — that is the
    // mutation the operator most wants undone, so restore it.
    if (before === null) continue;
    const now = deps.readFile ? deps.readFile(rel) : null;
    if (same(now, before)) continue;
    if (deps.writeFile) {
      deps.writeFile(rel, before);
      restored.push(rel);
    }
  }
  return restored;
}

/**
 * Restore the seeded files if the process is interrupted.
 *
 * Without this, the snapshot/restore contract has a hole exactly the width of a
 * Ctrl-C: `safeRestore` lives in a `finally`, and a SIGINT terminates the
 * process before any `finally` runs. The matrix takes minutes, most of it in the
 * seeding e2e legs, so the interrupt window is most of the run. What the
 * operator is left with is a tree full of fixture stubs and no log line saying
 * so — and, before dirtyTreeMessage, no way to tell that from their own edits.
 *
 * Restore is idempotent (it compares before writing), so running in the handler
 * and again in the `finally` is harmless.
 *
 * Limitation worth knowing: the handler restores and exits, but it does not stop
 * the matrix's children — `runLeg` spawns them without `detached` and keeps no
 * handle. A terminal Ctrl-C reaches the whole foreground process group, so the
 * legs are dying too and the restore sticks. A SIGTERM delivered to the runner
 * alone (`kill <pid>`, a supervisor, an IDE stop button) does not: an orphaned
 * seeding leg can re-write the files just restored, and the "Restored N seeded
 * file(s)" line then overstates what happened. Killing the tracked children
 * first, or moving to a cancellation model, is the fuller fix.
 *
 * Injectable hooks: `process` is the default, but tests drive it directly rather
 * than raising real signals at the test runner.
 *
 * @param {Deps} deps
 * @param {Map<string, Buffer|string|null>} snapshot
 * @param {{on?: Function, off?: Function, exit?: Function}} [hooks]
 * @returns {() => void} dispose — removes the handlers
 */
export function installInterruptRestore(deps, snapshot, hooks = {}) {
  const on = hooks.on ?? process.on.bind(process);
  const off = hooks.off ?? process.off.bind(process);
  const exit = hooks.exit ?? process.exit.bind(process);

  // 128 + signal number, the convention a shell reports for a signal death.
  const EXIT_CODE = { SIGINT: 130, SIGTERM: 143 };
  const handlers = [];

  for (const sig of ["SIGINT", "SIGTERM"]) {
    const handler = () => {
      deps.warn(`\nInterrupted (${sig}) — restoring seeded files before exit.`);
      safeRestore(deps, snapshot);
      exit(EXIT_CODE[sig]);
    };
    handlers.push([sig, handler]);
    on(sig, handler);
  }

  return () => {
    for (const [sig, handler] of handlers) off(sig, handler);
  };
}

/**
 * Guarded restore wrapper. A restore failure (read-only file, removed parent
 * dir) must never replace the matrix's own exception or skip the audit line —
 * it warns instead, and the unrestored file then surfaces as a dirty tree in
 * verifyHeadUnchanged: fail-closed, correctly diagnosed, still audited.
 *
 * @param {Deps} deps
 * @param {Map<string, Buffer|string|null>} snapshot
 */
function safeRestore(deps, snapshot) {
  try {
    const restored = restoreRestoreFiles(deps, snapshot);
    if (restored.length > 0) {
      deps.log(`Restored ${restored.length} seeded file(s): ${restored.join(", ")}`);
    }
  } catch (err) {
    deps.warn(
      `WARNING: restoring seeded files failed (${err?.message ?? err}) — ` +
        "the head recheck will flag any residue as a dirty tree.",
    );
  }
}

const SUMMARY_LABELS = {
  pass: "PASS",
  fail: "FAIL",
  "advisory-fail": "fail (advisory)",
  skipped: "SKIPPED (diff-scoped)",
  "not-run": "NOT RUN (fail-fast)",
};

/**
 * @param {Deps} deps
 * @param {LegResult[]} results
 */
function printSummary(deps, results) {
  deps.log("\n========== Summary ==========");
  for (const r of results) {
    deps.log(`  ${r.name.padEnd(28)} ${SUMMARY_LABELS[legStatus(r)]} (${r.durationS}s)`);
  }
}

/**
 * End-to-end orchestration. Two mutually exclusive shapes:
 *
 * Attest run (default): preconditions → matrix → head recheck → comment →
 * push (optional) → label → audit. Posting is structurally gated on
 * `shouldAttest` — a partial or failed run cannot reach it.
 *
 * Diagnostic run (`only`/`from` set): slim preconditions (dirty tree fine,
 * no PR needed) → filtered matrix → audit. Never posts, labels, or pushes;
 * exits 1 on ANY selected-leg failure, advisory included, because there is
 * no gate to grade against and `--only knip` exiting 0 on a knip failure
 * would be useless in a shell loop.
 *
 * Audit invariant: every run whose matrix settles writes exactly one JSONL
 * line, tagged `result: attested | hard-fail | head-moved | push-fail |
 * post-fail | dry-run | diagnostic`. Precondition failures write nothing —
 * no matrix ran, and there may not even be a resolved PR or SHA to key on.
 *
 * @param {Deps} deps
 * @param {Config} cfg
 * @param {{ prOverride?: string|null, push: boolean, dryRun: boolean,
 *           only?: string[], from?: string|null, failFast?: boolean, full?: boolean }} flags
 *   `full`: the on-demand full run — every `when`, `skipWhenDiffOnly` and
 *   `scope` is ignored and no leg receives the changed-file list
 * @returns {{ ok: boolean, body: string, results: LegResult[], pre: Preconditions|null, exitCode: number }}
 */
export async function execute(deps, cfg, flags) {
  const only = flags.only ?? [];
  const from = flags.from ?? null;
  const failFast = flags.failFast === true;
  const diagnostic = only.length > 0 || from !== null;
  const auditFlags = { only, from, failFast, push: flags.push, dryRun: flags.dryRun === true, full: flags.full === true };

  if (diagnostic) {
    const matrix = filterMatrix(cfg.matrix, { only, from });
    checkDiagnosticPreconditions(deps, cfg);
    let dirty = true;
    let headSha = null;
    try {
      dirty = capture(deps, "git status --porcelain") !== "";
      headSha = capture(deps, "git rev-parse HEAD");
    } catch {
      // Best-effort context for the audit line only.
    }
    deps.log(
      `Diagnostic run: ${matrix.length} of ${cfg.matrix.length} leg(s) — attestation disabled.`,
    );

    // The fix-retry loop hits the seeding legs hardest — restore here too.
    const diagSnapshot = snapshotRestoreFiles(deps, cfg.restoreFiles ?? []);
    const disposeDiagGuard = installInterruptRestore(deps, diagSnapshot);
    let results;
    try {
      results = await runMatrix(deps, matrix, { failFast });
    } finally {
      disposeDiagGuard();
      safeRestore(deps, diagSnapshot);
    }
    printSummary(deps, results);
    const { advisoryFails } = summarizeResults(results);
    appendAuditLog(deps, {
      auditLogPath: cfg.auditLogPath,
      result: "diagnostic",
      pr: flags.prOverride ?? null,
      sha: headSha,
      hostname: deps.hostname(),
      advisoryFails: advisoryFails.map((r) => r.name),
      results,
      flags: auditFlags,
      dirty,
    });

    const failed = results.filter((r) => !r.notRun && !r.passed);
    if (failed.length > 0) {
      deps.warn(`\n${failed.length} leg(s) failed: ${failed.map((r) => r.name).join(", ")}.`);
      deps.warn("Diagnostic run — nothing was posted, labelled, or pushed.");
      return { ok: false, body: "", results, pre: null, exitCode: 1 };
    }
    deps.log(
      "\nAll selected legs passed. Diagnostic runs never attest — run a full attest before relying on the CI skip.",
    );
    return { ok: true, body: "", results, pre: null, exitCode: 0 };
  }

  const pre = checkPreconditions(deps, cfg, { prOverride: flags.prOverride });
  deps.log(`Attesting PR #${pre.pr} (${pre.repo}) at ${pre.headSha.slice(0, 8)}.`);

  // Diff rules and scope legs share one changed-file list. `--full` is the
  // on-demand full run: it ignores both, fetches nothing, and runs every leg
  // in full.
  const full = flags.full === true;
  let matrix = cfg.matrix;
  let scopeDir = null;
  const usesDiffRules = !full && cfg.matrix.some((l) => l.when || l.skipWhenDiffOnly);
  const usesScope = !full && cfg.matrix.some((l) => l.scope === true);
  if (full) deps.log("--full: every leg runs in full; diff rules and leg scoping are ignored.");
  if (usesDiffRules || usesScope) {
    const changedFiles = fetchChangedFiles(deps, pre);
    if (usesDiffRules) {
      matrix = markSkips(cfg.matrix, changedFiles);
      const skippedNames = matrix.filter((l) => l.skipped).map((l) => l.name);
      if (skippedNames.length > 0) {
        deps.log(`Diff rules skip ${skippedNames.length} leg(s): ${skippedNames.join(", ")}`);
      }
    }
    if (usesScope) ({ matrix, dir: scopeDir } = attachScope(deps, matrix, changedFiles));
    // A dependency change tested in an environment built before it proves the
    // old versions, not the new ones. Warn only: the operator decides.
    warnStaleEnvironments(deps, changedFiles);
  }

  // Every leg learns the pull request's real base branch. A diff-scoped leg
  // that hardcodes `origin/main` grades the wrong diff on a stacked pull
  // request, whose base is its parent branch — and the merge gate now accepts
  // that leg's verdict as authoritative, so the error is no longer visible
  // downstream. Env passing, never shell interpolation.
  if (pre.baseRefName) {
    matrix = matrix.map((l) => ({ ...l, env: { ...l.env, DOTBABEL_PR_BASE_REF: pre.baseRefName } }));
  }

  // PR body injection: fetched once, empty on error (the consuming leg treats
  // an empty body as a non-PR context). Env passing, never shell interpolation.
  if (matrix.some((l) => l.passPrBody)) {
    let prBody = "";
    try {
      prBody = capture(deps, `gh pr view ${pre.pr} --json body --jq .body`);
    } catch {
      // Empty is safe; the leg's consumer must tolerate a missing body.
    }
    matrix = matrix.map((l) => (l.passPrBody ? { ...l, env: { ...l.env, PR_BODY: prBody } } : l));
  }

  const snapshot = snapshotRestoreFiles(deps, cfg.restoreFiles ?? []);
  const disposeGuard = installInterruptRestore(deps, snapshot);
  let results;
  const runManifest = startRunManifest(deps, pre);
  try {
    results = await runMatrix(deps, matrix, { failFast, onLeg: runManifest?.onLeg });
  } finally {
    disposeGuard();
    safeRestore(deps, snapshot);
    removeScopeDir(deps, scopeDir);
  }
  const { hardFails, advisoryFails } = summarizeResults(results);
  printSummary(deps, results);

  const audit = (result) =>
    appendAuditLog(deps, {
      auditLogPath: cfg.auditLogPath,
      result,
      pr: pre.pr,
      sha: pre.headSha,
      hostname: deps.hostname(),
      advisoryFails: advisoryFails.map((r) => r.name),
      results,
      flags: auditFlags,
      toolchain: pre.toolchain,
    });

  const body = renderComment(results, {
    headSha: pre.headSha,
    hostname: deps.hostname(),
    toolchain: pre.toolchain,
    mergeBase: pre.mergeBase,
    configHash: pre.configHash,
    full: flags.full === true,
  });

  // The mechanical bar: posting is only reachable through this predicate.
  // hardFails covers the executed failures; shouldAttest additionally rejects
  // not-run legs and unsettled holes, so a fail-fast stop can never attest.
  if (!shouldAttest({ diagnostic, results, expectedLegs: cfg.matrix.length })) {
    if (hardFails.length > 0) {
      deps.warn(
        `\n${hardFails.length} hard leg(s) failed: ${hardFails.map((r) => r.name).join(", ")}.`,
      );
    }
    const notRun = results.filter((r) => r.notRun);
    if (notRun.length > 0) {
      deps.warn(
        `${notRun.length} leg(s) did not run (fail-fast): ${notRun.map((r) => r.name).join(", ")}.`,
      );
    }
    deps.warn("No attestation posted, no label applied, nothing pushed.");
    audit("hard-fail");
    return { ok: false, body, results, pre, exitCode: 1 };
  }
  if (advisoryFails.length > 0) {
    deps.log(
      `\n${advisoryFails.length} advisory leg(s) failed (not blocking): ${advisoryFails.map((r) => r.name).join(", ")}.`,
    );
  }

  if (flags.dryRun) {
    deps.log(
      "\n--dry-run: would post the comment below; not posting, not labeling, not pushing.\n",
    );
    deps.log(body);
    audit("dry-run");
    return { ok: true, body, results, pre, exitCode: 0 };
  }

  // The marker SHA is the HEAD captured before the matrix ran, but `git push`
  // publishes whatever HEAD is NOW. Those are only the same commit if nothing
  // touched the branch in between — re-assert that before any side effect, or
  // we publish untested work and vouch for it.
  try {
    verifyHeadUnchanged(deps, pre);
  } catch (err) {
    audit("head-moved");
    throw err;
  }

  // Post the attestation comment BEFORE pushing so it is visible when the
  // push event fires GitHub Actions.
  try {
    postAttestComment(deps, { repo: pre.repo, pr: pre.pr, body });
  } catch (err) {
    // A gh outage after a long green matrix must still leave a record — and
    // it is an attestation failure (exit 1), not an environment error: the
    // matrix ran green and only the publish step failed, exactly like a
    // failed push one branch below.
    audit("post-fail");
    deps.warn(
      "posting the attestation comment failed. Nothing was pushed or labelled; " +
        "re-run to retry once gh recovers.\n" +
        String(err?.message ?? err),
    );
    return { ok: false, body, results, pre, exitCode: 1 };
  }

  if (flags.push && cfg.pushAfterAttest) {
    deps.log("\nPushing...");
    const pushResult = deps.run("git push");
    if (pushResult.status !== 0) {
      deps.warn(
        "git push failed. The attestation comment was already posted but the branch was not pushed.\n" +
          "Fix the push issue and retry — `git push` alone is enough; the comment is already in place.",
      );
      audit("push-fail");
      return { ok: false, body, results, pre, exitCode: 1 };
    }
    deps.log("Pushed.");
  }

  // Audit before the label: "attested" means comment + push, both done by
  // here, and the label is best-effort decoration. In the reverse order a
  // throw inside applyLabel would leave a published attestation with no
  // record — the exact state the audit invariant exists to prevent.
  audit("attested");
  applyLabel(deps, { repo: pre.repo, pr: pre.pr, label: cfg.label });

  if (flags.push && cfg.pushAfterAttest) {
    deps.log("Remote CI jobs gated by the attestation comment will skip for this commit.");
  } else {
    deps.log("\nDid not push. Push manually to trigger the CI skip.");
  }

  return { ok: true, body, results, pre, exitCode: 0 };
}
