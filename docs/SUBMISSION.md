# Decision Memory: Codegeist 2026 submission kit

Deadline: **22 December 2026, 12:00 PST.** Convert to your local time. Save a Devpost draft early.

---

## Part 1: Demo video script (target 3:45, hard limit under 5:00)

**Before recording**
- Use a computer, browser at 1920×1080, zoom 110–125% so text is readable on YouTube.
- Use the **production** version of the app on the demo site, so no "(DEVELOPMENT)" label shows.
- Have these tabs open in order: (1) Confluence "Architecture review - 12 March 2026" page, (2) Jira Decision Memory page (Decision Log), (3) Jira board, (4) Rovo chat.
- Do a dry run. Delete leftover test issues first so the conflict comment is fresh on camera.
- Record with any screen recorder (OBS, Loom, or the Xbox Game Bar on Windows). Speak slowly; it's fine to record each scene separately and join them.

| # | Time | On screen | Voiceover (say this) |
|---|---|---|---|
| 1 | 0:00–0:20 | Title card: **Decision Memory**. Under it: *"Your team already decided this. Decision Memory remembers."* | "Every team has had this meeting: arguing about a decision you already made months ago, because nobody remembers why. Decision Memory fixes that, inside Jira and Confluence." |
| 2 | 0:20–0:45 | Confluence architecture page. Point at the two decisions with the cursor. | "Here's a normal architecture review page. The team decided to use a relational database instead of a document database, because billing needs transactions. Six months from now, nobody will remember this page exists." |
| 3 | 0:45–1:15 | Jira → Apps → **Decision Memory**. Show the Decision Log table, then open the **"Use a relational database for the user service"** decision to show the reason, the ruled-out option "document database", the source link and the history. | "Decision Memory scans Confluence every few minutes and builds a decision log automatically: what was decided, why, who decided, when, the source page, and, most importantly, which options were ruled out. Here, MongoDB." |
| 4 | 1:15–1:30 | **Import from Confluence** tab → click Import → result message. | "You can also run an import on demand, for one space or all of them. Running it twice never creates duplicates." |
| 5 | 1:30–2:15 | Create a Jira issue live: **"Migrate user service storage to a document database"**. Wait about 20 seconds and refresh. Show the **warning comment**, then the **Decision Memory panel** with the red "Conflicts" card. | "Now a developer, maybe someone new, creates a ticket to move the user service to a document database. Within seconds Decision Memory comments: this reopens a past decision, here's what was decided, why, and a link to the original page. The panel shows the same thing on every issue." |
| 6 | 2:15–2:35 | Click **This is an intentional revisit**. Show the success message, then reopen that decision's history showing "revisit-acknowledged: MOBL-xx". | "Sometimes reopening a decision is the right call. One click marks it as intentional: the warning stops, and the decision's history records that this issue revisited it. Nothing is lost." |
| 7 | 2:35–2:50 | Open an issue like "Fix typo in pricing page footer": no comment, empty panel. Then the "read replica" issue: a grey "Related" card. | "It only speaks up when it matters. Unrelated work gets nothing. Related work shows the context quietly, without comment noise." |
| 8 | 2:50–3:20 | Rovo chat → **Decision Keeper**. Ask: *"What have we decided about databases?"* Then: *"Log a decision: we will version public APIs in the URL path instead of headers, because it's easier to cache."* | "Decision Keeper is a Rovo agent. Ask it what the team decided and it answers from the log, with IDs, dates and sources. Tell it about a new decision and it records it, including what was ruled out." |
| 9 | 3:20–3:35 | Decision Log → **Check a proposal** tab. Paste: *"Let's add a third-party feature flag SDK to the mobile app"* → Check → conflict shown. | "And before anyone writes a ticket, paste a proposal here to see which decisions it touches." |
| 10 | 3:35–3:50 | Simple slide: "Forge: rovo:agent · rovo:mcp · Jira panel & page · triggers · KVS. Runs on Atlassian. No external calls." | "It's built entirely on Forge and Runs on Atlassian: a Rovo agent, an MCP server exposing the same tools to any AI assistant, Jira triggers, and Forge storage. No data leaves your site. Decision Memory: stop re-arguing, start shipping." |

**Optional MCP scene (only if it works for you in a dry run):** after scene 8, connect an MCP-capable assistant to the Atlassian Rovo MCP server. Show it calling *Decision Memory → check-decision-conflicts* on a plan. If you can't get this working quickly, skip it and describe the MCP server in words, as in scene 10.

**Upload:** YouTube → Create → Upload video → Title *"Decision Memory: Codegeist 2026"* → Visibility **Public** → copy the link.

---

## Part 2: Devpost text (paste into each field)

### Project name
Decision Memory

### Tagline / elevator pitch
Your team already decided this. Decision Memory remembers, so nobody re-argues it or quietly undoes it.

### Inspiration
Every team has a graveyard of decisions: written once in a meeting page, then forgotten. Months later a new ticket proposes the exact option the team rejected. Either the team spends hours re-arguing reasons that were already written down, or the rejected option gets built and the original problem comes back. The knowledge exists. It's just disconnected from the work. Codegeist's theme, using context so teams know "what's already been decided", described the problem exactly.

### What it does
Decision Memory turns the decisions already written in Confluence into a living decision log, and checks new Jira work against it.

- **Automatic capture.** Every few minutes it scans Confluence for decisions: native decision items, "Decision:" lines, and sentences like "we decided to…". Each record keeps what was decided, the reason, who decided, when, the source page, and the options that were ruled out (for example "instead of a document database" or "decided against a third-party feature flag SDK").
- **Conflict warnings in Jira.** When an issue is created or its summary or description changes, Decision Memory checks it. If the issue revives a ruled-out option, it posts one warning comment with the decision, the reason and a link to the source.
- **Issue panel.** Every issue shows the decisions it conflicts with or relates to. One click marks a conflict as an intentional revisit, which stops the warning and records the revisit in the decision's history.
- **Decision Log page.** Search, log, supersede and review decisions; import from Confluence on demand; paste a proposal to see which decisions it touches before writing a ticket.
- **Decision Keeper (Rovo agent).** Ask "did we decide anything about this?" or "why do we use a relational database?", or tell it about a new decision to log.
- **MCP server.** The same tools (find, check conflicts, log, supersede) are exposed through `rovo:mcp`, so AI coding assistants can check a plan against team decisions before writing code.

### How we built it
- **Forge only, Runs on Atlassian eligible.** Modules: `rovo:agent`, `action` (6 actions), `rovo:mcp`, `jira:issuePanel`, `jira:issueContext`, `jira:globalPage`, `trigger` (issue created/updated), `scheduledTrigger` (Confluence scan every 5 minutes, daily personal data report), Forge KVS storage, UI Kit.
- **Decision extractor:** reads Confluence storage format, including native decision-list items, and plain-language decision statements. It splits out the reason ("because…") and the ruled-out options.
- **Matcher:** term weighting over the decision log plus ruled-out option detection. A decision that says "a relational database instead of a document database" stores "document database" as ruled out. An issue that brings it back on the same topic is a *conflict*; one that shares the topic is *related*. It's deterministic: no LLM calls, no LLM cost, the same answer every time, and fast enough to run on every issue event.
- **Rovo does the language work:** answering questions, explaining conflicts, and turning conversations into decision records.
- **Privacy:** data stays in Forge storage on the customer's site, with no external egress. A daily job uses Atlassian's personal data reporting API to remove closed accounts.
- **Tests:** unit tests for the extractor and matcher, plus end-to-end tests that run the real backend against in-memory fakes of Jira, Confluence and storage.

### Challenges we ran into
- **Finding decisions in Confluence.** A keyword search (CQL) missed pages whose decisions use Confluence's native decision element. We switched to scanning recently edited pages and letting the extractor decide, which is simpler and more reliable.
- **Avoiding noise.** A tool that comments on every issue gets muted fast. We separated *conflicts* (comment once per decision) from *related* (panel only), and added "intentional revisit" so people can reopen decisions on purpose without fighting the tool.
- **Duplicates.** The same decision appears in many pages and meetings. The log checks for near-duplicates before saving, and imports are idempotent.

### Accomplishments that we're proud of
- It works on a real site end to end: Confluence pages in, decisions logged with their reasons and ruled-out options, conflicting issues flagged within seconds, and unrelated issues left alone.
- The ruled-out-options idea: storing what a decision rejected, not just what it chose, is what makes conflict detection precise.

### What we learned
Most "AI context" problems are really memory problems. The decision usually exists already; the value is in connecting it to the moment someone is about to contradict it.

### What's next for Decision Memory
- Capture decisions from Jira comments and Bitbucket pull request discussions.
- Teamwork Graph integration, so decisions link to goals, people and projects.
- Decision review reminders ("this decision is a year old; still true?").
- Marketplace listing.

### Built with
Atlassian Forge, Rovo agents, Rovo MCP, Jira, Confluence, Forge KVS, UI Kit, JavaScript, Node.js

---

## Part 3: Submission form fields

**Category:** Apps for Software Teams

**Bonus prize(s):** Best Agents (Rovo/Assignable agents). Also eligible for Best app with Atlassian MCP. A project can win one main prize plus one bonus.

**How the project meets the technology requirement (paste):**
> Decision Memory is a Forge app (Runs on Atlassian eligible) that integrates with Jira, Confluence and Rovo. It uses `rovo:agent` (Decision Keeper) with six Forge `action` modules, and exposes four of those actions as tools through a `rovo:mcp` server. In Jira it adds a `jira:issuePanel`, a `jira:globalPage` and a `trigger` on issue created/updated events, which posts conflict comments through the Jira REST API. In Confluence it reads pages through the Confluence REST API on a `scheduledTrigger`. Data is stored in Forge KVS. There is no external egress.

**Installation link:** *(paste the link from the developer console, with Jira and Confluence ticked)*

**Testing instructions for judges (paste):**
> 1. Open the installation link and install on your test site. Choose **both Jira and Confluence** on the same site.
> 2. In Confluence, create a page in any space with a decision. Type `/decision` and write: *"Use a relational database for the user service instead of a document database, because billing needs transactions."* Publish it.
> 3. In Jira, open **Apps → Decision Memory**, go to **Import from Confluence**, and click **Import decisions from Confluence**. The decision appears in the Decision log. (It is also imported automatically within about 5 minutes.)
> 4. In any Jira project, create an issue: *"Migrate user service storage to a document database"*. Within about a minute, the issue gets a Decision Memory warning comment, and the **Decision Memory** panel on the issue shows a "Conflicts" card.
> 5. In the panel, click **This is an intentional revisit**. The warning clears, and the decision's history (Decision Log → click the decision) records the revisit.
> 6. Create an unrelated issue, such as *"Fix typo in footer"*: no comment, empty panel.
> 7. Open **Rovo chat**, choose the **Decision Keeper** agent, and ask *"What have we decided about databases?"* or *"Log a decision: we will version public APIs in the URL path instead of headers."*
> 8. **Check a proposal** tab on the Decision Memory page: paste any plan to see which decisions it touches.
>
> No configuration, API keys or external services are needed.

**Video:** *(your public YouTube link)*

**Privacy policy:** https://zaeeynaab.github.io/decision-memory/privacy.html (after GitHub Pages is on)

**Source code:** https://github.com/zaeeynaab/decision-memory
