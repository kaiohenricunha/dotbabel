import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  dependencyEcosystem,
  environmentUpdatedMs,
  findStaleEnvironments,
  warnStaleEnvironments,
} from "../src/attest-env-staleness.mjs";

const DAY = 86_400_000;
const CHANGE = Date.UTC(2026, 11, 11, 12);

/** A lookup table of environment directories and when each was updated. */
function envs(table) {
  return (dir) => (dir in table ? table[dir] : null);
}

describe("dependencyEcosystem", () => {
  it.each([
    ["requirements.txt", "python"],
    ["elt/requirements-exporter.txt", "python"],
    ["requirements.in", "python"],
    ["pyproject.toml", "python"],
    ["uv.lock", "python"],
    ["web/package-lock.json", "node"],
    ["pnpm-lock.yaml", "node"],
    ["package.json", "node"],
  ])("%s is a %s dependency file", (path, eco) => {
    expect(dependencyEcosystem(path)).toBe(eco);
  });

  it.each(["README.md", "src/requirements.py", "go.sum", "Cargo.lock", "docs/requirements.md"])(
    "%s is not a checked dependency file",
    (path) => {
      expect(dependencyEcosystem(path)).toBeNull();
    },
  );
});

describe("findStaleEnvironments", () => {
  it("reports a dependency change newer than the environment", () => {
    const stale = findStaleEnvironments({
      changedFiles: ["elt/requirements.txt", "elt/app.py"],
      changeTimeMs: () => CHANGE,
      envUpdatedMs: envs({ ".venv": CHANGE - DAY }),
    });
    expect(stale).toEqual([
      { file: "elt/requirements.txt", ecosystem: "python", env: ".venv", envMs: CHANGE - DAY, changeMs: CHANGE },
    ]);
  });

  it("says nothing when the environment was rebuilt after the change", () => {
    const stale = findStaleEnvironments({
      changedFiles: ["requirements.txt"],
      changeTimeMs: () => CHANGE,
      envUpdatedMs: envs({ ".venv": CHANGE + 1 }),
    });
    expect(stale).toEqual([]);
  });

  it("treats an environment updated at the same moment as current", () => {
    const stale = findStaleEnvironments({
      changedFiles: ["requirements.txt"],
      changeTimeMs: () => CHANGE,
      envUpdatedMs: envs({ ".venv": CHANGE }),
    });
    expect(stale).toEqual([]);
  });

  it("says nothing when no environment directory exists (the legs install their own)", () => {
    const stale = findStaleEnvironments({
      changedFiles: ["requirements.txt", "package-lock.json"],
      changeTimeMs: () => CHANGE,
      envUpdatedMs: envs({}),
    });
    expect(stale).toEqual([]);
  });

  it("says nothing for a PR that changes no dependency file", () => {
    let asked = 0;
    const stale = findStaleEnvironments({
      changedFiles: ["src/app.py", "README.md"],
      changeTimeMs: () => {
        asked += 1;
        return CHANGE;
      },
      envUpdatedMs: envs({ ".venv": 0 }),
    });
    expect(stale).toEqual([]);
    expect(asked).toBe(0);
  });

  it("prefers the environment next to the file over the root one", () => {
    const stale = findStaleEnvironments({
      changedFiles: ["web/package-lock.json"],
      changeTimeMs: () => CHANGE,
      envUpdatedMs: envs({ "web/node_modules": CHANGE - DAY, node_modules: CHANGE + DAY }),
    });
    expect(stale.map((s) => s.env)).toEqual(["web/node_modules"]);
  });

  it("falls back to the root environment for a nested file", () => {
    const stale = findStaleEnvironments({
      changedFiles: ["elt/requirements.txt"],
      changeTimeMs: () => CHANGE,
      envUpdatedMs: envs({ venv: CHANGE - DAY }),
    });
    expect(stale.map((s) => s.env)).toEqual(["venv"]);
  });

  it("skips a file whose change time is unknown", () => {
    const stale = findStaleEnvironments({
      changedFiles: ["requirements.txt"],
      changeTimeMs: () => null,
      envUpdatedMs: envs({ ".venv": 0 }),
    });
    expect(stale).toEqual([]);
  });

  it("never looks up a path that leaves the repository", () => {
    const looked = [];
    findStaleEnvironments({
      changedFiles: ["../outside/requirements.txt", "/etc/requirements.txt"],
      changeTimeMs: (p) => {
        looked.push(p);
        return CHANGE;
      },
      envUpdatedMs: (d) => {
        looked.push(d);
        return 0;
      },
    });
    expect(looked).toEqual([]);
  });
});

describe("environmentUpdatedMs", () => {
  const fs = (times, dirs = {}) => ({
    mtimeMs: (p) => (p in times ? times[p] : null),
    listDir: (p) => dirs[p] ?? null,
  });

  it("uses the newest site-packages directory of a Python environment", () => {
    const deps = fs(
      { ".venv": 1, ".venv/lib/python3.13/site-packages": 50, ".venv/lib/python3.12/site-packages": 20 },
      { ".venv/lib": ["python3.12", "python3.13", "pkgconfig"] },
    );
    expect(environmentUpdatedMs(deps, ".venv", "python")).toBe(50);
  });

  it("uses the install marker of node_modules", () => {
    const deps = fs({ node_modules: 1, "node_modules/.package-lock.json": 70 });
    expect(environmentUpdatedMs(deps, "node_modules", "node")).toBe(70);
  });

  it("falls back to the directory itself", () => {
    expect(environmentUpdatedMs(fs({ node_modules: 9 }), "node_modules", "node")).toBe(9);
  });

  it("is null when the directory does not exist", () => {
    expect(environmentUpdatedMs(fs({}), ".venv", "python")).toBeNull();
  });
});

describe("warnStaleEnvironments", () => {
  function deps({ seconds = "1765454400", status = 0, times = {}, dirs = {} } = {}) {
    const warned = [];
    const ran = [];
    return {
      warned,
      ran,
      deps: {
        run: (cmd, opts) => {
          ran.push({ cmd, opts });
          return { status, stdout: `${seconds}\n`, stderr: "" };
        },
        warn: (m) => warned.push(m),
        mtimeMs: (p) => (p in times ? times[p] : null),
        listDir: (p) => dirs[p] ?? null,
      },
    };
  }

  it("warns once per stale file and passes the path only through the environment", () => {
    const d = deps({ times: { ".venv": 1000 } });
    const stale = warnStaleEnvironments(d.deps, ["elt/requirements.txt; rm -rf ~"]);
    expect(stale).toHaveLength(0); // not a dependency basename: never run
    const d2 = deps({ times: { ".venv": 1000 } });
    warnStaleEnvironments(d2.deps, ["elt/requirements.txt"]);
    expect(d2.warned).toHaveLength(1);
    expect(d2.warned[0]).toMatch(/changes elt\/requirements\.txt, but \.venv was last updated before that change/);
    expect(d2.ran[0].cmd).not.toContain("elt/requirements.txt");
    expect(d2.ran[0].opts.env).toEqual({ DOTBABEL_DEP_FILE: "elt/requirements.txt" });
  });

  it("is silent when git cannot date the change", () => {
    const d = deps({ status: 128, times: { ".venv": 1000 } });
    expect(warnStaleEnvironments(d.deps, ["requirements.txt"])).toEqual([]);
    expect(d.warned).toEqual([]);
  });

  it("skips the check without a file list or file-system deps", () => {
    const d = deps({ times: { ".venv": 1000 } });
    expect(warnStaleEnvironments(d.deps, null)).toEqual([]);
    expect(warnStaleEnvironments({ run: d.deps.run, warn: d.deps.warn }, ["requirements.txt"])).toEqual([]);
    expect(d.warned).toEqual([]);
  });
});

describe("warnStaleEnvironments on a real repository", () => {
  function realFsDeps(cwd, warned) {
    return {
      run: (cmd, { env } = {}) => {
        try {
          const stdout = execFileSync("bash", ["-c", cmd], { cwd, env: { ...process.env, ...env }, encoding: "utf8" });
          return { status: 0, stdout, stderr: "" };
        } catch (e) {
          return { status: e.status ?? 1, stdout: "", stderr: String(e.stderr ?? "") };
        }
      },
      warn: (m) => warned.push(m),
      mtimeMs: (p) => {
        try {
          return statSync(join(cwd, p)).mtimeMs;
        } catch {
          return null;
        }
      },
      listDir: (p) => {
        try {
          return readdirSync(join(cwd, p));
        } catch {
          return null;
        }
      },
    };
  }

  function repoWithVenv(venvAgeMs) {
    const dir = mkdtempSync(join(tmpdir(), "attest-stale-env-"));
    const git = (...args) => execFileSync("git", args, { cwd: dir, stdio: "pipe" });
    git("init", "-q");
    git("config", "user.email", "t@example.invalid");
    git("config", "user.name", "t");
    git("config", "commit.gpgsign", "false");
    writeFileSync(join(dir, "requirements.txt"), "duckdb>=2.0\n");
    git("add", ".");
    git("commit", "-q", "-m", "bump");
    const site = join(dir, ".venv", "lib", "python3.13", "site-packages");
    mkdirSync(site, { recursive: true });
    const when = new Date(Date.now() - venvAgeMs);
    utimesSync(site, when, when);
    utimesSync(join(dir, ".venv"), when, when);
    return dir;
  }

  it("warns when .venv is older than the commit that changed requirements.txt", () => {
    const dir = repoWithVenv(3 * DAY);
    try {
      const warned = [];
      const stale = warnStaleEnvironments(realFsDeps(dir, warned), ["requirements.txt"]);
      expect(stale.map((s) => s.env)).toEqual([".venv"]);
      expect(warned[0]).toMatch(/changes requirements\.txt, but \.venv was last updated before that change/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("is silent when .venv was updated after that commit", () => {
    const dir = repoWithVenv(-60_000);
    try {
      const warned = [];
      expect(warnStaleEnvironments(realFsDeps(dir, warned), ["requirements.txt"])).toEqual([]);
      expect(warned).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
