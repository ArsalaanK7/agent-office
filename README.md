# Agent Office

One window for every AI agent on this Mac. Each agent is a worker at a desk; its helpers sit with it. Click one to message it, answer it or open its chat. A small sign on the desk, sofa or table says which model it runs on: Opus, Sonnet, Sol, Luna and so on, or the family of an open model.

The whole panel on the right is the **Front desk**, with **New agent**, **Agents**, **History** and **Usage** tabs. Its accent-colour edge arrow or **Command+0** hides or shows it. In **New agent**, you start with optional **Name**, then the task (the cursor starts there), model, effort and worktree, folder, start, and a line that opens with permissions and auto-compact. You can also change effort while an agent works, in its chat or the pop-up's three-dot menu, without interrupting a turn; Claude applies it at once, and the others next turn.

**Speak it.** Click **Speak** under the task box, or press **Control+Option+V** in any app, say the task, and click **Done** or press the keys again: the agent starts. Escape throws away what you said. macOS turns the speech into text, so it works with every tool; your Mac does it alone where it can, and for other languages the sound goes to Apple. **Settings > New agents** changes the keys, turns them off, or leaves your words in the box to read first. macOS asks once for the microphone and speech recognition, and again after an update of the app.

It runs only on your computer. It needs Node 24 and nothing else. The app itself never asks a model anything: a model runs only when you start or schedule an agent, send it something, answer it, ask for a review or a pull request text, or when an agent hands work to a helper.

## Install

You need a Mac with Apple silicon (M1 or newer) and macOS 14 or later.

1. Install **Node 24**: open [this page](https://nodejs.org/dist/latest-v24.x/) and get the file ending in `.pkg`. Other versions, and the one from Homebrew, do not work for this.
2. Install Apple's command line tools. If you already have them, this says so:

   ```bash
   xcode-select --install
   ```

3. Download and build the app:

   ```bash
   git clone https://github.com/ArsalaanK7/agent-office.git
   cd agent-office
   mac/build.sh
   open dist
   ```

4. Drag **Agent Office** into your Applications folder and open it.
5. Sign in to the tools you use, for example `claude auth login`. The others are under [Sign in first](#sign-in-first).

**Update:** in the `agent-office` folder run `git pull`, then `mac/build.sh`, quit the app and drag the new one over the old one.

The window is native Swift (`mac/App`); the engine (`server`) runs inside it.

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

Type `/btw your question` to a Claude Code agent to ask it something on the side. A `/btw` helper appears beside it; click the helper to read the answer. It leaves 20 seconds after answering, like any helper. It answers from the chat so far, using no tools; the agent is not interrupted and the chat does not keep it. It uses a little of your plan.

The pop-up and chat have one button to open the chat elsewhere: **Open in CLI** or **Open in app**. **Settings > Tools > Open chats in** picks which for each tool with an installed app; CLI is the default. It waits until an agent started here is done. If only the folder is known, the button is **Open terminal**. Settings > Tools says whether terminals open in your terminal app (iTerm, or Terminal if you do not have it) or inside Agent Office. Settings > Providers can send a provider's agents to another tool, for example Gemini agents to opencode: that tool cannot show the old chat, so it starts a new one in the same folder. macOS asks once if it may control your terminal app. The Claude and ChatGPT apps open the very chat. The opencode and Antigravity apps cannot be told which chat to open, so they open and you pick it from their list.

## Developer room

Panels on the wall of the room show what goes on, and a click opens that tool. **Git** (changed files, commits ahead and behind) and **Checks** are about the folder the room was in last, whose name is on them. **Pull requests** counts what waits for your own review in any repository, without what is asked of your teams. **Servers** counts your programs that listen on a port. They are read again only while you can see the room.

**Open CLI** at the top opens a terminal, and so does the **Terminal** panel. You pick the folder under **Settings**, **Tools**, **Open CLI starts in**. Each terminal is a tab, and its × closes it.

The room in the office (the basement in the tower), or **Developer room** at the top. **Code** holds Git, Files and Worktrees, **Run** holds Checks, Servers and Cluster, and **More** holds GitHub summary and Apps. Git, Files, Worktrees, the list of pull requests and the builds are read again when you come back from another app:

- **Git**: changes, commit, push and pull request for the folder, or for the copy (worktree) of the agent you pick. The next step is shown, the ones after it wait behind one line. In one column or side by side. **Choose a folder** under Folder opens one that no agent has used.
- **Worktrees**: every copy of the repository, its branch, who works there, and what is only there: changed files, commits not in the default branch, commits not pushed. **Remove** moves the folder to the Trash and has git forget it; the branch stays unless you tick it. Agent Office refuses while an agent is at work there, when it is locked, or when commits would be lost, and asks twice when files have changed. **Remove all finished** takes those with nothing left in them. A pull request that was squashed still counts as "not in main".
- **Files**: a simple editor with a file tree, search, colours and a comparison with the last commit. It never saves over a file that an agent changed in the meantime without asking you.
- **Pull requests**: the open ones on GitHub, those that wait for your review first. Pick lines to comment on them or to ask an agent about them, or ask about the whole pull request; you choose which model answers. Comments stay on this Mac until you press **Send review**.
- **Checks**: the project's test command, and the builds of GitHub Actions and Jenkins for the branch, with the log of a failed one.
- **Terminal**: real shells in tabs, started when you press **New terminal**. They keep running while the room is closed and end when Agent Office quits. Shift+Escape leaves the terminal with the keyboard. **Send to an agent** hands what you selected, or the last lines, to the agent or model you pick.
- **Servers**: which program listens on which port, whose project it belongs to and where it was started, with a button to stop it. **Ask** hands one of them, and **Ask an agent** all that are shown, to the agent or model you pick.
- **Cluster**: what runs for the project in a Kubernetes namespace (through `kubectl`) or an Azure Container Apps environment (through `az`), with logs. It only looks; nothing here changes a cluster.
- **GitHub summary**: what you did on GitHub today, yesterday or in the last 7 days, in all your repositories: pull requests opened, merged, closed and reviewed, and pushes with their commits. It is made when you press **Make summary**, through your own `gh`, by fixed rules and without a model. **Copy** it, or press **Send to an agent** and then **Send** to have one do something with it; only that uses a model.
- **Apps**: opens the folder in Finder, VS Code, PyCharm or IntelliJ IDEA, and starts Bruno, MongoDB Compass and Docker, whichever are installed. It also shows the folder's Python. **Add a button** makes your own: an app that opens the folder, or a command that runs in the terminal.

In the tower, an agent's screen shows a paper plane while it opens a pull request, and a smile once the pull request of its branch is merged, until it starts new work or falls asleep. For that, Agent Office asks GitHub through your `gh` every two minutes about each branch an agent is on.

**Text size and chat width.** **Settings**, **Look** (or the **Aa** button at the top of a chat) makes the words larger or smaller, lets a chat use more of the window, and can show tool steps opened. The office drawing and the terminal stay as they are.

A file named in a chat or a response (`src/app.ts:12`) opens in **Files** at that line, or in the editor you pick under **Settings**, **Tools**, **Open files in**. Web addresses can be clicked.

**Images.** Ask an agent to show you something, such as a UI change it proposes, and the image appears in its chat. Where the text names it, in the chat and in the agent's panel, stands a link with a camera. Click the link or the image to open it in Preview. Agents started here are told how: they save an image file and write `![name](/path/to/file.png)`. The chat reads that file each time, so an image that was deleted cannot be shown any more. Images from the web are never loaded, only linked.

All of this is read by fixed rules from git, `gh`, macOS and your own command line tools, and uses no model. A model runs only when you press a button that asks an agent.

**Your developer.** The person in the room is yours to dress: **Settings**, **Developer** (top, bottom, hair, facial hair, glasses, skin, shoes, and their colours). A rubber duck or a robot can stand there instead. A click on them opens the room.

**Tests.** Agent Office suggests a command from the project's own files (a Makefile, `package.json`, `pyproject.toml` and so on). If it finds none, **Ask an agent to fill it in** has the cheapest small model you have look for it, or another one you pick. The command is saved per project and only ever runs when you press **Run tests**.

**Jenkins.** Paste the address of the job in Checks. A job with branches in it finds the branch by itself. If Jenkins wants a sign-in, put it in the file `.netrc` in your home folder (`machine ci.example.com login NAME password TOKEN`); Agent Office never sees it.

## Search

**Command+F**, or the magnifying glass at the top, looks through the app's own screens, the agents in the office, the files and terminals you have open, and what you and the agents said in every chat. Pick a result with the mouse or the arrow keys and Return. A chat that is not in the office is brought back first. In the file editor Command+F finds in that file; **Command+Shift+F** searches everything from there too.

It compares letters and nothing else: no model is asked, and the same words find the same things in the same order. Several words must all be in one message. It shows at most 30 chats found by name and 30 by what was said, newest first, and says when there may be more. Chats of opencode and Grok Build that were not started or continued here since Agent Office opened are found by name only.

## Two agents in one folder

Two agents that change the same copy of a repository can overwrite each other. An agent you start while another one works in the same copy is told to make its own worktree first.

## Skills and MCP servers

Type `/` in any message or task box and pick a skill. If the agent's tool does not have that skill, its text is sent along instead.

Agents use the MCP servers their own tool already has. Servers added in Settings > MCP servers go to every agent started here, whichever tool runs it. They are kept in a private file in `~/.agent-office`, and the window only sees their names. While an agent uses an MCP server, a helper in a hard hat sits next to it, named after the server.

## Ask me or Auto

Agents you start here use **Auto**. To have one ask before it changes files or runs commands, choose **Ask me** in the form, in Settings per tool, or on a running agent. In Auto:

- Claude Code uses its own auto mode, which needs a recent model (Haiku 5.5 or later). Its checks use a little of your plan.
- Codex uses its own automatic reviewer inside the folder. That uses a little of your plan too.
- opencode, Copilot, Grok and Antigravity: Agent Office lets reading, editing inside the folder and a few plain commands through (such as `ls` or `git status`). Everything else still asks.

No mode skips every check. In opencode, agents started here use these rules instead of your own.

## Alerts

While Agent Office is not in front, a small card in the corner of the screen tells you when an agent needs you or is done. Allow or deny, pick an answer or type a reply right there, or click the card to open the agent. A card that needs you stays until you answer or close it; good news leaves by itself after 12 seconds.

Settings > Alerts and breaks says when you want one (needs me or is done, needs me, never) and can make them look like Mac notifications. They are Agent Office's own cards, so Focus and Do Not Disturb do not hold them back. For chats started in another window you only get one when you can answer it here.

## Start later

Under **Start** in the New agent form, pick **At a time**, or **When Claude Code resets** if your plan has run out. That starts one minute after the limit resets. It waits for the short limit (5 hours for Claude Code), or for the weekly or monthly one where a plan has no shorter one, and is offered for every tool that says when. A task with a time can repeat every day, on weekdays or every week. Everything is checked when you schedule it and again when it starts.

Scheduled tasks are listed above the form, with **Start now**, **Edit** and **Remove**. Edit puts the task back in the form, where everything about it can be changed. If this Mac slept or Agent Office was closed at the time, the task starts once, as soon as both are back. One that could not start says why. A single one then waits for you, a repeating one goes on at its next time. Scheduling itself uses no model; the agent you scheduled does.

## Keep this Mac awake

The cup button in the top bar, or Settings > Tools, can keep this Mac from going to sleep by itself, until you turn it off or quit. Its screen may turn off, unless you pick **Keep the screen on too** under Settings, Tools:

- **With macOS** uses the Mac's own `caffeinate`. Closing the lid still puts a MacBook to sleep.
- **With Amphetamine** starts a session in the Amphetamine app (App Store) when none is on, and ends that one only. If you replace it by hand with one just like it, it cannot tell the two apart. macOS asks once if Agent Office may control Amphetamine. Until you allow it, macOS itself keeps the Mac awake. A closed lid is allowed only if you set that up in Amphetamine.

It does not wake a Mac that sleeps, so a task scheduled for the night needs one that is awake.

## Helpers and models on this Mac

Every agent started here is told to work alone and to start a helper only when a task really needs one, because each helper costs extra. Settings > Helpers has three switches for when it does. **Use cheaper helpers** has it pick a cheaper model. **Use models on this Mac** adds local ones: install [Ollama](https://ollama.com), download a model, and use opencode, which finds it by itself. An Ollama model is offered as a helper only if it can use tools and holds at least 16,000 tokens (`num_ctx`). **Use my other providers too** tells agents about every other model you have; they decide whether to use one, and whoever they pick sees the task and your code. Untick single models under Settings > Providers. The helper shows as its employee, at most three at once, with the same Ask or Auto, and it hands nothing further on. Small and local models get no helpers.

Agents started here can also look at each other, whatever folder or provider they are in. Ask for it in the chat: "look at what Bee is doing". The agent finds that one by its name and reads its chat. It is told to do so only when you ask. The provider of the agent that reads sees the other's chat. Chats you started in another window can be read, but have this tool themselves only once they go on here.

What agents are told is about keeping costs down: read little, answer briefly, do the work alone. It is under Settings > Instructions, where you can change the texts.

## Code work

For agents in a git folder: branch and number of changed files, the changes themselves, commit, and a pull request through your own `gh` (run `gh auth login` once). The description comes from the repository's template; "Ask the agent to fill this in" is the only part that uses a model. Looking never runs anything a folder names. Commit and push are ordinary git, so your hooks and signing apply.

**Secrets.** Before a commit or a push from the Git page, Agent Office looks for passwords and keys in it, by fixed rules: files such as `.env`, private keys, and the tokens of AWS, GitHub, GitLab, Google, Slack, Stripe, npm, Azure storage and AI providers. If it finds one, nothing is committed or pushed, and it says in which file and line. A push checks every commit that is not on `origin` yet. A password without such a known form is not recognised, and what an agent or you commit in a terminal is not checked. If the find is wrong, use a terminal.

**Reviews** are started by you: pick who reviews, how (built in or one of your skills) and 1 to 5 rounds. What the reviewer is asked in the first round and in later ones can be changed in Settings > Instructions; a skill such as a code review skill replaces the first text for that review, and the last choice is remembered. The loop stops at a clean review, the last round, Stop, an error, or when you send either agent a message.

## Usage

The rings at the top show each plan's fullest limit, in the colour of its agents. An agent's **Context** line opens to show the tokens in its chat, how many are left, and when the tool auto-compacts it. The auto-compact window can be set for Claude Code and Codex, in Settings > New agents for all new agents or in the form for one.

An agent that has used up its plan, or whose chat is full, says so in its status and its last response.

The **Usage** tab shows how much of each plan is used and when it resets (Claude Code, Codex, Antigravity and Copilot CLI), and the tokens each chat in the office has used (Claude Code, Codex, Copilot CLI and opencode). It is read from the tools themselves and calls no model. opencode reports no limit, so it shows the tokens its free models used today. Grok Build does not say anything.

## History

Every chat from every tool, newest first.

A chat you started in another window comes into the office only after **you typed a message** in it. Opening or resuming one, scripted runs such as `claude -p`, and messages from other agents bring nobody in. Going back in a Claude chat leaves an older copy of it behind; only the newest copy shows.

A chat that finished falls asleep at its desk after a minute, stays there for 15 minutes, then rests in the break room for an hour (Settings > Alerts and breaks changes all three), then waits in History, where **Bring back** puts it in the office again. **Pin to desk** and **Pin to break room**, under the pin at the top of an agent's pop-up, keep it there until you unpin or remove it (while working it is at its desk). When an agent you started here goes to the break room, its program is closed to free memory, and your next message starts it again. A name you give an agent also names its chat in Claude Code, Codex, opencode and Copilot CLI; Grok Build and Antigravity keep it only in Agent Office. Clearing the name restores the chat's own title without changing the tool. A name here does not rename a Claude Code or Codex chat open in another window.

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

Claude chats you start in another window are shown, but you can only watch them. **Connect** in Settings > Tools lets you message and answer them here too. It adds a few hooks to your Claude settings file and keeps a copy of the old file next to it. While Agent Office is closed the hooks do nothing. Turn Connect off to remove them.

Claude treats messages that arrive this way as automatic notes, so "yes, push" sent from here does not count as your approval. Type it in the chat's own window, or use **Send in a copy here** while the chat rests: a copy of it goes on in Agent Office, where your messages are your own. It works in the same folder and starts in Ask me. The first chat stays as it is.

If your company manages Claude Code's hooks, Connect is not available. Everything else works.

## Add a tool

1. Add a file to `server/adapters/`. If the tool speaks the Agent Client Protocol, copy `grok.js`: it only says how to start the tool and where its chats are.
2. Add the file to the list in `server/office.js`, and its name to `server/providers.js`.

Run the tests with `npm test`. They use temp folders and pretend models, so they cost nothing.
