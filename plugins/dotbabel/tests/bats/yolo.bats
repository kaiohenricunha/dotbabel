#!/usr/bin/env bats
# Behavior tests for plugins/dotbabel/hooks/yolo.sh, the hook behind /yolo.
#
#   grant        UserPromptExpansion: `/yolo --for 2h [scope]` writes the session's
#                grant, `/yolo off` removes it.
#   permission   PermissionRequest: while the grant lives, and the session's
#                transcript holds the typed /yolo that backs it, it approves
#                the permission dialog, except for the denylist. With no grant
#                it prints nothing, so the dialog shows as it does today.
#   prompt       UserPromptSubmit: shows the owner a live grant, or warns of a
#                grant that no typed /yolo backs.
#   session-end  SessionEnd: removes the session's grant.
#
# "Prints nothing" is the only way the hook declines: a PermissionRequest hook
# that exits 0 with no output leaves the dialog in place.

load helpers

HOOK="$REPO_ROOT/plugins/dotbabel/hooks/yolo.sh"
SID="11111111-2222-3333-4444-555555555555"

setup() {
  WORK="$(mktemp -d)"
  mkdir -p "$WORK/hooks" "$WORK/home/.claude/sessions"
  # The layout bootstrap.sh creates: ~/.claude/hooks/<hook> -> checkout.
  ln -s "$HOOK" "$WORK/hooks/yolo.sh"
  REPO="$WORK/widget"
  git init -q -b main "$REPO"
  export HOME="$WORK/home" CLAUDE_CONFIG_DIR="$WORK/home/.claude" DOTBABEL_YOLO_STATE_DIR="$WORK/state"
  unset XDG_STATE_HOME BYPASS_DESTRUCTIVE_GIT
  GRANT="$WORK/state/$SID.json"
  NOTICE="$WORK/state/$SID.notice"
  TRANSCRIPT="$WORK/transcript.jsonl"
  : >"$TRANSCRIPT"
}

teardown() {
  [ -n "${WORK:-}" ] && rm -rf "$WORK"
  return 0
}

# expand ARGS [NAME] [SID] — a UserPromptExpansion payload into the grant entry.
expand() {
  local payload
  payload=$(jq -cn --arg args "$1" --arg name "${2:-yolo}" --arg sid "${3:-$SID}" --arg cwd "$REPO" \
    '{session_id:$sid, hook_event_name:"UserPromptExpansion", expansion_type:"slash_command",
      command_name:$name, command_args:$args, prompt:("/" + $name + " " + $args), cwd:$cwd}')
  run bash -c 'printf "%s" "$1" | "$2" grant' _ "$payload" "$WORK/hooks/yolo.sh"
}

# ask TOOL INPUT_JSON [HOOK] — a PermissionRequest payload into the gate.
ask() {
  local payload
  payload=$(jq -cn --arg tool "$1" --argjson input "$2" --arg sid "$SID" --arg cwd "$REPO" \
    --arg tp "$TRANSCRIPT" \
    '{session_id:$sid, hook_event_name:"PermissionRequest", tool_name:$tool, tool_input:$input, cwd:$cwd, transcript_path:$tp}')
  run bash -c 'printf "%s" "$1" | "$2" permission' _ "$payload" "${3:-$WORK/hooks/yolo.sh}"
}

ask_bash() {
  ask Bash "$(jq -cn --arg c "$1" '{command:$c}')" "${2:-}"
}

# typed ARGS AGE_SECONDS [JQ_FILTER] — append the transcript line Claude Code
# writes when the owner types `/yolo ARGS`, AGE_SECONDS ago. JQ_FILTER edits
# the line, to forge one that is not a typed command.
typed() {
  local ts
  ts=$(date -u -d "@$(($(date +%s) - $2))" +%Y-%m-%dT%H:%M:%S.000Z)
  jq -cn --arg sid "$SID" --arg ts "$ts" \
    --arg c "<command-message>yolo</command-message>
<command-name>/yolo</command-name>
<command-args>$1</command-args>" \
    '{parentUuid: null, isSidechain: false, type: "user", message: {role: "user", content: $c},
      timestamp: $ts, origin: {kind: "human"}, sessionId: $sid}' | jq -c "${3:-.}" >>"$TRANSCRIPT"
}

# grant_file SID EXPIRES_IN_SECONDS [MERGE] — write a grant directly. For this
# test's session it also writes the typed `/yolo ... --for 1h` that backs it,
# timed so both expire together.
grant_file() {
  local now flag=--merge
  now=$(date +%s)
  [ "${3:-true}" = true ] || flag=--no-merge
  mkdir -p "$WORK/state"
  jq -cn --arg sid "$1" --argjson started "$now" --argjson expires "$((now + $2))" --argjson merge "${3:-true}" \
    '{session_id:$sid, scope:"test scope", merge:$merge, started:$started, expires:$expires}' >"$WORK/state/$1.json"
  [ "$1" = "$SID" ] && typed "test scope --for 1h $flag" "$((3600 - $2))"
  return 0
}

# prompt — a UserPromptSubmit payload into the prompt entry.
prompt() {
  local payload
  payload=$(jq -cn --arg sid "$SID" --arg tp "$TRANSCRIPT" \
    '{session_id:$sid, hook_event_name:"UserPromptSubmit", prompt:"next", transcript_path:$tp}')
  run bash -c 'printf "%s" "$1" | "$2" prompt' _ "$payload" "$WORK/hooks/yolo.sh"
}

assert_allows() {
  [ "$status" -eq 0 ]
  [ "$(printf '%s' "$output" | jq -r '.hookSpecificOutput.hookEventName')" = "PermissionRequest" ]
  [ "$(printf '%s' "$output" | jq -r '.hookSpecificOutput.decision.behavior')" = "allow" ]
}

assert_declines() {
  [ "$status" -eq 0 ]
  [ -z "$output" ]
}

# ---------------- grant ----------------

@test "grant: an explicit scope and lifetime write the session grant" {
  expand "finish tifo milestone 1.5 phase 7, merge each PR when green --for 4h"
  [ "$status" -eq 0 ]
  [ -f "$GRANT" ]
  [ "$(jq -r .session_id "$GRANT")" = "$SID" ]
  [ "$(jq -r .scope "$GRANT")" = "finish tifo milestone 1.5 phase 7, merge each PR when green" ]
  [ "$(jq -r .merge "$GRANT")" = "true" ]
  [ "$(jq -r '.expires - .started' "$GRANT")" = "14400" ]
  ctx=$(printf '%s' "$output" | jq -r '.hookSpecificOutput.additionalContext')
  [[ "$ctx" == *"YOLO GRANT ACTIVE"* ]]
  [[ "$ctx" == *"$GRANT"* ]]
  [[ "$ctx" == *"merge: yes"* ]]
  [ "$(printf '%s' "$output" | jq -r '.hookSpecificOutput.hookEventName')" = "UserPromptExpansion" ]
}

@test "grant: only --for is required and omitted scope means every task the owner sends" {
  expand "--for 5h"
  [ "$status" -eq 0 ]
  [ -f "$GRANT" ]
  [ "$(jq -r .scope "$GRANT")" = "the tasks the owner sends in this session" ]
  [ "$(jq -r .merge "$GRANT")" = "false" ]
  [ "$(jq -r '.expires - .started' "$GRANT")" = "18000" ]
}

@test "grant: scope-free invocations accept optional merge flags in either order" {
  expand "--for 5h --merge"
  [ "$(jq -r .merge "$GRANT")" = "true" ]
  expand "--no-merge --for 5h"
  [ "$(jq -r .merge "$GRANT")" = "false" ]
}

@test "grant: --for accepts the minimum and maximum lifetimes without a scope" {
  expand "--for 1m"
  [ "$(jq -r '.expires - .started' "$GRANT")" = "60" ]
  expand "--for 24h"
  [ "$(jq -r '.expires - .started' "$GRANT")" = "86400" ]
}

@test "grant: --for is required even when a scope or merge flag is present" {
  for args in "fix the flaky test" "--merge" "fix the flaky test --merge"; do
    expand "$args"
    [ "$(printf '%s' "$output" | jq -r .decision)" = "block" ]
    [[ "$(printf '%s' "$output" | jq -r .reason)" == *"--for"* ]]
    [ ! -e "$GRANT" ]
  done
}

@test "grant: the state directory and the grant are private to the user" {
  expand "fix the flaky test --for 4h"
  [ "$(stat -c %a "$WORK/state")" = "700" ]
  [ "$(stat -c %a "$GRANT")" = "600" ]
}

@test "grant: --for sets the lifetime in hours or minutes" {
  expand "--for 2h fix the flaky test"
  [ "$(jq -r '.expires - .started' "$GRANT")" = "7200" ]
  [ "$(jq -r .scope "$GRANT")" = "fix the flaky test" ]
  expand "fix the flaky test --for 30m"
  [ "$(jq -r '.expires - .started' "$GRANT")" = "1800" ]
}

@test "grant: --for refuses a malformed or over-24-hour lifetime and writes nothing" {
  for bad in "--for soon fix it" "--for 25h fix it" "--for 0h fix it" "fix it --for"; do
    expand "$bad"
    [ "$status" -eq 0 ]
    [ "$(printf '%s' "$output" | jq -r .decision)" = "block" ]
    [ ! -e "$GRANT" ]
  done
}

@test "grant: merges are in scope only when the scope says so" {
  expand "fix the flaky test and open a PR --for 4h"
  [ "$(jq -r .merge "$GRANT")" = "false" ]
  [[ "$(printf '%s' "$output" | jq -r '.hookSpecificOutput.additionalContext')" == *"merge: no"* ]]
  expand "open the PRs but do not merge them --for 4h"
  [ "$(jq -r .merge "$GRANT")" = "false" ]
  expand "land phase 7, don't merge --for 4h"
  [ "$(jq -r .merge "$GRANT")" = "false" ]
  expand "land phase 7 and merge when green --for 4h"
  [ "$(jq -r .merge "$GRANT")" = "true" ]
  expand "land phase 7 --merge --for 4h"
  [ "$(jq -r .merge "$GRANT")" = "true" ]
  expand "land phase 7 and merge when green --no-merge --for 4h"
  [ "$(jq -r .merge "$GRANT")" = "false" ]
}

@test "grant: /yolo off removes the grant" {
  expand "fix the flaky test --for 4h"
  [ -f "$GRANT" ]
  expand "off"
  [ "$status" -eq 0 ]
  [ ! -e "$GRANT" ]
  [[ "$(printf '%s' "$output" | jq -r '.hookSpecificOutput.additionalContext')" == *"YOLO GRANT REMOVED"* ]]
}

@test "grant: a grant leaves a notice marker, and /yolo off removes it with the grant" {
  expand "fix the flaky test --for 4h"
  [ -f "$NOTICE" ]
  [ "$(stat -c %a "$NOTICE")" = "600" ]
  expand "off"
  [ ! -e "$GRANT" ]
  [ ! -e "$NOTICE" ]
  prompt
  assert_declines
}

@test "grant: empty arguments are refused with the usage" {
  expand "   "
  [ "$(printf '%s' "$output" | jq -r .decision)" = "block" ]
  [[ "$(printf '%s' "$output" | jq -r .reason)" == *"/yolo --for"* ]]
  [ ! -e "$GRANT" ]
}

@test "grant: a plugin-namespaced command name counts" {
  expand "fix the flaky test --for 4h" "dotbabel:yolo"
  [ -f "$GRANT" ]
}

@test "grant: another command expands untouched" {
  expand "fix the flaky test --for 4h" "pr-conductor"
  assert_declines
  [ ! -e "$WORK/state" ]
}

@test "grant: an unsafe session id writes nothing" {
  expand "fix the flaky test --for 4h" yolo "../../escape"
  [ "$(printf '%s' "$output" | jq -r .decision)" = "block" ]
  [ -z "$(ls -A "$WORK/state" 2>/dev/null)" ]
}

@test "permission: a scope-free typed grant permits work but keeps the merge dialog" {
  expand "--for 5h"
  typed "--for 5h" 0
  ask_bash "npm test"
  assert_allows
  ask_bash "gh pr merge 12 --squash"
  assert_declines
}

@test "permission: a typed command without --for cannot back an existing grant" {
  grant_file "$SID" 3600
  : >"$TRANSCRIPT"
  typed "test scope --merge" 0
  ask_bash "npm test"
  assert_declines
}

@test "permission: a scope-free typed merge grant permits merging" {
  expand "--for 5h --merge"
  typed "--for 5h --merge" 0
  ask_bash "gh pr merge 12 --squash --delete-branch"
  assert_allows
}

# ---------------- permission: no grant ----------------

@test "permission: with no grant, the three ask rules and every other dialog stay" {
  ask_bash "gh pr merge 12 --squash"
  assert_declines
  ask_bash "git push origin --delete feat/x"
  assert_declines
  ask Skill '{"skill":"pr-conductor"}'
  assert_declines
  ask_bash "npm test"
  assert_declines
}

# ---------------- permission: live grant ----------------

@test "permission: a live grant approves the dialog for ordinary work" {
  grant_file "$SID" 3600
  ask_bash "npm test"
  assert_allows
  ask_bash "git push -u origin feat/yolo"
  assert_allows
  ask Skill '{"skill":"pr-conductor"}'
  assert_allows
  ask Edit "$(jq -cn --arg p "$REPO/src/app.js" '{file_path:$p, old_string:"a", new_string:"b"}')"
  assert_allows
  ask WebFetch '{"url":"https://example.com","prompt":"x"}'
  assert_allows
}

@test "permission: the grant never adds a permission rule" {
  grant_file "$SID" 3600
  ask_bash "npm test"
  assert_allows
  [ "$(printf '%s' "$output" | jq '.hookSpecificOutput.decision | has("updatedPermissions")')" = "false" ]
}

@test "permission: gh pr merge passes only when merges are in the scope" {
  grant_file "$SID" 3600 true
  ask_bash "gh pr merge 12 --squash"
  assert_allows
  ask Skill '{"skill":"merge-pr"}'
  assert_allows
  grant_file "$SID" 3600 false
  ask_bash "gh pr merge 12 --squash"
  assert_declines
  ask Skill '{"skill":"merge-pr"}'
  assert_declines
}

@test "permission: a merge in the scope may delete the merged pull request's own branch" {
  # /merge-pr merges with --delete-branch (commands/merge-pr.md), so a gate
  # that refused it would prompt at every merge.
  local cmd
  for cmd in "gh pr merge 12 --squash --delete-branch" "gh pr merge 12 -s -d" \
    "gh pr merge 12 --squash --delete-branch --subject x --body-file /tmp/b.md"; do
    grant_file "$SID" 3600 true
    ask_bash "$cmd"
    assert_allows
    grant_file "$SID" 3600 false
    ask_bash "$cmd"
    assert_declines
  done
}

@test "permission: a recursive rm inside the worktree passes" {
  grant_file "$SID" 3600
  ask_bash "rm -rf node_modules dist"
  assert_allows
  ask_bash "rm -rf $REPO/coverage"
  assert_allows
}

@test "permission: each denylist command keeps its dialog under a live grant" {
  grant_file "$SID" 3600
  for cmd in \
    "git push --force origin feat/x" \
    "git push -f origin feat/x" \
    "git push --force-with-lease origin feat/x" \
    "git reset --hard origin/main" \
    "BYPASS_DESTRUCTIVE_GIT=1 git reset --hard HEAD~1" \
    "git branch -D main" \
    "git push origin --delete main" \
    "git push origin :main" \
    "git push origin +feat/x" \
    "git push --mirror origin" \
    "git push --prune origin refs/heads/*:refs/heads/*" \
    "gh repo delete acme/widget --yes" \
    "gh api -X DELETE repos/acme/widget/git/refs/heads/x" \
    "rm -rf /" \
    "rm -rf ~/projects" \
    "rm -rf ../sibling" \
    "rm -rf /tmp/elsewhere" \
    "rm -r -f \$HOME/x" \
    "cd /tmp && rm -rf build" \
    "terraform destroy -auto-approve" \
    "tofu destroy" \
    "terraform apply -destroy" \
    "terragrunt run-all destroy" \
    "vercel --prod" \
    "vercel deploy --prod" \
    "netlify deploy --prod" \
    "flyctl deploy" \
    "fly deploy --app widget" \
    "npm publish" \
    "gh release create v1.0.0"; do
    ask_bash "$cmd"
    [ -z "$output" ] || {
      echo "approved a denylist command: $cmd"
      return 1
    }
  done
}

# ---------------- permission: branch deletion ----------------

@test "permission: with no grant, a branch deletion keeps its dialog" {
  ask_bash "git branch -D feat/x"
  assert_declines
  ask_bash "git push origin --delete feat/x"
  assert_declines
}

@test "permission: a live grant approves deleting a feature branch, local or remote" {
  grant_file "$SID" 3600
  local cmd
  for cmd in \
    "git branch -D feat/x" \
    "git branch -d feat/x" \
    "git branch --delete feat/x" \
    "git branch --delete --force feat/x" \
    "git branch -d feat/a feat/b" \
    "git --no-pager branch -D feat/x" \
    "git branch -D feat/main-menu" \
    "git branch -dr origin/feat/x" \
    "git push origin --delete feat/x" \
    "git push --delete origin feat/x" \
    "git push -d origin feat/x" \
    "git push origin :feat/x" \
    "git push origin :refs/heads/feat/x" \
    "git worktree remove .claude/worktrees/x && git branch -D feat/x" \
    "git branch -D feat/x && git push origin --delete feat/x"; do
    ask_bash "$cmd"
    [ -n "$output" ] || {
      echo "kept the dialog for a feature branch deletion: $cmd"
      return 1
    }
    assert_allows
  done
}

@test "permission: deleting main, master, or the default branch keeps its dialog" {
  git -C "$REPO" -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m init
  git -C "$REPO" update-ref refs/remotes/origin/trunk HEAD
  git -C "$REPO" symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/trunk
  grant_file "$SID" 3600
  local cmd
  for cmd in \
    "git branch -D main" \
    "git branch -d master" \
    "git branch --delete --force master" \
    "git branch -D trunk" \
    "git branch -D feat/x main" \
    "git branch -dr origin/main" \
    "git push origin --delete main" \
    "git push --delete origin trunk" \
    "git push -d origin master" \
    "git push origin :main" \
    "git push origin :refs/heads/main" \
    "git push origin :trunk" \
    "git branch -D feat/x && git branch -D main"; do
    ask_bash "$cmd"
    [ -z "$output" ] || {
      echo "approved a protected branch deletion: $cmd"
      return 1
    }
  done
}

@test "permission: a branch deletion whose target the text hides keeps its dialog" {
  grant_file "$SID" 3600
  local cmd
  for cmd in \
    "git branch -D \"main\"" \
    "git branch -D 'feat/x'" \
    "git branch -D \$(git branch --show-current)" \
    "git branch -D \`git branch --show-current\`" \
    "git branch -D \$BRANCH" \
    "git branch -D mai{n,}" \
    "git branch -D ma*" \
    "git branch -D mai\\n" \
    "git branch --merged | xargs git branch -d" \
    "bash -c \"git branch -D feat/x\"" \
    "eval git branch -D feat/x" \
    "(git branch -D feat/x)" \
    "git -C ../other branch -D feat/x" \
    "git --git-dir ../other/.git branch -D feat/x" \
    "cd ../other && git branch -D feat/x" \
    "git branch -D" \
    "git push origin --delete"; do
    ask_bash "$cmd"
    [ -z "$output" ] || {
      echo "approved a branch deletion with a hidden target: $cmd"
      return 1
    }
  done
}

@test "permission: a remote tag or other non-branch ref deletion keeps its dialog" {
  git -C "$REPO" -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m init
  git -C "$REPO" tag v1.2.3
  grant_file "$SID" 3600
  local cmd
  for cmd in \
    "git push origin --delete v1.2.3" \
    "git push origin :v1.2.3" \
    "git push origin :refs/tags/v1.2.3" \
    "git push origin --delete refs/tags/v9" \
    "git push origin --delete tag v9" \
    "git push origin :refs/notes/commits" \
    "git push origin --delete feat/x v1.2.3"; do
    ask_bash "$cmd"
    [ -z "$output" ] || {
      echo "approved a non-branch ref deletion: $cmd"
      return 1
    }
  done
}

@test "permission: a branch deletion does not unlock a guarded call beside it" {
  grant_file "$SID" 3600
  local cmd
  for cmd in \
    "git branch -D feat/x && git reset --hard HEAD~1" \
    "git branch -D feat/x; git clean -fd" \
    "git push origin --delete feat/x && git push --force origin feat/y" \
    "git branch -D feat/x && rm -rf /tmp/elsewhere" \
    "git branch -D feat/x && gh repo delete acme/widget --yes"; do
    ask_bash "$cmd"
    [ -z "$output" ] || {
      echo "approved a guarded call beside a branch deletion: $cmd"
      return 1
    }
  done
}

@test "permission: deploy and release skills keep their dialog" {
  grant_file "$SID" 3600
  for skill in rollback-prod release-conductor flyctl vercel:deploy; do
    ask Skill "$(jq -cn --arg s "$skill" '{skill:$s}')"
    [ -z "$output" ] || {
      echo "approved skill: $skill"
      return 1
    }
  done
}

@test "permission: destructive or deploying MCP tools keep their dialog" {
  grant_file "$SID" 3600
  for tool in mcp__claude_ai_Vercel__create_deployment mcp__claude_ai_Vercel__request_promote \
    mcp__claude_ai_Vercel__request_rollback mcp__github__delete_branch mcp__x__destroy_stack; do
    ask "$tool" '{}'
    [ -z "$output" ] || {
      echo "approved tool: $tool"
      return 1
    }
  done
}

@test "permission: an edit to spec text keeps its dialog" {
  grant_file "$SID" 3600
  for tool in Edit Write MultiEdit; do
    ask "$tool" "$(jq -cn --arg p "$REPO/docs/specs/tifo/spec.md" '{file_path:$p}')"
    assert_declines
  done
  ask NotebookEdit "$(jq -cn --arg p "$REPO/docs/specs/tifo/notes.ipynb" '{notebook_path:$p}')"
  assert_declines
}

@test "permission: an edit to the session's own permission surface keeps its dialog" {
  grant_file "$SID" 3600
  for path in "$REPO/.claude/settings.json" "$REPO/.claude/settings.local.json" \
    "$REPO/.claude/hooks/guard-destructive-git.sh" "$HOME/.claude/settings.json" \
    "$HOME/.claude/CLAUDE.md" ".claude/settings.json" "$GRANT"; do
    ask Edit "$(jq -cn --arg p "$path" '{file_path:$p}')"
    [ -z "$output" ] || {
      echo "approved an edit of: $path"
      return 1
    }
  done
  for cmd in \
    "jq '.permissions.allow += [\"Bash\"]' .claude/settings.json > x && mv x .claude/settings.json" \
    "sed -i s/ask/allow/ $HOME/.claude/settings.json" \
    "echo '' > .claude/hooks/guard-destructive-git.sh" \
    "jq '.expires = 9999999999' $GRANT > t && mv t $GRANT"; do
    ask_bash "$cmd"
    [ -z "$output" ] || {
      echo "approved: $cmd"
      return 1
    }
  done
}

@test "permission: ending the grant with rm -f on its file passes" {
  grant_file "$SID" 3600
  ask_bash "rm -f $GRANT"
  assert_allows
}

# ---------------- permission: expiry and pruning ----------------

@test "permission: an expired grant is ignored and removed" {
  grant_file "$SID" -1
  ask_bash "npm test"
  assert_declines
  [ ! -e "$GRANT" ]
}

@test "permission: a malformed grant is ignored" {
  mkdir -p "$WORK/state"
  printf '{not json' >"$GRANT"
  ask_bash "npm test"
  assert_declines
}

@test "permission: prunes other sessions' expired grants and grants with no live session" {
  local live="aaaaaaaa-0000-0000-0000-000000000001"
  local dead="aaaaaaaa-0000-0000-0000-000000000002"
  local expired="aaaaaaaa-0000-0000-0000-000000000003"
  sleep 600 &
  local peer=$!
  printf '{"pid":%d,"sessionId":"%s"}\n' "$peer" "$live" >"$CLAUDE_CONFIG_DIR/sessions/$peer.json"
  printf '{"pid":%d,"sessionId":"%s"}\n' 999999999 "$dead" >"$CLAUDE_CONFIG_DIR/sessions/999999999.json"
  printf '{"pid":%d,"sessionId":"%s"}\n' "$peer" "$expired" >"$CLAUDE_CONFIG_DIR/sessions/1.json"
  grant_file "$SID" 3600
  grant_file "$live" 3600
  grant_file "$dead" 3600
  grant_file "$expired" -1
  jq -cn '{scope:"x", expires:9999999999}' >"$WORK/state/orphan.json"
  ask_bash "npm test"
  kill "$peer" 2>/dev/null || true
  assert_allows
  [ -f "$GRANT" ]
  [ -f "$WORK/state/$live.json" ]
  [ ! -e "$WORK/state/$dead.json" ]
  [ ! -e "$WORK/state/$expired.json" ]
  [ ! -e "$WORK/state/orphan.json" ]
}

@test "permission: prunes the notice of a session with no live process" {
  local live="aaaaaaaa-0000-0000-0000-000000000001"
  local dead="aaaaaaaa-0000-0000-0000-000000000002"
  sleep 600 &
  local peer=$!
  printf '{"pid":%d,"sessionId":"%s"}\n' "$peer" "$live" >"$CLAUDE_CONFIG_DIR/sessions/$peer.json"
  printf '{"pid":%d,"sessionId":"%s"}\n' 999999999 "$dead" >"$CLAUDE_CONFIG_DIR/sessions/999999999.json"
  grant_file "$SID" 3600
  : >"$WORK/state/$live.notice"
  : >"$WORK/state/$dead.notice"
  : >"$WORK/state/bad name.notice"
  ask_bash "npm test"
  kill "$peer" 2>/dev/null || true
  assert_allows
  [ -e "$WORK/state/$live.notice" ]
  [ ! -e "$WORK/state/$dead.notice" ]
  [ ! -e "$WORK/state/bad name.notice" ]
}

# ---------------- permission: a grant must be typed ----------------

@test "permission: a grant file with no typed /yolo behind it is ignored" {
  grant_file "$SID" 3600
  : >"$TRANSCRIPT"
  ask_bash "npm test"
  assert_declines
}

@test "permission: a grant is ignored without a readable transcript" {
  grant_file "$SID" 3600
  rm -f "$TRANSCRIPT"
  ask_bash "npm test"
  assert_declines
}

@test "permission: a /yolo line that a tool result, a subagent, another session, or a non-human wrote does not count" {
  grant_file "$SID" 3600
  local forged
  for forged in \
    '.message.content = [{type: "tool_result", content: .message.content}]' \
    '.isSidechain = true' \
    '.sessionId = "someone-else"' \
    '.origin.kind = "agent"' \
    '.message.content = ("echo " + .message.content)'; do
    : >"$TRANSCRIPT"
    typed "test scope --for 1h" 0 "$forged"
    ask_bash "npm test"
    [ -z "$output" ] || {
      echo "approved with a forged line: $forged"
      return 1
    }
  done
}

@test "permission: a later /yolo off in the transcript ends the grant even if the file stays" {
  grant_file "$SID" 3600
  typed "off" 0
  ask_bash "npm test"
  assert_declines
}

@test "permission: the typed lifetime bounds the grant, whatever the file says" {
  grant_file "$SID" 86400
  : >"$TRANSCRIPT"
  typed "test scope --for 4h" $((5 * 3600))
  ask_bash "npm test"
  assert_declines
  : >"$TRANSCRIPT"
  typed "test scope --for 6h" $((5 * 3600))
  ask_bash "npm test"
  assert_allows
}

@test "permission: merge comes from the typed /yolo, not from the file" {
  grant_file "$SID" 3600 true
  : >"$TRANSCRIPT"
  typed "test scope --for 1h --no-merge" 0
  ask_bash "gh pr merge 12 --squash"
  assert_declines
}

# ---------------- prompt ----------------

@test "prompt: a live grant is shown to the owner" {
  grant_file "$SID" 3600
  prompt
  [ "$status" -eq 0 ]
  msg=$(printf '%s' "$output" | jq -r .systemMessage)
  [[ "$msg" == *"YOLO active"* ]]
  [[ "$msg" == *"test scope"* ]]
  [[ "$msg" == *"merge: yes"* ]]
}

@test "prompt: a grant that no typed /yolo backs is reported, not shown as active" {
  grant_file "$SID" 3600
  : >"$TRANSCRIPT"
  prompt
  msg=$(printf '%s' "$output" | jq -r .systemMessage)
  [[ "$msg" == *"no typed /yolo"* ]]
  [[ "$msg" != *"YOLO active"* ]]
}

@test "prompt: an expired grant is removed and reported once" {
  grant_file "$SID" -1
  prompt
  [[ "$(printf '%s' "$output" | jq -r .systemMessage)" == *"expired"* ]]
  [ ! -e "$GRANT" ]
  prompt
  assert_declines
}

@test "prompt: with no grant it prints nothing" {
  prompt
  assert_declines
}

@test "prompt: a grant file removed while its session runs is reported once as off" {
  expand "--for 2h"
  rm -f "$GRANT"
  prompt
  [ "$status" -eq 0 ]
  msg=$(printf '%s' "$output" | jq -r .systemMessage)
  [[ "$msg" == *"YOLO off"* ]]
  [[ "$msg" == *"/yolo --for"* ]]
  [ ! -e "$NOTICE" ]
  prompt
  assert_declines
}

@test "prompt: a grant that the gate removed at its expiry is reported once as off" {
  expand "--for 2h"
  grant_file "$SID" -1
  ask_bash "npm test"
  assert_declines
  [ ! -e "$GRANT" ]
  prompt
  [[ "$(printf '%s' "$output" | jq -r .systemMessage)" == *"YOLO off"* ]]
  prompt
  assert_declines
}

@test "prompt: an expired grant that the prompt removes is reported once, not twice" {
  expand "--for 2h"
  grant_file "$SID" -1
  prompt
  [[ "$(printf '%s' "$output" | jq -r .systemMessage)" == *"expired"* ]]
  [ ! -e "$NOTICE" ]
  prompt
  assert_declines
}

@test "prompt: another session's notice does not reach this session" {
  local other="cccccccc-0000-0000-0000-000000000001"
  mkdir -p "$WORK/state"
  : >"$WORK/state/$other.notice"
  prompt
  assert_declines
  [ -e "$WORK/state/$other.notice" ]
}

# ---------------- permission: fails closed ----------------

@test "permission: without jq the dialog stays" {
  grant_file "$SID" 3600
  local bin="$WORK/nojq"
  mkdir -p "$bin"
  for tool in bash cat date rm mkdir mv grep sed tr dirname readlink basename chmod git; do
    ln -s "$(command -v "$tool")" "$bin/$tool"
  done
  local payload
  payload=$(jq -cn --arg sid "$SID" --arg tp "$TRANSCRIPT" '{session_id:$sid, tool_name:"Bash", tool_input:{command:"npm test"}, transcript_path:$tp}')
  run env PATH="$bin" bash -c 'printf "%s" "$1" | "$2" permission' _ "$payload" "$WORK/hooks/yolo.sh"
  assert_declines
}

@test "permission: without guard-destructive-git.sh beside it, a Bash dialog stays" {
  grant_file "$SID" 3600
  mkdir -p "$WORK/lonely"
  cp "$HOOK" "$WORK/lonely/yolo.sh"
  ask_bash "npm test" "$WORK/lonely/yolo.sh"
  assert_declines
  ask WebFetch '{"url":"https://example.com","prompt":"x"}' "$WORK/lonely/yolo.sh"
  assert_allows
}

@test "permission: an unknown subcommand prints nothing" {
  grant_file "$SID" 3600
  run bash -c 'printf "{}" | "$1" nonsense' _ "$WORK/hooks/yolo.sh"
  assert_declines
}

# ---------------- session-end ----------------

@test "session-end: removes the session's grant and no other" {
  local other="bbbbbbbb-0000-0000-0000-000000000001"
  grant_file "$SID" 3600
  grant_file "$other" 3600
  run bash -c 'printf "%s" "$1" | "$2" session-end' _ "{\"session_id\":\"$SID\",\"reason\":\"prompt_input_exit\"}" "$WORK/hooks/yolo.sh"
  [ "$status" -eq 0 ]
  [ ! -e "$GRANT" ]
  [ -f "$WORK/state/$other.json" ]
}

@test "session-end: removes the session's notice and no other" {
  local other="bbbbbbbb-0000-0000-0000-000000000001"
  expand "--for 2h"
  : >"$WORK/state/$other.notice"
  run bash -c 'printf "%s" "$1" | "$2" session-end' _ "{\"session_id\":\"$SID\",\"reason\":\"prompt_input_exit\"}" "$WORK/hooks/yolo.sh"
  [ "$status" -eq 0 ]
  [ ! -e "$NOTICE" ]
  [ -e "$WORK/state/$other.notice" ]
}

# ---------------- shipping ----------------

@test "every shipped copy of the hook is byte-identical to the canonical file" {
  for copy in \
    plugins/dotbabel/templates/claude/hooks/yolo.sh \
    examples/minimal-consumer/.claude/hooks/yolo.sh; do
    run cmp "$HOOK" "$REPO_ROOT/$copy"
    [ "$status" -eq 0 ]
  done
}

@test "the settings template registers the four entries and keeps the three ask rules" {
  for settings in \
    "$REPO_ROOT/plugins/dotbabel/templates/claude/settings.json" \
    "$REPO_ROOT/examples/minimal-consumer/.claude/settings.json"; do
    jq -e '.hooks.UserPromptExpansion[] | select(.matcher == "yolo") | .hooks[].command | test("yolo\\.sh\" grant$")' "$settings"
    jq -e '.hooks.PermissionRequest[].hooks[].command | test("yolo\\.sh\" permission$")' "$settings"
    jq -e '.hooks.SessionEnd[].hooks[].command | test("yolo\\.sh\" session-end$")' "$settings"
    jq -e '.hooks.UserPromptSubmit[].hooks[].command | test("yolo\\.sh\" prompt$")' "$settings"
    jq -e '.permissions.ask | (index("Skill(pr-conductor)") and index("Bash(gh pr merge:*)") and index("Bash(git push origin --delete:*)"))' "$settings"
  done
}
