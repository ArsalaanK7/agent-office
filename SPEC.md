# Agent Office: the spec

One local Mac app that is the central place to see and manage every AI agent on this Mac, whoever makes the model and whatever program runs it. Agents are pixel-art workers. Used mostly for software development, on two Macs: home (Claude Code, more later) and work (Claude Code plus GitHub Copilot).

This is the contract between three builders (engine, art, interface). It replaces all earlier versions. Most of it is already built; sections marked **NEW** or **CHANGED** are this round's work. Change the contract only if something is impossible, and say so in your report.

## 1. Rules for everything
- **The app never uses AI for itself. NEW.** Everything it shows or decides (who sits where, names, status, moods, rooms, summaries) is fixed code reading files and events the tools already write. A model runs only when the user starts an agent, sends a message or task, answers a question, asks for a review or a pull request text, or when an agent delegates (section 7). Scheduling an agent is such a start: the user's own click, only later, and the clock that waits for it is fixed code. Nothing polls, warms up, titles or summarises with a model. A test proves it: with stand-in tools that record every call, opening and using every screen makes zero model calls.
- Plain Node 24 (ESM, `node:*` only), and a native Swift window. No dependencies, no framework.
- Smallest code that fully works; delete what this version no longer needs instead of keeping both. Comment only the why. A shortcut with a limit gets `// shortcut: <limit>, <when to upgrade>`.
- On screen: short plain words, second person, sentence case, no jargon, no emoji. Every error says what to do next.
- Accessible: real controls and labels, keyboard, visible focus, 4.5:1 contrast, `prefers-reduced-motion`, status never by colour alone.
- No favourite provider or tool in code; every default is a setting. No path, name or location of this Mac in code. Works on any Apple silicon Mac.

## 2. Safety rules for builders (absolute)
- Work only in `agent-office-next/`. The user is running `agent-office/` with data in `~/.agent-office/` on port 4488: never touch any of them. Test with your own `AGENT_OFFICE_HOME`, HOME-like temp folders and another port.
- Never message, change, delete or resume a chat you did not create in a temp folder. Reading lists and status of existing ones is fine; never copy their content into code, fixtures, logs or reports.
- Never edit the real settings of any tool. Never install or download anything. Never handle keys or passwords. Never start an agent with all permissions skipped.
- Tests with a real model: only where a stand-in cannot prove it, tiny, in a temp folder, cleaned up, and always on the cheapest model set explicitly (Haiku for Claude, for employees too).
- Run independent checks at the same time; keep any single check under about a minute; never skip one to save time. Stop everything you started.

## 3. Words
- **Provider** = whose model: `anthropic` "Claude", `openai` "OpenAI", `google` "Gemini", `xai` "Grok", `open` "Local and open models", `other` "Other". Decides room, colour and character.
- **Harness** = the program that runs it: `claude`, `codex`, `antigravity`, `grok` (now also Cursor), `opencode`, `copilot`, `other`. Shown as a small badge and "via ...".
- **Account** = the login inside a harness that can hold several. **Route** = harness + account + model for a provider.
- **Manager** = a chat. **Employee** = its subagent.

## 4. Who sits where (fixed rules, in this order) **CHANGED**
1. **Meeting room**, only while one of these is true; the room does not exist otherwise:
   - a manager has a working employee from a **different provider**: the manager and all its employees sit at one table;
   - two chats **message each other** (Claude's `SendMessage`): both sit at one table for 3 minutes after the last message;
   - a **review** is running (section 9): the developer agent and its reviewer sit at one table.
2. **Break room**: a manager that has slept (`settings.sleepMinutes` after it finished, default 1, 1 to 300; it is greyed out from then on) for at least `settings.breakMinutes` (default 15; 1 to 300), for `settings.restMinutes` after that (default 60; up to 300, and 0 means always). After that it leaves the scene and is found in History. A finished manager the user pinned (to its desk or to the break room) stays there for good instead. A finished manager whose branch has an **open pull request** stays at its desk until that is merged or closed (a user's pin to the break room still wins); when changes are requested on it, its character, its row and its popup say so.
3. **Its provider's room**: everyone else. Finished employees leave after 20 seconds, ones that failed after 3 minutes.
The engine computes this once as `place: "desk"|"break"|"meeting"` plus `table: <id>`, in one pure tested function. The interface only draws it.

## 5. State
```
Agent {
  id            "claude:<session>" ; employees "claude:<session>/<agent>"
  provider, label, harness, account, via
  name          NEW: the user's own name for it, else the chat's title in its tool, else the first words of its task. Never the folder. A name also renames its chat in Claude Code, Codex, opencode and Copilot CLI; Grok Build and Antigravity keep it only in Agent Office. Clearing it restores the chat's own title in Agent Office without changing the tool. It does not rename a Claude Code or Codex chat open in another window.
  named         true when the user named it
  role          "Manager", "Reviewer", or the employee's type
  parentId, folder (null = no folder), project (last part of folder, or "No folder")
  status        working | thinking | question | input | alert | done | idle | error      CHANGED: "needs" is split. question = it asked something with choices; input = it waits for the user to type something; alert = it wants permission
  place, table  section 4
  line          the last thing it said, plain text, up to 1200 characters
  waiting       messages sent to it that it has not read yet, up to 300 characters each
  ask           null | { id, kind: question|permission|input, text, detail, options:[{id,label,description}], allowText }
  can           { steer, queue, send, answer, stop, open, rename, permission } ; why = one plain sentence when limited
  permission    "ask" | "auto" | null (unknown, started elsewhere)            NEW
  owned, cli:{label,command}, model, modelLabel, startedAt, updatedAt
  git           null | { branch, changed, ahead, behind }                      NEW
  review        null or the id of the review it takes part in (section 9)      NEW
}
GET /api/state {
  agents, harnesses:[{ id,label,installed,version,canStart,connected,needsConnect,why, app:{installed,label,why}, auto:{ available, note } }],
  providers:[{ id,label,route,options:[{ harness,account,label,ready,why,models:[{id,label,tier,local}] }] }],
  folders, recentModels, settings }
settings {
  provider, folder ("" last used | "none" | path), theme, world, time, openWith:{<provider>:<harness>}, openIn:{<harness>:cli|app} (CLI by default, for tools with an installed app), terminal:"cli"|"here", setupDone,
  breakMinutes, restMinutes, permission:{<harness>:"ask"|"auto"},                                            NEW
  delegate:{ cheaper:true, local:false, elsewhere:false } }                                                      NEW
```
Gone: `desk`, OpenRouter, everything that let a model run the front desk.

## 6. API (local only, token protected, as built)
```
GET  /api/state | /api/events (server-sent, at most 4 a second)
GET  /api/agents/:id/log?before=<cursor>   { items:[{ id, who: you|agent|tool, text, detail, at }], before }   CHANGED: pages through the whole chat, 50 at a time
POST /api/agents              { provider, task, folder, harness?, account?, model?, name?, permission? } -> { id }
POST /api/agents/:id/message  { text, when: now|done, copy? }      POST .../answer { askId, optionId?, text? }
POST /api/agents/:id/name     { name }        "" goes back to the chat's own title; a name also renames the chat in its tool where supported                       NEW
POST /api/agents/:id/pin     { to }           "desk", "break" or "" (unpin)                             NEW
POST /api/agents/:id/permission { mode }      for a running agent, where the tool allows it              NEW
POST /api/agents/:id/effort { effort }        for an agent started here, while working or resting; never interrupts a turn. Claude applies it at once, other tools from the next turn   NEW
POST /api/agents/:id/open { in? } | /stop | /remove { deleteChat }
GET  /api/history?q=&provider=&folder=&before=   { items:[{ id,provider,label,harness,via,name,folder,project,updatedAt,removed }], before }   NEW, replaces /api/hidden
POST /api/history/:id/activate               puts that chat in the break room, ready for a task          NEW
GET  /api/agents/:id/changes                 { branch, base, files:[{ path, status, added, removed }], diff } read-only git       NEW
POST /api/routes/:provider | /api/settings | /api/connect/:harness | /api/refresh
```
Security stays as built: 127.0.0.1 only, token in a private file and an HttpOnly strict cookie, Host and Origin checks, strict CSP, argument arrays only, existing folders only, agent text rendered as text, Trash rather than erase, never delete a chat that is open or busy elsewhere.

## 7. Starting agents and delegation
**Front desk. CHANGED.** It is not an agent. The whole right panel is the Front desk; its first tab and the New agent button both open the same form.
Form, in this order: name (optional), a large task box (6 lines or more, grows, focused), model picker (search, grouped by provider, recent on top, real names, quiet "via", local models marked "On this Mac"), effort and worktree, folder (No folder, recent, Choose in Finder), when to start (Now, when the picked tool's plan resets, or a time picked with controls, which can repeat; never read out of the text), then a line that opens with permissions (Ask me / Auto) and auto-compact. The cursor starts in the task box. Command+Enter starts or schedules. Command+N opens it from anywhere.

**Local models. NEW.** They come from opencode, which finds a running Ollama by itself, and from LM Studio the same way if opencode lists it. When nothing is found, Settings says in one line how to get it (install Ollama, download a model). `local: true` on a model means it runs on this Mac and costs nothing.

**Auto permissions. NEW.** `auto` uses the tool's own reviewed mode where it has one: Claude `--permission-mode auto`, Codex automatic review with the workspace sandbox, Antigravity its `auto` mode, Copilot its assisted approvals (`allow_all` set to `auto`). For harnesses without one, the app answers by fixed rules: reading, editing inside the agent's own folder and a short list of harmless commands go through, everything else still asks. Never a mode that skips every check. `auto.note` says in one line how it works for that tool, including when the tool's own reviewer uses some of the plan. New agents start in `auto`; the default per tool can be changed in Settings, and is chosen per agent in the form, switched on a running agent in its pop-up and chat.

**Delegation. NEW.** Only for agents started here, and only by adding text and one tool when they start; no extra model calls by the app.
- Three switches in Settings: "Use cheaper helpers" (`cheaper`, on), "Use models on this Mac" (`local`, off until a local model exists; explain what is missing) and "Use my other providers too" (`elsewhere`, off).
- Every agent started here gets one short fixed note (`server/delegation.js`): do the work yourself, and start a helper only when the task really needs one, since each costs extra. The switches only add which helpers there are. Settings shows the exact note.
- **Code stays with the company the user chose, unless they say otherwise.** `cheaper` only means the agent's own provider and its own tool's subagents (a Claude agent uses smaller Claude models). `elsewhere` lets agents also hand work to the models of every other provider that is ready; it starts off. Models marked `local` need only the `local` switch. The engine enforces this on every `delegate` call, whatever the agent asks for. The `delegate` tool is not even added when nothing outside its own tool is allowed.
- The note names only models that are ready now, each with its tier from a fixed table by name (`top`, `middle`, `small`, `local`; unknown = middle). Agents on `small` or `local` models get no list and no `delegate`, and neither do delegated agents, so nothing delegates twice.
- Helpers from the same provider use the tool's own subagents. For any other provider or a local model the agent gets one tool, `delegate { task, model }`, from a tiny MCP server that the engine itself serves at `/mcp`, added for that session only. A tool that takes no MCP server at an address gets the same as a small program (`server/delegate-mcp.js`). The engine starts the helper through its normal route in the same folder, with the parent's permission setting, records it as that agent's employee, and returns its final answer. Asks from the helper show up as usual.

## 8. Screens
**Office. CHANGED: modular boxes, not columns.** One box per provider ("Claude"), inside it a smaller box per folder ("ereader", "SpaceProjector"), inside that the managers with their employees beside or below them. Boxes snap to a common grid in different sizes (wide, square, tall) like tiles that fit together, never a row of tall columns. The desk sign is the **chat's name**; the folder is on its box. Break room signs show the name with the folder under it, grouped by folder. Boxes grow with their crew and shrink again, with little movement. Only providers with agents get a box (one that empties stays as bare floor until the picture is cut anew, so the others do not move); leftover space is shared space that looks meant.
**Too full. CHANGED.** Nobody is ever hidden. When everyone does not fit at the smallest readable size, the wall with windows goes first, then the scene grows and scrolls. **Maximise** still shows one room alone; Escape or the same button goes back.
**Tower.** A manager and its employees are always on one floor (a team wider than the floor stands closer). The same grouping by floor: a provider's floors together, folders side by side on them, manager left and employees in one line to the right, everyone in side profile. The same no-hiding rule applies: the wall with windows goes first, then the scene grows and scrolls. **Maximise** shows one room alone.
**Time of day** follows the clock (dawn, morning, afternoon, dusk, evening, night, late night), or a fixed one.
**Front desk**, the whole panel on the right, has tabs: **New agent** (the form), **Agents** (by provider, then folder; those that need the user on top; search and filters; quick task, rename, remove one or several), **History** (every chat on this Mac from every tool, read from the tools' own files; newest first; search, provider and folder filter; "Bring back" and "Give it a task"; removed ones marked), and **Usage** (section 9). Its accent-colour edge arrow is always visible; click it or press Command+0 to hide or show the panel. It starts hidden next to a chat or the developer room. The top bar has no Hide panel button.
**Pop-up** on a worker: name (click to rename), who and via, folder and branch, status; **Last response** in a bordered box with its label sitting in the border line (a `fieldset` with a `legend`), readable. The rest scrolls while controls stay at the lower edge: the message or task box, then one row with Open chat, Changes, Code review, Stop, and one button to open elsewhere. It says **Open in CLI** or **Open in app**, as set in Settings > Tools > Open chats in, or **Open terminal** when only the folder is known. It waits until an agent started here is done. The message box says Send now / Send when done. A permission request highlights its first answer, as on an alert card. The three-dot menu at the top holds tests, break room and Ask/Auto. Remove is the trash can beside it.
**Chat view. NEW.** A full-size view inside the app for any agent: the whole conversation (you, agent, tools folded to one line that opens), loads older parts on scroll, follows new text unless the user scrolled up, code blocks in a code font, answers and permissions inline, the same message box, Ask/Auto switch, and one button at the top to open elsewhere. It says **Open in CLI** or **Open in app**, or **Open terminal** when only the folder is known. It waits until an agent started here is done. A second tab, **Changes**, shows section 9. If a chat is watch-only, reading still works and one line says why writing does not.
**Settings** (gear, Command+comma), grouped pages down the side: **Agents** (New agents, Helpers, Instructions, Alerts and breaks), **Models and tools** (Providers, Tools, MCP servers, Usage limits), **Appearance** (Look, Developer). What is rarely needed waits behind a line that opens.
**Themes menu**: name and preview only, no descriptions. CHANGED.
**Easy to read and click**: controls at least 36 px high, body text 20 px pixel face or 16 px readable face, long text always in the readable face, --accent marks what to press and the bar for what is picked, one main action per area, few nested borders.

## 9. Code work **NEW**
Everything here is fixed code using `git` and `gh`. Looking is read-only. Anything that changes a repository happens only on the user's click, and shows first exactly what it will do.
**Seeing the work**
- Every agent in a git folder shows its branch and how many files have changed. Agents often work in their own git worktree: group them under the main repository's folder and name, show the worktree's branch, and always read, review and commit in the agent's own worktree. The app does not create worktrees; that is the agents' business. "Use a worktree" on the front desk (`worktree: true` in `POST /api/agents`) only adds a sentence to the task that asks the agent to make one. It lists them, and takes one away on the user's click (section 11, Worktrees).
- **Changes**: file list with added and removed lines, and the diff, split by file, against the last commit including new files. Large or binary files are named, not shown.

**Commit and pull request**, both in the Changes tab
- **Commit**: tick files (all ticked), write a message, Commit. A normal `git commit`, so the user's own signing, identity and hooks apply; a failing hook shows its output and keeps the message. Secrets (`server/secrets.js`) stop a commit before anything is made, and a push before anything is sent: the push reads every commit that `origin` does not have. The answer names file, line and kind, never the secret. There is no way past it in the app; a terminal is. On the repository's default branch, offer a new branch first with a name the user can edit.
- **Create pull request**: base branch, title, description, draft or ready, then one button that pushes the branch and opens the pull request with `gh`. It shows the link afterwards. If a pull request already exists for the branch, show and link that instead. New commits go out with **Push**, which stands apart and needs no pull request.
- **The description is filled in by fixed rules.** Use the repository's own template if there is one, found where GitHub looks: `pull_request_template.md` in the root, `docs/` or `.github/` in any letter case, or one of several in a `PULL_REQUEST_TEMPLATE/` folder, which the user picks from. Without one: a short default with Summary, Changes (the commit titles) and Testing. The title starts as the only commit's title, else the branch name in words. Nothing is ever dropped from a template.
- **Optional: "Ask <agent> to fill this in".** Only on click. Sends the agent one fixed message holding the template and asking for the finished title and description between two fixed marker lines; the app reads what is between them into the form. The user can still edit everything. If the markers are missing, the form stays as it was and says so. Nothing is posted until the user presses Create.
- Missing `gh`, not signed in, no remote, not GitHub, or no rights: one plain line with the fix; Commit still works.

**Reviews**, always started by the user, never by the app or an agent
- **Code review** on an agent, or **Start a review** in the meeting room, which also lets the user choose any two agents working in the same repository, or one agent and a new reviewer.
- Choices: who is reviewed, who reviews (existing agent or a new one with the model picker), **how to review** (the built-in review, or any skill), and **rounds** (1 to 5, starts at 1). A line says what it will cost in turns: "Up to 5 agent turns".
- One round = the reviewer reviews; if it found something and rounds are left, its findings go to the developer to fix; then the next round. With one round nothing is sent on by itself: the review shows as a card with "Send to <name>".
- The loop is a fixed state machine, not a judgement by a model: the review prompt asks the reviewer to end with the line `REVIEW: CLEAN` or `REVIEW: CHANGES`. CLEAN ends the loop. CHANGES goes on. No such line: stop and let the user decide. It also stops at the last round, on Stop, on an error, or when either chat gets a message from the user. A question or permission request pauses it until answered. It survives an app restart as "stopped", never by quietly going on.
- Both sit in the meeting room the whole time, with "Round 2 of 3" on the sign. Clicking the room shows the rounds so far, each review and each fix, and Stop.
- The reviewer changes nothing: a read-only setting where its tool has one, and always in the prompt.

**Skills**
- `GET /api/skills` lists the skills on this Mac from the tools' own folders: the user's, the project's and those inside installed plugins (for example `ponytail:ponytail-review`), with name, description and which harness has them. Reviews list those with "review" in the name first, then the rest by search. The last choice is remembered.
- If the reviewer's own harness has the skill, start it the way that harness does. If it does not, put the skill's own text into the review prompt, and say so in the form.

API: `POST /api/agents/:id/commit { files, message, branch? }`, `GET /api/agents/:id/pr` -> `{ ready, why, base, bases, title, body, templates, existing }`, `POST /api/agents/:id/pr { base, title, body, draft }` -> `{ url }`, `POST /api/agents/:id/pr/fill { template }`, `POST /api/reviews { developerId, reviewerId? | new:{provider,harness,account,model}, skill?, rounds }` -> `{ id }` (replaces `POST /api/agents/:id/review`), `POST /api/reviews/:id/stop`, `GET /api/skills?folder=`.
State: `reviews:[{ id, developerId, reviewerId, skill, rounds, round, status: reviewing|fixing|paused|clean|stopped|finished, why, steps:[{ kind: review|fix, text, at }] }]`; an agent's `review` and `reviewOf` become the id of its review. `table` in section 4 is the review's id.

**Exact shapes for sections 5 to 9** (agreed between interface and engine)
- `state.delegation = { note }`: the exact note, shown in Settings. `settings.restMinutes = 0` means always.
- `GET /api/skills?folder=` -> `{ items:[{ id, name, description, harnesses:[<harness id>] }] }`; `skill` in `POST /api/reviews` is that id, left out = built-in review.
- `GET .../changes` also returns `defaultBranch` (null if unknown) and `newBranch` (suggested name). A file not in `diff` (large, binary) is shown by name only.
- `GET .../pr`: `templates:[{ name, body }]`, bodies filled in as far as fixed rules allow; `existing: null | { number, title, url }`; `fill: null | { status: waiting|done|missing, title, body }`. `POST .../pr/fill` returns at once; the page reads `GET .../pr` again while `waiting`.
- Push new commits to an existing pull request: `POST .../pr { pushOnly: true }` -> `{ url }`. Any other body without a title is refused, so nothing is ever pushed by an empty request.
- `POST /api/history/:id/activate` also brings back removed chats; `/restore` goes away.
- A review that stops or pauses says why in `why`.
- Read-only reviewing: `agent.can.readOnly` (existing reviewers) and `harnesses[].readOnly` (new ones) say whether the app can make it read-only; `false` means only the prompt asks. Each review has `readOnly`. An existing reviewer must be idle.

**Usage.** A fourth side panel tab, **Usage**: each plan's limits as a meter with percent used and when it resets, then the chats in the office by tokens used. The pop-up and chat head show the same line per chat. All of it is what the tools themselves report, never a model call: plan limits from Claude Code (`get_usage`, the data behind `/usage`) and Codex (`account/rateLimits/read`), asked at most every 5 minutes and on refresh; per chat from Claude transcripts, Codex rollouts, Copilot event files and opencode's session list. Nothing is shown where a tool says nothing.

**Usage warnings and stops.** `settings.usage: { <plan id>: { day, dayStop, cycle, cycleStop } }`, percent of the plan (tokens a day for a plan without limits), 0 is off. `cycle` holds for every limit of a plan until it resets; `day` is what was added since midnight to its longer limits, summed between readings in `usage.json` (`server/budget.js`). Each plan in the state has `today` and `warnings: [{ id, level: warn|stop, text }]`. At a stop, starting and messaging on that tool are refused, except with a model on this Mac. Set under a ring in the top bar or in Settings > Usage.
State: `plans:[{ id:<harness>, label, plan, at, limits:[{ label, used, resets }] }]`; an agent's `used: null | { tokens, context?, window?, requests?, cost? }`, where `tokens` counts everything read and written, cached included.

## 10. Themes (art contract)
`web/themes/index.json` = `[{ id, name }]` in order: `original` Original (default), `retro` 8-Bit, `handheld` Handheld, `space` Space Station, `library` The Library (NEW, replaces `guild`), `neon` Night Arcade.
```
theme.json { id, name, scale, css:{ --bg --panel --panel2 --ink --muted --line --accent --accentInk --alert --alertInk --good --bad }, fonts:{ head, body, bodySize },
  provider:{ anthropic:{main,dark}, openai, google, xai, open, other, desk },
  workers:{ cell:[w,h], frames, fps, officeImage, towerImage, looks,
            rows:["<provider>.<boss|helper|rest|meet>.<look>"..., "desk.boss"], officeRows:[the boss and helper rows and "desk.boss"], states:["working","thinking","question","input","alert","done","idle","error"],
            boss:{x,y,w,h}, helper, rest, meet:{x,y,w,h, say:{x,y,w,h}} },
  meeting:{ seats:[[x, facesLeft], six of them] },
  props:{ <name>:[x,y,w,h] }, phases:{ <phase>:{ light:[r,g,b,a] } },
  office:{ wall, wallProps, breakProps }, tower:{ floor, lift, breakProps } }
```
`officeImage` and `towerImage` are file patterns: `*` is a provider (or `desk`), and each such sheet holds only that provider's rows, in list order, so only the characters on screen are decoded. Column = state index * frames + frame; frame 0 already shows the symbol. `rows` lists the tower sheet, `officeRows` the office sheet: in the Office `boss` and `helper` face us and come from `officeImage`; `rest` and `meet` look the same in both worlds, exist only in `towerImage` and are always drawn from it, with their row number in `rows`. `meet` = seated without a desk, facing right (the page mirrors it) NEW. Props as built (wallTile, floorTile, room.*, level.*, skyTile.<phase>, window.<phase>, ground, lift, roof, door, clock, board, shelf, plant, coffee, game, front, art, table, badge.<harness>) plus `room.meeting` and `level.meeting` NEW; `table` must seat two to six.
Seats: `x` runs from the table's left edge to the visible `meet` box; the first n are used, more than six people get another table, and the table is drawn in front of them. Left-facing seats are mirrored, so their bubble is covered with the prop `say.question`, `say.input`, `say.done` or `say.idle`, at x = meet.w - say.x - say.w from the visible box and y = say.y in the cell. Each theme has `--alert` and `--alertInk` for the needs-you bubble, and `--alert` is used nowhere else; no decoration colour may come closer than 25 CIE76 to it, which `art/build.py` checks except for Handheld, which has four shades.
- **The Library. NEW.** Books and quills: writing desks with open books, quills and inkwells, tall shelves, a rolling ladder, card drawers, reading lamps; the tower is a tall old library. It replaces the fantasy guild, which looked like AI art. Restraint is the point: one small shared palette (24 colours at most), one light direction, one pixel density, clean readable shapes, nothing ornamental without a use, no crystal balls, shields, stained glass, glow or noisy textures.
- **`open` characters** wear a dark blue-grey hoodie (about #4a5a70), not pink. Rooms to match. CHANGED.
- **Everyone different**: at least 8 looks per provider and role, no twins, same clear provider sign on all.


## 11. Changes since (these win over the sections above)
- **Looking at another agent.** Every agent started here, except helpers and reviewers, has the tool `agents { agent?, before? }` from `server/delegate-mcp.js`: without `agent` it lists the managers in the office (name, id, tool, status, folder, branch), with a name or id it gives that chat, a page at a time and at most about 24,000 characters. It only reads. The note never mentions it, and the tool's own text says to use it only when the user asks. It works across providers, whatever the `delegate` switches: the reader's provider then sees that chat.
- **Delegation.** `delegate.elsewhere` replaces `others`: off, nothing leaves the agent's own company; on, the agent is told every ready model of the other providers that is not in `modelsOff` and chooses by itself. The engine still checks each `delegate` call against that list.
- **What agents are told.** `settings.told` (how to answer, for every agent the user talks to) and `settings.handoff` (how to hand on work). `null` means the text in `server/delegation.js`. `state.delegation = { told, handoff, note, offer:[{ id, label, models }] }`. Both are about keeping costs down and nothing else. Reviewers and helpers get only `handoff`, which is said to every agent, whatever the switches. `settings.reviewer`: the built-in review's text, `null` for `BUILT_IN` in `server/review.js` (also `state.delegation.reviewer`), never blank. `settings.reviewAgain`: the same for later rounds, `AGAIN`, with or without a skill. The changes, "Change nothing" and the last line the loop reads are always added after them.
- **Agent.** `said`: the last whole reply with its Markdown, at most 10,000 characters. While it works that is the reply of the turn before (`server/replies.js`), never what it says on the way. `from`: whose model, for "from X via Y". `used.compact`: the tokens at which the tool sums the chat up.
- **Settings.** `groupBy: provider|folder`, `compactWindow` (0: the tool decides), `terminal: cli|here`.
- **Rooms.** `groupBy: folder` gives one room per project with a box per provider in it. The front desk, break room, meeting room and developer room always hold at least a plant; the break room always has its snack bar.
- **Steady rooms.** A meeting lasts 20 seconds (`GONE`) longer than its employees' work, and 3 minutes (`LEAVE`) longer than the last step of its review, unless the user sends the manager away. A new room takes the place of an emptied one, else a part of the room where that costs least; one that has outgrown its place moves alone. The picture is cut anew only when none of that fits (`follow` in `Layout.swift`).
- **Basement.** In the tower the developer room is the basement: a floor of its own under the street, lower than the others, in the brick of `level.dev` with the tile `earth` around it. `ground` in the layout's answer is where the street lies. A maximised room has none.
- **Pop-up.** A click anywhere else in the window closes it, after that click did what it does (`ClickAway` in `RootView.swift`). Not the click that only wakes the window or closes a list.
- **Furniture and signs.** Rooms get another line of furniture wherever one fits in height (`lineUp`), the front desk's room also a column beside the desk. In the tower a room's sign is a solid bar in its full colour. Who sleeps outside the break room is drawn duller.
- **Break room in the tower.** The front desk and the break room each have a full floor. The break room stays on one: the tower takes its full width, then a smaller scale, before sofas go on upstairs.
- **Scrolling before shrinking.** The tower stays at three quarters of the theme's usual scale or more (less only in a window too narrow for that) and scrolls, with everybody in it up to three windows high. Where that would leave somebody out, it gets smaller again, down to the smallest readable scale. An office floor at its smallest scale grows to 1.25 or 1.5 windows, wall kept, before applying the rules of "Too full" when rooms would get badly shaped or everyone does not fit. A maximised room is as before (`fit` in `mac/App/Layout.swift`).
- **Developer room.** Git (moved out of the chat view), Terminal, Apps. `GET /api/dev`, `POST /api/dev/open`, `GET /api/terminals`, `GET /api/terminals/events`, `POST /api/terminals`, `/api/terminals/:id/input|size|close`. A shell runs in `mac/pty.c`, which ends with the server. xterm.js in `web/vendor` is the one library in the project; it lives in `web/terminal.html`, the only page the server hands out.
- **MCP servers.** `server/mcp.js`, `POST /api/mcp { add: <json> } | { remove: <name> }`, `state.mcp = [{ name, what }]`. Only names and program or host ever reach the page.
- **Skills.** `/name` at the start of a task or message becomes the tool's own way to start that skill.
- **Waiting agents** always have a message box next to the question. Employees need no reading before they leave, and leave after an error too.
- **Open.** `POST .../open { in: here }` returns `{ terminal: { folder, args, title } }` for the page to open.
- **Opening.** `openWith: { <provider>: <harness>|"" }` says which tool, `openIn: { <harness>: cli|app }` whether in its command line (the default) or its app, and `terminal: cli|here` whether terminals open in the user's terminal app or in Agent Office. The pop-up and the chat have one button for it; where only the folder is known it opens a terminal there. `POST .../open { in: app|cli|shell }`. A tool that is not the chat's own opens a new chat in the folder. `harnesses[].cli` names each command line.
- **Running out.** `agent.limit: usage|context|null`, by fixed words in the tool's own error (`limitOf`). `said` is that error then.
- **MCP outfits.** `agent.mcp`: the MCP server used in the current turn, or "Agent Office" for a helper started through the delegate tool. Drawn with the rows `<provider>.<kind>.mcp`.
- **Auto-compact window.** `compactWindow` (0: the tool decides) replaces `compactAt`; also a field of `POST /api/agents`. `GET /api/windows?harness=&model=` -> `{ items, efforts }`, only sizes the model can hold, and the efforts it takes (none where the tool has no such setting; ACP tools say it as their `thought_level` option; `effort` in `POST /api/agents`).
- **Rooms.** `splitRooms: false` seats a whole project together. `breakMinutes` 1 to 300, `restMinutes` 0 to 300.
- **Own buttons.** `shortcuts:[{ kind: app|command, name, what }]`; `POST /api/dev/open { shortcut }` runs `open -a` with the saved name only.
- **Plans.** Also from Antigravity (`agy usage --json`), Copilot (`account.getQuota` of its headless server) and opencode (`spent`: tokens today, no limits).
- **Art contract.** `fine` (default 1): how many picture pixels make one art unit, 3 in Line Art for its thin lines; draw props with `stamp()`. `#` in a sheet's file pattern: one file per person. Rows `<provider>.<kind>.mcp` hold the MCP outfit, not counted in `looks`. Props `flag.usage` and `flag.context` stand in the name plate and win over the envelope.
- **Who comes in.** A chat started elsewhere is in the office only because of a message the user typed in it (`lastTurn`, `stays` in `server/lib.js`; each adapter says what a row is: `user`, `machine`, `work`, `end`), for as long as the agent is at it and then for the usual time after its last work, not after the file's date. `ctx.kept(id)`: when the user brought it back or wrote to it from here, which counts the same. Of several copies of one Claude chat, which begin with the same row, only the newest shows. Tests that need "another window" set `CLAUDE_CODE_ENTRYPOINT`, and must have the pretend settings.
- **MCP outfits, again.** An agent that uses an MCP server keeps its own clothes. The engine adds an employee `<agent id>/mcp` in the hard hat, named after the server, for as long as the turn lasts (`withHats` in `server/place.js`). It takes no messages; its chat is its manager's.
- **One copy, two agents.** `agent.shares`: ids of the other managers at work in the same copy of a repository (`sharing`). The pop-up names them. A new agent gets `SHARED` when somebody is there already (`server/delegation.js`).
- **Pet cat.** It sits beside the developer in the developer room, from `web/cat.json`. Setting `cat`: `ginger` (the start), `calico` or `grey`. With less motion it sits still.
- **Developer room, more pages.** Five tabs (`DevRoom.groups`): Code, Pull requests, Run, Terminal, More; a tab with more than one page shows them under it. `server/devroom.js` holds them; every call names a place with `agent` or `folder`.
  - `GET /api/dev/ports|files|file|sides|prs|pr|ci|log|tests|cluster|choices|podlog`, `POST /api/dev/stopport|save|review|reply|ask|test|stoptest|fill`.
  - Only `ask` and `fill` start a model, both on the user's click, with an agent of role "Helper" that may only read (`ask` can also go to an agent that is here).
  - `settings.projects: { <folder>: { test, jenkins, cluster } }`, merged per project, an empty value takes it away. `settings.errand`: the model for small jobs, null: `state.cheapest`.
  - A review is one request to GitHub with everything in it. Unsent comments are kept by the window.
  - `save` needs the version that was opened and answers 412 when the file is another one by now.
  - Jenkins is read with `curl --netrc-optional`, so no sign-in passes through this app. An address with a name or password in it is refused.
  - `cluster` hands on names, states and images, never the settings of a container, which can hold secrets.
- **Alerts.** `settings.alerts: all|asks|off`, `settings.macAlerts` (the look of a Mac notification). `isNews` in `mac/App/Logic.swift` says what is worth one, `mac/App/Alerts.swift` shows them: only while the app is not in front, never taking the keyboard, three at most. They use the same calls as the pop-up. A click within 0.6 seconds of a card moving or changing its question is ignored, so that nobody allows what they have not read.
- **Worktrees.** `GET /api/dev/worktrees` -> `{ base, items:[{ path, branch ("" not on one), head, main, locked, lock, gone, changed, ahead, unpushed, at, who:[{ id, name, busy }], why, finished }] }`, the main copy first. `ahead`: commits in neither the local default branch nor origin's. `unpushed`: commits on no remote. `null` where git cannot tell. `why`: why it cannot be taken away.
  - `POST /api/dev/dropworktree { path, sure?, branch?, forget? }` -> `{ ok, note }`. The folder goes to the Trash, then `git worktree remove` of the missing folder clears that one record. Never `git worktree prune`, which would also forget worktrees on a disk that is not plugged in. `forget`: only the record, for a folder that is gone.
  - Everything is looked at again right before. Refused with 409: the main copy, a locked one, one where an agent is at work or waits for an answer, one with another worktree or fetched submodules in it, one git cannot read, and one not on a branch with commits that no branch, tag or remote holds. 412: files changed and `sure` is not true.
  - `branch: true` deletes the branch too, only when all of it is in the default branch and only with `git branch -d`. `note` says when it stayed. On screen it is "not in main", never "not merged": a squashed pull request leaves its commits outside.
- **GitHub summary.** `GET /api/dev/summary?days=today|yesterday|week` -> `{ login, host, text, notes }` (`server/summary.js`), about the user and no folder. Fixed rules, no model, read-only `gh api`, and only when the user presses Make summary.
  - Pull requests and reviews come from GitHub's search and count by their own times. Pushes come from the user's events, which name no commits any more, so those are looked up by comparing before and after (at most 60 look-ups). Each commit counts once. `notes` says what GitHub or a limit left out.
  - "Send to an agent" opens the usual sheet with the text in it. A model gets it only when the user presses Send there.
- **Your developer.** `settings.developer: { who, skin, hair:{kind,color}, beard, glasses:{kind,color}, top:{kind,color,second}, bottom:{kind,color,second}, shoes }`, sent whole in the state; a POST may hold any part of it. `web/developer.json` (made by `art/developer.py`) holds three sets of parts, `line` for Line Art (SVG with the letters of colour roles in braces), `crew` for the themes of `crew.py` and `pocket` for the small people of 8-Bit and Handheld (rows of letters, drawn by hand in the agents' own pixels), and for each theme its set, `fine` (how many of its pixels make one art unit), `shift` (how far down the upper body is in each frame), its outline colour, where it has few colours its palette, and in `gear` the colours of what it adds to him (parts `gear` and `boots`, named after the theme). `mac/App/Person.swift` and `web/person.js` colour and draw them by the same rules, so it is the same person in every theme. `who` is `person` (the start), `duck` or `robot`; the last two are the parts `stand` and `figure` in the two colours of `figures`, and keep the person's clothes for later. For the person `skin` colours the face, neck, hands and bare legs, and eyes and glasses take a tone that stands out from it. The person moves with the theme's `workers.fps` and stands in the developer room as the prop `developer`, 4/5 of `boss.h` tall and 3/5 of it wide.
- **Start later.** `server/later.js`. `POST /api/later` takes the body of `POST /api/agents` plus `at` (ms, at most a year ahead) and `every: ''|day|weekdays|week`; `GET /api/later/:id` gives all of one, `POST /api/later/:id/edit` takes the same body as `POST /api/later` and replaces it, `POST /api/later/:id/remove|now`. `state.later = [{ id, task, name, folder, provider, harness, model, permission, at, every, error, starting }]`, at most 50, in the private file `later.json`.
  - `checked` in `server/office.js` holds everything that stands in the way of a start, for a start and for scheduling. A start runs it again.
  - Written down before it starts: a repeating one gets its next time, every one is marked `starting`. One found with that mark after a restart is not started again but says so in `error`. A single one with an `error` waits for the user.
  - A missed one starts once, as soon as every tool has said whether it is ready. The next time is counted from the first one in calendar days, so it keeps its clock time when the clocks change.
- **Steps and plan.** `server/steps.js`, fixed rules and no model. `agent.step`: what it is at right now, empty unless it thinks or works. `agent.steps`: the turn's latest, at most 8. `agent.plan = [{ text, status: done|now|next }]`, the list the agent itself keeps (`update_plan`, `TodoWrite`, `TaskCreate`, ACP `plan`), empty when its tool has none. The step hangs under a manager's name; a click shows the step in the pop-up, with the plan and the earlier steps behind one line. Only in the Mac app.
- **Model level.** `agent.level` (`levelOf` in `server/providers.js`): a word of at most 8 characters, empty when the model is unknown. It is drawn over the furniture, never into the sheets, with the 3x5 font of `web/plate.json`, in the area `workers.<kind>.plate` (`towerPlate` for the tower's side views), `[x, y, w, h]` from the pose's box; a word that does not fit is squeezed, never cut. `mac/App/Plate.swift` draws it.
- `state.folders` leaves out the Claude app's own folder for each chat without a project (`Claude/scratch-workspaces`).
- **Awake.** Chosen under Settings, Tools, on and off with the cup in the top bar. `server/awake.js`, `settings.awake: off|mac|amphetamine`, `state.awake = { on, by: ''|mac|amphetamine, why, amphetamine: <installed> }`. On until turned off or the engine ends; the screen may turn off unless `settings.awakeScreen`.
  - `mac`: `caffeinate -i -w <engine>` (`-di` with `awakeScreen`), which cannot outlive the engine.
  - `amphetamine`: one fixed script in `server/mac.js`, asked at most once a minute. It starts a session only when none is on. Ours is in the private file `awake.json`, so that one a crash left on is ended at the next start. Sessions have no name there: ours is known by when Amphetamine was opened and by being one without an end whose display choice is the one it was started with; a change of `awakeScreen` ends it and starts another. `caffeinate` runs beside it, and alone while Amphetamine cannot be used, when `why` says so.
- **Search everything.** `GET /api/search?q=` -> `{ items:[{ id, provider, label, harness, via, name, folder, project, updatedAt, removed, who?, text? }], terminals:[{ id, title, folder, text }], byName:[harness], stopped: ''|hits|time, back }` (`server/search.js`), read-only and by fixed rules. `items`: found by name or project first, then by what was said (`who`, `text`: the words around the hit), each newest first and at most 30. `stopped`: `hits`, there may be more; `time`, chats older than `back` were not read within 4 seconds. `byName`: tools whose chats cannot be read. An adapter whose chats are files gives `file` with each row of `history` and `parse(rows)`; only rows whose bytes can hold the words are parsed. The request closing ends the search. Screens, agents and open files are matched in the window (`Search.swift`), screens from the `tabs` of `Panel`, `SettingsSheet` and `DevRoom`, so a new page is found by being in its list.
- **Files and links in texts.** `inline` (`Reading.swift`) gives a `file` part with `path` and `line` for Markdown links to paths and for backticked paths, and `links` / `webLinks` finds web addresses, also `localhost:3000` and `www.` ones, in text shown as it is. Only http and https are ever opened. `GET /api/dev/find` says which file of the place a path means; `POST /api/dev/openfile { agent|folder, path, line }` opens it in `settings.filesIn` ('' = the developer room), always by that editor's bundle id, never with the file's default app. `state.editors`: the ones installed.
- **Images.** `server/pictures.js` finds `![name](path)` in what an agent said: image files on this Mac, never web addresses. Log items carry `pictures:[{ name, path }]`; the window reads the files itself. In the text, also in the agent's panel, each is a link with a camera (`Reading.swift`, `Markdown.swift`) that opens the file in Preview. `SHOW` in `server/delegation.js` tells agents the syntax.

## 12. The native window
The Mac app is Swift (`mac/App/*.swift`, no packages, compiled by `swiftc`), so that no web page has to stay in memory. It talks to the engine over a local API. There is no browser version: `web/` holds only the themes, the art and the page of the terminal.
- `Store` holds the engine's state and what the window adds (who is selected, drafts, unread replies, looks). Views read it and call it. `Prefs` keeps what only this window remembers in `~/.agent-office/window.json`.
- `Theme` reads the same theme folders. Sheets are cut to the frames on screen and let go again; never keep a whole sheet or a view-sized bitmap.
- After a change to `Seats.swift` or `Layout.swift`, run `mac/test/run.sh`. It compares with recorded pictures; `--record` makes new ones when the change was meant.
- Narrow windows: the top bar turns its words into pictures, then shows only the fullest plan. Under 900 points the side panel steps aside while a pop-up, a chat or the developer room is open.
- Escape and Command+W take one step back (sheet, developer room, chat, pop-up). Only with nothing open does Command+W close the window, which quits the app.
- What was picked in the front desk's form stays until an agent has started with it, whatever tab is shown meanwhile.
- The terminal is the one web view, made when a terminal is opened and dropped afterwards.
- `mac/dev.sh <folder>` makes a quick build that can show made-up agents and save a picture of its window (`Dev.swift`).
