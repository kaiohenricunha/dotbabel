#!/usr/bin/env bash
# Claude Code hook entry for /yolo: a per-session autonomy grant that the
# owner starts with one approval and that reverts by itself.
#
# Register it with four entries (see docs/hooks.md#yolosh):
#   UserPromptExpansion, matcher "yolo":  yolo.sh grant
#   PermissionRequest:                    yolo.sh permission
#   UserPromptSubmit:                     yolo.sh prompt
#   SessionEnd:                           yolo.sh session-end
#
# grant        `/yolo --for 2h [--merge|--no-merge] [--allow-path docs/specs/<id>/]...
#              [scope]` writes <state>/<session_id>.json: the scope, whether
#              merges are in it, the spec directories the owner pre-approves,
#              and the start and expiry (required lifetime, at most 24 h). It adds a
#              context line that tells the skill the grant exists, because a
#              skill cannot learn its own session id. `/yolo off` removes it.
# permission   While the session's grant lives, approves the permission
#              dialog, except for the denylist below. The grant file alone is
#              not enough: the session's transcript must hold the typed /yolo
#              that backs it (see `typed` below), and that line, not the file,
#              sets the scope, the expiry, whether merges are in it, and the
#              allowed spec directories. A PermissionRequest
#              "allow" also clears a dialog from a `permissions.ask` rule and
#              from a PreToolUse "ask", so the denylist re-runs
#              guard-destructive-git.sh itself (a branch deletion goes to
#              branch_delete_denied instead). It never returns
#              updatedPermissions: nothing outlives the grant.
# prompt       Shows the owner a live grant at each prompt, or warns of a
#              grant file that no typed /yolo backs. When a grant ends without
#              `/yolo off` (it expired, the gate removed it, or a command removed
#              its file), it shows one "YOLO off" line at the next prompt.
# session-end  Removes the session's grant and its notice marker.
#
# Limit: the hook and the agent run as the same user, so nothing here is a
# hard boundary. A session that can write files with no dialog can also forge
# a transcript line. Only the Claude Code sandbox, which keeps Bash writes in
# the worktree, stops that. The transcript check and the prompt line make a
# forged grant harder to make and easy to see.
#
# The gate declines by printing nothing, and then the dialog shows as it does
# with no grant. It fails closed: without jq, without a readable grant, without
# guard-destructive-git.sh beside it (for Bash), or on any error, it declines.
# It can only approve a dialog that Claude Code was about to show; it never
# turns an allowed call into a prompt, so the skill text carries the same stops.
# The session's own permission surface (settings files, .claude/hooks/,
# ~/.claude/, the grants) keeps its dialog too: a change there would outlive
# the grant. The one exception is `rm -f` of the session's own grant file:
# removing it only gives up the grant, and the prompt entry then shows it.
#
# State: $DOTBABEL_YOLO_STATE_DIR, else $XDG_STATE_HOME/dotbabel/yolo, else
# ~/.local/state/dotbabel/yolo. A grant is <session_id>.json; its notice marker
# <session_id>.notice lives from the grant until the owner has seen that the
# grant ended. Each permission call also removes expired grants, grants whose
# file and session_id disagree, and the grants and notice markers of a session
# that the Claude Code session registry ($CLAUDE_CONFIG_DIR/sessions) shows
# with no live process.

command -v jq >/dev/null 2>&1 || exit 0

STATE="${DOTBABEL_YOLO_STATE_DIR:-${XDG_STATE_HOME:-${HOME:-}/.local/state}/dotbabel/yolo}"
SID_RX='^[A-Za-z0-9_-]{1,128}$'
MAX_SECONDS=86400
USAGE='Usage: /yolo --for 2h|90m [--merge|--no-merge] [--allow-path docs/specs/<id>/]... [scope], or /yolo off'

# The prompt entry runs at every prompt: with no grant or notice marker on
# disk, stop before any work.
if [ "${1:-}" = prompt ]; then
  for f in "$STATE"/*.json "$STATE"/*.notice; do
    [ -e "$f" ] && break
  done
  [ -e "$f" ] || exit 0
fi

INPUT=$(cat)
SID=$(printf '%s' "$INPUT" | jq -r '.session_id // empty' 2>/dev/null) || exit 0

field() {
  printf '%s' "$INPUT" | jq -r "$1 // empty" 2>/dev/null
}

iso() {
  date -u -d "@$1" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -r "$1" +%Y-%m-%dT%H:%M:%SZ
}

# ---------------- grant ----------------

block() {
  jq -cn --arg r "$1" '{decision: "block", reason: $r}'
  exit 0
}

context() {
  jq -cn --arg c "$1" '{hookSpecificOutput: {hookEventName: "UserPromptExpansion", additionalContext: $c}}'
  exit 0
}

# parse_args ARGS: the /yolo arguments into P_OFF, P_SCOPE, P_SECONDS, P_MERGE,
# and P_ALLOW (each --allow-path directory, with a trailing slash). Returns 1
# with the reason in P_ERR when they are not a valid grant.
parse_args() {
  local word i value
  local -a words=()
  P_OFF=0 P_SCOPE="" P_SECONDS="" P_MERGE="" P_ERR=""
  P_ALLOW=()
  read -r -d '' -a words <<<"$1"
  if [ "${#words[@]}" -eq 1 ] && [ "${words[0]}" = off ]; then
    P_OFF=1
    return 0
  fi
  i=0
  while [ "$i" -lt "${#words[@]}" ]; do
    word=${words[$i]}
    case "$word" in
      --for)
        i=$((i + 1))
        value=${words[$i]:-}
        if [[ $value =~ ^([0-9]{1,5})([hm])$ ]]; then
          P_SECONDS=${BASH_REMATCH[1]}
          [ "${BASH_REMATCH[2]}" = h ] && P_SECONDS=$((10#$P_SECONDS * 3600)) || P_SECONDS=$((10#$P_SECONDS * 60))
        else
          P_ERR="--for needs a lifetime such as 2h or 90m. $USAGE"
          return 1
        fi
        ;;
      --merge) P_MERGE=true ;;
      --no-merge) P_MERGE=false ;;
      --allow-path)
        i=$((i + 1))
        value=${words[$i]:-}
        # Plain text only: relative, below docs/specs/, and no part that is
        # empty or starts with a dot, so no `.` or `..`.
        if [[ $value =~ ^docs/specs(/[A-Za-z0-9_@+-][A-Za-z0-9._@+-]*)+/?$ ]]; then
          P_ALLOW+=("${value%/}/")
        else
          P_ERR="--allow-path needs a directory below docs/specs/, such as docs/specs/<id>/: relative, plain text, and with no . or .. part. $USAGE"
          return 1
        fi
        ;;
      *) P_SCOPE="${P_SCOPE:+$P_SCOPE }$word" ;;
    esac
    i=$((i + 1))
  done

  if [ -z "$P_SECONDS" ]; then
    P_ERR="--for is required. $USAGE"
    return 1
  fi
  P_SCOPE=${P_SCOPE:-the tasks the owner sends in this session}
  if [ "$P_SECONDS" -le 0 ] || [ "$P_SECONDS" -gt "$MAX_SECONDS" ]; then
    P_ERR="The lifetime must be more than 0 and at most 24h. $USAGE"
    return 1
  fi
  if [ -z "$P_MERGE" ]; then
    shopt -s nocasematch
    P_MERGE=false
    if [[ $P_SCOPE =~ (^|[^a-z])merg(e|es|ed|ing)?([^a-z]|$) ]]; then
      P_MERGE=true
      [[ $P_SCOPE =~ (do[[:space:]]+not|don\'?t|never|no|not|without|skip)[[:space:]]+(auto-?)?merg ]] && P_MERGE=false
    fi
    shopt -u nocasematch
  fi
  return 0
}

grant() {
  local name
  name=$(field .command_name)
  case "$name" in
    yolo | *:yolo) ;;
    *) exit 0 ;;
  esac
  [[ $SID =~ $SID_RX ]] || block "No usable session id, so no grant was written. $USAGE"
  local file="$STATE/$SID.json"

  parse_args "$(field .command_args)" || block "$P_ERR"
  if [ "$P_OFF" = 1 ]; then
    rm -f "$file" "$STATE/$SID.notice"
    context "YOLO GRANT REMOVED for session $SID. Every permission default is back: each dialog and each ask rule prompts again."
  fi
  local scope=$P_SCOPE seconds=$P_SECONDS merge=$P_MERGE
  local -a allow=("${P_ALLOW[@]}")

  local now expires tmp
  now=$(date +%s)
  expires=$((now + seconds))
  (umask 077 && mkdir -p "$STATE") || block "Cannot create $STATE, so no grant was written."
  chmod 700 "$STATE" 2>/dev/null
  tmp=$(umask 077 && mktemp "$STATE/.grant.XXXXXX") || block "Cannot write in $STATE, so no grant was written."
  if ! jq -n --arg sid "$SID" --arg scope "$scope" --argjson merge "$merge" \
    --argjson allow "$(jq -cn '$ARGS.positional' --args "${allow[@]}")" \
    --argjson started "$now" --argjson expires "$expires" --arg cwd "$(field .cwd)" \
    '{session_id: $sid, scope: $scope, merge: $merge, allow_paths: $allow, started: $started, expires: $expires, cwd: $cwd}' >"$tmp" ||
    ! mv -f "$tmp" "$file"; then
    rm -f "$tmp"
    block "Cannot write $file, so no grant was written."
  fi
  (umask 077 && : >"$STATE/$SID.notice")

  local yes=no paths=none
  [ "$merge" = true ] && yes=yes
  [ "${#allow[@]}" -gt 0 ] && paths="${allow[*]}"
  context "YOLO GRANT ACTIVE for session $SID until $(iso "$expires") ($((seconds / 60)) minutes). Grant file: $file. merge: $yes. allow-path: $paths. Scope: $scope. While it lives, the PermissionRequest hook approves each permission dialog in this session except the denylist (force push, reset --hard, deletion of main, master, or the default branch, a branch deletion whose target is not plain text, remote tag or non-branch ref deletion, repository deletion, rm -r outside the worktree, terraform/tofu destroy, production deploys and releases, a change under docs/specs/ outside the allow-path directories, by Edit or Write or by a Bash command that names docs/specs/ and writes, changes to settings files, hooks, ~/.claude, or a grant, and gh pr merge when merge is no)."
}

# ---------------- the typed /yolo ----------------

# typed: true when the session's transcript holds the typed /yolo that backs
# its grant. It reads the last /yolo line that Claude Code wrote for a prompt
# the owner typed in this session: a user line with string content that starts
# with the command markup, a human origin, and not from a subagent. A tool
# result is a user line too, but its content is an array, so a file the agent
# reads cannot count. That line, not the grant file, sets T_SCOPE, T_MERGE,
# T_ALLOW, and T_EXPIRES (its timestamp plus its lifetime). A later
# `/yolo off` line, or no line, is false.
typed() {
  local transcript row ts args
  transcript=$(field .transcript_path)
  [ -n "$transcript" ] && [ -r "$transcript" ] || return 1
  row=$(grep -F 'yolo</command-name>' "$transcript" 2>/dev/null | jq -c --arg sid "$SID" '
    select(.type == "user" and (.isSidechain | not) and .sessionId == $sid
      and ((.origin.kind // "human") == "human")
      and (.message.content | type) == "string"
      and (.message.content | startswith("<command-message>")))
    | (.message.content | capture("<command-name>/(?<name>[^<]*)</command-name>\\s*<command-args>(?<args>[\\s\\S]*)</command-args>")) as $m
    | select($m.name == "yolo" or ($m.name | endswith(":yolo")))
    | [(.timestamp | sub("\\.[0-9]+"; "") | fromdateiso8601), $m.args]' 2>/dev/null | tail -n 1)
  [ -n "$row" ] || return 1
  ts=$(printf '%s' "$row" | jq -r '.[0]') || return 1
  args=$(printf '%s' "$row" | jq -r '.[1]') || return 1
  [[ $ts =~ ^[0-9]+$ ]] || return 1
  parse_args "$args" || return 1
  [ "$P_OFF" = 0 ] || return 1
  T_SCOPE=$P_SCOPE T_MERGE=$P_MERGE T_EXPIRES=$((ts + P_SECONDS))
  T_ALLOW=("${P_ALLOW[@]}")
  return 0
}

# ---------------- prompt ----------------

message() {
  jq -cn --arg m "$1" '{systemMessage: $m}'
  exit 0
}

clock() {
  date -d "@$1" +%H:%M 2>/dev/null || date -r "$1" +%H:%M
}

prompt() {
  [[ $SID =~ $SID_RX ]] || exit 0
  local file="$STATE/$SID.json" notice="$STATE/$SID.notice" now expires
  if [ ! -f "$file" ]; then
    [ -e "$notice" ] || exit 0
    rm -f "$notice"
    message "YOLO off: the grant of this session ended. Every permission default is back. Type /yolo --for <duration> to start a new one."
  fi
  now=$(date +%s)
  expires=$(jq -r '.expires // empty' "$file" 2>/dev/null)
  if typed; then
    [[ $expires =~ ^[0-9]+$ ]] && [ "$expires" -lt "$T_EXPIRES" ] && T_EXPIRES=$expires
    if [ "$T_EXPIRES" -le "$now" ]; then
      rm -f "$file" "$notice"
      message "YOLO grant expired. Every permission default is back."
    fi
    local yes=no paths=""
    [ "$T_MERGE" = true ] && yes=yes
    [ "${#T_ALLOW[@]}" -gt 0 ] && paths=" · allow-path: ${T_ALLOW[*]}"
    message "YOLO active until $(clock "$T_EXPIRES") · merge: $yes$paths · scope: $T_SCOPE · /yolo off to end it"
  fi
  if [[ $expires =~ ^[0-9]+$ ]] && [ "$expires" -le "$now" ]; then
    rm -f "$file" "$notice"
    message "YOLO grant expired. Every permission default is back."
  fi
  message "Warning: a YOLO grant file exists for this session ($file), but no typed /yolo in this session backs it, so the permission gate ignores it. If you did not type /yolo, something wrote it: remove it and check what did."
}

# ---------------- permission ----------------

# The registry holds one <pid>.json per Claude Code process, with its
# sessionId. Unknown (no registry, no /proc) counts as live.
session_live() {
  local registry="${CLAUDE_CONFIG_DIR:-${HOME:-}/.claude}/sessions" f pid
  [ -d "$registry" ] && [ -d /proc/self ] || return 0
  while IFS= read -r f; do
    pid=$(jq -r '.pid // empty' "$f" 2>/dev/null)
    [[ $pid =~ ^[0-9]+$ ]] && [ -d "/proc/$pid" ] && return 0
  done < <(grep -lE "\"sessionId\"[[:space:]]*:[[:space:]]*\"$1\"" "$registry"/*.json 2>/dev/null)
  return 1
}

prune() {
  local f base row gsid gexp
  for f in "$STATE"/*.json; do
    [ -e "$f" ] || continue
    base=${f##*/}
    base=${base%.json}
    [ "$base" = "$SID" ] && continue
    row=$(jq -r '"\(.session_id // "")\t\(.expires // "")"' "$f" 2>/dev/null)
    gsid=${row%%$'\t'*}
    gexp=${row#*$'\t'}
    if [ "$gsid" != "$base" ] || ! [[ $gexp =~ ^[0-9]+$ ]] || [ "$gexp" -le "$1" ] || ! session_live "$gsid"; then
      rm -f "$f"
    fi
  done
  for f in "$STATE"/*.notice; do
    [ -e "$f" ] || continue
    base=${f##*/}
    base=${base%.notice}
    [ "$base" = "$SID" ] && continue
    if ! [[ $base =~ $SID_RX ]] || ! session_live "$base"; then
      rm -f "$f"
    fi
  done
}

B='(^|[[:space:];&|(`])'
GIT="${B}([^[:space:];&|]*/)?git[[:space:]]([^;&|]*[[:space:]])?"
REST='([^;&|]*[[:space:]])?'
END='([[:space:]]|$)'
DENY_BASH=(
  "${GIT}push[[:space:]]${REST}(--mirror|--prune|\+[^[:space:]]+)${END}"
  "${B}gh[[:space:]]+repo[[:space:]]+delete${END}"
  "${B}gh[[:space:]]+api[[:space:]]${REST}(-X|--method)[[:space:]=]*DELETE${END}"
  "${B}(terraform|tofu|terragrunt)[[:space:]]${REST}-?destroy${END}"
  "[[:space:]]--prod(uction)?([[:space:]=]|$)"
  "${B}vercel[[:space:]]${REST}(promote|rollback)${END}"
  "${B}(fly|flyctl|wrangler|firebase)[[:space:]]${REST}deploy${END}"
  "${B}(npm|pnpm|yarn)[[:space:]]${REST}publish${END}"
  "${B}gh[[:space:]]+release[[:space:]]+create${END}"
)
# gh pr merge, with or without --delete-branch, passes only when merges are in
# the scope: deleting the merged pull request's own head branch is part of the
# merge (/merge-pr always passes it), and GitHub can restore it from the PR.
MERGE_RX="${B}gh[[:space:]]+pr[[:space:]]+merge${END}"

# A git call that may delete a branch: `branch` with -d, -D, or --delete, or
# `push` with -d, --delete, or a `:<ref>` refspec. The boundary also accepts a
# quote, so a wrapper such as `bash -c "git branch -D x"` is seen too.
QB="(^|[[:space:];&|(\`\"'])"
QGIT="${QB}([^[:space:];&|\"']*/)?git[[:space:]]([^;&|]*[[:space:]])?"
BRANCH_DELETE_RX=(
  "${QGIT}branch[[:space:]]${REST}(-[a-zA-Z]*[dD][a-zA-Z]*|--delete)${END}"
  "${QGIT}push[[:space:]]${REST}(-[a-zA-Z]*d[a-zA-Z]*|--delete|:[^[:space:]]+)${END}"
)

# protected_branches CWD: main, master, and the default branch of origin.
protected_branches() {
  local head
  printf '%s\n' main master
  head=$(git -C "${1:-/nonexistent}" symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null) &&
    printf '%s\n' "${head#origin/}"
}

# branch_delete_denied COMMAND CWD: true when the command deletes a branch,
# local or remote, that must keep its dialog. A feature branch passes. Every
# doubt counts as protected: main, master, or the default branch as a target
# (also as `<remote>/<name>` or `refs/heads/<name>`), a push that deletes a
# ref outside `refs/heads/` or a name a local tag holds, a quote, a variable, a
# substitution, a glob, a brace, a backslash, a deletion with no target, a
# deletion that is not the plain command of its segment (xargs, eval, a
# wrapper, a subshell), a `cd`, or a git global option that points at another
# repository.
branch_delete_denied() {
  local cmd=$1 seg w verb target p rx hit=0 del i n remote
  local -a words=() targets=() protected=()
  for rx in "${BRANCH_DELETE_RX[@]}"; do
    printf '%s' "$cmd" | grep -qE -- "$rx" && hit=1
  done
  [ "$hit" = 1 ] || return 1
  [[ $cmd == *[\"\'\`\$\\\{\}\*\?\[\]~]* ]] && return 0
  [[ $cmd =~ ${B}(cd|pushd)[[:space:]] ]] && return 0
  mapfile -t protected < <(protected_branches "$2")
  cmd=${cmd//&&/$'\n'}
  cmd=${cmd//||/$'\n'}
  cmd=${cmd//[;|&]/$'\n'}
  while IFS= read -r seg; do
    hit=0
    for rx in "${BRANCH_DELETE_RX[@]}"; do
      printf '%s' "$seg" | grep -qE -- "$rx" && hit=1
    done
    [ "$hit" = 1 ] || continue
    read -r -a words <<<"$seg"
    n=${#words[@]}
    i=0
    while [ "$i" -lt "$n" ] && [[ ${words[$i]} =~ ^[A-Za-z_][A-Za-z0-9_]*= ]]; do
      i=$((i + 1))
    done
    [ "${words[$i]:-}" = git ] || [[ ${words[$i]:-} == */git ]] || return 0
    i=$((i + 1))
    while [ "$i" -lt "$n" ]; do
      case "${words[$i]}" in
        -C | --git-dir | --git-dir=* | --work-tree | --work-tree=*) return 0 ;;
        -c | --namespace | --config-env | --super-prefix | --attr-source) i=$((i + 2)) ;;
        -*) i=$((i + 1)) ;;
        *) break ;;
      esac
    done
    verb=${words[$i]:-}
    del=0
    targets=()
    remote=0
    [ "$verb" = push ] && remote=1
    for w in "${words[@]:$((i + 1))}"; do
      case "$w" in
        --delete) del=1 ;;
        --*) ;;
        -*) [[ $w =~ ^-[a-zA-Z]*[dD] ]] && del=1 ;;
        :*) del=1 && targets+=("${w#:}") ;;
        # The first plain word after `push` names the remote, not a branch.
        *) if [ "$remote" = 1 ]; then remote=0; else targets+=("$w"); fi ;;
      esac
    done
    [ "$verb" = branch ] || [ "$verb" = push ] || return 0
    [ "$del" = 1 ] || return 0
    [ "${#targets[@]}" -gt 0 ] || return 0
    for target in "${targets[@]}"; do
      # A push can delete any ref, not only a branch: a tag, a note, or a
      # name that a local tag also holds keeps its dialog.
      if [ "$verb" = push ]; then
        [ "$target" = tag ] && return 0
        [[ $target == refs/* && $target != refs/heads/* ]] && return 0
        git -C "${2:-/nonexistent}" show-ref --verify --quiet "refs/tags/$target" 2>/dev/null && return 0
      fi
      for p in "${protected[@]}"; do
        [ -n "$p" ] || continue
        [[ $target == "$p" || $target == */"$p" ]] && return 0
      done
    done
  done <<<"$cmd"
  return 1
}

# rm_outside COMMAND CWD: true when a recursive rm may reach outside the
# worktree. Every doubt counts as outside: a variable, a glob, a quote, `..`,
# a `cd`, an unknown worktree, or an rm fed by xargs.
rm_outside() {
  local cmd=$1 cwd=$2 root="" line w target recursive i
  local -a words=()
  root=$(git -C "${cwd:-/nonexistent}" rev-parse --show-toplevel 2>/dev/null) || root=""
  cmd=${cmd//&&/$'\n'}
  cmd=${cmd//||/$'\n'}
  cmd=${cmd//[;|&]/$'\n'}
  while IFS= read -r line; do
    read -r -a words <<<"$line"
    i=0
    local fed=0
    while [ "$i" -lt "${#words[@]}" ]; do
      w=${words[$i]}
      case "$w" in
        sudo | command | env | nice | nohup | time) ;;
        xargs) fed=1 ;;
        [A-Za-z_]*=*) ;;
        *) break ;;
      esac
      i=$((i + 1))
    done
    [ "${words[$i]##*/}" = rm ] 2>/dev/null || continue
    recursive=0
    local -a targets=()
    local opts=1
    for w in "${words[@]:$((i + 1))}"; do
      if [ "$opts" = 1 ] && [ "$w" = -- ]; then
        opts=0
      elif [ "$opts" = 1 ] && [[ $w == --* ]]; then
        [ "$w" = --recursive ] && recursive=1
      elif [ "$opts" = 1 ] && [[ $w == -* ]]; then
        [[ $w == *[rR]* ]] && recursive=1
      else
        targets+=("$w")
      fi
    done
    [ "$recursive" = 1 ] || continue
    [ "$fed" = 1 ] && return 0
    [ -n "$root" ] || return 0
    for target in "${targets[@]}"; do
      [[ $target == *[\$\`~*?\"\'\(\)\{\}\[\]]* ]] && return 0
      [[ $target == .. || $target == ../* || $target == */.. || $target == */../* ]] && return 0
      [[ $target == . || $target == ./ ]] && return 0
      if [[ $target == /* ]]; then
        [[ $target == "$root"/?* ]] || return 0
      else
        [[ $1 =~ ${B}(cd|pushd)[[:space:]] ]] && return 0
        [[ $cwd == "$root" || $cwd == "$root"/* ]] || return 0
      fi
    done
  done <<<"$cmd"
  return 1
}

# surface PATH: true when PATH is part of the session's own permission
# surface: a Claude Code settings file, a project hook, the user's Claude
# Code directory, or a grant. A change there would outlive the grant.
surface() {
  case "$1" in
    .claude/settings*.json | */.claude/settings*.json | .claude/hooks/* | */.claude/hooks/*) return 0 ;;
    "${CLAUDE_CONFIG_DIR:-${HOME:-}/.claude}"/* | "${HOME:-/nonexistent}"/.claude/*) return 0 ;;
    "$STATE"/*) return 0 ;;
  esac
  return 1
}

# real_path PATH CWD: PATH as an absolute path with no symlink in it. CWD
# anchors a relative PATH. The deepest part that exists as a directory is
# resolved with `cd -P`; each part below it must be a plain name that does not
# exist yet. It fails on a symlink below that directory (a link to a file, or
# a dangling link), on an empty, `.`, or `..` part there, and on a file with
# more than one hard link. It needs no GNU `realpath -m`.
real_path() {
  local p=$1 dir part tail=""
  [ -n "$p" ] || return 1
  if [[ $p != /* ]]; then
    [[ ${2:-} == /* ]] || return 1
    p="$2/$p"
  fi
  while [[ $p == ?*/ ]]; do p=${p%/}; done
  dir=$p
  while [ ! -d "$dir" ]; do
    [ -L "$dir" ] && return 1
    part=${dir##*/}
    case "$part" in '' | . | ..) return 1 ;; esac
    tail="/$part$tail"
    dir=${dir%/*}
    [ -n "$dir" ] || return 1
  done
  dir=$(cd -P -- "$dir" 2>/dev/null && pwd -P) || return 1
  p="${dir%/}$tail"
  [ -f "$p" ] && [ -n "$(find "$p" -prune -links +1 2>/dev/null)" ] && return 1
  printf '%s\n' "$p"
}

# spec_path PATH: true when PATH has docs/specs/ as a path part.
spec_path() {
  [[ $1 == docs/specs/* || $1 == */docs/specs/* ]]
}

# spec_allowed PATH CWD: true when PATH, resolved by real_path, lies below a
# directory that the typed /yolo allows with --allow-path. The allowed path is
# relative to the top of the git work tree that holds PATH, so a spec in a
# linked worktree counts too. It runs in a subshell to compare case by case
# whatever nocasematch the caller set. Any doubt is false.
spec_allowed() (
  shopt -u nocasematch
  local real dir top allow
  [ "${#T_ALLOW[@]}" -gt 0 ] || return 1
  real=$(real_path "$1" "$2") || return 1
  dir=${real%/*}
  while [ -n "$dir" ] && [ ! -d "$dir" ]; do dir=${dir%/*}; done
  top=$(git -C "${dir:-/}" rev-parse --show-toplevel 2>/dev/null) || return 1
  top=$(cd -P -- "$top" 2>/dev/null && pwd -P) || return 1
  [[ $real == "$top"/* ]] || return 1
  surface "$real" && return 1
  for allow in "${T_ALLOW[@]}"; do
    [[ ${real#"$top"/} == "$allow"?* ]] && return 0
  done
  return 1
)

# A Bash call that may change a file: an in-place edit, a redirect into
# docs/specs, tee, an inline interpreter script, a command that copies,
# moves, links, or removes files, and a git command that rewrites files in the
# work tree. The command word must be in command position: at a line start,
# after `;`, `&`, `|`, `(`, a backquote, or a quote (so a wrapper such as
# `bash -c "sed -i …"` is seen too), or after a prefix such as sudo, xargs,
# do, or find's -exec. So `npm install` or `grep rm` is not a write. A
# redirect counts only when its `>` starts a word: `<a@b.c>` and `->` in a
# message are not redirects.
QCMD="(^|[;&|(\`\"'])[[:space:]]*((sudo|command|env|nice|nohup|time|exec|xargs|then|do|else|if|while|until|!|-exec|-execdir)([[:space:]]+-[^[:space:]]*)*[[:space:]]+|[A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*([^[:space:];&|\"'<>]*/)?"
INTERP='(python[0-9.]*|node|nodejs|perl|ruby)'
REDIR='(^|[[:space:]]|[0-9&])>[>|]?[[:space:]]*'
SPEC_WRITE_RX=(
  "${QCMD}(sed|gsed|perl|ruby)[[:space:]]${REST}(-[a-zA-Z]*i[^[:space:]]*|--in-place[^[:space:]]*)${END}"
  "${REDIR}[^[:space:];&|<>()]*docs/specs"
  "${QCMD}tee${END}"
  "${QCMD}${INTERP}[[:space:]]${REST}(-[a-zA-Z]*[ce][a-zA-Z]*|--eval|-)${END}"
  # A script file or module can write whatever path it gets: any interpreter
  # run, and a shell running a script file, counts as a write.
  "${QCMD}${INTERP}[[:space:]]"
  "${QCMD}(bash|sh|zsh)[[:space:]]+[^-[:space:]]"
  "${QCMD}${INTERP}([[:space:]][^;&|]*)?<<"
  "${QCMD}(cp|mv|rm|ln|touch|truncate|install|dd|rsync|patch|unlink)${END}"
  "${QCMD}find[[:space:]]${REST}-delete${END}"
  "${QCMD}git([[:space:]]+-[^[:space:]]+([[:space:]]+[^-[:space:]][^[:space:]]*)?)*[[:space:]]+(mv|rm|checkout|restore|apply)${END}"
)

# spec_write_denied COMMAND CWD: true when a Bash call may change spec text
# and must keep its dialog: the command names docs/specs and has a write
# shape, or it changes directory and redirects output to a file. It passes
# only when each docs/specs path in it is plain text below an --allow-path
# directory, with no `..` and no `cd` anywhere in the command.
spec_write_denied() {
  local cmd=$1 rx hit=0 tok n=0 text
  local -a texts=()
  # The command names docs/specs, or a cd or pushd goes to a path with a
  # docs or specs part, after which `specs/x` or `x` can be spec text.
  [[ $cmd == *docs/specs* || $cmd =~ ${QB}(cd|pushd)[[:space:]]+[^[:space:]\;\&\|]*(docs|specs) ]] || return 1
  # The shapes run on the command as typed, and again with its quoted
  # strings blanked, so a `|` or `;` inside a sed script cannot hide a later -i.
  texts=("$cmd" "$(printf '%s' "$cmd" | sed -E "s/'[^']*'/''/g")")
  texts+=("$(printf '%s' "${texts[1]}" | sed -E 's/"[^"]*"/""/g')")
  for text in "${texts[@]}"; do
    for rx in "${SPEC_WRITE_RX[@]}"; do
      printf '%s' "$text" | grep -qE -- "$rx" && hit=1 && break 2
    done
  done
  # After a cd, a redirect can write a spec file without naming docs/specs.
  if [ "$hit" = 0 ] && [[ $cmd =~ ${QB}(cd|pushd)[[:space:]] ]] &&
    printf '%s' "${texts[2]}" | sed -E 's#[0-9&]?>>?[[:space:]]*/dev/(null|stderr|stdout|tty)##g' |
    grep -qE -- "${REDIR}[^[:space:]&]"; then
    hit=1
  fi
  [ "$hit" = 1 ] || return 1
  [ "${#T_ALLOW[@]}" -gt 0 ] || return 0
  [[ $cmd == *..* ]] && return 0
  [[ $cmd =~ ${QB}(cd|pushd)[[:space:]] ]] && return 0
  while IFS= read -r tok; do
    n=$((n + 1))
    [[ $tok == *[\$\`~*?\[\]\{\}\\]* ]] && return 0
    spec_allowed "$tok" "$2" || return 0
  done < <(printf '%s' "$cmd" | grep -oiE "[^[:space:];&|<>()=,\"']*docs/specs[^[:space:];&|<>()=,\"']*")
  [ "$n" -gt 0 ] || return 0
  return 1
}

# bash_denied MERGE: true when the Bash call must keep its dialog.
bash_denied() {
  local cmd norm out rx guarded
  cmd=$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null) || return 0
  [ -f "$HERE/guard-destructive-git.sh" ] || return 0
  norm=${cmd//$'\\\n'/ }
  norm=$(printf '%s' "$norm" | tr '\t' ' ' | tr -s ' ')
  # The guard's per-call bypass covers the guard alone, never this grant.
  # branch_delete_denied below judges a branch deletion, so the guard sees each
  # `branch -D` as `branch -d`, which it does not ask for. Every other pattern
  # of the guard still runs on the command.
  guarded=$(printf '%s' "${norm//BYPASS_DESTRUCTIVE_GIT=1/}" | sed -E 's/(branch[[:space:]]+)-D([^[:alnum:]_-]|$)/\1-d\2/g')
  out=$(jq -cn --arg c "$guarded" '{tool_name: "Bash", tool_input: {command: $c}}' |
    env -u BYPASS_DESTRUCTIVE_GIT bash "$HERE/guard-destructive-git.sh" 2>/dev/null) || return 0
  [ -z "$out" ] || return 0
  branch_delete_denied "$norm" "$(field .cwd)" && return 0
  # The skill ends the grant with `rm -f <grant file>`; any other command that
  # names the permission surface keeps its dialog.
  if [[ $norm == *.claude/settings* || $norm == *.claude/hooks* || $norm == *"$STATE"* ||
    $norm == *"${CLAUDE_CONFIG_DIR:-${HOME:-/nonexistent}/.claude}"* || $norm == *"${HOME:-/nonexistent}/.claude"* ]]; then
    [[ $norm =~ ^[[:space:]]*rm[[:space:]]+-f[[:space:]]+([^[:space:];&|\`$]+)[[:space:]]*$ ]] || return 0
    [ "${BASH_REMATCH[1]}" = "$STATE/$SID.json" ] || return 0
  fi
  for rx in "${DENY_BASH[@]}"; do
    printf '%s' "$norm" | grep -qE -- "$rx" && return 0
  done
  if [ "$1" != true ] && printf '%s' "$norm" | grep -qE -- "$MERGE_RX"; then
    return 0
  fi
  spec_write_denied "$norm" "$(field .cwd)" && return 0
  rm_outside "$norm" "$(field .cwd)" && return 0
  return 1
}

permission() {
  [[ $SID =~ $SID_RX ]] || exit 0
  local now file expires merge tool skill path real
  now=$(date +%s)
  prune "$now"
  file="$STATE/$SID.json"
  [ -f "$file" ] || exit 0
  expires=$(jq -r --arg sid "$SID" 'select(.session_id == $sid) | .expires' "$file" 2>/dev/null) || exit 0
  [[ $expires =~ ^[0-9]+$ ]] || exit 0
  if [ "$expires" -le "$now" ]; then
    rm -f "$file"
    exit 0
  fi
  typed || exit 0
  [ "$T_EXPIRES" -gt "$now" ] || exit 0
  merge=$T_MERGE
  tool=$(field .tool_name)
  [ -n "$tool" ] || exit 0

  shopt -s nocasematch
  case "$tool" in
    Bash)
      bash_denied "$merge" && exit 0
      ;;
    Skill)
      skill=$(field .tool_input.skill)
      [[ $skill =~ (deploy|release|rollback|flyctl) ]] && exit 0
      [[ $skill =~ (^|:)merge-pr$ ]] && [ "$merge" != true ] && exit 0
      ;;
    Edit | Write | MultiEdit | NotebookEdit)
      path=$(field '(.tool_input.file_path // .tool_input.notebook_path)')
      # The stop sees the path as typed and as resolved, so a link into
      # docs/specs/ keeps the dialog too. Only an --allow-path directory
      # lifts it.
      real=$(real_path "$path" "$(field .cwd)") || real=""
      if spec_path "$path" || spec_path "$real"; then
        spec_allowed "$path" "$(field .cwd)" || exit 0
      fi
      surface "$path" && exit 0
      ;;
    mcp__*)
      [[ $tool =~ (deploy|promote|rollback|release|publish|delete|destroy) ]] && exit 0
      ;;
  esac
  shopt -u nocasematch

  jq -cn '{hookSpecificOutput: {hookEventName: "PermissionRequest", decision: {behavior: "allow"}}}'
}

# ---------------- session-end ----------------

session_end() {
  [[ $SID =~ $SID_RX ]] && rm -f "$STATE/$SID.json" "$STATE/$SID.notice"
  exit 0
}

src="${BASH_SOURCE[0]}"
while [ -L "$src" ]; do
  dir="$(cd -P "$(dirname "$src")" && pwd)" || exit 0
  src="$(readlink "$src")"
  case "$src" in
    /*) ;;
    *) src="$dir/$src" ;;
  esac
done
HERE="$(cd -P "$(dirname "$src")" && pwd)" || exit 0

case "${1:-}" in
  grant) grant ;;
  permission) permission ;;
  prompt) prompt ;;
  session-end) session_end ;;
esac
exit 0
