/**
 * The merge token of `dotbabel fleet`: a per-repo lease that lets one session
 * at a time rebase onto the base, attest, and merge. Without it, two pull
 * requests can each pass against an old base and then conflict once both
 * merge.
 *
 * Layout, next to the repo's claims ledger:
 *
 *   <root>/<repo-slug>/merge-token.json   the lease and its reservation queue
 *   <root>/<repo-slug>/merge-token.lock/  held for the few milliseconds of a change
 *
 * A token is held while its owner's process runs and the owner used it inside
 * the idle window. The owner gives it back by merging, by exiting, or with
 * `dotbabel fleet token release`.
 */

import fs from "node:fs";
import path from "node:path";
import { parseMergeCommand } from "./events.mjs";
import { formatAge } from "./format.mjs";
import { simpleCommands } from "./heavy.mjs";
import { isOwnerAlive } from "./registry.mjs";
import { reserveQueue } from "./merge-queue.mjs";

/** Version written now. Readers also accept version 1 without a queue. */
export const TOKEN_SCHEMA = 2;

/**
 * A holder that ran no token command for this long loses the token. It is
 * long enough for a holder that rebased to wait for a CPU lane and attest.
 */
export const DEFAULT_TOKEN_IDLE_MS = 20 * 60_000;

/**
 * Once local-attest finishes or `gh pr merge` starts, the holder only needs
 * a short window to finish merging so an unattended prompt cannot lock the repo.
 */
export const DEFAULT_MERGE_IDLE_MS = 5 * 60_000;

const TOKEN_FILE = "merge-token.json";
const LOCK_DIR = "merge-token.lock";
const LOCK_STALE_MS = 10_000;
const LOCK_WAIT_MS = 2_000;
const LOCK_RETRY_MS = 10;

// git rebase modes that continue or stop a rebase that already runs.
const REBASE_CONTROL = new Set(["--continue", "--skip", "--abort", "--quit", "--edit-todo", "--show-current-patch"]);
const GIT_VALUED = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"]);
const NPX_VALUED = new Set(["-p", "--package", "-c", "--call"]);

function tokenPath(dir) {
  return path.join(dir, TOKEN_FILE);
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Run `fn` while this process holds the token lock. A lock older than
 * LOCK_STALE_MS belongs to a process that died inside the lock and is removed.
 */
function withLock(dir, fn, waitMs = LOCK_WAIT_MS) {
  const lock = path.join(dir, LOCK_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code !== "EEXIST") throw err;
      let age = 0;
      try {
        age = Date.now() - fs.statSync(lock).mtimeMs;
      } catch {
        continue; // released between mkdir and stat
      }
      if (age > LOCK_STALE_MS) {
        fs.rmSync(lock, { recursive: true, force: true });
        continue;
      }
      if (Date.now() >= deadline) throw new Error(`merge token lock is busy: ${lock}`);
      sleep(LOCK_RETRY_MS);
    }
  }
  try {
    return fn();
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
  }
}

function writeAtomic(file, value) {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`);
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

/**
 * The repo's token as written, or null when there is none or it is unreadable.
 * It says nothing about whether the token is still held; see tokenHolder.
 *
 * @param {string} dir the repo's ledger directory
 * @returns {object|null}
 */
export function readToken(dir) {
  try {
    const token = JSON.parse(fs.readFileSync(tokenPath(dir), "utf8"));
    if (![1, TOKEN_SCHEMA].includes(token?.schema)) return null;
    if (token.owner !== null && typeof token.owner?.key !== "string") return null;
    if (token.owner === null && !Array.isArray(token.queue)) return null;
    return { ...token, schema: TOKEN_SCHEMA, queue: Array.isArray(token.queue) ? token.queue : [] };
  } catch {
    return null;
  }
}

function tokenDeadline(token, idleMs) {
  const touched = Date.parse(token.touchedAt);
  const idleEnd = touched + idleMs;
  const exp = token.expiresAt ? Date.parse(token.expiresAt) : NaN;
  return Number.isFinite(exp) ? Math.min(idleEnd, exp) : idleEnd;
}

/**
 * The token when it is held: its owner runs, and it used the token inside the
 * idle window (and before any phase-specific expiresAt). Null when free.
 *
 * @param {object|null} token from readToken
 * @param {{now: number, idleMs?: number, isAlive?: (owner: object) => boolean}} opts
 * @returns {object|null}
 */
export function tokenHolder(token, { now, idleMs = DEFAULT_TOKEN_IDLE_MS, isAlive = isOwnerAlive }) {
  if (!token?.owner) return null;
  const touched = Date.parse(token.touchedAt);
  if (!Number.isFinite(touched) || now >= tokenDeadline(token, idleMs)) return null;
  return isAlive(token.owner) ? token : null;
}

/**
 * Take the repo's token for `owner`, or take it again to mark it as used.
 *
 * @param {string} dir
 * @param {object} args
 * @param {string} args.repoKey
 * @param {{key: string, pid: number, procStart?: string|null, name?: string|null}} args.owner
 * @param {string|null} args.branch the branch the owner works on
 * @param {string} args.kind      "rebase", "attest", "merge", or "manual"
 * @param {number} [args.now]
 * @param {number} [args.idleMs]
 * @param {number} [args.mergeIdleMs]
 * @param {(owner: object) => boolean} [args.isAlive]
 * @param {number} [args.lockWaitMs]
 * @param {boolean} [args.resume] take back a parked token: a reservation does
 *   not block it, and a refusal puts the owner at the head of the queue
 * @returns {{taken: true, token: object}|{taken: false, holder: object}}
 */
export function takeToken(
  dir,
  {
    repoKey,
    owner,
    branch,
    kind,
    now = Date.now(),
    idleMs = DEFAULT_TOKEN_IDLE_MS,
    mergeIdleMs = DEFAULT_MERGE_IDLE_MS,
    isAlive = isOwnerAlive,
    lockWaitMs,
    tasks = [],
    resume = false,
  },
) {
  return withLock(
    dir,
    () => {
      const previous = readToken(dir);
      const holder = tokenHolder(previous, { now, idleMs, isAlive });
      let queue = queueEnabled(dir) ? reserveQueue(previous?.queue ?? [], { now, held: !!holder, isAlive, tasks }) : [];
      const reserved = !holder && !resume && queue.length > 0 && queue[0].owner.key !== owner.key;
      if ((holder && holder.owner.key !== owner.key) || reserved) {
        if (queueEnabled(dir) && !queue.some((e) => e.owner.key === owner.key)) {
          // A parked session had its turn already, so it arrives before the others.
          const joined = resume && queue.length ? Date.parse(queue[0].joinedAt) - 1 : now;
          const entry = { owner, branch: branch ?? null, joinedAt: new Date(joined).toISOString(), reservedUntil: null };
          queue = resume ? [entry, ...queue] : [...queue, entry];
          queue = reserveQueue(queue, { now, held: !!holder, isAlive, tasks });
        }
        writeAtomic(tokenPath(dir), { ...previous, schema: TOKEN_SCHEMA, owner: holder?.owner ?? null, queue });
        return { taken: false, holder, queue, position: queue.findIndex((e) => e.owner.key === owner.key) + 1 };
      }
      const at = new Date(now).toISOString();
      const ttl = kind === "merge" ? mergeIdleMs : idleMs;
      const token = {
        schema: TOKEN_SCHEMA,
        repo: repoKey,
        owner,
        branch: branch ?? null,
        kind,
        // True while only local-attests took this token: see parkToken.
        attestOnly: kind === "attest" && (holder ? holder.attestOnly === true : true),
        // Manual `token take` stays sticky across lane waits.
        manual: kind === "manual" || holder?.manual === true,
        takenAt: holder?.takenAt ?? at,
        touchedAt: at,
        expiresAt: new Date(now + ttl).toISOString(),
        queue: queue.filter((e) => e.owner.key !== owner.key).map((e) => ({ ...e, reservedUntil: null })),
      };
      writeAtomic(tokenPath(dir), token);
      return { taken: true, token };
    },
    lockWaitMs,
  );
}

/**
 * Mark the token as used, if `ownerKey` holds it. Never takes a free token.
 *
 * @param {string} dir
 * @param {string} ownerKey
 * @param {{now?: number, expiresInMs?: number|null}} [opts]
 * @returns {boolean} true when the owner holds the token
 */
export function touchToken(dir, ownerKey, { now = Date.now(), expiresInMs } = {}) {
  if (readToken(dir)?.owner?.key !== ownerKey) return false;
  return withLock(dir, () => {
    const token = readToken(dir);
    if (token?.owner?.key !== ownerKey) return false;
    const next = { ...token, touchedAt: new Date(now).toISOString() };
    if (expiresInMs === null) {
      delete next.expiresAt;
    } else if (typeof expiresInMs === "number" && Number.isFinite(expiresInMs)) {
      next.expiresAt = new Date(now + expiresInMs).toISOString();
    }
    writeAtomic(tokenPath(dir), next);
    return true;
  });
}

/**
 * Give the token back, if `ownerKey` holds it.
 *
 * @param {string} dir
 * @param {string} ownerKey
 * @returns {boolean} true when a token was released
 */
export function releaseToken(dir, ownerKey, { now = Date.now(), isAlive = isOwnerAlive } = {}) {
  if (readToken(dir)?.owner?.key !== ownerKey) return false;
  return withLock(dir, () => {
    const token = readToken(dir);
    if (token?.owner?.key !== ownerKey) return false;
    const queue = queueEnabled(dir) ? reserveQueue(token.queue, { now, held: false, isAlive }) : [];
    if (queue.length) writeAtomic(tokenPath(dir), { ...token, owner: null, queue });
    else fs.rmSync(tokenPath(dir), { force: true });
    return true;
  });
}

/**
 * Give the token back while the holder's attest waits for a CPU lane, so that
 * the wait does not block the merges of other sessions. Tokens taken explicitly
 * via `token take` (`manual`) stay sticky.
 *
 * @param {string} dir
 * @param {string} ownerKey
 * @param {{now?: number, isAlive?: (owner: object) => boolean}} [opts]
 * @returns {boolean} true when the token was parked
 */
export function parkToken(dir, ownerKey, opts = {}) {
  const token = readToken(dir);
  if (token?.owner?.key !== ownerKey || token.manual === true || token.kind === "manual") return false;
  return releaseToken(dir, ownerKey, opts);
}

function queueEnabled(dir) {
  return !fs.existsSync(path.join(dir, "queue.off")) && !fs.existsSync(path.join(dir, "..", "queue.off"));
}

/** Refresh the queue under its token lock, including expiry and dead owners.
 * @param {string} dir
 * @param {object} [opts]
 * @returns {object[]}
 */
export function tokenQueue(dir, opts = {}) {
  return withLock(dir, () => {
    const token = readToken(dir);
    if (!token) return [];
    const options = { now: Date.now(), isAlive: isOwnerAlive, ...opts };
    const queue = queueEnabled(dir) ? reserveQueue(token.queue, { ...options, held: !!tokenHolder(token, options) }) : [];
    writeAtomic(tokenPath(dir), { ...token, queue });
    return queue;
  });
}

/** Remove a session's reservation without releasing another session's token.
 * @param {string} dir
 * @param {string} ownerKey
 * @param {object} [opts]
 * @returns {boolean}
 */
export function leaveTokenQueue(dir, ownerKey, opts = {}) {
  return withLock(dir, () => {
    const token = readToken(dir);
    if (!token) return false;
    const kept = token.queue.filter((e) => e.owner.key !== ownerKey);
    if (kept.length === token.queue.length) return false;
    const options = { now: Date.now(), isAlive: isOwnerAlive, ...opts };
    const queue = reserveQueue(kept, { ...options, held: !!tokenHolder(token, options) });
    writeAtomic(tokenPath(dir), { ...token, queue });
    return true;
  });
}

function basename(word) {
  return word.slice(word.lastIndexOf("/") + 1);
}

/** True when a ref names a base branch: "main", "origin/main", "refs/heads/main". */
function namesBase(ref, bases) {
  return bases.some((b) => ref === b || ref.endsWith(`/${b}`));
}

/** `git [global options] <sub> <args>` → {sub, args, cwd}; cwd is the last -C. */
function gitParts(words) {
  let cwd = null;
  let k = 1;
  while (k < words.length && words[k].startsWith("-")) {
    const w = words[k];
    if (GIT_VALUED.has(w)) {
      if (w === "-C") cwd = cwd && !path.isAbsolute(words[k + 1] ?? "") ? path.join(cwd, words[k + 1] ?? "") : (words[k + 1] ?? null);
      k += 2;
    } else {
      k += 1;
    }
  }
  return { sub: words[k] ?? null, args: words.slice(k + 1), cwd };
}

function isBaseRebase({ sub, args }, bases) {
  if (sub === "rebase") {
    if (args.some((a) => REBASE_CONTROL.has(a))) return false;
    return args.some((a) => !a.startsWith("-") && namesBase(a, bases)) || args.some((a) => a.startsWith("--onto=") && namesBase(a.slice(7), bases));
  }
  if (sub === "pull") {
    const rebase = args.some((a) => a === "--rebase" || a === "-r" || (a.startsWith("--rebase=") && a !== "--rebase=false"));
    return rebase && args.some((a) => !a.startsWith("-") && namesBase(a, bases));
  }
  return false;
}

/** The words after an npx-style runner and its options. */
function afterRunner(words) {
  let k = 1;
  while (k < words.length && words[k].startsWith("-")) k += NPX_VALUED.has(words[k]) ? 2 : 1;
  return words.slice(k);
}

function isLocalAttest(words) {
  let w = words;
  if (["npx", "pnpx", "bunx", "node"].includes(basename(w[0]))) w = afterRunner(w);
  if (w.length === 0) return false;
  const tool = basename(w[0]).replace(/\.m?js$/, "");
  if (tool === "dotbabel-local-attest") return true;
  return tool === "dotbabel" && w[1] === "local-attest";
}

/**
 * True when a shell command runs a local attestation (`dotbabel local-attest`
 * or a package-manager `attest` script such as `npm run attest`).
 *
 * @param {string|null|undefined} command
 * @returns {boolean}
 */
export function isAttestCommand(command) {
  if (typeof command !== "string" || command.trim() === "") return false;
  for (const words of simpleCommands(command) ?? []) {
    if (isLocalAttest(words)) return true;
    const tool = basename(words[0]);
    if (["npm", "pnpm", "yarn", "bun"].includes(tool)) {
      let k = 1;
      while (k < words.length && words[k].startsWith("-")) k += ["-w", "--workspace", "--prefix", "-C", "--dir", "--filter", "--cwd"].includes(words[k]) ? 2 : 1;
      const sub = words[k];
      if ((sub === "run" || sub === "run-script") && words[k + 1] === "attest") return true;
      if (tool !== "npm" && tool !== "bun" && sub === "attest") return true;
    }
  }
  return false;
}

/**
 * Pre-validate a `gh pr merge` command before taking the merge token or prompting.
 * Catches literal short/malformed `--match-head-commit` SHAs that GitHub's GraphQL
 * API rejects after a human approval wait. Dynamic shell expansions (`$H`, `$(...)`)
 * pass through unchecked.
 *
 * @param {string|null|undefined} command
 * @returns {{ok: true}|{ok: false, reason: string}}
 */
export function validateMergeCommand(command) {
  if (typeof command !== "string" || findTokenCommand(command)?.kind !== "merge") return { ok: true };
  const rx = /--match-head-commit(?:=|\s+)("[^"]*"|'[^']*'|[^\s;&|]+)/g;
  let match;
  while ((match = rx.exec(command)) !== null) {
    const raw = match[1];
    if (raw.includes("$") || raw.includes("`")) continue;
    const unquoted = (raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")) ? raw.slice(1, -1) : raw;
    if (!/^[0-9a-f]{40}$/i.test(unquoted)) {
      return {
        ok: false,
        reason: `dotbabel fleet: gh pr merge --match-head-commit requires a full 40-character commit SHA (got ${JSON.stringify(unquoted)}). Resolve the full SHA before merging.`,
      };
    }
  }
  return { ok: true };
}

/**
 * The first command in a shell command line that needs the repo's merge
 * token: a rebase onto a base branch, a `dotbabel local-attest`, or a
 * `gh pr merge`. It reads quotes and separators, so `git commit -m "git
 * rebase main"` needs no token.
 *
 * @param {string|null|undefined} command
 * @param {{bases?: string[]}} [opts] the base branch names (default main, master)
 * @returns {{kind: "rebase"|"attest"|"merge", cwd: string|null, repo: string|null}|null}
 */
export function findTokenCommand(command, { bases = ["main", "master"] } = {}) {
  if (typeof command !== "string" || command.trim() === "") return null;
  for (const words of simpleCommands(command) ?? []) {
    const tool = basename(words[0]);
    if (tool === "git") {
      const parts = gitParts(words);
      if (isBaseRebase(parts, bases)) return { kind: "rebase", cwd: parts.cwd, repo: null };
    } else if (tool === "gh" && words[1] === "pr" && words[2] === "merge") {
      return { kind: "merge", cwd: null, repo: parseMergeCommand(words.join(" "))?.repo ?? null };
    } else if (isLocalAttest(words)) {
      return { kind: "attest", cwd: null, repo: null };
    }
  }
  return null;
}

/** Local wall-clock HH:MM of epoch ms. */
function clock(ms) {
  return new Date(ms).toTimeString().slice(0, 5);
}

function describeHolder(holder, now) {
  const parts = [];
  if (holder.branch) parts.push(`branch ${holder.branch}`);
  if (holder.kind) parts.push(holder.kind);
  const age = formatAge(now - Date.parse(holder.takenAt));
  parts.push(age === "just now" ? "taken just now" : `taken ${age} ago`);
  return parts.join(", ");
}

/**
 * The reason a session reads when the token guard blocks its command or edit.
 *
 * @param {object} args
 * @param {string} args.repoKey
 * @param {object} args.holder the held token
 * @param {string} args.action  what was blocked, such as "gh pr merge" or "an edit of package-lock.json"
 * @param {string} args.cli     how to run the fleet CLI, such as "dotbabel fleet"
 * @param {number} args.now
 * @param {number} args.idleMs
 * @returns {string}
 */
export function formatTokenDeny({ repoKey, holder, action, cli, now, idleMs, position = 0 }) {
  const ordinal = position % 100 >= 11 && position % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[position % 10] ?? "th");
  const queued = position ? `You are ${position}${ordinal} in the queue. Retry after its merge is recorded, or run ${cli} token leave.` : "";
  if (!holder) return `The merge token for ${repoKey} is reserved for the queue head. ${queued}`;
  const owner = `"${holder.owner.name ?? `pid ${holder.owner.pid}`}"`;
  return [
    `dotbabel fleet: the live session ${owner} holds the merge token for ${repoKey} (${describeHolder(holder, now)}).`,
    `This ${action} is blocked. Only one session at a time rebases onto the base, attests, and merges in a repo, so that two pull requests do not both pass against an old base.`,
    ...(queued ? [queued] : []),
    "Do this:",
    `1. Message ${owner} (SendMessage in Claude Code; from another host, ask the user to relay it). Ask when it merges, or ask it to give the token back with: ${cli} token release`,
    "2. Continue with other work, then try again.",
    `The token frees itself when ${owner} merges or exits, or at ${clock(tokenDeadline(holder, idleMs))} if it is not used again.`,
    "Do not run this step another way to get around the token.",
  ].join("\n");
}

/**
 * One line about the repo's token, for `token status` and the board.
 *
 * @param {{repoKey: string, holder: object|null, now: number, idleMs: number}} args
 * @returns {string}
 */
export function formatTokenStatus({ repoKey, holder, now, idleMs }) {
  if (!holder) return `Merge token for ${repoKey}: free.`;
  const name = holder.owner.name ?? `pid ${holder.owner.pid}`;
  const until = clock(tokenDeadline(holder, idleMs));
  return `Merge token for ${repoKey}: held by "${name}" (${describeHolder(holder, now)}), free at ${until} at the latest.`;
}
