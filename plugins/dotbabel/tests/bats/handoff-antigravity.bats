#!/usr/bin/env bats
# Antigravity CLI (`agy`) as a handoff source and host.
#
# Fixture shape measured on agy 1.6.4. Each conversation keeps a JSONL
# transcript at
#   ~/.gemini/antigravity-cli/brain/<uuid>/.system_generated/logs/transcript_full.jsonl
# next to a truncated `transcript.jsonl`. A subagent conversation has the same
# layout but no USER_INPUT record. The workspace is only in `history.jsonl`.

bats_require_minimum_version 1.5.0

load helpers

RESOLVE="$REPO_ROOT/plugins/dotbabel/scripts/handoff-resolve.sh"
EXTRACT="$REPO_ROOT/plugins/dotbabel/scripts/handoff-extract.sh"
DESC="$REPO_ROOT/plugins/dotbabel/scripts/handoff-description.sh"
BIN="$REPO_ROOT/plugins/dotbabel/bin/dotbabel-handoff.mjs"

OLD_ID=11112222-aaaa-4aaa-8aaa-000000000001
NEW_ID=33334444-bbbb-4bbb-8bbb-000000000002
SUB_ID=55556666-cccc-4ccc-8ccc-000000000003

setup() {
  TEST_HOME=$(mktemp -d)
  export HOME="$TEST_HOME"
  clear_host_cli_environment
  unset DOTBABEL_HANDOFF_REPO
  AGY="$TEST_HOME/.gemini/antigravity-cli"
  OLD="$AGY/brain/$OLD_ID/.system_generated/logs/transcript_full.jsonl"
  NEW="$AGY/brain/$NEW_ID/.system_generated/logs/transcript_full.jsonl"
  SUB="$AGY/brain/$SUB_ID/.system_generated/logs/transcript_full.jsonl"
  mkdir -p "$(dirname "$OLD")" "$(dirname "$NEW")" "$(dirname "$SUB")"

  cat > "$OLD" <<'JSON'
{"step_index":0,"source":"USER_EXPLICIT","type":"USER_INPUT","status":"DONE","created_at":"2026-12-26T00:00:00Z","content":"<USER_REQUEST>\nFix the parser\nand its tests\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nThe current local time is: 2026-12-26.\n</ADDITIONAL_METADATA>\n<USER_SETTINGS_CHANGE>\nmodel noise\n</USER_SETTINGS_CHANGE>"}
{"step_index":1,"source":"SYSTEM_SDK","type":"EPHEMERAL_MESSAGE","status":"DONE","created_at":"2026-12-26T00:00:01Z","content":"hook noise"}
{"step_index":2,"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-26T00:00:02Z","model":"gemini-first","thinking":"private thought","tool_calls":[{"name":"view_file"}]}
{"step_index":3,"source":"MODEL","type":"GENERIC","status":"DONE","created_at":"2026-12-26T00:00:03Z","content":"tool output"}
{"step_index":4,"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-26T00:00:04Z","model":"gemini-last","content":"Parser fixed"}
{"step_index":4,"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-26T00:00:04Z","model":"gemini-last","content":"Parser fixed"}
{"step_index":5,"source":"USER_EXPLICIT","type":"USER_INPUT","status":"DONE","created_at":"2026-12-26T00:00:05Z","content":"<USER_REQUEST>\nNow document it\n</USER_REQUEST>"}
{"step_index":6,"source":"MODEL","type":"PLANNER_RESPONSE","status":"DONE","created_at":"2026-12-26T00:00:06Z","model":"gemini-last","content":"Docs written"}
JSON
  printf '%s\n' '{"step_index":0,"source":"USER_EXPLICIT","type":"USER_INPUT","status":"DONE","created_at":"2026-12-27T00:00:00Z","content":"<USER_REQUEST>\nNewest user session\n</USER_REQUEST>"}' > "$NEW"
  # The tool output quotes a USER_INPUT record: it must not look like a user turn.
  printf '%s\n' \
    '{"step_index":0,"source":"SYSTEM","type":"SYSTEM_MESSAGE","status":"DONE","created_at":"2026-12-28T00:00:00Z","content":"subagent brief"}' \
    '{"step_index":1,"source":"MODEL","type":"GENERIC","status":"DONE","created_at":"2026-12-28T00:00:01Z","content":"{\"type\":\"USER_INPUT\"}"}' > "$SUB"
  # The truncated sibling must never be selected.
  printf '%s\n' '{"type":"USER_INPUT","content":"truncated"}' > "$(dirname "$OLD")/transcript.jsonl"

  printf '%s\n' \
    '{"display":"early","timestamp":1,"workspace":"/work/unrelated"}' \
    "{\"display\":\"Fix\",\"timestamp\":2,\"workspace\":\"/work/parser\",\"conversationId\":\"$OLD_ID\"}" \
    "{\"display\":\"Now\",\"timestamp\":3,\"workspace\":\"/work/moved\",\"conversationId\":\"$OLD_ID\"}" \
    > "$AGY/history.jsonl"

  touch -t 202612260000 "$OLD"
  touch -t 202612270000 "$NEW"
  touch -t 202612280000 "$SUB" "$(dirname "$OLD")/transcript.jsonl"
}

teardown() {
  rm -rf "$TEST_HOME"
}

# -- resolve --------------------------------------------------------------

@test "resolve antigravity by full and short UUID" {
  run --separate-stderr "$RESOLVE" antigravity "$OLD_ID"
  [ "$status" -eq 0 ]
  [ "$output" = "$OLD" ]
  [[ "$stderr" == *"matched-field=uuid"* ]]

  run --separate-stderr "$RESOLVE" antigravity 11112222
  [ "$status" -eq 0 ]
  [ "$output" = "$OLD" ]
  [[ "$stderr" == *"matched-field=short-uuid"* ]]
}

@test "resolve antigravity latest skips a newer subagent and the truncated copy" {
  run --separate-stderr "$RESOLVE" antigravity latest
  [ "$status" -eq 0 ]
  [ "$output" = "$NEW" ]
}

@test "resolve antigravity still reaches a subagent by explicit UUID" {
  run --separate-stderr "$RESOLVE" antigravity "$SUB_ID"
  [ "$status" -eq 0 ]
  [ "$output" = "$SUB" ]
}

@test "resolve antigravity misses exit 2" {
  for id in 99999999-aaaa-4aaa-8aaa-000000000009 99999999 some-name; do
    run "$RESOLVE" antigravity "$id"
    [ "$status" -eq 2 ]
  done
  rm -rf "$AGY/brain"
  run "$RESOLVE" antigravity latest
  [ "$status" -eq 2 ]
  [[ "$output" == *"antigravity session root not found"* ]]
}

@test "resolve antigravity latest with only subagents exits 2" {
  rm -rf "$AGY/brain/$OLD_ID" "$AGY/brain/$NEW_ID"
  run "$RESOLVE" antigravity latest
  [ "$status" -eq 2 ]
  [[ "$output" == *"no antigravity sessions found"* ]]
}

@test "resolve any finds an antigravity UUID and applies the subagent rule to latest" {
  run --separate-stderr "$RESOLVE" any "$OLD_ID"
  [ "$status" -eq 0 ]
  [ "$output" = "$OLD" ]

  run --separate-stderr "$RESOLVE" any latest
  [ "$status" -eq 0 ]
  [ "$output" = "$NEW" ]
}

@test "resolve any latest compares antigravity with the other roots" {
  local claude="$TEST_HOME/.claude/projects/p/aaaa1111-1111-1111-1111-111111111111.jsonl"
  mkdir -p "$(dirname "$claude")"
  printf '{}\n' > "$claude"
  touch -t 202612261200 "$claude"
  run --separate-stderr "$RESOLVE" any latest
  [ "$output" = "$NEW" ]
  touch -t 202612271200 "$claude"
  run --separate-stderr "$RESOLVE" any latest
  [ "$output" = "$claude" ]
}

# -- extract --------------------------------------------------------------

@test "meta antigravity reports identity, first workspace, last model and start time" {
  run --separate-stderr "$EXTRACT" meta antigravity "$OLD"
  [ "$status" -eq 0 ]
  [ "$(jq -r '[.cli,.session_id,.short_id,.cwd,.model,.started_at]|join("|")' <<<"$output")" = \
    "antigravity|$OLD_ID|11112222|/work/parser|gemini-last|2026-12-26T00:00:00Z" ]
  [ "$(jq -r .observation.status <<<"$output")" = unsupported ]
}

@test "meta antigravity leaves cwd and model null when nothing records them" {
  run --separate-stderr "$EXTRACT" meta antigravity "$NEW"
  [ "$(jq -c '[.cwd,.model]' <<<"$output")" = '[null,null]' ]
  rm "$AGY/history.jsonl"
  run --separate-stderr "$EXTRACT" meta antigravity "$OLD"
  [ "$status" -eq 0 ]
  [ "$(jq -r .cwd <<<"$output")" = null ]
}

@test "prompts antigravity keeps only the user request text" {
  run --separate-stderr "$EXTRACT" prompts antigravity "$OLD"
  [ "$status" -eq 0 ]
  [ "$output" = '"Fix the parser\nand its tests"
"Now document it"' ]
}

@test "prompts antigravity keeps an unwrapped prompt" {
  printf '%s\n' '{"type":"USER_INPUT","content":"plain"}' > "$NEW"
  run "$EXTRACT" prompts antigravity "$NEW"
  [ "$output" = '"plain"' ]
}

@test "turns antigravity excludes thinking and tool output, dedupes, and honours the limit" {
  run --separate-stderr "$EXTRACT" turns antigravity "$OLD"
  [ "$status" -eq 0 ]
  [ "$output" = '"Parser fixed"
"Docs written"' ]
  run "$EXTRACT" turns antigravity "$OLD" 1
  [ "$output" = '"Docs written"' ]
}

# -- description ----------------------------------------------------------

@test "description round-trips the antigravity cli" {
  run "$DESC" encode --cli antigravity --short-id 11112222 --project parser --hostname host --month 2026-12
  [ "$status" -eq 0 ]
  run "$DESC" decode "$output"
  [ "$status" -eq 0 ]
  [[ "$output" == *'"cli":"antigravity"'* ]]
}

# -- binary ---------------------------------------------------------------

@test "pull renders an antigravity session with its origin" {
  run --separate-stderr node "$BIN" pull "$OLD_ID"
  [ "$status" -eq 0 ]
  [[ "$output" == *'<handoff origin="antigravity" session="11112222" cwd="/work/parser"'* ]]
  [[ "$output" == *"Fix the parser"* ]]
  [[ "$output" == *"Docs written"* ]]
  [[ "$output" != *"private thought"* ]]
  [[ "$output" != *"model noise"* ]]
}

@test "pull latest inside agy selects agy although another CLI is newer" {
  local claude="$TEST_HOME/.claude/projects/p/aaaa1111-1111-1111-1111-111111111111.jsonl"
  mkdir -p "$(dirname "$claude")"
  printf '%s\n' '{"type":"user","cwd":"/x","sessionId":"aaaa1111-1111-1111-1111-111111111111","message":{"content":"other"}}' > "$claude"
  ANTIGRAVITY_CONVERSATION_ID="$NEW_ID" run --separate-stderr node "$BIN" pull latest
  [ "$status" -eq 0 ]
  [[ "$output" == *'origin="antigravity" session="33334444"'* ]]
  [[ "$output" == *'target="antigravity"'* ]]
}

@test "list and search show user sessions and hide subagents" {
  run node "$BIN" list --local --from antigravity
  [ "$status" -eq 0 ]
  [[ "$output" == *"11112222"* ]]
  [[ "$output" == *"33334444"* ]]
  [[ "$output" != *"55556666"* ]]

  run node "$BIN" search "parser" --from antigravity --since 2026-01-01 --json
  [ "$status" -eq 0 ]
  [ "$(jq -r '.[0].session_id' <<<"$output")" = "$OLD_ID" ]
}

@test "push --from antigravity publishes a branch that fetch reads back" {
  git init -q --bare "$TEST_HOME/store.git"
  export DOTBABEL_HANDOFF_REPO="$TEST_HOME/store.git"
  export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.invalid GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.invalid
  run node "$BIN" push --from antigravity
  [ "$status" -eq 0 ]
  [[ "$output" == *"/antigravity/"*"/33334444"* ]]
  run node "$BIN" fetch 33334444 --from antigravity
  [ "$status" -eq 0 ]
  [[ "$output" == *"Newest user session"* ]]
}
