# Antigravity CLI (`agy`) — transcript layout

Measured on `agy` 1.6.4.

- **Transcript.**
  `~/.gemini/antigravity-cli/brain/<uuid>/.system_generated/logs/transcript_full.jsonl`.
  The `transcript.jsonl` file next to it truncates long fields, so the
  handoff never reads it.
- **Session id.** The `<uuid>` directory name. It is the id that
  `agy --conversation <uuid>` accepts.
- **User prompts.** `USER_INPUT` records. The digest keeps the text inside
  `<USER_REQUEST>` and drops the metadata and skill bodies after it.
- **Assistant turns.** `PLANNER_RESPONSE` records with `content`. The
  `thinking` field and tool output stay out of the digest.
- **Working directory.** The `workspace` field in
  `~/.gemini/antigravity-cli/history.jsonl`.

## Limits

- **Subagents.** Each subagent has its own `<uuid>` directory. `latest`,
  `list`, and `search` skip them. A full or short UUID can still name one.
- **No alias.** Antigravity keeps conversation titles only in a SQLite file.
  Use a UUID, a short UUID, or `latest`.
- **`cwd` can be null.** `history.jsonl` records interactive sessions only. A
  print-mode or managed session has no row, and a push files it under `adhoc`.
- **Old conversations.** A conversation without a transcript file cannot be
  read.
- **Fetch needs a current dotbabel.** An older version on the other machine
  does not know the `antigravity` branch segment.
