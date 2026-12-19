# claude-usage-bar

**See your Claude Code usage limits right in the terminal.**

`usage-bar` is a small Claude Code mod that adds a status line under the prompt
showing your context window, your 5-hour and weekly rate limits, how long until
each one resets, and whether your current pace will run out before then.

```
 ◔ ctx ▰▰▰▱▱▱▱▱ 38% 76k/200k   │   ⏱ day ▰▰▱▱▱▱▱▱ 22% ↻ 2h14m ✓   │   ◷ week ▰▰▰▰▰▱▱▱ 61% ↻ 3d 4h ✓
 opus 5.5 · ~$1.84 · cache 92% · ⏲ 1h12m · ~/project ⎇ main
```

![usage-bar in the terminal](docs/screenshot.png)

Everything shown comes from **your own Claude Code session**: the mod reads
what Claude Code already knows about your account, runs entirely on your
machine and sends nothing anywhere. The values above are just an example.

## Features

- **Context window**: percentage and tokens used (`76k/200k`)
- **5-hour limit** (`day`) and **weekly limit** (`week`) with a live countdown to reset
- **Pace indicator**: `✓` if your current rate fits until reset, `⚠ out in ~1h` if it doesn't
- **Color levels**: green below 60%, yellow from 60%, red from 85%
- **Heads-up toast** when a limit passes 90%
- **Second line**: model, estimated session cost, prompt cache hit rate,
  session duration, working directory and git branch
- **English or Portuguese** labels

## Install

Requires Claude Code with mod (hooks module) support. The plugin installs
directly from this repository; nothing is published anywhere else.

**1. Install the plugin.** In any Claude Code session, type:

```
/plugin install usage-bar --marketplace markinascimento/claude-usage-bar
```

**2. Add the marketplace.** Claude Code asks
`Add marketplace github:markinascimento/claude-usage-bar?`. Answer `y`.

**3. Pick a scope.** Choose **user** to load it in every session on this machine
(**project** loads it only in the current project).

**4. Load it.** Run `/reload-plugins`, or open a new session.
The bar appears under the prompt; rate limits fill in after the first reply.

### Change the language

Labels are in English by default. To switch to Portuguese, type:

```
/plugin configure usage-bar@claude-usage-bar
```

and set **Language** to `pt`. The bar reloads by itself.

After installing, Claude Code may say that one option is not yet set: that is
the language, and English is used until you pick one.

### Update

```
claude plugin update usage-bar@claude-usage-bar
```

### Uninstall

```
claude plugin uninstall usage-bar@claude-usage-bar
```

## How it works

The mod makes **no API calls of its own** and costs no tokens. It listens to
events Claude Code already emits:

| When | What updates |
|---|---|
| Session start | Everything, as a baseline |
| After each API response | Context, rate limits, cost |
| End of each turn | Cache hit rate, model, directory, branch |
| Every 60 seconds | Countdowns, pace, session duration |

Rate-limit figures come from each API response, so they appear after the
first reply in a session.

## Requirements and limitations

- Rate limits (`day`, `week`) only show on a **Claude subscription** (Pro/Max);
  with an API key only the context and the second line appear
- Usage from other places (claude.ai, another terminal) shows up only on this
  session's next response
- Cost is a **local estimate**, not your bill
- If the terminal is short on rows, the second line is hidden first

## Contributing

This project does not accept contributions, issues or pull requests.

## License

Free for **personal, non-commercial use**. Modification and redistribution
are not permitted. See [LICENSE](LICENSE) for the full terms.
