import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CLI_LAYOUTS, searchSessions } from "../bin/dotbabel-handoff.mjs";

const USER_ID = "11112222-aaaa-4aaa-8aaa-000000000001";
const SUBAGENT_ID = "55556666-cccc-4ccc-8ccc-000000000003";

describe("antigravity session discovery", () => {
  let home;

  /** Write one conversation transcript and return its path. */
  function writeTranscript(id, records) {
    const file = join(CLI_LAYOUTS.antigravity.root(home), id, ".system_generated/logs/transcript_full.jsonl");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, records.map((record) => JSON.stringify(record) + "\n").join(""));
    return file;
  }

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "handoff-agy-"));
    vi.stubEnv("HOME", home);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(home, { recursive: true, force: true });
  });

  it("search returns the user session and hides a subagent with the same text", () => {
    const file = writeTranscript(USER_ID, [
      { type: "USER_INPUT", content: "<USER_REQUEST>\nfix the parser\n</USER_REQUEST>" },
    ]);
    writeTranscript(SUBAGENT_ID, [
      { type: "SYSTEM_MESSAGE", content: "fix the parser" },
      { type: "PLANNER_RESPONSE", content: "parser fixed" },
    ]);
    const hits = searchSessions({ query: "parser", cli: "antigravity", since: null, limit: "20" });
    expect(hits.map((hit) => [hit.path, hit.session_id, hit.match_snippet])).toEqual([
      [file, USER_ID, "user: fix the parser"],
    ]);
  });

  it("does not take a quoted USER_INPUT record in tool output as a user turn", () => {
    const quoted = JSON.stringify({ type: "USER_INPUT" });
    const file = writeTranscript(SUBAGENT_ID, [{ type: "GENERIC", content: quoted }]);
    expect(CLI_LAYOUTS.antigravity.accept(file)).toBe(false);
  });
});
