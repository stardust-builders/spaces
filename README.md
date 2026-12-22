<div align="center">

# Spaces 🧠

**Say it once. Every AI remembers.**

One shared memory for all your AI apps.

Tell ChatGPT about your project today, and Claude already knows it tomorrow. No upkeep.

[![Early access](https://img.shields.io/badge/status-early_access-8b7cf6?style=flat-square)](https://spacesmem.com)
[![MCP](https://img.shields.io/badge/MCP-remote_server-1f1d2e?style=flat-square)](#-get-started)
[![ChatGPT](https://img.shields.io/badge/ChatGPT-1f1d2e?style=flat-square&logo=openai&logoColor=white)](#-get-started)
[![Claude](https://img.shields.io/badge/Claude-1f1d2e?style=flat-square&logo=anthropic&logoColor=white)](#-get-started)
[![Gemini](https://img.shields.io/badge/Gemini-1f1d2e?style=flat-square&logo=googlegemini&logoColor=white)](#-get-started)
[![Grok](https://img.shields.io/badge/Grok-1f1d2e?style=flat-square)](#-get-started)
[![Muse](https://img.shields.io/badge/Muse-1f1d2e?style=flat-square)](#-get-started)

<img src="web/public/logo.png" width="96" alt="Spaces logo">

<sub><a href="https://spacesmem.com">spacesmem.com</a></sub>

</div>

<br>

## 🌀 The many-AI reality

- 🔁 **Starting over.** Every new chat, you explain your project again.
- 🏝️ **Memory islands.** ChatGPT knows your plans. Claude doesn't.
- 🧹 **Memory chores.** Pasting notes, updating prompts, fixing what's stale.
- 🕰️ **Old facts.** The AI still thinks you launch in March.
- 🔒 **Locked in.** Your history lives inside one company's app.
- 🩶 **Too much typing.** You came to get work done, not to brief a bot.

## ✨ A better way to remember

- 🔗 **One memory, every app.** ChatGPT, Claude, Gemini, Grok, Muse and more.
- 🙌 **Hands-off.** Every note files itself. Nothing to sort or approve.
- 🔄 **Always current.** New facts replace old ones. History stays.
- 💡 **Many ways to use it.** Side projects, teams, family life. See [use cases](docs/use-cases.md).
- 🪶 **Light on tokens.** One lookup, a short answer, back to work.
- 👀 **See it if you want.** Browse and fix your notes on the web.
- 📦 **Yours to keep.** Export everything as plain Markdown, any time.

## 🧪 Memory you can measure

**"It remembers" isn't proof.**

> 💬 You tell one AI → 🗂️ Spaces files it → 🔍 Another AI looks it up → ✅ It already knows

Every release is tested three ways: no memory, Spaces, and perfect memory. Spaces should match perfect memory, cost little more than no memory, and never make an answer worse.

**You talk to your AIs. Spaces keeps them in sync.**

## 🚀 Get started

**All you need:**
- 🆓 A free Spaces account
- 🤖 Any AI app that supports MCP connectors

### Use the hosted service

Go to [spacesmem.com](https://spacesmem.com), create a free account, and connect your apps.

### Connect an MCP client

Add the MCP server `https://mcp.spacesmem.com/mcp` and sign in when asked. Per-app steps are in the [connection guide](https://spacesmem.com/docs).

<details>
<summary>🛠️ Claude Code in one line</summary>
<br>

```sh
claude mcp add --transport http spaces https://mcp.spacesmem.com/mcp
```

To load your context at the start of every session, add the [SessionStart hook](docs/claude-code-hooks.md).

</details>

<details>
<summary>🧾 Good to know</summary>

- 🔒 **Private by design.** Your notes never appear in logs. No trackers.
- 🛡️ **Walled off.** Every account's data is isolated in the database.
- 🗑️ **Leave any time.** Export your notes, or delete your account and everything in it.

</details>

## Run Spaces yourself

Run the MCP server locally with an embedded database and a bearer token. The web app also has a seeded development mode. [Local MCP setup](docs/architecture.md#run-locally) · [Local web setup](docs/dev-web.md) · [Self-hosting](docs/architecture.md#self-hosting)

## Contributing

[Contributor guide](CONTRIBUTING.md) · [Security reports](SECURITY.md)

## License

Spaces source code is available under the [ISC license](LICENSE). The license grants no rights to use the Spaces name or logo as branding for another service.

<br>

<div align="center">

[How it works](docs/architecture.md) · [Use cases](docs/use-cases.md) · [Connection guide](https://spacesmem.com/docs) · [Privacy](https://spacesmem.com/privacy) · [Terms](https://spacesmem.com/terms)

<sub>Made with ✨ by Stardust Builders</sub>

</div>
