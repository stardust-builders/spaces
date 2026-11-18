# Claude Code hooks for Spaces

These hooks make Claude Code load your Spaces context automatically at session start, and optionally nudge it to save durable notes before it stops. They use the plain HTTP endpoint `GET /context`, which is authenticated with a static `spc_` token. OAuth tokens from the MCP connection aren't available to shell hooks.

## 1. Token

Put a Spaces token in your environment, for example in `~/.zshrc`:

```bash
export SPACES_TOKEN="spc_..."   # issued for client "claude-code"
```

You can also set it under `"env"` in `~/.claude/settings.json`. Treat it like a password.

## 2. SessionStart: inject context

Add this to `~/.claude/settings.json` (user-wide) or `.claude/settings.json` (per project):

```json
{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "startup|resume|clear|compact",
        "hooks": [
          {
            "type": "command",
            "timeout": 10,
            "command": "curl -sf --max-time 6 -H \"Authorization: Bearer $SPACES_TOKEN\" 'https://spaces-phi-nine.vercel.app/context?format=hook' || true"
          }
        ]
      }
    ]
  }
}
```

`/context?format=hook` returns `{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"<markdown>"}}`. Claude Code adds `additionalContext` to the session. The Markdown is the same compact output as the `get_context` tool: profile essentials, topic map, recent documents, skills, and a write-back note. If Spaces is unreachable, `|| true` lets the session start normally without it.

To include task-specific snippets (for example in a project-level settings file), add `&task=<url-encoded words>`. Plain `GET /context` without `format=hook` returns raw Markdown.

## 3. Stop: nudge write-back (optional)

The Stop hook runs every time Claude finishes a turn. This script blocks once and asks Claude to save anything durable. The `stop_hook_active` check stops it from looping.

`~/.claude/hooks/spaces-stop.sh` (run `chmod +x` on it):

```bash
#!/usr/bin/env bash
input=$(cat)
if echo "$input" | grep -q '"stop_hook_active":[[:space:]]*true'; then exit 0; fi
cat <<'JSON'
{"decision":"block","reason":"Before stopping: if this turn produced a durable decision, preference, fact or result, call the Spaces `remember` tool once per item (short, self-contained). If nothing durable came up, stop without saving."}
JSON
```

```json
{
  "hooks": {
    "Stop": [ { "hooks": [ { "type": "command", "command": "~/.claude/hooks/spaces-stop.sh" } ] } ]
  }
}
```

This costs one extra short model step per turn. A lighter option is to skip the Stop hook and run the MCP prompt `/mcp__spaces__save_session` at the end of a working session.

## 4. MCP connection

The hooks only read context. Claude still needs the MCP server to call `remember`, `search` and the other tools:

```bash
claude mcp add --transport http spaces https://spaces-phi-nine.vercel.app/mcp   # OAuth sign-in via /mcp
# or with the static token:
claude mcp add --transport http spaces https://spaces-phi-nine.vercel.app/mcp --header "Authorization: Bearer $SPACES_TOKEN"
```
