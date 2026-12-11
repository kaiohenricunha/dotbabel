import { describe, it, expect } from "vitest";

import { parseAttestationComment } from "../src/attestation.mjs";
import { validateConfig } from "../src/local-attest-config.mjs";
import { shouldAttest } from "../src/local-attest-lib.mjs";
import {
  PreconditionError,
  appendAuditLog,
  applyLabel,
  checkPreconditions,
  dirtyTreeMessage,
  execute,
  installInterruptRestore,
  restoreRestoreFiles,
  runMatrix,
  postAttestComment,
} from "../src/local-attest-runner.mjs";

/**
 * Build a `deps` stub whose `run`/`ghApiWithInput`/`appendLog` record every
 * invocation. The `runReplies` parameter is a regex-keyed table mapping a
 * command-substring pattern to its mocked result.
 */
function makeDeps({ runReplies = [], readFileReplies = {}, hostname = "stub-host" } = {}) {
  const calls = { run: [], gh: [], log: [], warn: [], appendLog: [], readFile: [], writeFile: [] };

  const run = (cmd, opts = {}) => {
    calls.run.push({ cmd, opts });
    for (const [pattern, result] of runReplies) {
      if (pattern.test(cmd)) {
        // A function reply receives the calls-so-far so a test can change the
        // answer between invocations — required to simulate a branch moving
        // underneath a long-running matrix.
        const resolved = typeof result === "function" ? result(calls.run) : result;
        return { status: 0, stdout: "", stderr: "", ...resolved };
      }
    }
    return { status: 0, stdout: "", stderr: "" };
  };

  return {
    deps: {
      run,
      ghApiWithInput(cmd, payload) {
        calls.gh.push({ cmd, payload });
        return "";
      },
      appendLog(path, line) {
        calls.appendLog.push({ path, line });
      },
      readFile(path) {
        calls.readFile.push(path);
        return readFileReplies[path] ?? null;
      },
      writeFile(path, content) {
        calls.writeFile.push({ path, content });
      },
      hostname() {
        return hostname;
      },
      log(msg) {
        calls.log.push(msg);
      },
      warn(msg) {
        calls.warn.push(msg);
      },
    },
    calls,
  };
}

function baseConfig(overrides = {}) {
  return validateConfig({
    matrix: [
      { name: "lint", mode: "hard", command: "echo lint" },
      { name: "test", mode: "hard", command: "echo test" },
      { name: "knip", mode: "advisory", command: "echo knip" },
    ],
    ...overrides,
  });
}

// ---------------------------------------------------------------------------
// checkPreconditions
// ---------------------------------------------------------------------------

describe("checkPreconditions", () => {
  const HAPPY_REPLIES = [
    [/git rev-parse --abbrev-ref HEAD/, { stdout: "feature-x\n" }],
    [/git status --porcelain/, { stdout: "" }],
    [/gh auth status/, { status: 0 }],
    [/gh repo view --json nameWithOwner/, { stdout: "kaio/repo\n" }],
    [/gh pr view --json number/, { stdout: "42\n" }],
    [/git rev-parse HEAD/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
    [/gh pr view 42 --json headRefOid/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
    [/gh api user --jq \.login/, { stdout: "kaio\n" }],
    [/gh api repos\/.*\/collaborators\/.*\/permission/, { stdout: "ADMIN\n" }],
  ];

  // --- P-G1: what the merge gate will judge this run against ---------------
  //
  // The marker alone says "the configured matrix passed at this SHA" and
  // nothing about WHICH matrix. These fields are what let the gate tell a real
  // run from one whose legs were rewritten to `true` in the same pull request.

  const GOV_REPLIES = [
    [/gh pr view 42 --json baseRefName/, { stdout: "main\n" }],
    [/git merge-base HEAD origin\/main/, { stdout: "def5678def5678def5678def5678def5678def56\n" }],
    [/git show .*:\.dotbabel\.json/, { stdout: '{"attestation":{"governance_files":[".dotbabel.json",".local-attest.config.mjs"]}}' }],
    [/git show .*:\.local-attest\.config\.mjs/, { stdout: 'export default { matrix: [{ command: "npm test" }] };' }],
  ];

  it("records the merge base, not the base branch tip", () => {
    // The quality leg grades a diff, and the fork point defines that diff. The
    // tip moves whenever anything else merges; the fork point does not.
    const { deps } = makeDeps({ runReplies: [...GOV_REPLIES, ...HAPPY_REPLIES] });
    const pre = checkPreconditions(deps, baseConfig());
    expect(pre.baseRefName).toBe("main");
    expect(pre.mergeBase).toBe("def5678def5678def5678def5678def5678def56");
  });

  it("records a config hash over the governed files as committed at HEAD", () => {
    const { deps, calls } = makeDeps({ runReplies: [...GOV_REPLIES, ...HAPPY_REPLIES] });
    const pre = checkPreconditions(deps, baseConfig());
    expect(pre.configHash).toMatch(/^sha256:[0-9a-f]{64}$/);
    // `git show <rev>:<path>`, never the working tree: the gate reads the base
    // ref the same way, and only committed bytes are comparable on both sides.
    expect(calls.run.some((c) => /git show abc1234.*:\.local-attest\.config\.mjs/.test(c.cmd))).toBe(true);
  });

  it("changes the config hash when a leg command changes", () => {
    // The attack this exists for: a pull request rewrites a leg to `true`, the
    // matrix passes honestly, and every leg-name check still succeeds.
    const honest = makeDeps({ runReplies: [...GOV_REPLIES, ...HAPPY_REPLIES] });
    const tampered = makeDeps({
      runReplies: [
        [/git show .*:\.local-attest\.config\.mjs/, { stdout: 'export default { matrix: [{ command: "true" }] };' }],
        ...GOV_REPLIES,
        ...HAPPY_REPLIES,
      ],
    });
    const a = checkPreconditions(honest.deps, baseConfig());
    const b = checkPreconditions(tampered.deps, baseConfig());
    expect(b.configHash).not.toBe(a.configHash);
  });

  it("changes the config hash when a quality threshold changes", () => {
    // .dotbabel.json is governed too: lowering coverage.changed_lines would
    // otherwise let the quality leg pass under a policy only this pull request
    // agreed to.
    const before = makeDeps({ runReplies: [...GOV_REPLIES, ...HAPPY_REPLIES] });
    const after = makeDeps({
      runReplies: [
        [/git show .*:\.dotbabel\.json/, { stdout: '{"attestation":{"governance_files":[".dotbabel.json",".local-attest.config.mjs"]},"quality":{"rules":{"coverage.changed_lines":{"threshold":10}}}}' }],
        ...GOV_REPLIES,
        ...HAPPY_REPLIES,
      ],
    });
    expect(checkPreconditions(after.deps, baseConfig()).configHash).not.toBe(
      checkPreconditions(before.deps, baseConfig()).configHash,
    );
  });

  it("never puts a governance path into a shell command line", () => {
    // `.dotbabel.json` is read at HEAD, so the governed-file list is authored by
    // the pull request being attested, and `deps.run` hands its argument to a
    // shell. An entry such as `x;touch pwned` must not reach that shell; it hashes
    // as absent, which the gate (which drops it) can never match. That is the
    // fail-closed outcome this design already documents for a bad entry.
    const hostile = ["x;touch pwned", "$(id)", "a b", "../escape", "-n"];
    const { deps, calls } = makeDeps({
      runReplies: [
        [
          /git show .*:\.dotbabel\.json/,
          {
            stdout: JSON.stringify({
              attestation: { governance_files: [".dotbabel.json", ...hostile] },
            }),
          },
        ],
        ...GOV_REPLIES,
        ...HAPPY_REPLIES,
      ],
    });
    const pre = checkPreconditions(deps, baseConfig());
    expect(pre.configHash).toMatch(/^sha256:[0-9a-f]{64}$/);
    const shown = calls.run.filter((c) => /git show/.test(c.cmd)).map((c) => c.cmd);
    for (const bad of hostile) {
      expect(
        shown.some((cmd) => cmd.includes(bad)),
        `a command line contained ${JSON.stringify(bad)}`,
      ).toBe(false);
    }
  });

  it("still hashes a governed path that is merely unusual but safe", () => {
    const { deps, calls } = makeDeps({
      runReplies: [
        [
          /git show .*:\.dotbabel\.json/,
          {
            stdout: JSON.stringify({
              attestation: { governance_files: [".dotbabel.json", "ci/run_tests-2.sh"] },
            }),
          },
        ],
        ...GOV_REPLIES,
        ...HAPPY_REPLIES,
      ],
    });
    checkPreconditions(deps, baseConfig());
    expect(calls.run.some((c) => /git show abc1234\w*:ci\/run_tests-2\.sh/.test(c.cmd))).toBe(true);
  });

  it("leaves the merge base null when the base branch is not fetched", () => {
    const { deps } = makeDeps({
      runReplies: [
        [/git merge-base HEAD origin\/main/, { status: 128, stderr: "not a commit" }],
        ...GOV_REPLIES,
        ...HAPPY_REPLIES,
      ],
    });
    const pre = checkPreconditions(deps, baseConfig());
    expect(pre.mergeBase).toBeNull();
    // Still attestable: the gate then has one fewer thing to check, and the
    // head SHA already covers a rebase.
    expect(pre.configHash).toMatch(/^sha256:/);
  });

  it("succeeds on the happy path", async () => {
    const { deps } = makeDeps({ runReplies: HAPPY_REPLIES });
    const pre = checkPreconditions(deps, baseConfig());
    expect(pre.branch).toBe("feature-x");
    expect(pre.repo).toBe("kaio/repo");
    expect(pre.pr).toBe("42");
  });

  it("fails when not inside a git repo", async () => {
    const { deps } = makeDeps({
      runReplies: [[/git rev-parse --abbrev-ref HEAD/, { status: 1, stderr: "fatal" }]],
    });
    expect(() => checkPreconditions(deps, baseConfig())).toThrow(PreconditionError);
  });

  it("fails on detached HEAD", async () => {
    const { deps } = makeDeps({
      runReplies: [[/git rev-parse --abbrev-ref HEAD/, { stdout: "HEAD\n" }]],
    });
    expect(() => checkPreconditions(deps, baseConfig())).toThrow(/detached HEAD/);
  });

  it("fails when worktree is dirty and requireClean is true", async () => {
    const replies = HAPPY_REPLIES.map((p) =>
      p[0].source.includes("git status") ? [p[0], { stdout: " M file.txt\n" }] : p,
    );
    const { deps } = makeDeps({ runReplies: replies });
    expect(() => checkPreconditions(deps, baseConfig())).toThrow(/worktree is not clean/);
  });

  it("skips the dirty check when requireClean is false", async () => {
    const replies = HAPPY_REPLIES.map((p) =>
      p[0].source.includes("git status") ? [p[0], { stdout: " M file.txt\n" }] : p,
    );
    const { deps } = makeDeps({ runReplies: replies });
    expect(() => checkPreconditions(deps, baseConfig({ requireClean: false }))).not.toThrow();
  });

  it("fails when gh is not authenticated", async () => {
    const replies = HAPPY_REPLIES.map((p) =>
      p[0].source.includes("gh auth status") ? [p[0], { status: 1, stderr: "not logged in" }] : p,
    );
    const { deps } = makeDeps({ runReplies: replies });
    expect(() => checkPreconditions(deps, baseConfig())).toThrow(/gh is not authenticated/);
  });

  it("fails when no PR for the branch and no --pr passed", async () => {
    const replies = HAPPY_REPLIES.map((p) =>
      p[0].source.includes("gh pr view --json number") ? [p[0], { status: 1, stderr: "no pr" }] : p,
    );
    const { deps } = makeDeps({ runReplies: replies });
    expect(() => checkPreconditions(deps, baseConfig())).toThrow(/no open PR/);
  });

  it("fails when local HEAD != PR head", async () => {
    const replies = HAPPY_REPLIES.map((p) =>
      p[0].source.includes("git rev-parse HEAD")
        ? [p[0], { stdout: "ffffffffffffffffffffffffffffffffffffffff\n" }]
        : p,
    );
    const { deps } = makeDeps({ runReplies: replies });
    expect(() => checkPreconditions(deps, baseConfig())).toThrow(/differs from PR/);
  });

  it("fails when requireDocker is true and docker is unavailable", async () => {
    const replies = [...HAPPY_REPLIES, [/docker info/, { status: 1 }]];
    const { deps } = makeDeps({ runReplies: replies });
    expect(() => checkPreconditions(deps, baseConfig({ requireDocker: true }))).toThrow(
      /Docker is not available/,
    );
  });

  it("warns but does not fail when permission level is outside the trust list", async () => {
    const replies = HAPPY_REPLIES.map((p) =>
      p[0].source.includes("collaborators") ? [p[0], { stdout: "READ\n" }] : p,
    );
    const { deps, calls } = makeDeps({ runReplies: replies });
    expect(() => checkPreconditions(deps, baseConfig())).not.toThrow();
    expect(calls.warn.some((w) => /not in the configured trust list/.test(w))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// runMatrix
// ---------------------------------------------------------------------------

describe("runMatrix", () => {
  it("runs every leg in order and records pass/fail", async () => {
    const { deps, calls } = makeDeps({
      runReplies: [[/echo test/, { status: 1, stderr: "boom" }]],
    });
    const results = await runMatrix(deps, baseConfig().matrix);
    expect(results.map((r) => r.name)).toEqual(["lint", "test", "knip"]);
    expect(results[0].passed).toBe(true);
    expect(results[1].passed).toBe(false);
    expect(results[2].passed).toBe(true);
    // Stub run() was invoked once per leg.
    expect(calls.run.filter((c) => /^echo /.test(c.cmd))).toHaveLength(3);
  });

  it("captures tail output for failures", async () => {
    const longErr = Array.from({ length: 30 }, (_, i) => `line${i}`).join("\n");
    const { deps } = makeDeps({
      runReplies: [[/echo lint/, { status: 1, stderr: longErr }]],
    });
    const [lint] = await runMatrix(deps, baseConfig().matrix);
    expect(lint.tail.split("\n").length).toBeLessThanOrEqual(10);
    expect(lint.tail).toContain("line29");
  });

  it("forwards cwd and env per leg", async () => {
    const cfg = validateConfig({
      matrix: [{ name: "scoped", mode: "hard", command: "echo x", cwd: "api", env: { K: "v" } }],
    });
    const { deps, calls } = makeDeps();
    runMatrix(deps, cfg.matrix);
    expect(calls.run[0].opts).toMatchObject({ cwd: "api", env: { K: "v" } });
  });
});

// ---------------------------------------------------------------------------
// postAttestComment / applyLabel / appendAuditLog
// ---------------------------------------------------------------------------

describe("postAttestComment", () => {
  // OPS-4, extended to attestation evidence: every run POSTs a new comment and
  // minimizes this tool's older ones. It never edits. The merge gate refuses an
  // edited comment, so under the previous PATCH-in-place upsert the SECOND
  // attestation on any pull request would have been rejected as untrusted.
  const MARKER = "<!-- local-attest verified-sha=abc1234 -->";

  const listing = (rows) => [[/gh api repos.*\/comments/, { stdout: JSON.stringify(rows) }], [/gh api user/, { stdout: "kaio" }]];

  it("POSTs when the pull request has no attestation yet", () => {
    const { deps, calls } = makeDeps({ runReplies: listing([]) });
    const r = postAttestComment(deps, { repo: "kaio/repo", pr: 1, body: "hi" });
    expect(r).toEqual({ kind: "post", minimized: 0 });
    expect(calls.gh).toHaveLength(1);
    expect(calls.gh[0].cmd).toMatch(/--method POST/);
    expect(calls.gh[0].payload).toEqual({ body: "hi" });
  });

  it("POSTs a new comment and minimizes the older one instead of editing it", () => {
    const existing = [{ id: 999, node_id: "IC_1", user: { login: "kaio" }, body: MARKER }];
    const { deps, calls } = makeDeps({ runReplies: listing(existing) });
    const r = postAttestComment(deps, { repo: "kaio/repo", pr: 1, body: "new" });

    expect(r).toEqual({ kind: "post", minimized: 1 });
    expect(calls.gh.map((c) => c.cmd).join("\n")).not.toMatch(/--method PATCH/);
    expect(calls.gh[0].cmd).toMatch(/--method POST/);
    expect(calls.run.some((c) => /minimizeComment/.test(c.cmd) && /IC_1/.test(c.cmd))).toBe(true);
  });

  it("never minimizes a comment written by somebody else", () => {
    // Hiding a collaborator's attestation because your own run happened to
    // finish is worse than leaving a superseded comment visible.
    const existing = [{ id: 7, node_id: "IC_other", user: { login: "someone-else" }, body: MARKER }];
    const { deps, calls } = makeDeps({ runReplies: listing(existing) });
    const r = postAttestComment(deps, { repo: "kaio/repo", pr: 1, body: "new" });
    expect(r.minimized).toBe(0);
    expect(calls.run.some((c) => /minimizeComment/.test(c.cmd))).toBe(false);
  });

  it("leaves unrelated comments alone", () => {
    const existing = [{ id: 8, node_id: "IC_chat", user: { login: "kaio" }, body: "looks good to me" }];
    const { deps, calls } = makeDeps({ runReplies: listing(existing) });
    expect(postAttestComment(deps, { repo: "kaio/repo", pr: 1, body: "new" }).minimized).toBe(0);
    expect(calls.run.some((c) => /minimizeComment/.test(c.cmd))).toBe(false);
  });

  it("still posts when the login probe fails, and skips minimizing", () => {
    const { deps, calls } = makeDeps({
      runReplies: [
        [/gh api user/, { status: 1, stderr: "no auth" }],
        [/gh api repos.*\/comments/, { stdout: JSON.stringify([{ id: 1, node_id: "IC_1", user: { login: "kaio" }, body: MARKER }]) }],
      ],
    });
    const r = postAttestComment(deps, { repo: "kaio/repo", pr: 1, body: "new" });
    expect(r).toEqual({ kind: "post", minimized: 0 });
    expect(calls.gh[0].cmd).toMatch(/--method POST/);
  });

  it("counts only the minimize calls that succeeded", () => {
    // A failed minimize is cosmetic: the gate matches on the head SHA, so a
    // stale visible comment can never read as current evidence.
    const existing = [
      { id: 1, node_id: "IC_a", user: { login: "kaio" }, body: MARKER },
      { id: 2, node_id: "IC_b", user: { login: "kaio" }, body: MARKER },
    ];
    const { deps } = makeDeps({
      runReplies: [...listing(existing), [/minimizeComment.*IC_b/, { status: 1, stderr: "boom" }]],
    });
    expect(postAttestComment(deps, { repo: "kaio/repo", pr: 1, body: "new" }).minimized).toBe(1);
  });

  it("always sends body via stdin (--input -), never shell-interpolated", () => {
    const { deps, calls } = makeDeps({ runReplies: listing([]) });
    postAttestComment(deps, { repo: "kaio/repo", pr: 1, body: "line1\nline2 `backticks` $vars" });
    expect(calls.gh[0].cmd).toContain("--input -");
    expect(calls.gh[0].cmd).not.toContain("line1");
  });
});

describe("applyLabel", () => {
  it("creates the label (ignores already-exists) then attaches it", async () => {
    const { deps, calls } = makeDeps();
    applyLabel(deps, { repo: "kaio/repo", pr: 1, label: "ci/local-verified" });
    const cmds = calls.run.map((c) => c.cmd);
    expect(cmds.some((c) => /gh label create ci\/local-verified/.test(c))).toBe(true);
    expect(cmds.some((c) => /gh pr edit 1 --add-label ci\/local-verified/.test(c))).toBe(true);
  });

  it("warns but does not throw when label attach fails", async () => {
    const { deps, calls } = makeDeps({
      runReplies: [[/gh pr edit/, { status: 1, stderr: "no perms" }]],
    });
    expect(() => applyLabel(deps, { repo: "kaio/repo", pr: 1, label: "x" })).not.toThrow();
    expect(calls.warn.some((w) => /could not apply/.test(w))).toBe(true);
  });
});

describe("appendAuditLog", () => {
  it("writes one JSONL line with the documented shape", async () => {
    const { deps, calls } = makeDeps();
    appendAuditLog(deps, {
      auditLogPath: "/tmp/x.jsonl",
      pr: "7",
      sha: "abc1234",
      advisoryFails: ["knip"],
      hostname: "h",
    });
    expect(calls.appendLog).toHaveLength(1);
    const { path, line } = calls.appendLog[0];
    expect(path).toBe("/tmp/x.jsonl");
    const obj = JSON.parse(line);
    expect(obj).toMatchObject({ pr: 7, sha: "abc1234", host: "h", advisoryFails: ["knip"] });
    expect(typeof obj.ts).toBe("string");
  });

  it("swallows fs errors (best-effort)", async () => {
    const { deps } = makeDeps();
    deps.appendLog = () => {
      throw new Error("disk full");
    };
    expect(() =>
      appendAuditLog(deps, {
        auditLogPath: "/tmp/x.jsonl",
        pr: 1,
        sha: "abc1234",
        advisoryFails: [],
        hostname: "h",
      }),
    ).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// execute (orchestration)
// ---------------------------------------------------------------------------

describe("execute (orchestration)", () => {
  const happy = [
    [/git rev-parse --abbrev-ref HEAD/, { stdout: "feature\n" }],
    [/git status --porcelain/, { stdout: "" }],
    [/gh auth status/, { status: 0 }],
    [/gh repo view --json nameWithOwner/, { stdout: "k/r\n" }],
    [/gh pr view --json number/, { stdout: "42\n" }],
    [/git rev-parse HEAD/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
    [/gh pr view 42 --json headRefOid/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
    [/gh api user --jq \.login/, { stdout: "k\n" }],
    [/gh api repos\/.*\/collaborators\/.*\/permission/, { stdout: "ADMIN\n" }],
  ];

  // Contract change (deliberate): every run whose matrix settles writes exactly
  // one audit line, tagged with `result`. The old contract — audit only on a
  // successful post — meant the failure distribution was invisible, which is
  // the data every tooling decision about this matrix needs.
  const auditEntries = (calls) => calls.appendLog.map((c) => JSON.parse(c.line));

  it("dry-run publishes nothing but still writes a result:dry-run audit line", async () => {
    const cfg = baseConfig();
    const { deps, calls } = makeDeps({ runReplies: happy });
    const r = await execute(deps, cfg, { prOverride: null, push: true, dryRun: true });
    expect(r.exitCode).toBe(0);
    expect(r.ok).toBe(true);
    expect(calls.gh).toHaveLength(0);
    expect(calls.run.some((c) => /git push/.test(c.cmd))).toBe(false);
    expect(calls.run.some((c) => /gh label create/.test(c.cmd))).toBe(false);
    expect(r.body.split("\n")[0]).toMatch(/^<!-- local-attest verified-sha=[0-9a-f]{7,40} -->$/);
    expect(auditEntries(calls)).toHaveLength(1);
    expect(auditEntries(calls)[0].result).toBe("dry-run");
  });

  it("exits 1 when a hard leg fails, posts nothing, and audits result:hard-fail", async () => {
    const cfg = baseConfig();
    const replies = [...happy, [/echo test/, { status: 1, stderr: "boom" }]];
    const { deps, calls } = makeDeps({ runReplies: replies });
    const r = await execute(deps, cfg, { prOverride: null, push: true, dryRun: false });
    expect(r.exitCode).toBe(1);
    expect(r.ok).toBe(false);
    expect(calls.gh).toHaveLength(0);
    const entries = auditEntries(calls);
    expect(entries).toHaveLength(1);
    expect(entries[0].result).toBe("hard-fail");
    expect(entries[0].legs.find((l) => l.name === "test").status).toBe("fail");
    expect(entries[0].legs.find((l) => l.name === "lint").status).toBe("pass");
  });

  it("posts + labels + audits on full pass (no dry-run)", async () => {
    const cfg = baseConfig();
    const replies = [...happy, [/gh api repos.*\/comments/, { stdout: "[]" }]];
    const { deps, calls } = makeDeps({ runReplies: replies });
    const r = await execute(deps, cfg, { prOverride: null, push: false, dryRun: false });
    expect(r.exitCode).toBe(0);
    // 1 gh comment upsert
    expect(calls.gh).toHaveLength(1);
    // 1 audit log line
    expect(calls.appendLog).toHaveLength(1);
    // label create + label attach
    expect(calls.run.some((c) => /gh label create/.test(c.cmd))).toBe(true);
    expect(calls.run.some((c) => /gh pr edit 42 --add-label/.test(c.cmd))).toBe(true);
  });

  // Preconditions are checked once, up front; the matrix then runs for minutes.
  // A concurrent writer on the same branch used to mean: attest the old SHA,
  // then `git push` the new one — publishing untested commits and labelling the
  // PR verified on a head nobody ran.
  const OLD_SHA = "abc1234abc1234abc1234abc1234abc1234abc12";
  const NEW_SHA = "def5678def5678def5678def5678def5678def56";

  /** HEAD reports OLD_SHA on the precondition read, NEW_SHA on every later read. */
  const movingHead = () => {
    let seen = 0;
    return [/git rev-parse HEAD/, () => ({ stdout: `${seen++ === 0 ? OLD_SHA : NEW_SHA}\n` })];
  };

  it("aborts when HEAD moves during the matrix", async () => {
    const { deps } = makeDeps({ runReplies: [movingHead(), ...happy] });
    await expect(
      execute(deps, baseConfig(), { prOverride: null, push: true, dryRun: false }),
    ).rejects.toThrow(PreconditionError);
  });

  it("names both SHAs so the operator can see what changed", async () => {
    const { deps } = makeDeps({ runReplies: [movingHead(), ...happy] });
    let err;
    try {
      await execute(deps, baseConfig(), { prOverride: null, push: true, dryRun: false });
    } catch (e) {
      err = e;
    }
    expect(err.message).toContain(OLD_SHA.slice(0, 8));
    expect(err.message).toContain(NEW_SHA.slice(0, 8));
  });

  it("publishes nothing when HEAD moved, but the settled matrix still gets an audit line", async () => {
    const { deps, calls } = makeDeps({ runReplies: [movingHead(), ...happy] });
    await expect(
      execute(deps, baseConfig(), { prOverride: null, push: true, dryRun: false }),
    ).rejects.toThrow();
    expect(calls.gh).toHaveLength(0);
    expect(calls.run.some((c) => /git push/.test(c.cmd))).toBe(false);
    expect(calls.run.some((c) => /gh pr edit 42 --add-label/.test(c.cmd))).toBe(false);
    const entries = calls.appendLog.map((c) => JSON.parse(c.line));
    expect(entries).toHaveLength(1);
    expect(entries[0].result).toBe("head-moved");
  });

  it("aborts when the tree becomes dirty during the matrix", async () => {
    let seen = 0;
    const dirtying = [
      /git status --porcelain/,
      () => ({ stdout: seen++ === 0 ? "" : " M src/x.mjs\n" }),
    ];
    const { deps, calls } = makeDeps({ runReplies: [dirtying, ...happy] });
    await expect(
      execute(deps, baseConfig(), { prOverride: null, push: true, dryRun: false }),
    ).rejects.toThrow(PreconditionError);
    expect(calls.gh).toHaveLength(0);
    expect(calls.run.some((c) => /git push/.test(c.cmd))).toBe(false);
  });

  it("dry-run is unaffected by the recheck — it publishes nothing anyway", async () => {
    const { deps, calls } = makeDeps({ runReplies: [movingHead(), ...happy] });
    const r = await execute(deps, baseConfig(), { prOverride: null, push: true, dryRun: true });
    expect(r.exitCode).toBe(0);
    expect(calls.gh).toHaveLength(0);
  });

  it("audits result:push-fail when the push fails after the comment posted", async () => {
    const replies = [
      ...happy,
      [/gh api repos.*\/comments/, { stdout: "[]" }],
      [/git push/, { status: 1, stderr: "rejected" }],
    ];
    const { deps, calls } = makeDeps({ runReplies: replies });
    const r = await execute(deps, baseConfig(), { prOverride: null, push: true, dryRun: false });
    expect(r.exitCode).toBe(1);
    // The comment was already posted (dotbabel posts before pushing) — the
    // audit line records that this run ended at the push, not at a green attest.
    expect(calls.gh).toHaveLength(1);
    const entries = calls.appendLog.map((c) => JSON.parse(c.line));
    expect(entries).toHaveLength(1);
    expect(entries[0].result).toBe("push-fail");
  });

  it("the attested audit line carries result, per-leg statuses, and flags", async () => {
    const replies = [...happy, [/gh api repos.*\/comments/, { stdout: "[]" }]];
    const { deps, calls } = makeDeps({ runReplies: replies });
    await execute(deps, baseConfig(), { prOverride: null, push: false, dryRun: false });
    const entries = calls.appendLog.map((c) => JSON.parse(c.line));
    expect(entries).toHaveLength(1);
    expect(entries[0].result).toBe("attested");
    expect(entries[0].legs.map((l) => l.status)).toEqual(["pass", "pass", "pass"]);
    expect(entries[0].flags.failFast).toBe(false);
    // Legacy fields stay in place for pre-change readers.
    expect(entries[0].pr).toBe(42);
    expect(entries[0].sha).toMatch(/^abc1234/);
  });
});

// ---------------------------------------------------------------------------
// fail-fast
// ---------------------------------------------------------------------------

describe("runMatrix --fail-fast", () => {
  it("stops launching legs after a hard failure and marks the rest not-run", async () => {
    const replies = [[/echo lint/, { status: 1, stderr: "boom" }]];
    const { deps, calls } = makeDeps({ runReplies: replies });
    const results = await runMatrix(deps, baseConfig().matrix, { failFast: true });
    expect(results.map((r) => r.name)).toEqual(["lint", "test", "knip"]);
    expect(results[0].passed).toBe(false);
    expect(results[1]).toMatchObject({ notRun: true, passed: false, durationS: 0 });
    expect(results[2]).toMatchObject({ notRun: true, passed: false });
    // No leg command after the failure was actually executed.
    expect(calls.run.some((c) => /echo test|echo knip/.test(c.cmd))).toBe(false);
  });

  it("an advisory failure never trips the abort", async () => {
    const cfg = validateConfig({
      matrix: [
        { name: "knip", mode: "advisory", command: "echo knip" },
        { name: "test", mode: "hard", command: "echo test" },
      ],
    });
    const replies = [[/echo knip/, { status: 1 }]];
    const { deps, calls } = makeDeps({ runReplies: replies });
    const results = await runMatrix(deps, cfg.matrix, { failFast: true });
    expect(results[1].passed).toBe(true);
    expect(results[1].notRun).toBeUndefined();
    expect(calls.run.some((c) => /echo test/.test(c.cmd))).toBe(true);
  });

  it("a fail-fast run where nothing failed is a full run and may attest", async () => {
    const { deps } = makeDeps();
    const results = await runMatrix(deps, baseConfig().matrix, { failFast: true });
    expect(results.every((r) => r.passed && !r.notRun)).toBe(true);
    expect(shouldAttest({ diagnostic: false, results })).toBe(true);
  });

  it("without failFast, every leg still runs after a failure (existing contract)", async () => {
    const replies = [[/echo lint/, { status: 1 }]];
    const { deps, calls } = makeDeps({ runReplies: replies });
    const results = await runMatrix(deps, baseConfig().matrix, { failFast: false });
    expect(results.every((r) => !r.notRun)).toBe(true);
    expect(calls.run.some((c) => /echo knip/.test(c.cmd))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// diagnostic mode
// ---------------------------------------------------------------------------

describe("execute (diagnostic mode)", () => {
  it("--only runs just the named legs, never posts/labels/pushes, audits result:diagnostic", async () => {
    const replies = [[/git status --porcelain/, { stdout: " M wip.txt\n" }]];
    const { deps, calls } = makeDeps({ runReplies: replies });
    const r = await execute(deps, baseConfig(), {
      prOverride: null,
      push: true,
      dryRun: false,
      only: ["lint"],
      from: null,
      failFast: false,
    });
    expect(r.exitCode).toBe(0);
    expect(calls.run.some((c) => /echo lint/.test(c.cmd))).toBe(true);
    expect(calls.run.some((c) => /echo test/.test(c.cmd))).toBe(false);
    expect(calls.gh).toHaveLength(0);
    expect(calls.run.some((c) => /git push/.test(c.cmd))).toBe(false);
    expect(calls.run.some((c) => /gh label create/.test(c.cmd))).toBe(false);
    const entries = calls.appendLog.map((c) => JSON.parse(c.line));
    expect(entries).toHaveLength(1);
    expect(entries[0].result).toBe("diagnostic");
    expect(entries[0].dirty).toBe(true);
    expect(entries[0].flags.only).toEqual(["lint"]);
  });

  it("a dirty tree does not block a diagnostic run — iterating is the point", async () => {
    const replies = [[/git status --porcelain/, { stdout: " M wip.txt\n" }]];
    const { deps } = makeDeps({ runReplies: replies });
    const r = await execute(deps, baseConfig(), {
      prOverride: null,
      push: true,
      dryRun: false,
      only: ["lint"],
      from: null,
      failFast: false,
    });
    expect(r.exitCode).toBe(0);
  });

  it("exits 1 when any selected leg fails — advisory included, there is no gate to grade", async () => {
    const replies = [[/echo knip/, { status: 1 }]];
    const { deps } = makeDeps({ runReplies: replies });
    const r = await execute(deps, baseConfig(), {
      prOverride: null,
      push: true,
      dryRun: false,
      only: ["knip"],
      from: null,
      failFast: false,
    });
    expect(r.exitCode).toBe(1);
  });

  it("--from runs the suffix of the matrix", async () => {
    const { deps, calls } = makeDeps();
    const r = await execute(deps, baseConfig(), {
      prOverride: null,
      push: true,
      dryRun: false,
      only: [],
      from: "test",
      failFast: false,
    });
    expect(r.exitCode).toBe(0);
    expect(calls.run.some((c) => /echo lint/.test(c.cmd))).toBe(false);
    expect(calls.run.some((c) => /echo test/.test(c.cmd))).toBe(true);
    expect(calls.run.some((c) => /echo knip/.test(c.cmd))).toBe(true);
  });

  it("an unknown leg name fails with exit code 64 semantics (usage error)", async () => {
    const { deps } = makeDeps();
    let err;
    try {
      await execute(deps, baseConfig(), {
        prOverride: null,
        push: true,
        dryRun: false,
        only: ["nope"],
        from: null,
        failFast: false,
      });
    } catch (e) {
      err = e;
    }
    expect(err).toBeDefined();
    expect(err.exitCode).toBe(64);
    expect(err.message).toContain("lint");
  });
});

// ---------------------------------------------------------------------------
// toolchain precondition
// ---------------------------------------------------------------------------

describe("toolchain precondition", () => {
  const happy = [
    [/git rev-parse --abbrev-ref HEAD/, { stdout: "feature\n" }],
    [/git status --porcelain/, { stdout: "" }],
    [/gh auth status/, { status: 0 }],
    [/gh repo view --json nameWithOwner/, { stdout: "k/r\n" }],
    [/gh pr view --json number/, { stdout: "42\n" }],
    [/git rev-parse HEAD/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
    [/gh pr view 42 --json headRefOid/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
  ];

  it("fails closed on an attest run when the running node does not match the pin", async () => {
    const cfg = baseConfig({ toolchain: { node: "9999" } });
    const replies = [...happy, [/node --version/, { stdout: "v22.11.0\n" }]];
    const { deps } = makeDeps({ runReplies: replies });
    expect(() => checkPreconditions(deps, cfg)).toThrow(/toolchain/i);
  });

  it("passes when the pin matches", async () => {
    const cfg = baseConfig({ toolchain: { node: "22" } });
    const replies = [...happy, [/node --version/, { stdout: "v22.11.0\n" }]];
    const { deps } = makeDeps({ runReplies: replies });
    expect(() => checkPreconditions(deps, cfg)).not.toThrow();
  });

  it("no toolchain config, no check — opt-in per repo", async () => {
    const { deps, calls } = makeDeps({ runReplies: happy });
    checkPreconditions(deps, baseConfig());
    expect(calls.run.some((c) => /node --version/.test(c.cmd))).toBe(false);
  });

  it("reads go.mod through deps.readFile, never a shell, and fails closed on mismatch", async () => {
    const cfg = baseConfig({ toolchain: { goMod: "api/go.mod" } });
    const replies = [...happy, [/go version/, { stdout: "go version go1.25.0 linux/amd64\n" }]];
    const { deps, calls } = makeDeps({
      runReplies: replies,
      readFileReplies: { "api/go.mod": "module x\n\ngo 1.26.5\n" },
    });
    expect(() => checkPreconditions(deps, cfg)).toThrow(/toolchain/i);
    expect(calls.readFile).toEqual(["api/go.mod"]);
    expect(calls.run.some((c) => /cat /.test(c.cmd))).toBe(false);
  });

  it("probes go version from the goMod module dir so GOTOOLCHAIN=auto answers for the pin", async () => {
    // With GOTOOLCHAIN=auto the go command delegates to the module's pinned
    // toolchain only when run inside the module. Probing from the repo root
    // reports the PATH binary and flags a machine Go itself considers sound.
    const cfg = baseConfig({ toolchain: { goMod: "api/go.mod" } });
    const replies = [...happy, [/go version/, { stdout: "go version go1.26.5 linux/amd64\n" }]];
    const { deps, calls } = makeDeps({
      runReplies: replies,
      readFileReplies: { "api/go.mod": "module x\n\ngo 1.26.5\n" },
    });
    expect(() => checkPreconditions(deps, cfg)).not.toThrow();
    const probe = calls.run.find((c) => /go version/.test(c.cmd));
    expect(probe.opts.cwd).toBe("api");
  });

  it("records the measured versions on the preconditions for the audit trail", async () => {
    const cfg = baseConfig({ toolchain: { node: "22" } });
    const replies = [...happy, [/node --version/, { stdout: "v22.11.0\n" }]];
    const { deps } = makeDeps({ runReplies: replies });
    const pre = checkPreconditions(deps, cfg);
    expect(pre.toolchain).toEqual({ node: "22.11.0" });
  });

  it("diagnostic runs warn on a pin mismatch instead of failing — the fix-retry loop survives", async () => {
    const cfg = baseConfig({ toolchain: { node: "9999" } });
    const replies = [[/node --version/, { stdout: "v22.11.0\n" }]];
    const { deps, calls } = makeDeps({ runReplies: replies });
    const r = await execute(deps, cfg, {
      prOverride: null,
      push: true,
      dryRun: false,
      only: ["lint"],
      from: null,
      failFast: false,
    });
    expect(r.exitCode).toBe(0);
    expect(calls.warn.some((w) => /an attest run stops here/.test(w))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// audit completeness — the two remaining terminal paths
// ---------------------------------------------------------------------------

describe("execute audit completeness", () => {
  const happy = [
    [/git rev-parse --abbrev-ref HEAD/, { stdout: "feature\n" }],
    [/git status --porcelain/, { stdout: "" }],
    [/gh auth status/, { status: 0 }],
    [/gh repo view --json nameWithOwner/, { stdout: "k/r\n" }],
    [/gh pr view --json number/, { stdout: "42\n" }],
    [/git rev-parse HEAD/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
    [/gh pr view 42 --json headRefOid/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
  ];

  it("post-fail: audits, warns, exits 1 like its sibling push-fail — not 2", async () => {
    const replies = [
      ...happy,
      [/gh api repos.*\/comments --paginate/, { status: 1, stderr: "gh down" }],
    ];
    const { deps, calls } = makeDeps({ runReplies: replies });
    const r = await execute(deps, baseConfig(), { prOverride: null, push: true, dryRun: false });
    expect(r.exitCode).toBe(1);
    const entries = calls.appendLog.map((c) => JSON.parse(c.line));
    expect(entries).toHaveLength(1);
    expect(entries[0].result).toBe("post-fail");
    // A green matrix was spent; the failure record is the surviving evidence.
    expect(entries[0].legs.every((l) => l.status === "pass")).toBe(true);
    expect(calls.run.some((c) => /git push/.test(c.cmd))).toBe(false);
  });

  it("the attested line lands even if applyLabel would throw, and records the toolchain", async () => {
    const cfg = baseConfig({ toolchain: { node: "22" } });
    const replies = [
      ...happy,
      [/node --version/, { stdout: "v22.11.0\n" }],
      [/gh api repos.*\/comments --paginate/, { stdout: "[]" }],
      [
        /gh label create/,
        () => {
          throw new Error("label exploded");
        },
      ],
    ];
    const { deps, calls } = makeDeps({ runReplies: replies });
    let threw = false;
    try {
      await execute(deps, cfg, { prOverride: null, push: false, dryRun: false });
    } catch {
      threw = true;
    }
    // Whether or not the label throw propagates, the attested record exists.
    const entries = calls.appendLog.map((c) => JSON.parse(c.line));
    expect(entries).toHaveLength(1);
    expect(entries[0].result).toBe("attested");
    expect(entries[0].toolchain).toEqual({ node: "22.11.0" });
    expect(threw).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// lanes, diff gating, restore, PR-body injection
// ---------------------------------------------------------------------------

describe("runMatrix lanes", () => {
  const laneConfig = () =>
    validateConfig({
      matrix: [
        { name: "go-1", mode: "hard", command: "go1", lane: "go" },
        { name: "js-1", mode: "hard", command: "js1", lane: "js" },
        { name: "go-2", mode: "hard", command: "go2", lane: "go" },
        { name: "js-2", mode: "hard", command: "js2", lane: "js" },
      ],
    });

  // Deferred-promise runLeg fake: records launch order, lets the test decide
  // completion order, so interleaving is provable rather than timing-lucky.
  function deferredRunLeg() {
    const launched = [];
    const pending = new Map();
    const runLeg = (leg) =>
      new Promise((resolve) => {
        launched.push(leg.name);
        pending.set(leg.name, () =>
          resolve({ name: leg.name, mode: leg.mode, passed: true, durationS: 1, tail: "" }),
        );
      });
    return { launched, finish: (name) => pending.get(name)(), runLeg };
  }

  it("lanes run concurrently: the second lane launches before the first finishes", async () => {
    const { deps } = makeDeps();
    const { launched, finish, runLeg } = deferredRunLeg();
    const p = runMatrix({ ...deps, runLeg }, laneConfig().matrix);
    await Promise.resolve();
    // Both lane heads launched; neither has completed.
    expect(launched).toEqual(["go-1", "js-1"]);
    finish("js-1");
    await new Promise((r) => setTimeout(r, 0));
    expect(launched).toEqual(["go-1", "js-1", "js-2"]);
    finish("go-1");
    await new Promise((r) => setTimeout(r, 0));
    finish("go-2");
    finish("js-2");
    const results = await p;
    // Results stay in matrix order regardless of completion order.
    expect(results.map((r) => r.name)).toEqual(["go-1", "js-1", "go-2", "js-2"]);
  });

  it("within a lane execution is serial and order-preserving", async () => {
    const { deps } = makeDeps();
    const { launched, finish, runLeg } = deferredRunLeg();
    const p = runMatrix({ ...deps, runLeg }, laneConfig().matrix);
    await Promise.resolve();
    expect(launched).not.toContain("go-2");
    finish("go-1");
    await new Promise((r) => setTimeout(r, 0));
    expect(launched).toContain("go-2");
    finish("js-1");
    await new Promise((r) => setTimeout(r, 0));
    finish("go-2");
    finish("js-2");
    await p;
  });

  it("fail-fast aborts across lanes; in-flight legs finish, unstarted legs record not-run", async () => {
    const { deps } = makeDeps();
    const launched = [];
    const runLeg = (leg) => {
      launched.push(leg.name);
      return Promise.resolve({
        name: leg.name,
        mode: leg.mode,
        passed: leg.name !== "go-1",
        durationS: 1,
        tail: "",
      });
    };
    const results = await runMatrix({ ...deps, runLeg }, laneConfig().matrix, { failFast: true });
    expect(results[0].passed).toBe(false);
    expect(results[2]).toMatchObject({ notRun: true, passed: false });
    expect(results.every(Boolean)).toBe(true);
  });

  it("a skipped leg emits a skipped record and its command never runs, even mid-lane", async () => {
    const cfg = validateConfig({
      matrix: [
        { name: "a", mode: "hard", command: "echo a" },
        { name: "b", mode: "hard", command: "echo b" },
      ],
    });
    cfg.matrix[1].skipped = true;
    const { deps, calls } = makeDeps();
    const results = await runMatrix(deps, cfg.matrix);
    expect(results[1]).toMatchObject({ skipped: true, passed: true, durationS: 0 });
    expect(calls.run.some((c) => /echo b/.test(c.cmd))).toBe(false);
  });
});

describe("execute diff gating, restore, and PR body", () => {
  const happy = [
    [/git rev-parse --abbrev-ref HEAD/, { stdout: "feature\n" }],
    [/git status --porcelain/, { stdout: "" }],
    [/gh auth status/, { status: 0 }],
    [/gh repo view --json nameWithOwner/, { stdout: "k/r\n" }],
    [/gh pr view --json number/, { stdout: "42\n" }],
    [/git rev-parse HEAD/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
    [/gh pr view 42 --json headRefOid/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
    [/gh api repos.*\/comments --paginate/, { stdout: "[]" }],
  ];

  it("marks when/skipWhenDiffOnly legs from the PR file list and still attests", async () => {
    const cfg = validateConfig({
      matrix: [
        { name: "core", mode: "hard", command: "echo core" },
        { name: "gated", mode: "hard", command: "echo gated", when: { changedPaths: ["api/**"] } },
        {
          name: "docsy",
          mode: "hard",
          command: "echo docsy",
          skipWhenDiffOnly: ["docs/**", "**/*.md"],
        },
      ],
    });
    const replies = [
      ...happy,
      [/pulls\/42\/files/, { stdout: '["docs/a.md","README.md"]\n' }],
      [/--json changedFiles/, { stdout: "2\n" }],
    ];
    const { deps, calls } = makeDeps({ runReplies: replies });
    const r = await execute(deps, cfg, { prOverride: null, push: false, dryRun: false });
    expect(r.exitCode).toBe(0);
    expect(calls.run.some((c) => /echo gated/.test(c.cmd))).toBe(false);
    expect(calls.run.some((c) => /echo docsy/.test(c.cmd))).toBe(false);
    const entry = JSON.parse(calls.appendLog[0].line);
    expect(entry.result).toBe("attested");
    expect(entry.legs.map((l) => l.status)).toEqual(["pass", "skipped", "skipped"]);
  });

  it("fails open when the file list is unreadable — every leg runs", async () => {
    const cfg = validateConfig({
      matrix: [
        { name: "gated", mode: "hard", command: "echo gated", when: { changedPaths: ["api/**"] } },
      ],
    });
    const replies = [...happy, [/pulls\/42\/files/, { status: 1, stderr: "api down" }]];
    const { deps, calls } = makeDeps({ runReplies: replies });
    await execute(deps, cfg, { prOverride: null, push: false, dryRun: false });
    expect(calls.run.some((c) => /echo gated/.test(c.cmd))).toBe(true);
  });

  it("warns when the PR changes a dependency file and the environment is older, and still attests", async () => {
    const cfg = validateConfig({
      matrix: [{ name: "core", mode: "hard", command: "echo core", skipWhenDiffOnly: ["docs/**"] }],
    });
    const replies = [
      ...happy,
      [/pulls\/42\/files/, { stdout: '["elt/requirements.txt"]\n' }],
      [/--json changedFiles/, { stdout: "1\n" }],
      [/git log -1 --format=%ct HEAD/, { stdout: "1765454400\n" }],
    ];
    const { deps, calls } = makeDeps({ runReplies: replies });
    deps.mtimeMs = (p) => (p === ".venv" ? 1_000 : null);
    deps.listDir = () => null;
    const r = await execute(deps, cfg, { prOverride: null, push: false, dryRun: false });
    expect(r.exitCode).toBe(0);
    expect(calls.warn.filter((w) => /changes elt\/requirements\.txt, but \.venv/.test(w))).toHaveLength(1);
    expect(JSON.parse(calls.appendLog[0].line).result).toBe("attested");
  });

  it("restoreFiles: snapshots before the matrix and restores mutated files before the head recheck", async () => {
    const cfg = validateConfig({
      matrix: [{ name: "mutator", mode: "hard", command: "echo mutate" }],
      restoreFiles: ["src/seeded.js"],
    });
    let reads = 0;
    const { deps, calls } = makeDeps({ runReplies: happy });
    deps.readFile = (path) => {
      calls.readFile.push(path);
      reads += 1;
      return reads === 1 ? "original" : "stubbed";
    };
    await execute(deps, cfg, { prOverride: null, push: false, dryRun: false });
    expect(calls.writeFile).toEqual([{ path: "src/seeded.js", content: "original" }]);
    // The run attested — the head recheck ran against the restored tree
    // (restore sits in the finally ahead of it, structurally).
    const entry = JSON.parse(calls.appendLog[0].line);
    expect(entry.result).toBe("attested");
  });

  it("passPrBody injects the fetched body into that leg's env only", async () => {
    const cfg = validateConfig({
      matrix: [
        { name: "harness", mode: "hard", command: "echo harness", passPrBody: true },
        { name: "plain", mode: "hard", command: "echo plain" },
      ],
    });
    const replies = [...happy, [/gh pr view 42 --json body/, { stdout: "The Body\n" }]];
    const { deps, calls } = makeDeps({ runReplies: replies });
    await execute(deps, cfg, { prOverride: null, push: false, dryRun: false });
    const harness = calls.run.find((c) => /echo harness/.test(c.cmd));
    const plain = calls.run.find((c) => /echo plain/.test(c.cmd));
    expect(harness.opts.env.PR_BODY).toBe("The Body");
    expect(plain.opts.env?.PR_BODY).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// review fixes: floor, truncation, restore hardening, ordering pins
// ---------------------------------------------------------------------------

describe("review hardening", () => {
  const happy = [
    [/git rev-parse --abbrev-ref HEAD/, { stdout: "feature\n" }],
    [/gh auth status/, { status: 0 }],
    [/gh repo view --json nameWithOwner/, { stdout: "k/r\n" }],
    [/gh pr view --json number/, { stdout: "42\n" }],
    [/git rev-parse HEAD/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
    [/gh pr view 42 --json headRefOid/, { stdout: "abc1234abc1234abc1234abc1234abc1234abc12\n" }],
    [/gh api repos.*\/comments --paginate/, { stdout: "[]" }],
  ];
  const clean = [[/git status --porcelain/, { stdout: "" }], ...happy];

  it("an all-skipped matrix refuses to attest — the zero-executed floor", async () => {
    const cfg = validateConfig({
      matrix: [
        { name: "a", mode: "hard", command: "echo a", skipWhenDiffOnly: ["**/*.md"] },
        { name: "b", mode: "hard", command: "echo b", skipWhenDiffOnly: ["**/*.md"] },
      ],
    });
    const replies = [
      ...clean,
      [/pulls\/42\/files/, { stdout: '["README.md"]\n' }],
      [/--json changedFiles/, { stdout: "1\n" }],
    ];
    const { deps, calls } = makeDeps({ runReplies: replies });
    const r = await execute(deps, cfg, { prOverride: null, push: false, dryRun: false });
    expect(r.exitCode).toBe(1);
    expect(calls.gh).toHaveLength(0);
    const entry = JSON.parse(calls.appendLog[0].line);
    expect(entry.result).toBe("hard-fail");
  });

  it("a truncation mismatch between parsed list and declared count fails open", async () => {
    const cfg = validateConfig({
      matrix: [
        { name: "gated", mode: "hard", command: "echo gated", when: { changedPaths: ["api/**"] } },
      ],
    });
    const replies = [
      ...clean,
      [/pulls\/42\/files/, { stdout: '["docs/a.md"]\n' }],
      [/--json changedFiles/, { stdout: "3200\n" }],
    ];
    const { deps, calls } = makeDeps({ runReplies: replies });
    await execute(deps, cfg, { prOverride: null, push: false, dryRun: false });
    expect(calls.run.some((c) => /echo gated/.test(c.cmd))).toBe(true);
    expect(calls.warn.some((w) => /looks incomplete/.test(w))).toBe(true);
  });

  it("a throwing restore is swallowed with a warning and the audit line still lands", async () => {
    const cfg = validateConfig({
      matrix: [{ name: "a", mode: "hard", command: "echo a" }],
      restoreFiles: ["src/seeded.js"],
    });
    let reads = 0;
    const { deps, calls } = makeDeps({ runReplies: clean });
    deps.readFile = () => (reads++ === 0 ? "original" : "stubbed");
    deps.writeFile = () => {
      throw new Error("EACCES: read-only");
    };
    const r = await execute(deps, cfg, { prOverride: null, push: false, dryRun: false });
    expect(r.exitCode).toBe(0);
    expect(calls.warn.some((w) => /restoring seeded files failed/.test(w))).toBe(true);
    const entry = JSON.parse(calls.appendLog[0].line);
    expect(entry.result).toBe("attested");
  });

  it("a file a leg DELETED is restored from the snapshot", () => {
    const snap = new Map([["src/x.js", "content"]]);
    const writes = [];
    const deps = {
      readFile: () => null,
      writeFile: (path, content) => writes.push({ path, content }),
    };
    const restored = restoreRestoreFiles(deps, snap);
    expect(restored).toEqual(["src/x.js"]);
    expect(writes).toEqual([{ path: "src/x.js", content: "content" }]);
  });

  it("Buffer snapshots compare by content, not identity", () => {
    const before = Buffer.from([0xde, 0xad]);
    const nowSame = Buffer.from([0xde, 0xad]);
    const deps = { readFile: () => nowSame, writeFile: () => {} };
    expect(restoreRestoreFiles(deps, new Map([["f", before]]))).toEqual([]);
  });

  it("diagnostic runs restore seeded files too", async () => {
    const cfg = validateConfig({
      matrix: [{ name: "seeder", mode: "hard", command: "echo seed" }],
      restoreFiles: ["src/seeded.js"],
    });
    let reads = 0;
    const { deps, calls } = makeDeps();
    deps.readFile = () => (reads++ === 0 ? "original" : "stubbed");
    await execute(deps, cfg, {
      prOverride: null,
      push: true,
      dryRun: false,
      only: ["seeder"],
      from: null,
      failFast: false,
    });
    expect(calls.writeFile).toEqual([{ path: "src/seeded.js", content: "original" }]);
  });

  it("a diff-skipped leg stays skipped, not not-run, after a fail-fast trip", async () => {
    const cfg = validateConfig({
      matrix: [
        { name: "boom", mode: "hard", command: "echo boom" },
        { name: "skippy", mode: "hard", command: "echo skippy" },
      ],
    });
    cfg.matrix[1].skipped = true;
    const replies = [[/echo boom/, { status: 1 }]];
    const { deps } = makeDeps({ runReplies: replies });
    const results = await runMatrix(deps, cfg.matrix, { failFast: true });
    expect(results[1]).toMatchObject({ skipped: true, passed: true });
    expect(results[1].notRun).toBeUndefined();
  });

  it("restore happens before the head recheck — a dirty-until-restored tree still attests", async () => {
    const cfg = validateConfig({
      matrix: [{ name: "mutator", mode: "hard", command: "echo mutate" }],
      restoreFiles: ["src/seeded.js"],
    });
    // git status is driven by restore state: dirty until writeFile runs.
    let restoredFlag = false;
    let reads = 0;
    const replies = [
      [/git status --porcelain/, () => ({ stdout: restoredFlag ? "" : " M src/seeded.js\n" })],
      ...happy,
    ];
    const { deps, calls } = makeDeps({ runReplies: replies });
    deps.readFile = () => (reads++ === 0 ? "original" : "stubbed");
    const origWrite = deps.writeFile;
    deps.writeFile = (path, content) => {
      restoredFlag = true;
      origWrite(path, content);
    };
    // requireClean would see the dirty stub pre-matrix; disable it for this
    // scenario — the discriminating part is the POST-matrix recheck.
    const r = await execute(
      deps,
      validateConfig({
        ...{
          matrix: cfg.matrix.map((l) => ({ name: l.name, mode: l.mode, command: l.command })),
          restoreFiles: ["src/seeded.js"],
        },
        requireClean: false,
      }),
      { prOverride: null, push: false, dryRun: false },
    );
    expect(r.exitCode).toBe(0);
    expect(calls.writeFile).toHaveLength(1);
    expect(JSON.parse(calls.appendLog[0].line).result).toBe("attested");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// interrupt safety: the restore contract has to survive a Ctrl-C
// ─────────────────────────────────────────────────────────────────────────────

describe("installInterruptRestore", () => {
  // The hole this closes: safeRestore lives in a `finally`, and a signal kills
  // the process before any `finally` runs. The matrix takes minutes, most of it
  // inside the seeding e2e legs, so that window is most of the run.
  const fakeHooks = () => {
    const registered = new Map();
    const exits = [];
    return {
      registered,
      exits,
      hooks: {
        on: (sig, fn) => registered.set(sig, fn),
        off: (sig, fn) => {
          if (registered.get(sig) === fn) registered.delete(sig);
        },
        exit: (code) => exits.push(code),
      },
    };
  };

  const restoringDeps = () => {
    const writes = [];
    return {
      writes,
      deps: {
        readFile: () => "SEEDED",
        writeFile: (path, content) => writes.push({ path, content }),
        warn: () => {},
        log: () => {},
      },
    };
  };

  it("restores the snapshot when SIGINT arrives mid-matrix", () => {
    const { registered, exits, hooks } = fakeHooks();
    const { writes, deps } = restoringDeps();
    const snapshot = new Map([["src/seeded.js", "ORIGINAL"]]);

    installInterruptRestore(deps, snapshot, hooks);
    registered.get("SIGINT")();

    expect(writes).toEqual([{ path: "src/seeded.js", content: "ORIGINAL" }]);
    // 128 + 2, the convention a shell reports for a SIGINT death.
    expect(exits).toEqual([130]);
  });

  it("restores on SIGTERM too, exiting 143", () => {
    const { registered, exits, hooks } = fakeHooks();
    const { writes, deps } = restoringDeps();

    installInterruptRestore(deps, new Map([["a.js", "ORIGINAL"]]), hooks);
    registered.get("SIGTERM")();

    expect(writes).toEqual([{ path: "a.js", content: "ORIGINAL" }]);
    expect(exits).toEqual([143]);
  });

  it("dispose() removes both handlers so a normal run leaves no listeners", () => {
    const { registered, hooks } = fakeHooks();
    const { deps } = restoringDeps();

    const dispose = installInterruptRestore(deps, new Map(), hooks);
    expect([...registered.keys()].sort()).toEqual(["SIGINT", "SIGTERM"]);
    dispose();
    expect(registered.size).toBe(0);
  });

  it("a restore that throws in the handler still exits rather than hanging", () => {
    const { registered, exits, hooks } = fakeHooks();
    const deps = {
      readFile: () => "SEEDED",
      writeFile: () => {
        throw new Error("read-only file system");
      },
      warn: () => {},
      log: () => {},
    };

    installInterruptRestore(deps, new Map([["a.js", "ORIGINAL"]]), hooks);
    expect(() => registered.get("SIGINT")()).not.toThrow();
    expect(exits).toEqual([130]);
  });

  it("execute() actually installs the guard during the matrix, and disposes it after", async () => {
    // Falsified before shipping: the first version of this test stubbed no
    // `gh pr view --json headRefOid` reply, so checkPreconditions threw, a bare
    // `catch {}` swallowed it, and the only assertion was listenerCount === 0 —
    // which passes when no listener was ever added. Deleting both
    // installInterruptRestore call sites left it green. It now samples the
    // listener count from INSIDE a leg, so the guard must be live while the
    // matrix runs, and asserts the registration it collects.
    const cfg = validateConfig({
      matrix: [{ name: "noop", mode: "hard", command: "true" }],
      restoreFiles: ["src/seeded.js"],
    });
    const sha = "a".repeat(40);
    let liveDuringMatrix = null;
    const { deps } = makeDeps({
      runReplies: [
        [/git rev-parse --abbrev-ref HEAD/, () => ({ stdout: "feature\n" })],
        [/git status --porcelain/, () => ({ stdout: "" })],
        [/gh auth status/, () => ({ status: 0 })],
        [/gh repo view/, () => ({ stdout: "o/r\n" })],
        [/gh pr view .*headRefOid/, () => ({ stdout: sha + "\n" })],
        [/git rev-parse HEAD/, () => ({ stdout: sha + "\n" })],
        [
          /^true$/,
          () => {
            liveDuringMatrix = process.listenerCount("SIGINT");
            return { status: 0 };
          },
        ],
      ],
    });

    const baseline = process.listenerCount("SIGINT");
    const seen = [];
    const original = process.on.bind(process);
    process.on = (sig, fn) => {
      if (sig === "SIGINT" || sig === "SIGTERM") seen.push(sig);
      return original(sig, fn);
    };
    try {
      // No catch: a throw means the guard was never reached, which is exactly
      // the regression this test exists to catch.
      await execute(deps, cfg, { prOverride: "1", push: false, dryRun: true });
    } finally {
      process.on = original;
    }

    expect(seen.sort()).toEqual(["SIGINT", "SIGTERM"]);
    expect(liveDuringMatrix, "guard was not live while the matrix ran").toBe(baseline + 1);
    expect(process.listenerCount("SIGINT")).toBe(baseline);
    expect(process.listenerCount("SIGTERM")).toBe(baseline);
  });

  it("the diagnostic path installs and disposes the guard too", async () => {
    // --only/--from is where an operator is MOST likely to Ctrl-C: it is the
    // fix-retry loop, and it hits the seeding legs hardest. This branch had no
    // test at all; deleting its call site left the suite green.
    const cfg = validateConfig({
      matrix: [{ name: "noop", mode: "hard", command: "true" }],
      restoreFiles: ["src/seeded.js"],
    });
    let liveDuringMatrix = null;
    const { deps } = makeDeps({
      runReplies: [
        [
          /^true$/,
          () => {
            liveDuringMatrix = process.listenerCount("SIGINT");
            return { status: 0 };
          },
        ],
      ],
    });
    const baseline = process.listenerCount("SIGINT");
    await execute(deps, cfg, { only: ["noop"], push: false, dryRun: true });
    expect(liveDuringMatrix, "diagnostic path never installed the guard").toBe(baseline + 1);
    expect(process.listenerCount("SIGINT")).toBe(baseline);
  });
});

describe("dirtyTreeMessage", () => {
  // requireClean runs BEFORE the snapshot, so a run that died mid-matrix leaves
  // stubs that block every subsequent run from reaching the restore. The generic
  // "commit or stash" advice is actively wrong there.
  const RESTORE = ["src/matches.js", "src/history.js"];

  it("names the likely cause when every dirty path is a restoreFiles path", () => {
    const msg = dirtyTreeMessage(" M src/matches.js\n M src/history.js\n", RESTORE);
    expect(msg).toContain("may have died");
    expect(msg).toContain("do not commit them");
    expect(msg).toContain("git restore -- src/matches.js src/history.js");
  });

  it("stays generic when the operator has their own edits too", () => {
    // The paired control: mis-firing here would tell someone their real work is
    // machine-written fixture data.
    const msg = dirtyTreeMessage(" M src/matches.js\n M src/App.jsx\n", RESTORE);
    expect(msg).not.toContain("may have died");
    expect(msg).toContain("commit or stash");
  });

  it("stays generic when the config manages nothing", () => {
    expect(dirtyTreeMessage(" M src/App.jsx\n", [])).not.toContain("do not commit them");
  });

  it("reads the destination of a rename, not the source", () => {
    const msg = dirtyTreeMessage("R  old.js -> src/matches.js\n", RESTORE);
    expect(msg).toContain("may have died");
  });

  it("a filename containing ' -> ' cannot forge a managed path", () => {
    // The rename split is gated on an R/C status. Ungated, `?? "a -> src/matches.js"`
    // parses to its own suffix and fires this gate on a tree it does not manage —
    // then prints a destructive command. Fail safe to generic instead.
    const msg = dirtyTreeMessage('?? "a -> src/matches.js"\n', RESTORE);
    expect(msg).not.toContain("may have died");
  });

  it("scopes the command to the dirty paths, not the whole managed list", () => {
    const msg = dirtyTreeMessage(" M src/matches.js\n", RESTORE);
    expect(msg).toContain("git restore -- src/matches.js");
    expect(msg).not.toContain("src/history.js");
  });

  it("uses git clean for an untracked managed path, which git restore cannot remove", () => {
    // restoreRestoreFiles never recreates an absent file, so a leg that CREATES
    // a managed path leaves it untracked — and the old advice handed the
    // operator a command that errors with "pathspec did not match".
    const msg = dirtyTreeMessage("?? src/history.js\n", RESTORE);
    expect(msg).toContain("git clean -f -- src/history.js");
    expect(msg).not.toContain("git restore --");
  });

  it("shell-quotes paths so pasted advice survives spaces and metacharacters", () => {
    const msg = dirtyTreeMessage(' M "my data.js"\n', ["my data.js"]);
    expect(msg).toContain("'my data.js'");
  });

  it("tells the operator to look before discarding", () => {
    const msg = dirtyTreeMessage(" M src/matches.js\n", RESTORE);
    expect(msg).toContain("git diff --");
    expect(msg).toContain("undoable");
  });

  it("surfaces through checkPreconditions", () => {
    const { deps } = makeDeps({
      runReplies: [
        [/git rev-parse --abbrev-ref HEAD/, () => ({ stdout: "feature\n" })],
        [/git status --porcelain/, () => ({ stdout: " M src/matches.js\n" })],
      ],
    });
    const cfg = validateConfig({
      matrix: [{ name: "n", mode: "hard", command: "true" }],
      restoreFiles: ["src/matches.js"],
    });
    expect(() => checkPreconditions(deps, cfg)).toThrow(PreconditionError);
    try {
      checkPreconditions(deps, cfg);
    } catch (err) {
      expect(err.message).toContain("git restore -- src/matches.js");
    }
  });
});

describe("execute run manifest (evidence reuse between legs)", () => {
  const HEAD = "abc1234abc1234abc1234abc1234abc1234abc12";
  const happy = [
    [/git rev-parse --abbrev-ref HEAD/, { stdout: "feature\n" }],
    [/git status --porcelain/, { stdout: "" }],
    [/gh auth status/, { status: 0 }],
    [/gh repo view --json nameWithOwner/, { stdout: "k/r\n" }],
    [/gh pr view --json number/, { stdout: "42\n" }],
    [/git rev-parse HEAD/, { stdout: `${HEAD}\n` }],
    [/gh pr view 42 --json headRefOid/, { stdout: `${HEAD}\n` }],
    [/gh api user --jq \.login/, { stdout: "k\n" }],
    [/gh api repos\/.*\/collaborators\/.*\/permission/, { stdout: "ADMIN\n" }],
  ];

  /** Deps that record the manifest as it stood after every write. */
  function manifestDeps(replies, { hashes = {}, hashThrows = [], writeThrows = false } = {}) {
    const made = makeDeps({ runReplies: replies });
    const writes = [];
    made.deps.writeRunManifest = (m) => {
      if (writeThrows) throw new Error("disk full");
      writes.push(JSON.parse(JSON.stringify(m)));
    };
    made.deps.hashFile = (rel) => {
      if (hashThrows.includes(rel)) throw new Error("ENOENT");
      return hashes[rel] ?? `sha256:${"0".repeat(64)}`;
    };
    return { ...made, writes };
  }

  const attestRun = (deps, matrix) =>
    execute(deps, validateConfig({ matrix }), { prOverride: null, push: false, dryRun: false });

  it("starts a fresh manifest pinned to the head, before the first leg runs", async () => {
    const { deps, writes } = manifestDeps(happy);
    await attestRun(deps, [{ name: "a", mode: "hard", command: "echo a" }]);
    expect(writes[0]).toMatchObject({ schema_version: 1, head_sha: HEAD, legs: {} });
  });

  it("records each leg's outcome as it settles, not once at the end", async () => {
    // The whole point of writing per leg: a later leg in the SAME run reads the
    // manifest while the run is still going, so it must already hold the
    // legs that finished before it.
    const { deps, writes } = manifestDeps(happy);
    await attestRun(deps, [
      { name: "lint", mode: "hard", command: "echo lint" },
      { name: "test", mode: "hard", command: "echo test" },
    ]);
    expect(Object.keys(writes[1].legs)).toEqual(["lint"]);
    expect(Object.keys(writes[2].legs)).toEqual(["lint", "test"]);
    expect(writes[2].legs.lint).toMatchObject({ mode: "hard", status: "pass" });
  });

  it("hashes the reports a passing leg declared it produces", async () => {
    const { deps, writes } = manifestDeps(happy, { hashes: { "coverage/lcov.info": `sha256:${"a".repeat(64)}` } });
    await attestRun(deps, [{ name: "test", mode: "hard", command: "echo t", produces: ["coverage/lcov.info"] }]);
    expect(writes.at(-1).legs.test.produces).toEqual([{ path: "coverage/lcov.info", sha256: `sha256:${"a".repeat(64)}` }]);
  });

  it("records no produced report for a leg that failed, whatever it declared", async () => {
    // A failed leg's output describes a run nobody should build on. Recording
    // its hash would let a later leg "verify" a report from a broken run.
    const failing = makeDeps({ runReplies: [[/echo bad/, { status: 1 }], ...happy] });
    const writes = [];
    failing.deps.writeRunManifest = (m) => writes.push(JSON.parse(JSON.stringify(m)));
    failing.deps.hashFile = () => `sha256:${"a".repeat(64)}`;
    await attestRun(failing.deps, [{ name: "test", mode: "hard", command: "echo bad", produces: ["coverage/lcov.info"] }]);
    expect(writes.at(-1).legs.test).toMatchObject({ status: "fail", produces: [] });
  });

  it("omits a report it cannot hash rather than recording a guess", async () => {
    const { deps, writes } = manifestDeps(happy, { hashThrows: ["coverage/lcov.info"] });
    const result = await attestRun(deps, [{ name: "test", mode: "hard", command: "echo t", produces: ["coverage/lcov.info"] }]);
    expect(writes.at(-1).legs.test.produces).toEqual([]);
    expect(result.exitCode).toBe(0);
  });

  it("never fails a green matrix because the manifest could not be written", async () => {
    // Reuse is an optimisation. Losing it costs a re-run; failing the
    // attestation over it would cost a ten-minute matrix for nothing.
    const { deps, calls } = manifestDeps(happy, { writeThrows: true });
    const result = await attestRun(deps, [{ name: "a", mode: "hard", command: "echo a" }]);
    expect(result.exitCode).toBe(0);
    expect(calls.warn.some((w) => /run manifest/i.test(w))).toBe(true);
  });

  it("records a diff-skipped leg as skipped, which a reader will refuse to reuse", async () => {
    // A skipped leg ran nothing, so it can vouch for nothing. It must be
    // recorded as skipped rather than omitted or, worse, recorded as a pass.
    const replies = [
      ...happy,
      [/pulls\/42\/files/, { stdout: '["docs/a.md"]\n' }],
      [/--json changedFiles/, { stdout: "1\n" }],
    ];
    const { deps, writes } = manifestDeps(replies);
    await attestRun(deps, [
      { name: "ran", mode: "hard", command: "echo ran" },
      { name: "gated", mode: "hard", command: "echo gated", when: { changedPaths: ["api/**"] } },
    ]);
    const last = writes.at(-1).legs;
    expect(last.ran.status).toBe("pass");
    expect(last.gated.status).toBe("skipped");
    expect(last.gated.produces).toEqual([]);
  });

  it("writes nothing when the caller supplied no manifest writer", async () => {
    // Stubs and third-party Deps predate this. Absence must be a no-op.
    const { deps } = makeDeps({ runReplies: happy });
    const result = await attestRun(deps, [{ name: "a", mode: "hard", command: "echo a" }]);
    expect(result.exitCode).toBe(0);
  });

  it("does not write a manifest for a diagnostic run", async () => {
    // A subset run tolerates a dirty tree, so it cannot vouch for one head.
    const { deps, writes } = manifestDeps(happy);
    const cfg = validateConfig({ matrix: [{ name: "a", mode: "hard", command: "echo a" }, { name: "b", mode: "hard", command: "echo b" }] });
    await execute(deps, cfg, { prOverride: null, push: false, dryRun: false, only: ["a"] });
    expect(writes).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// PR-scoped legs (scope: true) and --full
// ---------------------------------------------------------------------------

describe("execute scope legs", () => {
  const SHA = "abc1234abc1234abc1234abc1234abc1234abc12";
  const happy = [
    [/git rev-parse --abbrev-ref HEAD/, { stdout: "feature\n" }],
    [/git status --porcelain/, { stdout: "" }],
    [/gh auth status/, { status: 0 }],
    [/gh repo view --json nameWithOwner/, { stdout: "k/r\n" }],
    [/gh pr view --json number/, { stdout: "42\n" }],
    [/git rev-parse HEAD/, { stdout: `${SHA}\n` }],
    [/gh pr view 42 --json headRefOid/, { stdout: `${SHA}\n` }],
    [/gh api repos.*\/comments --paginate/, { stdout: "[]" }],
  ];
  // One renamed file: the Files API reports its old path as previous_filename.
  const files = [
    [/pulls\/42\/files/, { stdout: '[["docs/a.md",null],["src/new.mjs","src/old.mjs"]]\n' }],
    [/--json changedFiles/, { stdout: "2\n" }],
  ];
  const matrix = () =>
    validateConfig({
      matrix: [
        { name: "plain", mode: "hard", command: "echo plain" },
        { name: "lint", mode: "hard", command: "echo lint", scope: true },
        { name: "test", mode: "hard", command: "echo test", scope: true },
      ],
    });
  /** Deps with a temp dir; `skips` maps a skip-file path to what the leg wrote. */
  const scopedDeps = (replies, skips = {}) => {
    const made = makeDeps({ runReplies: replies, readFileReplies: skips });
    made.calls.removed = [];
    made.deps.makeTempDir = () => "/tmp/scope-x";
    made.deps.removeTempDir = (dir) => made.calls.removed.push(dir);
    return made;
  };
  const legEnv = (calls, name) => calls.run.find((c) => c.cmd === `echo ${name}`)?.opts.env ?? {};

  it("passes the changed-file list and a per-leg skip file to scope legs only", async () => {
    const { deps, calls } = scopedDeps([...happy, ...files]);
    const r = await execute(deps, matrix(), { prOverride: null, push: false, dryRun: true });
    expect(r.exitCode).toBe(0);
    expect(calls.writeFile).toEqual([
      { path: "/tmp/scope-x/changed-files.json", content: JSON.stringify(["docs/a.md", "src/new.mjs", "src/old.mjs"]) },
    ]);
    expect(legEnv(calls, "lint")).toMatchObject({
      DOTBABEL_ATTEST_CHANGED_FILES: "/tmp/scope-x/changed-files.json",
      DOTBABEL_ATTEST_SKIP_FILE: "/tmp/scope-x/skip-1",
    });
    expect(legEnv(calls, "test").DOTBABEL_ATTEST_SKIP_FILE).toBe("/tmp/scope-x/skip-2");
    expect(legEnv(calls, "plain").DOTBABEL_ATTEST_CHANGED_FILES).toBeUndefined();
    expect(legEnv(calls, "plain").DOTBABEL_ATTEST_SKIP_FILE).toBeUndefined();
    expect(calls.removed).toEqual(["/tmp/scope-x"]);
  });

  it("records a leg that exits 0 after writing a skip reason as skipped, with the reason in the log", async () => {
    const { deps, calls } = scopedDeps([...happy, ...files], { "/tmp/scope-x/skip-1": Buffer.from("no changed file is linted\n") });
    const r = await execute(deps, matrix(), { prOverride: null, push: false, dryRun: true });
    expect(r.exitCode).toBe(0);
    expect(r.results.map((x) => [x.name, x.skipped === true, x.passed])).toEqual([
      ["plain", false, true],
      ["lint", true, true],
      ["test", false, true],
    ]);
    expect(calls.log.some((l) => /lint: SKIPPED \(out of scope: no changed file is linted\)/.test(l))).toBe(true);
    const parsed = parseAttestationComment(r.body);
    expect(parsed.payload.legs.map((l) => l.status)).toEqual(["pass", "skipped", "pass"]);
    expect(parsed.payload.full).toBeUndefined();
  });

  it("treats an empty skip file as a normal pass", async () => {
    const { deps } = scopedDeps([...happy, ...files], { "/tmp/scope-x/skip-1": "  \n" });
    const r = await execute(deps, matrix(), { prOverride: null, push: false, dryRun: true });
    expect(r.results[1]).toMatchObject({ passed: true });
    expect(r.results[1].skipped).toBeUndefined();
  });

  it("keeps a non-zero exit a failure even when the leg also wrote a skip reason", async () => {
    const replies = [[/^echo lint$/, { status: 1 }], ...happy, ...files];
    const { deps, calls } = scopedDeps(replies, { "/tmp/scope-x/skip-1": "nothing\n" });
    const r = await execute(deps, matrix(), { prOverride: null, push: false, dryRun: false });
    expect(r.exitCode).toBe(1);
    expect(r.results[1]).toMatchObject({ passed: false });
    expect(r.results[1].skipped).toBeUndefined();
    expect(JSON.parse(calls.appendLog[0].line).result).toBe("hard-fail");
  });

  it("never attests when every leg was scope-skipped — an empty run is not a pass", async () => {
    const cfg = validateConfig({
      matrix: [
        { name: "lint", mode: "hard", command: "echo lint", scope: true },
        { name: "test", mode: "hard", command: "echo test", scope: true },
      ],
    });
    const { deps, calls } = scopedDeps([...happy, ...files], {
      "/tmp/scope-x/skip-0": "nothing\n",
      "/tmp/scope-x/skip-1": "nothing\n",
    });
    const r = await execute(deps, cfg, { prOverride: null, push: false, dryRun: false });
    expect(r.exitCode).toBe(1);
    expect(calls.gh).toHaveLength(0);
    expect(JSON.parse(calls.appendLog[0].line).result).toBe("hard-fail");
  });

  it("fetches the file list for scope legs even without any diff rule, and fails open when it is unreadable", async () => {
    const replies = [...happy, [/pulls\/42\/files/, { status: 1, stderr: "api down" }]];
    const { deps, calls } = scopedDeps(replies);
    const r = await execute(deps, matrix(), { prOverride: null, push: false, dryRun: true });
    expect(r.exitCode).toBe(0);
    expect(calls.run.some((c) => /pulls\/42\/files/.test(c.cmd))).toBe(true);
    expect(legEnv(calls, "lint").DOTBABEL_ATTEST_CHANGED_FILES).toBeUndefined();
    expect(legEnv(calls, "lint").DOTBABEL_ATTEST_SKIP_FILE).toBeUndefined();
    expect(calls.writeFile).toEqual([]);
  });

  it("fails open when the list cannot be written or the deps have no temp dir", async () => {
    const unwritable = scopedDeps([...happy, ...files]);
    unwritable.deps.writeFile = () => {
      throw new Error("ENOSPC");
    };
    await execute(unwritable.deps, matrix(), { prOverride: null, push: false, dryRun: true });
    expect(legEnv(unwritable.calls, "lint").DOTBABEL_ATTEST_CHANGED_FILES).toBeUndefined();
    expect(unwritable.calls.warn.some((w) => /run in full/.test(w))).toBe(true);

    const noTemp = makeDeps({ runReplies: [...happy, ...files] });
    await execute(noTemp.deps, matrix(), { prOverride: null, push: false, dryRun: true });
    expect(legEnv(noTemp.calls, "lint").DOTBABEL_ATTEST_CHANGED_FILES).toBeUndefined();
  });

  it("does not fetch the file list when no leg is scoped and no leg has a diff rule", async () => {
    const cfg = validateConfig({ matrix: [{ name: "plain", mode: "hard", command: "echo plain" }] });
    const { deps, calls } = scopedDeps([...happy, ...files]);
    await execute(deps, cfg, { prOverride: null, push: false, dryRun: true });
    expect(calls.run.some((c) => /pulls\/42\/files/.test(c.cmd))).toBe(false);
  });

  it("--full ignores when and scope, passes no list, and records full in the payload", async () => {
    const cfg = validateConfig({
      matrix: [
        { name: "lint", mode: "hard", command: "echo lint", scope: true },
        { name: "gated", mode: "hard", command: "echo gated", when: { changedPaths: ["api/**"] } },
      ],
    });
    const { deps, calls } = scopedDeps([...happy, ...files]);
    const r = await execute(deps, cfg, { prOverride: null, push: false, dryRun: true, full: true });
    expect(r.exitCode).toBe(0);
    expect(calls.run.some((c) => /pulls\/42\/files/.test(c.cmd))).toBe(false);
    expect(calls.run.some((c) => c.cmd === "echo gated")).toBe(true);
    expect(legEnv(calls, "lint").DOTBABEL_ATTEST_CHANGED_FILES).toBeUndefined();
    expect(r.results.every((x) => !x.skipped)).toBe(true);
    expect(parseAttestationComment(r.body).payload.full).toBe(true);
    expect(JSON.parse(calls.appendLog[0].line).flags.full).toBe(true);
  });
});

