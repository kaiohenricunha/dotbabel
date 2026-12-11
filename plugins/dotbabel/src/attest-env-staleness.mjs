/**
 * attest-env-staleness — warn when a pull request changes a dependency file
 * but the local environment the legs run in was last updated before that
 * change.
 *
 * A leg that runs in an existing `.venv` or `node_modules` tests the versions
 * installed there, not the ones the pull request asks for. The attestation
 * then says "pass" for a dependency bump whose new versions never ran. This
 * module does not block the run: it tells the operator, who can rebuild the
 * environment or rely on a CI run that installs it.
 *
 * Only Python and Node environments are checked, because only they keep the
 * installed packages in a directory of the repository. Go, Cargo and Bundler
 * use a shared cache, so a missing environment directory means no warning.
 */

import { posix } from "node:path";

/** Dependency files by basename, with the ecosystem that installs them. */
const PYTHON_FILES = new Set(["pyproject.toml", "poetry.lock", "uv.lock", "Pipfile", "Pipfile.lock", "setup.cfg", "setup.py"]);
const NODE_FILES = new Set(["package.json", "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock"]);

/** Environment directories by ecosystem, tried in this order. */
const ENV_DIRS = { python: [".venv", "venv"], node: ["node_modules"] };

/** Files a Node package manager rewrites on each install. */
const NODE_MARKERS = [".package-lock.json", ".modules.yaml", ".yarn-state.yml", ".yarn-integrity"];

/**
 * The ecosystem of a dependency file, or null when the path is not one.
 *
 * @param {string} path  repository-relative path
 * @returns {"python"|"node"|null}
 */
export function dependencyEcosystem(path) {
  const base = posix.basename(path);
  if (PYTHON_FILES.has(base) || /^requirements[\w.-]*\.(txt|in)$/.test(base)) return "python";
  if (NODE_FILES.has(base)) return "node";
  return null;
}

/**
 * A repository-relative path that is safe to stat and to hand to git.
 *
 * @param {string} path
 * @returns {boolean}
 */
function isPlainRelativePath(path) {
  return typeof path === "string" && path !== "" && !path.startsWith("/") && !path.split("/").includes("..");
}

/**
 * Find each changed dependency file whose environment was last updated before
 * the file's last change.
 *
 * Pure: every lookup is injected, so the rule is testable without a disk.
 *
 * @param {object} args
 * @param {string[]} args.changedFiles  the pull request's changed files
 * @param {(path: string) => number|null} args.changeTimeMs  when the file last
 *   changed in the attested history, or null when unknown
 * @param {(dir: string, ecosystem: "python"|"node") => number|null} args.envUpdatedMs
 *   when the environment directory `dir` was last updated, or null when it does
 *   not exist
 * @returns {{ file: string, ecosystem: "python"|"node", env: string, envMs: number, changeMs: number }[]}
 */
export function findStaleEnvironments({ changedFiles, changeTimeMs, envUpdatedMs }) {
  /** @type {{ file: string, ecosystem: "python"|"node", env: string, envMs: number, changeMs: number }[]} */
  const stale = [];
  for (const file of changedFiles) {
    const ecosystem = dependencyEcosystem(file);
    if (ecosystem === null || !isPlainRelativePath(file)) continue;
    const env = findEnvironment(posix.dirname(file), ecosystem, envUpdatedMs);
    if (env === null) continue;
    const changeMs = changeTimeMs(file);
    if (changeMs === null || env.envMs >= changeMs) continue;
    stale.push({ file, ecosystem, env: env.dir, envMs: env.envMs, changeMs });
  }
  return stale;
}

/**
 * The environment nearest to a dependency file: its own directory first, then
 * the repository root.
 *
 * @param {string} dir
 * @param {"python"|"node"} ecosystem
 * @param {(dir: string, ecosystem: "python"|"node") => number|null} envUpdatedMs
 * @returns {{ dir: string, envMs: number }|null}
 */
function findEnvironment(dir, ecosystem, envUpdatedMs) {
  const bases = dir === "." ? ["."] : [dir, "."];
  for (const base of bases) {
    for (const name of ENV_DIRS[ecosystem]) {
      const envDir = base === "." ? name : `${base}/${name}`;
      const envMs = envUpdatedMs(envDir, ecosystem);
      if (envMs !== null) return { dir: envDir, envMs };
    }
  }
  return null;
}

/**
 * When an environment directory was last updated, from the deps' file system.
 *
 * Python: the newest `site-packages` directory, which changes when a package
 * is added, removed or upgraded. Node: the newest install marker. Each falls
 * back to the directory itself.
 *
 * @param {{ mtimeMs?: (path: string) => number|null, listDir?: (path: string) => string[]|null }} deps
 * @param {string} dir
 * @param {"python"|"node"} ecosystem
 * @returns {number|null}
 */
export function environmentUpdatedMs(deps, dir, ecosystem) {
  const own = deps.mtimeMs(dir);
  if (own === null) return null;
  /** @type {string[]} */
  const candidates = [];
  if (ecosystem === "python") {
    for (const lib of ["lib", "lib64"]) {
      for (const entry of deps.listDir(`${dir}/${lib}`) ?? []) {
        if (entry.startsWith("python")) candidates.push(`${dir}/${lib}/${entry}/site-packages`);
      }
    }
    candidates.push(`${dir}/Lib/site-packages`);
  } else {
    for (const marker of NODE_MARKERS) candidates.push(`${dir}/${marker}`);
  }
  const times = candidates.map((p) => deps.mtimeMs(p)).filter((t) => t !== null);
  return times.length > 0 ? Math.max(...times) : own;
}

/**
 * Warn for each changed dependency file whose environment is older than the
 * change. Best effort: a missing file-system dep or a git error skips the
 * check, because the warning must never stop an attestation.
 *
 * @param {{ run: (cmd: string, opts?: object) => { status: number, stdout: string }, warn: (msg: string) => void, mtimeMs?: (path: string) => number|null, listDir?: (path: string) => string[]|null }} deps
 * @param {string[]|null} changedFiles
 * @returns {ReturnType<typeof findStaleEnvironments>}
 */
export function warnStaleEnvironments(deps, changedFiles) {
  if (!Array.isArray(changedFiles) || typeof deps.mtimeMs !== "function" || typeof deps.listDir !== "function") return [];
  let stale;
  try {
    stale = findStaleEnvironments({
      changedFiles,
      changeTimeMs: (file) => {
        // The path goes through the environment, never into the command text.
        const r = deps.run('git log -1 --format=%ct HEAD -- "$DOTBABEL_DEP_FILE"', {
          capture: true,
          env: { DOTBABEL_DEP_FILE: file },
        });
        const seconds = Number((r.stdout || "").trim());
        return r.status === 0 && Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
      },
      envUpdatedMs: (dir, ecosystem) => environmentUpdatedMs(deps, dir, ecosystem),
    });
  } catch {
    return [];
  }
  for (const s of stale) {
    deps.warn(
      `WARNING: this PR changes ${s.file}, but ${s.env} was last updated before that change ` +
        `(${s.env} ${new Date(s.envMs).toISOString()}, change ${new Date(s.changeMs).toISOString()}). ` +
        `The legs test the ${s.ecosystem} packages installed there, not the new versions: ` +
        "rebuild the environment, or rely on a CI run that installs it.",
    );
  }
  return stale;
}
