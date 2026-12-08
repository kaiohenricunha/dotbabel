#!/usr/bin/env node
/**
 * dotbabel-fleet — keep concurrent Claude Code sessions off each other's
 * files and CPUs.
 *
 * A session's first edit to a file in a governed repo (one with a
 * `.dotbabel.json`) claims that path. The PreToolUse hook then denies another
 * live session's edit to it, and the deny reason names the owner to
 * SendMessage. Claims live in a machine-level ledger keyed by the repo's
 * origin URL, so every worktree and every clone of one repo share them. A
 * claim ends when its owner releases it, when the owner's process exits, or
 * when the worktree it was made in is removed.
 *
 * Event feed: after a `gh pr merge`, the post-tool hook records the merge
 * (confirmed through `gh pr view`), and every other session that claims
 * files in that repo reads it on its next tool call or prompt.
 *
 * Merge token: one session at a time per repo rebases onto the base, attests,
 * and merges. The pre-bash hook takes the repo's token for such a command and
 * denies it while another live session holds the token; a recorded merge, the
 * holder's exit, or an idle hour frees it.
 *
 * CPU lanes: `lane` runs a command through scripts/fleet-lane.sh, which waits
 * for a free lane of CPUs and pins the command to it, and `lanes` shows who
 * holds each lane. hooks/fleet-shell-prefix.sh (the CLAUDE_CODE_SHELL_PREFIX
 * target) sends heavy Bash tool commands to the same script.
 *
 * ALL git and bash shell-outs live here. `src/fleet/*` decides, stores, and formats.
 *
 * Usage:
 *   dotbabel fleet board   [--json]
 *   dotbabel fleet claim   <pattern>... [--note <text>] [--json]
 *   dotbabel fleet release <pattern>... | --all
 *   dotbabel fleet prune
 *   dotbabel fleet hook    pre-edit | pre-bash | session-start | post-tool | prompt   (hook JSON on stdin)
 *   dotbabel fleet lane    [--name <label>] -- <command> [args...]
 *   dotbabel fleet lanes   [--json]
 *   dotbabel fleet events  [--all] [--json]
 *   dotbabel fleet event   --pr <N> [--repo <owner/name>]
 *   dotbabel fleet token   [status | take | release | leave] [--json]
 *   dotbabel fleet cpu-share [--status] [--json]
 *
 * Environment:
 *   DOTBABEL_FLEET_MODE=off               turn the hooks off
 *   DOTBABEL_FLEET_ESCALATE_MINUTES=<n>   ask the user after n minutes of blocks (default 15, 0 = never)
 *   DOTBABEL_FLEET_TOKEN_IDLE_MINUTES=<n> free an unused merge token after n minutes (default 20)
 *   DOTBABEL_FLEET_MERGE_IDLE_MINUTES=<n> free a post-attest or merge token after n minutes (default 5)
 *   DOTBABEL_FLEET_CPU_WEIGHT=<n|off>     CPU weight of each session scope (default 100)
 *   DOTBABEL_FLEET_STATE_DIR=<dir>        ledger root (default $XDG_STATE_HOME/dotbabel/fleet)
 *   CLAUDE_CONFIG_DIR                     where Claude Code keeps sessions/ (default ~/.claude)
 *
 * Exits:
 *   0   ok. `hook` always exits 0: it fails open, so a broken ledger never blocks an edit
 *   1   `claim` refused: a live peer holds an overlapping claim; `token take` refused:
 *       a live peer holds the token; `token release`: this session holds no token
 *   N   `lane`: the command's own exit status
 *   2   environment error: not in a git repo, or not inside a Claude Code session
 *   64  bad CLI invocation
 */

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { invokedDirectly, misfiredAs } from "../src/lib/invoked-direct.mjs";
import { parse } from "../src/lib/argv.mjs";
import { EXIT_CODES } from "../src/lib/exit-codes.mjs";
import {
  formatAskReason,
  formatBoard,
  formatDenyReason,
  formatSessionContext,
} from "../src/fleet/format.mjs";
import { deliverEvents, listEventNames, parseMergeCommand, readEvents, recordMerge } from "../src/fleet/events.mjs";
import { formatLanes, parseLayout, readLaneState } from "../src/fleet/lanes.mjs";
import {
  RECORD_SCHEMA,
  listRepoDirs,
  ownClaimsByRepo,
  readDenials,
  readOwnerRecords,
  removeOwnerRecord,
  repoDir,
  stateRoot,
  writeDenials,
  writeOwnerRecord,
} from "../src/fleet/ledger.mjs";
import {
  addClaim,
  decideEdit,
  isSharedPath,
  normalizePattern,
  normalizeRemote,
  patternsOverlap,
  releaseClaims,
} from "../src/fleet/policy.mjs";
import { cpuWeightSetting, sessionScope, setPropertyArgs } from "../src/fleet/cpushare.mjs";
import { ownerFromEntry, readRegistry, sessionsDir } from "../src/fleet/registry.mjs";
import { hostAdapter } from "../src/fleet/host-adapter.mjs";
import { patchPaths } from "../src/fleet/patch-paths.mjs";
import { addHookCommands, shellQuote } from "../src/lib/hooks-json.mjs";
import {
  createRequest,
  formatInbox,
  formatRequests,
  noteSession,
  readRequests,
  releaseRequests,
  replyRequest,
  takeInbox,
  validateRequestText,
  wakeUpText,
} from "../src/fleet/requests.mjs";
import { deliver } from "../src/peer/transport.mjs";
import { platformAdapter, describePlatformAdapter } from "../src/fleet/platform-adapter.mjs";
import {
  DEFAULT_MERGE_IDLE_MS,
  DEFAULT_TOKEN_IDLE_MS,
  findTokenCommand,
  formatTokenDeny,
  formatTokenStatus,
  isAttestCommand,
  readToken,
  releaseToken,
  takeToken,
  tokenHolder,
  touchToken,
  tokenQueue,
  leaveTokenQueue,
  parkToken,
  validateMergeCommand,
} from "../src/fleet/token.mjs";
import { listCloneTasks } from "../src/task-state.mjs";

const TOOL = "dotbabel-fleet";
// The Codex tool shell exports CODEX_THREAD_ID (its hooks do not, so they set the host explicitly).
const HOST = hostAdapter(process.env.DOTBABEL_FLEET_HOST || (process.env.CODEX_THREAD_ID ? "codex" : "claude"));
const findSelf = (args) => HOST.identity?.(args) ?? null;
const isOwnerAlive = (owner, opts) => HOST.isAlive?.(owner, opts) ?? true;
const HOST_NAME = HOST.host === "claude" ? "Claude Code" : HOST.label;
/** Whether the process of an owner key ("<pid>-<procStart>") still runs. */
const ownerKeyAlive = (key) => {
  const [pid, procStart] = String(key).split("-");
  return Number(pid) > 0 && isOwnerAlive({ pid: Number(pid), procStart: procStart && procStart !== "0" ? procStart : null });
};
/** This session as an owner, with the host it runs in (the request channel needs it). */
const selfOwner = (entry) => ({ ...ownerFromEntry(entry), host: HOST.host });
const SELF_PATH = fileURLToPath(import.meta.url);
const LANE_SCRIPT = path.resolve(path.dirname(SELF_PATH), "../scripts/fleet-lane.sh");
const SUBCOMMANDS = new Set(["board", "claim", "release", "prune", "hook", "lane", "lanes", "events", "event", "token", "cpu-share", "setup", "ask", "requests", "reply"]);
// park and resume are for scripts/fleet-lane.sh, around a local-attest's wait.
const TOKEN_ACTIONS = new Set(["status", "take", "release", "leave", "park", "resume"]);
const TOKEN_ACTION_TEXT = { rebase: "rebase onto the base", attest: "local-attest", merge: "gh pr merge" };
const PR_FIELDS = "number,title,state,mergeCommit,baseRefName,headRefName,files,url";
const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const DEFAULT_ESCALATE_MINUTES = 15;

const USAGE = `Usage:
  dotbabel fleet board   [--json]                       show the claims in this repo
  dotbabel fleet claim   <pattern>... [--note <text>]   claim paths or globs for this session
  dotbabel fleet release <pattern>... | --all           release this session's claims
  dotbabel fleet prune                                  remove claims of exited sessions
  dotbabel fleet hook    <event>                        hook entry for Claude Code or Codex (JSON on stdin):
                                                        pre-edit, pre-bash, session-start, post-tool, prompt
  dotbabel fleet lane    [--name <label>] -- <cmd>...   run a command in a free CPU lane
  dotbabel fleet lanes   [--json]                       show the CPU lanes and who holds them
  dotbabel fleet events  [--all] [--json]               show recent merges in this repo (or all repos)
  dotbabel fleet event   --pr <N> [--repo <owner/name>] record a merge made outside Claude Code
  dotbabel fleet token   [status | take | release | leave] show the token and queue, take, release, or leave
  dotbabel fleet cpu-share [--status]                    give every live session's scope an equal CPU weight
  dotbabel fleet setup   --harness codex                add the fleet and task hooks to Codex's hooks.json
  dotbabel fleet ask     <path> --message <text>        ask the session that claims <path> (any host)
  dotbabel fleet requests [--json]                      list the requests this session received and sent
  dotbabel fleet reply   <id> --message <text>          answer a request about your claim

Patterns are relative to the repo root. A bare path also covers everything
below it; ** and * are globs.

Exit codes: 0 ok, 1 claim or token refused, 2 env error, 64 usage error.`;

class UsageError extends Error {}
class EnvError extends Error {}

// ---------------------------------------------------------------- git ----

/** Git with the caller's GIT_DIR / GIT_WORK_TREE removed, so -C decides the repo. */
function git(cwd, args) {
  const env = { ...process.env };
  for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete env[k];
  const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8", env });
  return r.status === 0 ? r.stdout : null;
}

/** The nearest existing directory at or above `target`, and the segments below it. */
function nearestDir(target) {
  let dir = path.resolve(target);
  const rest = [];
  if (!isDir(dir)) {
    rest.unshift(path.basename(dir));
    dir = path.dirname(dir);
  }
  while (!isDir(dir)) {
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    rest.unshift(path.basename(dir));
    dir = parent;
  }
  return { dir, rest };
}

function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/**
 * The repo that holds `target`, with the target's repo-relative path.
 * `target` can name a file or directory that does not exist yet.
 */
function resolveRepo(target) {
  const near = nearestDir(target);
  if (!near) return null;
  const out = git(near.dir, [
    "rev-parse",
    "--path-format=absolute",
    "--show-toplevel",
    "--git-common-dir",
    "--show-prefix",
  ]);
  if (out === null) return null;
  const [toplevel, commonDir, prefix = ""] = out.split("\n");
  if (!toplevel || !commonDir) return null;
  const rel = [prefix.replace(/\/+$/, ""), ...near.rest].filter(Boolean).join("/");
  const remote = git(toplevel, ["config", "--get", "remote.origin.url"]);
  const key = normalizeRemote(remote) ?? `local:${commonDir}`;
  const branch = (git(toplevel, ["symbolic-ref", "--short", "-q", "HEAD"]) ?? "").trim() || null;
  const config = readFleetConfig(toplevel);
  return { toplevel, rel, key, branch, governed: config !== null, config: config ?? {} };
}

/** `.dotbabel.json` → its `fleet` object; null when the repo is not governed. */
function readFleetConfig(toplevel) {
  const file = path.join(toplevel, ".dotbabel.json");
  if (!fs.existsSync(file)) return null;
  try {
    const fleet = JSON.parse(fs.readFileSync(file, "utf8"))?.fleet;
    return fleet && typeof fleet === "object" && !Array.isArray(fleet) ? fleet : {};
  } catch {
    return {};
  }
}

function isIgnored(toplevel, rel) {
  return git(toplevel, ["check-ignore", "-q", "--", rel]) !== null;
}

// ------------------------------------------------------------ settings ----

function fleetOff(repo) {
  return (process.env.DOTBABEL_FLEET_MODE || repo.config.mode) === "off";
}

function sharedGlobs(repo) {
  const shared = repo.config.shared;
  return Array.isArray(shared) ? shared.filter((s) => typeof s === "string") : [];
}

function escalateAfterMs(repo) {
  const raw = process.env.DOTBABEL_FLEET_ESCALATE_MINUTES ?? repo.config.escalate_after_minutes;
  const minutes = raw === undefined || raw === "" ? NaN : Number(raw);
  return (Number.isFinite(minutes) && minutes >= 0 ? minutes : DEFAULT_ESCALATE_MINUTES) * 60_000;
}

function tokenIdleMs(repo) {
  const raw = process.env.DOTBABEL_FLEET_TOKEN_IDLE_MINUTES ?? repo?.config?.token_idle_minutes;
  const minutes = raw === undefined || raw === "" ? NaN : Number(raw);
  return Number.isFinite(minutes) && minutes >= 0 ? minutes * 60_000 : DEFAULT_TOKEN_IDLE_MS;
}

function mergeIdleMs(repo) {
  const raw = process.env.DOTBABEL_FLEET_MERGE_IDLE_MINUTES ?? repo?.config?.merge_idle_minutes;
  const minutes = raw === undefined || raw === "" ? NaN : Number(raw);
  return Number.isFinite(minutes) && minutes >= 0 ? minutes * 60_000 : DEFAULT_MERGE_IDLE_MS;
}

/** The base branch names a rebase must name to need the merge token. */
function baseBranches(repo) {
  const head = repo ? (git(repo.toplevel, ["symbolic-ref", "--short", "-q", "refs/remotes/origin/HEAD"]) ?? "").trim() : "";
  const bases = new Set(["main", "master"]);
  if (head.includes("/")) bases.add(head.slice(head.indexOf("/") + 1));
  return [...bases];
}

/** How a session should run this CLI: the `dotbabel` on PATH, or this file. */
function cliCommand() {
  const onPath = (process.env.PATH ?? "")
    .split(path.delimiter)
    .some((dir) => dir && fs.existsSync(path.join(dir, "dotbabel")));
  return onPath ? "dotbabel fleet" : `node ${JSON.stringify(SELF_PATH)}`;
}

// -------------------------------------------------------------- owners ----

/** True when the registry can vouch for liveness: readable, with a live entry. */
function registryHealthy(registry) {
  return HOST.capabilities.liveness.support === "supported" && registry.ok && registry.entries.some((e) => isOwnerAlive(e));
}

/**
 * Owner views for a repo ledger. With `prune`, records of exited owners are
 * deleted instead of returned — only call it that way when the registry is
 * healthy, or a changed registry format would read as "everyone exited".
 */
function loadOwners(dir, registry, { prune, selfKey = null }) {
  const byPid = new Map(registry.entries.map((e) => [e.pid, e]));
  const owners = [];
  let removed = 0;
  for (const record of readOwnerRecords(dir)) {
    const alive = isOwnerAlive(record.owner);
    if (!alive && prune) {
      removeOwnerRecord(dir, record.owner.key);
      removed += 1;
      continue;
    }
    const entry = byPid.get(record.owner.pid);
    const live = entry && ownerFromEntry(entry).key === record.owner.key ? entry : null;
    owners.push({
      key: record.owner.key,
      name: live?.name ?? record.owner.name ?? `pid ${record.owner.pid}`,
      status: live?.status ?? (alive ? "unknown" : "exited"),
      alive,
      self: record.owner.key === selfKey,
      record,
      claims: record.claims.map((c) => ({ ...c, active: !c.worktree || fs.existsSync(c.worktree) })),
    });
  }
  return { owners, removed };
}

function emptyRecord(repoKey, owner) {
  return { schema: RECORD_SCHEMA, repo: repoKey, owner, claims: [], updatedAt: new Date().toISOString() };
}

/** This session's record with the current identity, minus claims whose worktree is gone. */
function ownRecord(owners, repoKey, self) {
  const record = owners.find((o) => o.key === self.key)?.record ?? emptyRecord(repoKey, self);
  return { ...record, owner: self, claims: record.claims.filter((c) => !c.worktree || fs.existsSync(c.worktree)) };
}

/** Save an owner record, or remove it when no claim is left. */
function saveRecord(dir, record) {
  if (record.claims.length === 0) removeOwnerRecord(dir, record.owner.key);
  else writeOwnerRecord(dir, record);
}

// --------------------------------------------------------------- hooks ----

/** The paths an edit tool call writes: one for Claude Code, every file of a Codex patch. */
function editTargets(input) {
  if (EDIT_TOOLS.has(input.tool_name)) {
    const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
    return typeof target === "string" && target !== "" ? [target] : [];
  }
  if (input.tool_name === "apply_patch") return patchPaths(input.tool_input?.command) ?? [];
  return [];
}

/**
 * PreToolUse on Edit / Write / MultiEdit / NotebookEdit, and on a Codex
 * apply_patch. Returns the hook output object, or null to allow silently.
 * A patch is judged file by file; when one file is refused, the claims this
 * call made for the others are given back, so a refused patch claims nothing.
 */
function preEdit(input, now) {
  const cwd = input.cwd || process.cwd();
  const claimed = [];
  for (const target of editTargets(input)) {
    const result = guardEdit(path.isAbsolute(target) ? target : path.resolve(cwd, target), input, now);
    if (result.claimed) claimed.push(result.claimed);
    if (result.out) {
      for (const { dir, key, rel } of claimed) {
        const record = readOwnerRecords(dir).find((r) => r.owner.key === key);
        if (record) saveRecord(dir, releaseClaims(record, [rel]).record);
      }
      return result.out;
    }
  }
  return null;
}

/**
 * Judge and claim one path. Returns the hook output when the edit is refused,
 * and the claim this call wrote, if any.
 *
 * @returns {{out: object|null, claimed: {dir: string, key: string, rel: string}|null}}
 */
function guardEdit(abs, input, now) {
  const allow = { out: null, claimed: null };
  const repo = resolveRepo(abs);
  if (!repo?.governed || fleetOff(repo) || !repo.rel) return allow;
  if (isIgnored(repo.toplevel, repo.rel)) return allow;
  const shared = isSharedPath(repo.rel, sharedGlobs(repo));

  const registry = readRegistry(sessionsDir());
  const selfEntry = findSelf({ entries: registry.entries, sessionId: input.session_id, startPid: process.ppid });
  if (!selfEntry) return allow;
  const self = selfOwner(selfEntry);
  const dir = repoDir(stateRoot(), repo.key);
  // A shared file is never claimed; it changes only outside a peer's merge token.
  if (shared) return { out: tokenDeny(dir, repo, self, `edit of ${repo.rel}`, now), claimed: null };
  const window = escalateAfterMs(repo);
  const denials = readDenials(dir, self.key);
  const judge = (owners) =>
    decideEdit({ rel: repo.rel, selfKey: self.key, owners, denial: denials[repo.rel] ?? null, now, escalateAfterMs: window });

  let { owners } = loadOwners(dir, registry, { prune: true, selfKey: self.key });
  let verdict = judge(owners);
  let claimed = null;
  if (verdict.action === "allow" && verdict.claimNeeded) {
    const claim = {
      pattern: repo.rel,
      source: "auto",
      // Stamp the write, not the start of this hook. A session whose re-read
      // below misses a peer then always holds the earlier claim, so the peer's
      // own re-read makes it yield.
      claimedAt: new Date().toISOString(),
      branch: repo.branch,
      worktree: repo.toplevel,
      note: null,
    };
    writeOwnerRecord(dir, addClaim(ownRecord(owners, repo.key, self), claim));
    // Two sessions can pass the check in the same moment. Read again; the
    // later claim yields, and both sides compute the same order.
    ({ owners } = loadOwners(dir, registry, { prune: false, selfKey: self.key }));
    verdict = judge(owners);
    if (verdict.action !== "allow") {
      const again = owners.find((o) => o.key === self.key)?.record;
      if (again) saveRecord(dir, releaseClaims(again, [repo.rel]).record);
    } else {
      claimed = { dir, key: self.key, rel: repo.rel };
    }
  }

  if (verdict.action === "allow") {
    if (denials[repo.rel]) {
      delete denials[repo.rel];
      writeDenials(dir, self.key, denials);
    }
    return { out: null, claimed };
  }
  if (verdict.action === "deny" && window > 0) {
    denials[repo.rel] = { owner: verdict.conflict.owner.key, firstDeniedAt: verdict.firstDeniedAt };
    writeDenials(dir, self.key, denials);
  }
  const reason =
    verdict.action === "ask"
      ? formatAskReason({ rel: repo.rel, conflict: verdict.conflict, since: verdict.since, now })
      : formatDenyReason({
          rel: repo.rel,
          repoKey: repo.key,
          conflict: verdict.conflict,
          cli: cliCommand(),
          escalateAt: verdict.escalateAt,
          now,
        });
  // Codex has no "ask": an unsupported decision fails the hook and the edit goes ahead.
  const blocked = verdict.action === "ask" && !HOST.ask;
  const text = blocked
    ? `${reason}\nThis host cannot ask for approval from a hook, so the edit stays blocked. Stop and ask your user whether to wait, or to have the owner release the claim.`
    : reason;
  return {
    out: {
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: blocked ? "deny" : verdict.action, permissionDecisionReason: text },
    },
    claimed: null,
  };
}

/** The deny output when a live peer holds the repo's token, or null. */
function tokenDeny(dir, repo, self, action, now) {
  const idleMs = tokenIdleMs(repo);
  const holder = tokenHolder(readToken(dir), { now, idleMs });
  const queue = tokenQueue(dir, { now, idleMs });
  if ((!holder && (!queue.length || queue[0].owner.key === self.key)) || holder?.owner.key === self.key) return null;
  return denyOutput(formatTokenDeny({ repoKey: repo.key, holder, action, cli: cliCommand(), now, idleMs, position: queue.findIndex((e) => e.owner.key === self.key) + 1 }));
}

function tokenTasks(repo) {
  if (!repo.toplevel) return [];
  return listCloneTasks(repo.toplevel).tasks;
}

function denyOutput(reason) {
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } };
}

/**
 * The repo a token command acts on: `gh pr merge --repo` names it, `git -C`
 * moves to it, and otherwise it is the session's directory. A --repo outside
 * any checkout of it counts as governed once the fleet keeps a ledger for it.
 */
function tokenRepo(found, cwd) {
  const here = resolveRepo(found.cwd ? path.resolve(cwd, found.cwd) : cwd);
  if (!found.repo) return here;
  const key = normalizeRemote(`https://${found.repo.split("/").length > 2 ? "" : "github.com/"}${found.repo}`);
  if (!key) return null;
  if (here?.key === key) return here;
  const known = fs.existsSync(repoDir(stateRoot(), key));
  return { key, branch: null, governed: known, config: {} };
}

/**
 * PreToolUse on Bash: a rebase onto the base, a local-attest, or a gh pr merge
 * takes the repo's merge token, and is denied while a live peer holds it.
 */
function preBash(input, now) {
  if (input.tool_name !== "Bash") return null;
  const cwd = input.cwd || process.cwd();
  const found = findTokenCommand(input.tool_input?.command, { bases: baseBranches(resolveRepo(cwd)) });
  if (!found) return null;
  const repo = tokenRepo(found, cwd);
  if (!repo?.governed || fleetOff(repo)) return null;
  const selfEntry = findSelf({ entries: readRegistry(sessionsDir()).entries, sessionId: input.session_id, startPid: process.ppid });
  if (!selfEntry) return null;
  const self = selfOwner(selfEntry);
  if (found.kind === "merge") {
    const check = validateMergeCommand(input.tool_input?.command);
    if (!check.ok) return denyOutput(check.reason);
  }
  const idleMs = tokenIdleMs(repo);
  const result = takeToken(repoDir(stateRoot(), repo.key), {
    repoKey: repo.key,
    owner: self,
    branch: repo.branch,
    kind: found.kind,
    now,
    idleMs,
    mergeIdleMs: mergeIdleMs(repo),
    tasks: tokenTasks(repo),
  });
  if (result.taken) return null;
  const action = TOKEN_ACTION_TEXT[found.kind];
  return denyOutput(formatTokenDeny({ repoKey: repo.key, ...result, action, cli: cliCommand(), now, idleMs }));
}

/** SessionStart: the claims in the session's repo, as plain context text. */
function sessionStart(input) {
  const registry = readRegistry(sessionsDir());
  const selfEntry = findSelf({ entries: registry.entries, sessionId: input.session_id, startPid: process.ppid });
  const selfKey = selfEntry ? ownerFromEntry(selfEntry).key : null;
  // Every start maps its session id, /clear included, so requests reach the owner.
  noteSession(stateRoot(), input.session_id, selfKey, { isAlive: ownerKeyAlive });
  const repo = resolveRepo(input.cwd || process.cwd());
  if (!repo?.governed || fleetOff(repo)) return "";
  const { owners } = loadOwners(repoDir(stateRoot(), repo.key), registry, {
    prune: selfEntry !== null,
    selfKey,
  });
  return formatSessionContext({ repoKey: repo.key, owners, cli: cliCommand() });
}

function runHook(event) {
  if (!HOST.adapter) return;
  let input;
  try {
    input = JSON.parse(fs.readFileSync(0, "utf8"));
  } catch {
    return;
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  if (event === "pre-edit" || event === "pre-bash") {
    const out = (event === "pre-edit" ? preEdit : preBash)(input, Date.now());
    if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
  } else if (event === "session-start") {
    // The fair CPU share is per machine, so it applies in every repo.
    ensureCpuShare();
    const text = sessionStart(input);
    if (text) process.stdout.write(`${text}\n`);
  } else if (event === "post-tool" || event === "prompt") {
    const out = eventHook(input, event);
    if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
  }
}

// ------------------------------------------------------------ commands ----

/**
 * `setup --harness codex`: add the fleet hooks and the task context hook to
 * Codex's hooks.json, additively. The user reviews and trusts them in Codex
 * with /hooks; this command changes no trust or permission setting.
 */
function cmdSetup(args) {
  if (args.positional.length > 0) throw new UsageError("setup takes no positional argument");
  if (args.flags.harness !== "codex") throw new UsageError("setup needs --harness codex (Claude Code hooks come from dotbabel bootstrap)");
  const hooksDir = path.resolve(path.dirname(SELF_PATH), "../hooks");
  const guard = (event) => `DOTBABEL_FLEET_HOST=codex ${shellQuote(path.join(hooksDir, "fleet-guard.sh"))} ${event}`;
  const file = path.join(process.env.CODEX_HOME || path.join(os.homedir(), ".codex"), "hooks.json");
  let result;
  try {
    result = addHookCommands(file, [
      { event: "PreToolUse", matcher: "^apply_patch$", command: guard("pre-edit"), timeout: 10 },
      { event: "PreToolUse", matcher: "^Bash$", command: guard("pre-bash"), timeout: 10 },
      { event: "PostToolUse", command: guard("post-tool"), timeout: 10 },
      { event: "UserPromptSubmit", command: guard("prompt"), timeout: 10 },
      { event: "SessionStart", command: guard("session-start"), timeout: 10 },
      { event: "SessionStart", command: shellQuote(path.join(hooksDir, "task-context.sh")), timeout: 10 },
    ]);
  } catch (err) {
    throw new EnvError(/** @type {Error} */ (err).message);
  }
  process.stdout.write(
    `${result.added ? `Added ${result.added} hook(s) to` : "The hooks are already in"} ${result.file}.\n` +
      "In Codex, review and trust them with /hooks, then restart or resume the session.\n",
  );
  return EXIT_CODES.OK;
}

/**
 * Push a fixed one-line notice to an idle Codex session (`codex queue`).
 * Codex stores it as user input, so it never carries another session's text.
 * Claude Code sessions read their inbox through their hooks; a socket push to
 * an interactive Claude session is accepted but never queued.
 */
function wakeUp(who, kind, request) {
  if (who?.host !== "codex" || !who.sessionId) return;
  // Best effort: a failed push leaves the notice in the inbox for the next hook call.
  deliver({ harness: "codex", sessionId: who.sessionId }, wakeUpText(kind, request, cliCommand())).catch(() => {});
}

/** `ask <path> --message <text>`: ask the live session whose claim blocks <path>. */
function cmdAsk(args) {
  if (args.positional.length !== 1) throw new UsageError("ask needs one path");
  let text;
  try {
    text = validateRequestText(args.flags.message);
  } catch (err) {
    throw new UsageError(/** @type {Error} */ (err).message);
  }
  const abs = path.resolve(process.cwd(), args.positional[0]);
  const repo = resolveRepo(abs);
  if (!repo?.rel) throw new EnvError(`not inside a git repository: ${args.positional[0]}`);
  const registry = readRegistry(sessionsDir());
  const self = requireSelf(registry);
  const dir = repoDir(stateRoot(), repo.key);
  const { owners } = loadOwners(dir, registry, { prune: false, selfKey: self.key });
  const verdict = decideEdit({ rel: repo.rel, selfKey: self.key, owners, now: Date.now(), escalateAfterMs: 0 });
  if (verdict.action === "allow") {
    process.stderr.write(`${TOOL}: no other live session claims ${repo.rel} in ${repo.key}; edit it, or claim it first.\n`);
    return EXIT_CODES.VALIDATION;
  }
  const owner = verdict.conflict.owner.record.owner;
  const request = createRequest(stateRoot(), { from: self, to: owner, repo: repo.key, path: repo.rel, pattern: verdict.conflict.claim.pattern, text });
  wakeUp(owner, "ask", request);
  process.stdout.write(
    `Request ${request.id} sent to "${owner.name ?? owner.key}" about ${repo.rel} (claim ${request.pattern}).\n` +
      `The owner sees it at its next tool call or prompt. Its answer, or the release, reaches you the same way; to check now, run: ${cliCommand()} requests\n`,
  );
  return EXIT_CODES.OK;
}

/** `requests [--json]`: the requests this session received and sent. */
function cmdRequests(args) {
  if (args.positional.length > 0) throw new UsageError("requests takes no positional argument");
  const self = requireSelf(readRegistry(sessionsDir()));
  const all = readRequests(stateRoot());
  // A resumed session is a new process; its session id still names what it sent and received.
  const mine = (who) => who.key === self.key || (self.sessionId && who.sessionId === self.sessionId);
  const incoming = all.filter((r) => mine(r.to));
  const outgoing = all.filter((r) => mine(r.from));
  process.stdout.write(args.json ? `${JSON.stringify({ incoming, outgoing }, null, 2)}\n` : `${formatRequests({ incoming, outgoing }, cliCommand())}\n`);
  return EXIT_CODES.OK;
}

/** `reply <id> --message <text>`: answer a request about this session's claim. */
function cmdReply(args) {
  if (args.positional.length !== 1) throw new UsageError("reply needs one request id");
  try {
    validateRequestText(args.flags.message);
  } catch (err) {
    throw new UsageError(/** @type {Error} */ (err).message);
  }
  const self = requireSelf(readRegistry(sessionsDir()));
  let request;
  try {
    request = replyRequest(stateRoot(), args.positional[0], { by: self, text: args.flags.message });
  } catch (err) {
    process.stderr.write(`${TOOL}: ${/** @type {Error} */ (err).message}\n`);
    return EXIT_CODES.VALIDATION;
  }
  wakeUp(request.from, "reply", request);
  process.stdout.write(`Answered request ${request.id} from "${request.from.name ?? request.from.key}".\n`);
  return EXIT_CODES.OK;
}

function requireRepo() {
  const repo = resolveRepo(process.cwd());
  if (!repo) throw new EnvError("not inside a git repository");
  return repo;
}

function requireSelf(registry) {
  const entry = findSelf({ entries: registry.entries, startPid: process.ppid });
  if (!entry) {
    throw new EnvError(
      `cannot find the ${HOST_NAME} session that runs this command. Run it from a ${HOST_NAME} session (its shell tool).` +
        (HOST.host === "codex" ? " A sandboxed Codex shell cannot see its process tree: run it with Full access (/permissions)." : ""),
    );
  }
  return selfOwner(entry);
}

function cmdBoard(args) {
  const repo = requireRepo();
  const registry = readRegistry(sessionsDir());
  const selfEntry = findSelf({ entries: registry.entries, startPid: process.ppid });
  const selfKey = selfEntry ? ownerFromEntry(selfEntry).key : null;
  const { owners, removed } = loadOwners(repoDir(stateRoot(), repo.key), registry, {
    prune: registryHealthy(registry),
    selfKey,
  });
  const now = Date.now();
  const holder = tokenHolder(readToken(repoDir(stateRoot(), repo.key)), { now, idleMs: tokenIdleMs(repo) });
  if (args.json) {
    const view = owners.map(({ record, ...o }) => ({ ...o, pid: record.owner.pid }));
    process.stdout.write(`${JSON.stringify({ repo: repo.key, self: selfKey, owners: view, removed, token: holder }, null, 2)}\n`);
  } else {
    const token = formatTokenStatus({ repoKey: repo.key, holder, now, idleMs: tokenIdleMs(repo) });
    process.stdout.write(`${formatBoard({ repoKey: repo.key, owners, removed, now })}\n${token}\n`);
  }
  return EXIT_CODES.OK;
}

function cmdClaim(args) {
  if (args.positional.length === 0) throw new UsageError("claim needs at least one pattern");
  const patterns = args.positional.map((p) => {
    try {
      return normalizePattern(p);
    } catch (err) {
      throw new UsageError(/** @type {Error} */ (err).message);
    }
  });
  const repo = requireRepo();
  const registry = readRegistry(sessionsDir());
  const self = requireSelf(registry);
  const dir = repoDir(stateRoot(), repo.key);
  const { owners } = loadOwners(dir, registry, { prune: true, selfKey: self.key });

  const conflicts = [];
  for (const pattern of patterns) {
    for (const o of owners.filter((x) => x.alive && x.key !== self.key)) {
      for (const c of o.claims.filter((x) => x.active && patternsOverlap(pattern, x.pattern))) {
        conflicts.push(`  ${pattern}: "${o.name}" claims ${c.pattern}${c.branch ? ` (branch ${c.branch})` : ""}`);
      }
    }
  }
  if (conflicts.length > 0) {
    process.stderr.write(
      `${TOOL}: claim refused. Live sessions hold overlapping claims:\n${conflicts.join("\n")}\n` +
        "SendMessage each owner to agree on the split, or claim a narrower pattern.\n",
    );
    return EXIT_CODES.VALIDATION;
  }

  let record = ownRecord(owners, repo.key, self);
  const claimedAt = new Date().toISOString();
  const note = typeof args.flags.note === "string" && args.flags.note.trim() ? args.flags.note.trim() : null;
  for (const pattern of patterns) {
    record = addClaim(record, { pattern, source: "explicit", claimedAt, branch: repo.branch, worktree: repo.toplevel, note });
  }
  writeOwnerRecord(dir, record);
  if (args.json) {
    process.stdout.write(`${JSON.stringify({ repo: repo.key, owner: self, claimed: patterns }, null, 2)}\n`);
  } else {
    process.stdout.write(`Claimed ${patterns.join(", ")} in ${repo.key} for "${self.name ?? self.key}".\n`);
    if (!repo.governed) {
      process.stdout.write(`Note: ${repo.toplevel} has no .dotbabel.json, so the edit guard does not run there.\n`);
    }
  }
  return EXIT_CODES.OK;
}

function cmdRelease(args) {
  const all = Boolean(args.flags.all);
  if (!all && args.positional.length === 0) throw new UsageError("release needs a pattern or --all");
  const patterns = all
    ? "all"
    : args.positional.map((p) => {
        try {
          return normalizePattern(p);
        } catch (err) {
          throw new UsageError(/** @type {Error} */ (err).message);
        }
      });
  const repo = requireRepo();
  const registry = readRegistry(sessionsDir());
  const self = requireSelf(registry);
  const dir = repoDir(stateRoot(), repo.key);
  const mine = readOwnerRecords(dir).find((r) => r.owner.key === self.key);
  if (!mine) {
    process.stdout.write("This session holds no claims in this repo.\n");
    return EXIT_CODES.OK;
  }
  const { record, removed } = releaseClaims(mine, patterns);
  saveRecord(dir, { ...record, updatedAt: new Date().toISOString() });
  if (removed.length > 0) {
    const resolved = releaseRequests(stateRoot(), { ownerKey: self.key, repo: repo.key, patterns: removed.map((c) => c.pattern) });
    for (const request of resolved) wakeUp(request.from, "released", request);
  }
  process.stdout.write(
    removed.length === 0
      ? "No claim matched.\n"
      : `Released ${removed.map((c) => c.pattern).join(", ")} in ${repo.key}.\n`,
  );
  return EXIT_CODES.OK;
}

function cmdPrune() {
  const registry = readRegistry(sessionsDir());
  if (!registryHealthy(registry)) {
    throw new EnvError(`cannot read a live Claude Code session registry at ${sessionsDir()}, so liveness is unknown`);
  }
  let removed = 0;
  for (const dir of listRepoDirs(stateRoot())) {
    removed += loadOwners(dir, registry, { prune: true }).removed;
  }
  process.stdout.write(`prune: removed ${removed} claim record${removed === 1 ? "" : "s"} of exited sessions.\n`);
  return EXIT_CODES.OK;
}

// -------------------------------------------------------------- events ----

/** `gh pr view` JSON for a merge target (null: the current branch's PR), or null when gh fails. */
function ghPrView(target, repo, cwd) {
  const args = ["pr", "view", ...(target ? [target] : []), "--json", PR_FIELDS, ...(repo ? ["--repo", repo] : [])];
  const r = spawnSync("gh", args, { cwd, encoding: "utf8", timeout: 15_000 });
  if (r.status !== 0) return null;
  try {
    return JSON.parse(r.stdout);
  } catch {
    return null;
  }
}

/**
 * Record a confirmed merge, then release the merging session's own claims on
 * the merged branch: that work has landed.
 */
function recordMergeBy(pr, self) {
  const root = stateRoot();
  const result = recordMerge(root, pr, { by: self });
  if (self && result.event) releaseToken(repoDir(root, result.event.repo), self.key);
  if (self && result.event?.head) {
    const dir = repoDir(root, result.event.repo);
    const mine = readOwnerRecords(dir).find((r) => r.owner.key === self.key);
    const kept = mine ? mine.claims.filter((c) => c.branch !== result.event.head) : [];
    if (mine && kept.length !== mine.claims.length) {
      saveRecord(dir, { ...mine, claims: kept, updatedAt: new Date().toISOString() });
    }
  }
  return result;
}

/**
 * PostToolUse (`post-tool`) and UserPromptSubmit (`prompt`): record a
 * `gh pr merge` this session just ran, then tell the session about merges it
 * has not seen. fleet-guard.sh starts this only when there is something to do.
 */
function eventHook(input, event) {
  const registry = readRegistry(sessionsDir());
  const selfEntry = findSelf({ entries: registry.entries, sessionId: input.session_id, startPid: process.ppid });
  const self = selfEntry ? selfOwner(selfEntry) : null;
  if (event === "post-tool" && input.tool_name === "Bash") {
    const merge = parseMergeCommand(input.tool_input?.command);
    const pr = merge ? ghPrView(merge.target, merge.repo, input.cwd || process.cwd()) : null;
    if (pr) recordMergeBy(pr, self);
    // A holder's rebase or attest that just ended used the token. Once an
    // attest finishes, cap the remaining lease to mergeIdleMs so an unattended
    // merge prompt cannot block the repo for the full token window.
    const cmd = input.tool_input?.command;
    const found = self && !merge ? findTokenCommand(cmd) : null;
    const attestEnded = Boolean(self && !merge && (found?.kind === "attest" || isAttestCommand(cmd)));
    const repo = found
      ? tokenRepo(found, input.cwd || process.cwd())
      : attestEnded
        ? resolveRepo(input.cwd || process.cwd())
        : null;
    if (repo?.key) {
      const expiresInMs = attestEnded ? mergeIdleMs(repo) : tokenIdleMs(repo);
      touchToken(repoDir(stateRoot(), repo.key), self.key, { expiresInMs });
    }
  }
  const root = stateRoot();
  // An unidentified session still advances its marker, so the shell fast path stays fast.
  const text = deliverEvents(root, input.session_id, {
    selfKey: self?.key ?? null,
    claimsByRepo: self ? ownClaimsByRepo(root, self.key) : {},
    startedAt: selfEntry?.startedAt ?? null,
  });
  noteSession(root, input.session_id, self?.key ?? null, { isAlive: ownerKeyAlive });
  const news = [text, formatInbox(takeInbox(root, self?.key), cliCommand())].filter(Boolean).join("\n");
  if (!news) return null;
  const hookEventName = event === "prompt" ? "UserPromptSubmit" : "PostToolUse";
  return { hookSpecificOutput: { hookEventName, additionalContext: news } };
}

/** `events [--all] [--json]`: the merges recorded in the last 7 days, newest first. */
function cmdEvents(args) {
  const all = Boolean(args.flags.all);
  const repo = all ? null : requireRepo();
  const events = readEvents(stateRoot(), listEventNames(stateRoot()))
    .map((e) => e.event)
    .filter((e) => all || e.repo === repo.key)
    .reverse();
  if (args.json) {
    process.stdout.write(`${JSON.stringify({ repo: repo?.key ?? null, events }, null, 2)}\n`);
    return EXIT_CODES.OK;
  }
  if (events.length === 0) {
    process.stdout.write(`No merges recorded${repo ? ` for ${repo.key}` : ""} in the last 7 days.\n`);
    return EXIT_CODES.OK;
  }
  for (const e of events) {
    const when = String(e.at).slice(0, 16).replace("T", " ");
    const count = Array.isArray(e.files) ? e.files.length : 0;
    const cols = [when, `#${e.pr} ${e.title ?? ""}`.trim(), String(e.sha).slice(0, 7), `${count} files`];
    if (e.by?.name) cols.push(`by ${e.by.name}`);
    if (all) cols.push(e.repo);
    process.stdout.write(`${cols.join("  ")}\n`);
  }
  return EXIT_CODES.OK;
}

/** `event --pr <N> [--repo <owner/name>]`: record a merge made outside Claude Code. */
function cmdEvent(args) {
  if (typeof args.flags.pr !== "string" || args.flags.pr === "") throw new UsageError("event needs --pr <number>");
  const repo = typeof args.flags.repo === "string" ? args.flags.repo : null;
  const pr = ghPrView(args.flags.pr, repo, process.cwd());
  if (!pr) throw new EnvError("gh pr view failed. Check `gh auth status` and the --pr and --repo values.");
  const selfEntry = findSelf({ entries: readRegistry(sessionsDir()).entries, startPid: process.ppid });
  const result = recordMergeBy(pr, selfEntry ? selfOwner(selfEntry) : null);
  if (result.reason === "not-merged") {
    process.stderr.write(`${TOOL}: #${pr.number ?? args.flags.pr} is not merged, so there is nothing to record.\n`);
    return EXIT_CODES.VALIDATION;
  }
  const what = `#${result.event.pr} (${String(result.event.sha).slice(0, 7)}) in ${result.event.repo}`;
  process.stdout.write(result.recorded ? `Recorded the merge of ${what}.\n` : `Already recorded: ${what}.\n`);
  return EXIT_CODES.OK;
}

// --------------------------------------------------------------- token ----

/** `token [status | take | release | leave | park | resume] [--json]`: this repo's merge token. */
function cmdToken(args) {
  const action = args.positional[0] ?? "status";
  if (!TOKEN_ACTIONS.has(action)) throw new UsageError(`token takes status, take, release, leave, park, or resume, not "${action}"`);
  const repo = requireRepo();
  const dir = repoDir(stateRoot(), repo.key);
  const now = Date.now();
  const idleMs = tokenIdleMs(repo);
  if (action === "status") {
    const queue = HOST.adapter ? tokenQueue(dir, { now, idleMs, tasks: tokenTasks(repo) }) : readToken(dir)?.queue ?? [];
    const holder = tokenHolder(readToken(dir), { now, idleMs });
    const out = args.json
      ? JSON.stringify({ repo: repo.key, holder, queue }, null, 2)
      : [formatTokenStatus({ repoKey: repo.key, holder, now, idleMs }), ...queue.map((e, i) => `  ${i + 1}. ${e.owner.name ?? e.owner.key} — ${e.reservedUntil ? `reserved until ${e.reservedUntil}` : "waiting"}`)].join("\n");
    process.stdout.write(`${out}\n`);
    return EXIT_CODES.OK;
  }
  const self = requireSelf(readRegistry(sessionsDir()));
  if (action === "leave") {
    const removed = leaveTokenQueue(dir, self.key);
    process.stdout.write(removed ? "Left the merge queue.\n" : "This session is not in the merge queue.\n");
    return EXIT_CODES.OK;
  }
  if (action === "release") {
    const released = releaseToken(dir, self.key);
    process.stdout.write(released ? `Released the merge token for ${repo.key}.\n` : `This session holds no merge token for ${repo.key}.\n`);
    return released ? EXIT_CODES.OK : EXIT_CODES.VALIDATION;
  }
  if (action === "park") {
    const before = readToken(dir);
    const hadRebase = before?.owner?.key === self.key && before.attestOnly !== true;
    const names = listEventNames(stateRoot());
    const latestEvent = names[names.length - 1] ?? "none";
    const parked = parkToken(dir, self.key, { now });
    process.stdout.write(
      parked
        ? `Parked the merge token for ${repo.key}. had_rebase=${hadRebase ? 1 : 0} event=${latestEvent}\n`
        : `This session has no merge token to park for ${repo.key}.\n`,
    );
    return parked ? EXIT_CODES.OK : EXIT_CODES.VALIDATION;
  }
  const resume = action === "resume";
  if (resume && typeof args.flags.since === "string" && args.flags.since !== "") {
    const since = args.flags.since;
    const newer = listEventNames(stateRoot()).filter((n) => since === "none" || n > since);
    const moved = readEvents(stateRoot(), newer).find((e) => e.event.repo === repo.key);
    if (moved) {
      process.stderr.write(
        `dotbabel fleet: base moved in ${repo.key} while waiting for a CPU lane (PR #${moved.event.pr} merged). Rebase onto the base branch and retry.\n`,
      );
      return EXIT_CODES.VALIDATION;
    }
  }
  const result = takeToken(dir, {
    repoKey: repo.key,
    owner: self,
    branch: repo.branch,
    kind: resume ? "attest" : "manual",
    resume,
    now,
    idleMs,
    mergeIdleMs: mergeIdleMs(repo),
    tasks: tokenTasks(repo),
  });
  if (!result.taken) {
    const blocked = resume ? TOKEN_ACTION_TEXT.attest : "token take";
    process.stderr.write(`${formatTokenDeny({ repoKey: repo.key, ...result, action: blocked, cli: cliCommand(), now, idleMs })}\n`);
    return EXIT_CODES.VALIDATION;
  }
  process.stdout.write(`This session holds the merge token for ${repo.key}.\n`);
  return EXIT_CODES.OK;
}

// ----------------------------------------------------------- cpu share ----

/** Where /proc is; tests point it at a fake tree. */
function procRoot() {
  return process.env.DOTBABEL_FLEET_PROC_ROOT || "/proc";
}

function scopeOf(pid) {
  try {
    return sessionScope(fs.readFileSync(path.join(procRoot(), String(pid), "cgroup"), "utf8"));
  } catch {
    return null;
  }
}

/** Give a scope its CPU weight until the next boot. Fails quietly. */
function applyCpuShare(unit, weight) {
  const r = spawnSync("systemctl", setPropertyArgs(unit, weight), { timeout: 3000, stdio: "ignore" });
  return r.status === 0;
}

/** SessionStart: the hook's own session scope gets the weight. */
function ensureCpuShare() {
  if (platformAdapter().capabilities.cpuShare.support !== "supported") return;
  const weight = cpuWeightSetting(process.env);
  const scope = weight === null ? null : scopeOf("self");
  if (scope) applyCpuShare(scope.unit, weight);
}

/** `cpu-share [--status] [--json]`: the weight for every live session's scope. */
function cmdCpuShare(args) {
  if (!HOST.adapter) {
    process.stdout.write(`CPU share is off: host ${HOST.host} is unsupported.\n`);
    return EXIT_CODES.OK;
  }
  if (platformAdapter().capabilities.cpuShare.support !== "supported") {
    process.stdout.write(`${describePlatformAdapter(platformAdapter())}\n`);
    return EXIT_CODES.OK;
  }
  const weight = cpuWeightSetting(process.env);
  if (weight === null) {
    process.stdout.write("The fair CPU share is off (DOTBABEL_FLEET_CPU_WEIGHT).\n");
    return EXIT_CODES.OK;
  }
  const seen = new Set();
  const done = new Set();
  const sessions = [];
  for (const entry of readRegistry(sessionsDir()).entries) {
    if (seen.has(entry.pid) || !isOwnerAlive(entry, { procRoot: procRoot() })) continue;
    seen.add(entry.pid);
    const scope = scopeOf(entry.pid);
    let applied = false;
    if (scope && !args.flags.status) {
      applied = done.has(scope.unit) || applyCpuShare(scope.unit, weight);
      if (applied) done.add(scope.unit);
    }
    sessions.push({ name: entry.name ?? `pid ${entry.pid}`, pid: entry.pid, unit: scope?.unit ?? null, applied });
  }
  sessions.sort((a, b) => a.name.localeCompare(b.name));
  if (args.json) {
    process.stdout.write(`${JSON.stringify({ weight, status: Boolean(args.flags.status), sessions }, null, 2)}\n`);
    return EXIT_CODES.OK;
  }
  for (const s of sessions) {
    const state = !s.unit ? "not in a user app scope" : args.flags.status ? "found" : s.applied ? `CPUWeight=${weight}` : "systemctl failed";
    process.stdout.write(`  ${s.name}  ${s.unit ?? "-"}  ${state}\n`);
  }
  process.stdout.write(`${sessions.length} live session${sessions.length === 1 ? "" : "s"}.\n`);
  return EXIT_CODES.OK;
}

// --------------------------------------------------------------- lanes ----

/**
 * `lane [--name <label>] -- <command> [args...]`. Parsed by hand, because the
 * command's own flags must reach it untouched. Resolves to the command's exit
 * status. SIGINT is left to the terminal, which sends it to the whole process
 * group; SIGTERM and SIGHUP are forwarded, since they reach only this process.
 */
function cmdLane(argv) {
  let name = null;
  let priority = false;
  let i = 0;
  while (i < argv.length && argv[i] !== "--") {
    if (argv[i] === "--priority") {
      priority = true;
      i += 1;
      continue;
    }
    if (argv[i] !== "--name") break;
    if (argv[i + 1] === undefined) throw new UsageError("--name needs a value");
    name = argv[i + 1];
    i += 2;
  }
  if (argv[i] === "--") i += 1;
  const command = argv.slice(i);
  if (command.length === 0) throw new UsageError("lane needs a command: dotbabel fleet lane -- <command> [args...]");

  const env = { ...process.env };
  if (!env.DOTBABEL_LANE_SESSION) {
    const self = findSelf({ entries: readRegistry(sessionsDir()).entries, startPid: process.ppid });
    if (self?.name) env.DOTBABEL_LANE_SESSION = self.name;
  }
  const pin = platformAdapter().lanes;
  const args = pin ? [LANE_SCRIPT, ...(priority ? ["--priority"] : []), ...(name ? ["--name", name] : []), "--", ...command] : command.slice(1);
  return new Promise((resolve) => {
    const child = spawn(pin ? "bash" : command[0], args, { stdio: "inherit", env });
    const ignoreInt = () => {};
    const forward = (sig) => child.kill(sig);
    process.on("SIGINT", ignoreInt);
    process.on("SIGTERM", forward);
    process.on("SIGHUP", forward);
    child.on("error", (err) => {
      process.stderr.write(`${TOOL}: cannot run bash: ${err.message}\n`);
      resolve(EXIT_CODES.ENV);
    });
    child.on("exit", (code, signal) => {
      process.off("SIGINT", ignoreInt);
      process.off("SIGTERM", forward);
      process.off("SIGHUP", forward);
      resolve(code ?? 128 + (os.constants.signals[signal] ?? 0));
    });
  });
}

/** `lanes [--json]`: the layout from fleet-lane.sh, and who holds or waits for each lane. */
function cmdLanes(args) {
  if (!platformAdapter().lanes) {
    process.stdout.write(args.json ? `${JSON.stringify({ off: true, platform: process.platform, lanes: [], waiters: [] })}\n` : `${describePlatformAdapter(platformAdapter())}\n`);
    return EXIT_CODES.OK;
  }
  const r = spawnSync("bash", [LANE_SCRIPT, "--layout"], { encoding: "utf8" });
  if (r.status !== 0) throw new EnvError(`cannot read the lane layout: ${(r.stderr || "bash failed").trim()}`);
  const layout = parseLayout(r.stdout);
  const killSwitch = path.join(stateRoot(), "lanes.off");
  const switchedOff = fs.existsSync(killSwitch);
  const { holders, waiters } = layout.off ? { holders: {}, waiters: [] } : readLaneState(path.join(stateRoot(), "lanes"), layout);
  if (args.json) {
    const view = (info) => ({
      pid: Number(info.pid),
      label: info.label ?? null,
      session: info.session || null,
      cwd: info.cwd ?? null,
      startedAt: new Date(Number(info.started) * 1000).toISOString(),
    });
    const out = {
      off: layout.off || switchedOff,
      killSwitch: switchedOff ? killSwitch : null,
      ncpu: layout.ncpu,
      lanes: layout.lanes.map((l) => ({ ...l, holder: holders[l.index] ? view(holders[l.index]) : null })),
      waiters: waiters.map(view),
    };
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatLanes({ layout, holders, waiters, now: Date.now() })}\n`);
    if (switchedOff) process.stdout.write(`The kill switch ${killSwitch} is on, so commands run without a lane.\n`);
  }
  return EXIT_CODES.OK;
}

function main(argv) {
  if (argv[0] === "lane") {
    try {
      return cmdLane(argv.slice(1));
    } catch (err) {
      if (!(err instanceof UsageError)) throw err;
      process.stderr.write(`${TOOL}: ${err.message}\n`);
      return EXIT_CODES.USAGE;
    }
  }
  let args;
  try {
    args = parse(argv, {
      note: { type: "string" },
      all: { type: "boolean" },
      pr: { type: "string" },
      repo: { type: "string" },
      status: { type: "boolean" },
      harness: { type: "string" },
      message: { type: "string" },
      since: { type: "string" },
    });
  } catch (err) {
    process.stderr.write(`${TOOL}: ${/** @type {Error} */ (err).message}\n${USAGE}\n`);
    return EXIT_CODES.USAGE;
  }
  const [sub, ...rest] = args.positional;
  if (args.help || !sub) {
    process.stdout.write(`${USAGE}\n`);
    return args.help ? EXIT_CODES.OK : EXIT_CODES.USAGE;
  }
  if (!SUBCOMMANDS.has(sub)) {
    process.stderr.write(`${TOOL}: unknown subcommand "${sub}"\n${USAGE}\n`);
    return EXIT_CODES.USAGE;
  }
  if (sub === "hook") {
    // A hook must never fail the edit it guards: any error allows it.
    try {
      runHook(rest[0]);
    } catch (err) {
      if (process.env.DOTBABEL_FLEET_DEBUG) process.stderr.write(`${TOOL}: ${/** @type {Error} */ (err).stack}\n`);
    }
    return EXIT_CODES.OK;
  }
  const subArgs = { ...args, positional: rest };
  try {
    if (sub === "board") return cmdBoard(subArgs);
    if (sub === "claim") return cmdClaim(subArgs);
    if (sub === "release") return cmdRelease(subArgs);
    if (sub === "lanes") return cmdLanes(subArgs);
    if (sub === "events") return cmdEvents(subArgs);
    if (sub === "event") return cmdEvent(subArgs);
    if (sub === "token") return cmdToken(subArgs);
    if (sub === "cpu-share") return cmdCpuShare(subArgs);
    if (sub === "setup") return cmdSetup(subArgs);
    if (sub === "ask") return cmdAsk(subArgs);
    if (sub === "requests") return cmdRequests(subArgs);
    if (sub === "reply") return cmdReply(subArgs);
    return cmdPrune();
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(`${TOOL}: ${err.message}\n`);
      return EXIT_CODES.USAGE;
    }
    if (err instanceof EnvError) {
      process.stderr.write(`${TOOL}: ${err.message}\n`);
      return EXIT_CODES.ENV;
    }
    throw err;
  }
}

if (invokedDirectly(import.meta.url)) {
  Promise.resolve(main(process.argv.slice(2))).then((code) => {
    process.exitCode = code;
  });
} else if (misfiredAs(TOOL)) {
  process.stderr.write(`${TOOL}: entry guard did not match argv[1]=${process.argv[1]}\n`);
  process.exitCode = EXIT_CODES.ENV;
}
