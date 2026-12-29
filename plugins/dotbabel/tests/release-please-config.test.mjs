// The release PR is authored with the owner's PAT, so the bot bypass in
// check-spec-coverage does not apply. Its body must carry the rationale itself.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHarnessContext } from "../src/spec-harness-lib.mjs";
import { checkSpecCoverage } from "../src/check-spec-coverage.mjs";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const config = JSON.parse(readFileSync(`${repoRoot}release-please-config.json`, "utf8"));
const footer = config["pull-request-footer"] ?? "";

describe("release-please pull request body", () => {
  it("satisfies spec coverage for a human author who changes protected files", () => {
    // Body layout of release-please: header, notes between two `---` lines, footer.
    const body = `:robot: release\n---\n\n\n## [9.9.9](https://example.invalid) (2026-01-01)\n\n\n### Added\n\n* x\n\n---\n${footer}`;
    const result = checkSpecCoverage(createHarnessContext({ repoRoot }), {
      changedFiles: ["plugins/dotbabel/templates/claude/skills-manifest.json", ".claude/settings.json"],
      isPullRequest: true,
      body,
      actor: "kaiohenricunha",
    });
    expect(result.protectedFiles.length).toBeGreaterThan(0);
    expect(result.errors).toEqual([]);
  });

  it("has no `---` line, which release-please uses to find the release notes", () => {
    expect(footer).not.toBe("");
    expect(footer.split("\n")).not.toContain("---");
  });
});
