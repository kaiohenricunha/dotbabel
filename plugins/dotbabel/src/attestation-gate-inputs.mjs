/**
 * The attestation half of the merge-gate input gather.
 *
 * Lives here rather than in the bin, behind a `deps.run` seam, for the same
 * reason `criteria/gate-inputs.mjs` does: the whole gather can then be
 * exercised without a repository, a network, or a `gh` token. Every decision
 * that makes the trust model work is in this file — reading enforcement from
 * the base and not the head, the governed-file list, the `config_hash`
 * recomputation, the merge-base resolution — so leaving it untestable left the
 * trust model untested.
 *
 * Every value is read from the BASE ref, never the head. That is the model: a
 * pull request must not be able to switch enforcement off, widen its own trust
 * list, shrink the governed-file set, or drop a required leg, all of which it
 * could do by editing its own `.dotbabel.json` if the gate read the head.
 *
 * `.dotbabel.json` is JSON and read with `git show`, so evaluating the policy
 * never executes a line of the pull request's code. That is also why the policy
 * does not live in `.local-attest.config.mjs`, which is an executable module
 * and is hashed, never evaluated.
 *
 * @typedef {{run: (argv: string[]) => {status: number, stdout: string, stderr: string}}} GateDeps
 */

import { DEFAULT_GOVERNANCE_FILES, hashGovernanceFiles, isGovernablePath } from "./attestation.mjs";

const SHA_RE = /^[0-9a-f]{40}$/i;

/**
 * True when a commit object is present in this clone.
 *
 * `git cat-file -e <sha>^{commit}` is the cheap existence probe: it resolves
 * the object and exits non-zero when it is absent. The criteria half runs the
 * same probe for the same reason — without it, "the base commit is not in this
 * clone" is indistinguishable from "the base ref declares no policy", and the
 * second answer silently disables the gate.
 *
 * @param {GateDeps} deps
 * @param {string} sha
 * @returns {boolean}
 */
function refIsReadable(deps, sha) {
  return deps.run(["git", "cat-file", "-e", `${sha}^{commit}`]).status === 0;
}

/**
 * A file's contents at a revision, or null when it is not there.
 *
 * Argv form, never a shell string: `path` comes from configuration, and this
 * file's sibling in `criteria/gate-inputs.mjs` records that an earlier revision
 * of the same call shape shipped a real command injection.
 *
 * @param {GateDeps} deps
 * @param {string} rev
 * @param {string} path
 * @returns {string|null}
 */
function showAtRev(deps, rev, path) {
  const r = deps.run(["git", "show", `${rev}:${path}`]);
  return r.status === 0 ? r.stdout : null;
}

/**
 * A branch name that is safe to put in a ref path: no leading dash, no `..`,
 * no `//`, no whitespace, and none of the characters git gives a meaning to in
 * a revision (`~^:?*[\\` and `@{`).
 */
const BRANCH_RE = /^(?!-)(?!.*\.\.)(?!.*\/\/)(?!.*@\{)[A-Za-z0-9._\/-]+(?<![./])$/;

/**
 * The commit at the remote-tracking tip of the base branch, `origin/<name>`.
 *
 * A pull request's `baseRefOid` is the base commit GitHub recorded at its last
 * sync, so an old pull request keeps an old one. The tip is what the merge
 * lands on, and it carries the trunk's current policy.
 *
 * @param {GateDeps} deps
 * @param {string} name
 * @returns {string|null} The tip SHA, or null when the ref is not in this clone.
 */
function baseTip(deps, name) {
  const r = deps.run([
    "git",
    "rev-parse",
    "--verify",
    "--quiet",
    `refs/remotes/origin/${name}^{commit}`,
  ]);
  const sha = r.status === 0 ? r.stdout.trim() : "";
  return SHA_RE.test(sha) ? sha : null;
}

/**
 * The `attestation` object of `.dotbabel.json` at a revision, or null when the
 * file is absent or does not parse. An unparseable config counts as no policy
 * rather than a guessed one: it is the trunk's own committed state, so it is a
 * repository bug to fix on the trunk, not something a pull request can exploit.
 *
 * @param {GateDeps} deps
 * @param {string} rev
 * @returns {object|null}
 */
function policyAtRev(deps, rev) {
  try {
    const raw = showAtRev(deps, rev, ".dotbabel.json");
    return raw === null ? null : (JSON.parse(raw)?.attestation ?? null);
  } catch {
    return null;
  }
}

/**
 * The whole parsed `.dotbabel.json` at a base commit, or undefined when that
 * commit has none.
 *
 * For callers that must read policy from the same base the merge gate reads
 * (`pr-stack spot-check` reads `attestation.spot_check` here), and must not
 * share `attestationGateInputs`' leniency: that gather turns an unparseable
 * config into "no policy" because enforcement off is its safe default, but a
 * spot-check policy that silently became the default would lower the check
 * rate without anyone seeing it. So this throws on an unreadable commit and on
 * JSON that does not parse.
 *
 * @param {GateDeps} deps
 * @param {string} baseSha The pull request's `baseRefOid`.
 * @returns {unknown}
 */
export function baseConfigAtRev(deps, baseSha) {
  if (typeof baseSha !== "string" || !SHA_RE.test(baseSha)) {
    throw new Error(`base must be a full 40-character SHA, got ${JSON.stringify(baseSha)}`);
  }
  if (!refIsReadable(deps, baseSha)) {
    throw new Error(`base commit ${baseSha} is not in this clone; run \`git fetch\` and retry`);
  }
  const raw = showAtRev(deps, baseSha, ".dotbabel.json");
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`${baseSha}:.dotbabel.json is not readable JSON: ${err.message}`);
  }
}

/**
 * Build the attestation half of the merge-gate input.
 *
 * The policy is read at two commits: the pull request's `baseRefOid`, and,
 * when the view names the base branch, the current tip of `origin/<branch>`.
 * The stricter one wins: enforcement is on when either enables it, and then the
 * tip's policy applies when the tip enforces, because the merge lands on the
 * tip. A pull request opened before the trunk turned enforcement on therefore
 * cannot merge on its old, policy-free base.
 *
 * Returns `{}` when neither commit has opted in, leaving `checkMergeGate` on
 * exactly its pre-attestation behaviour. That is the bootstrap path, and it is
 * deliberately distinct from an unreadable base, which blocks. A tip that is
 * not in this clone blocks when the base enforces; otherwise the result is
 * `{attestationTipUnreadable}`, which keeps the state off and adds a warning.
 *
 * @param {GateDeps} deps
 * @param {{headRefOid?: string, baseRefOid?: string, baseRefName?: string}} view `gh pr view` JSON.
 * @param {object[]|null} comments Already-fetched PR comments, or null when unreadable.
 * @returns {object}
 */
export function attestationGateInputs(deps, view, comments) {
  const headSha = String(view?.headRefOid ?? "");
  const baseSha = String(view?.baseRefOid ?? "");
  if (!SHA_RE.test(headSha) || !SHA_RE.test(baseSha)) return {};

  // REL-21: an unreadable base is not "no policy". Probe before reading, so a
  // shallow clone, a stale worktree or an unfetched base fails closed with its
  // own reason instead of silently turning the whole ladder off.
  if (!refIsReadable(deps, baseSha)) {
    return {
      attestationEnforced: true,
      headRefOid: headSha,
      attestationBaseUnreadable: baseSha,
      attestationComments: comments,
    };
  }

  const basePolicy = policyAtRev(deps, baseSha);

  // The base branch tip. A view without a base branch name keeps the old,
  // base-only reading. A name that is not a plain ref name counts as a tip
  // that is not in this clone. A missing tip blocks only when the PR's base
  // already enforces: the repository opted in, so a fetch is a fair ask. When
  // the base does not enforce, the state stays off with a warning, so a clone
  // with another remote name never blocks a repository that never opted in.
  let tipSha = null;
  if (view?.baseRefName !== undefined && view?.baseRefName !== null) {
    const name = String(view.baseRefName);
    tipSha = BRANCH_RE.test(name) ? baseTip(deps, name) : null;
    if (tipSha === null) {
      if (basePolicy?.enforce !== true) return { attestationTipUnreadable: `origin/${name}` };
      return {
        attestationEnforced: true,
        headRefOid: headSha,
        attestationBaseUnreadable: `origin/${name}`,
        attestationComments: comments,
      };
    }
  }

  const tipPolicy = tipSha === null || tipSha === baseSha ? null : policyAtRev(deps, tipSha);
  let policy = null;
  let policySha = baseSha;
  if (tipPolicy?.enforce === true) {
    policy = tipPolicy;
    policySha = tipSha;
  } else if (basePolicy?.enforce === true) {
    policy = basePolicy;
  }
  if (!policy) return {};

  const declared =
    Array.isArray(policy.governance_files) && policy.governance_files.length > 0
      ? policy.governance_files.map(String)
      : [...DEFAULT_GOVERNANCE_FILES];
  const governed = declared.filter(isGovernablePath);

  // The merge base, not the base tip. It is the fork point, so it is stable
  // while the trunk advances and only a rebase moves it — and a rebase moves
  // the head SHA too, which the ladder already catches.
  const mb = deps.run(["git", "merge-base", baseSha, headSha]);
  const mergeBase = mb.status === 0 && mb.stdout.trim() !== "" ? mb.stdout.trim() : null;

  // Which governed files THIS pull request edits, as opposed to the base
  // having moved under it. The two look identical to the hash comparison — both
  // make the recorded hash differ from the base's — but they need opposite
  // recoveries: a moved base is fixed by rebasing and re-attesting, while an
  // edited governed file can never be authorized by evidence at all.
  //
  // Diffed from the MERGE BASE, so only the pull request's own side counts.
  // `null` means "cannot tell" and is kept distinct from `[]`, "known none": a
  // gate that collapsed the two would have to guess which one it was holding.
  let governedTouched = null;
  if (mergeBase !== null && governed.length > 0) {
    const d = deps.run(["git", "diff", "--name-only", mergeBase, headSha, "--", ...governed]);
    if (d.status === 0) {
      governedTouched = d.stdout
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l !== "");
    }
  }

  return {
    attestationEnforced: true,
    // Supplied here, not inherited from the criteria half: `criteriaGateInputs`
    // returns a bare `{}` whenever no spec is in scope, and a gather that
    // depended on that spread reported ATTESTATION_INVALID for every pull
    // request that happened to touch nothing spec-linked.
    headRefOid: headSha,
    attestationComments: comments,
    attestationTrustedAssociations: Array.isArray(policy.trusted_associations)
      ? policy.trusted_associations
      : ["OWNER"],
    requiredLegs: Array.isArray(policy.required_legs) ? policy.required_legs : [],
    expectedConfigHash: hashGovernanceFiles(
      governed.map((path) => ({ path, bytes: showAtRev(deps, policySha, path) })),
    ),
    expectedMergeBase: mergeBase,
    attestationGovernedTouched: governedTouched,
  };
}
