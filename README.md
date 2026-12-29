# Agent Office

One window for every AI agent on this Mac. Each agent is a worker at a desk; its helpers sit with it. Click one to message it, answer it or open its chat. Start new ones from the Front Desk or the New agent button, which open the same form.

It runs only on your computer. It needs Node 24 and nothing else. The app itself never asks a model anything: a model runs only when you start an agent, send it something, answer it, ask for a review or a pull request text, or when an agent hands work to a helper.

## Start it

Build the Mac app with `mac/build.sh` (Apple's command line tools and Node 24) and open `dist/Agent Office.app`. It needs macOS 14 or later. The window is native Swift (`mac/App`); the engine (`server`) runs inside it.

Without the app, run `node server/index.js`: the same office opens in your browser. Close the terminal window to stop it. Agents you started here stop with it, and a message brings them back.

To use it on another Mac, copy this folder there. Your settings stay on each Mac, in `~/.agent-office`.

## What works

"Real" means tested with the real program. "Pretend" means tested only with a stand-in we wrote.

| Tool | See agents | Start and control agents here | Control chats started elsewhere |
|---|---|---|---|
| Claude Code | Real | Real program, pretend model | Real program, pretend model, after Connect |
| Codex | Real | Real | No. Open the chat |
| opencode | Real | Real | No. Open the chat |
| Copilot CLI | Untested | Sign-in check is real, the rest is pretend | No. Open the chat |
| Grok Build | Untested | Pretend | No. Open the chat |
| Antigravity | Untested | Sign-in and model list are real, the rest is pretend | No. Open the chat |
| Aider, Goose, Amp and others | Untested | No | No |

"Open in" on an agent offers its tool's app, its tool's command line, and a plain terminal in its folder. Settings > Tools says whether terminals open in your terminal app (iTerm, or Terminal if you do not have it) or inside Agent Office. Settings > Providers can send a provider's agents to another tool, for example Gemini agents to opencode: that tool cannot show the old chat, so it starts a new one in the same folder. macOS asks once if it may control your terminal app. The Claude and ChatGPT apps open the very chat. The opencode and Antigravity apps cannot be told which chat to open, so they open and you pick it from their list.

## Developer room

The room in the office, or **Developer room** at the top:

- **Git**: changes, commit and pull request for the folder, in the copy (worktree) of the agent you pick. In one column or side by side.
- **Files**: a simple editor with a file tree, search, colours and a comparison with the last commit. It never saves over a file that an agent changed in the meantime without asking you.
- **Pull requests**: the open ones on GitHub, those that wait for your review first. Pick lines to comment on them or to ask an agent about them, or ask about the whole pull request; you choose which model answers. Comments stay on this Mac until you press **Send review**.
- **Checks**: the project's test command, and the builds of GitHub Actions and Jenkins for the branch, with the log of a failed one.
- **Terminal**: real shells in tabs. They keep running while the room is closed and end when Agent Office quits. Shift+Escape leaves the terminal with the keyboard. **Send to an agent** hands what you selected, or the last lines, to the agent or model you pick.
- **Servers**: which program listens on which port, whose project it belongs to and where it was started, with a button to stop it.
- **Cluster**: what runs for the project in a Kubernetes namespace (through `kubectl`) or an Azure Container Apps environment (through `az`), with logs. It only looks; nothing here changes a cluster.
- **Tools**: opens the folder in Finder, VS Code, PyCharm or IntelliJ IDEA, and starts Bruno, MongoDB Compass and Docker, whichever are installed. It also shows the folder's Python. **Add a button** makes your own: an app that opens the folder, or a command that runs in the terminal.

All of this is read by fixed rules from git, `gh`, macOS and your own command line tools, and uses no model. A model runs only when you press a button that asks an agent.

The browser version has Git, Terminal and Tools. The other pages are in the Mac app only.

**Your developer.** The person in the room is yours to dress: in the Mac app, **Settings**, **Developer** (top, bottom, hair, facial hair, glasses, skin, shoes, and their colours and patterns). A click on them opens the room.

**Tests.** Agent Office suggests a command from the project's own files (a Makefile, `package.json`, `pyproject.toml` and so on). If it finds none, **Ask an agent to fill it in** has the cheapest small model you have look for it, or another one you pick. The command is saved per project and only ever runs when you press **Run tests**.

**Jenkins.** Paste the address of the job in Checks. A job with branches in it finds the branch by itself. If Jenkins wants a sign-in, put it in the file `.netrc` in your home folder (`machine ci.example.com login NAME password TOKEN`); Agent Office never sees it.

## Two agents in one folder

Two agents that change the same copy of a repository can overwrite each other. Agent Office warns you when that happens, and **Ask it to use its own worktree** on an agent sends it a fixed message about it. New agents started here are told about worktrees from the start.

## Skills and MCP servers

Type `/` in any message or task box and pick a skill. If the agent's tool does not have that skill, its text is sent along instead.

Agents use the MCP servers their own tool already has. Servers added in Settings > Tools go to every agent started here, whichever tool runs it. They are kept in a private file in `~/.agent-office`, and the page only sees their names. While an agent uses an MCP server, a helper in a hard hat sits next to it, named after the server.

## Ask me or Auto

Agents you start here use **Auto**. To have one ask before it changes files or runs commands, choose **Ask me** in the form, in Settings per tool, or on a running agent. In Auto:

- Claude Code uses its own auto mode, which needs a recent model (Haiku 5.5 or later). Its checks use a little of your plan.
- Codex uses its own automatic reviewer inside the folder. That uses a little of your plan too.
- opencode, Copilot, Grok and Antigravity: Agent Office lets reading, editing inside the folder and a few plain commands through (such as `ls` or `git status`). Everything else still asks.

No mode skips every check. In opencode, agents started here use these rules instead of your own.

## Helpers and models on this Mac

Settings > Agents has three switches. **Use cheaper helpers** tells new agents to give small work to cheaper helpers. **Use models on this Mac** adds local ones: install [Ollama](https://ollama.com), download a model, and use opencode, which finds it by itself. **Use my other providers too** tells agents about every other model you have; they decide whether to use one, and whoever they pick sees the task and your code. Untick single models under Settings > Providers. The helper shows as its employee, at most three at once, with the same Ask or Auto, and it hands nothing further on. Small and local models get no helpers.

What agents are told, about answering you briefly and about handing on work, is under Settings > Agents, and you can change both texts.

## Code work

For agents in a git folder: branch and number of changed files, the changes themselves, commit, and a pull request through your own `gh` (run `gh auth login` once). The description comes from the repository's template; "Ask the agent to fill this in" is the only part that uses a model. Looking never runs anything a folder names. Commit and push are ordinary git, so your hooks and signing apply.

**Reviews** are started by you: pick who reviews, how (built in or one of your skills) and 1 to 5 rounds. The loop stops at a clean review, the last round, Stop, an error, or when you send either agent a message.

## Usage

The rings at the top show each plan's fullest limit, in the colour of its agents. An agent's **Context** bar opens to show the tokens in its chat, how many are left, and when the tool auto-compacts it. The auto-compact window can be set for Claude Code and Codex, in Settings > Agents for all new agents or in the form for one.

An agent that has used up its plan, or whose chat is full, says so in its status and its last response.

The **Usage** tab shows how much of each plan is used and when it resets (Claude Code, Codex, Antigravity and Copilot CLI), and the tokens each chat in the office has used (Claude Code, Codex, Copilot CLI and opencode). It is read from the tools themselves and calls no model. opencode reports no limit, so it shows the tokens its free models used today. Grok Build does not say anything.

## History

Every chat from every tool, newest first.

A chat you started in another window comes into the office only after **you typed a message** in it. Opening or resuming one, scripted runs such as `claude -p`, and messages from other agents bring nobody in. Going back in a Claude chat leaves an older copy of it behind; only the newest copy shows.

A chat that finished stays at its desk for 15 minutes, then rests in the break room for an hour (Settings > Agents changes both), then waits in History, where **Bring back** puts it in the office again. Names you give agents are kept by Agent Office.

## Sign in first

Agent Office never sees a password or key. Sign in with each tool's own command, then come back:

- Claude Code: `claude auth login`. The Claude desktop app's sign-in does not count here.
- Codex: `codex login`
- opencode: `opencode auth login`, once per account. For your Claude plan: `opencode auth login claude-agent`
- Copilot CLI: `copilot login`
- Grok Build: `grok login`
- Antigravity: run `agy` once

In Settings, choose what runs each kind of agent, for example Gemini through opencode with your GitHub Copilot account.

## Connect Claude

Claude chats you start in another window are shown, but you can only watch them. **Connect** in Settings lets you message and answer them here too. It adds a few hooks to your Claude settings file and keeps a copy of the old file next to it. While Agent Office is closed the hooks do nothing. Turn Connect off to remove them.

If your company manages Claude Code's hooks, Connect is not available. Everything else works.

## Add a tool

1. Add a file to `server/adapters/`. If the tool speaks the Agent Client Protocol, copy `grok.js`: it only says how to start the tool and where its chats are.
2. Add the file to the list in `server/office.js`, and its name to `server/providers.js`.

Run the tests with `npm test`. They use temp folders and pretend models, so they cost nothing.
