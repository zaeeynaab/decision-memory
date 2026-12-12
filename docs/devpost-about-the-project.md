## Inspiration
Every team has a graveyard of decisions: written once in a meeting page, then forgotten. Months later a new ticket proposes the exact option the team rejected. Either the team spends hours re-arguing reasons that were already written down, or the rejected option gets built and the original problem comes back. The knowledge exists. It's just disconnected from the work. Codegeist's theme, using context so teams know "what's already been decided", described the problem exactly.

## What it does
Decision Memory turns the decisions already written in Confluence into a living decision log, and checks new Jira work against it.

- **Automatic capture.** Every few minutes it scans Confluence for decisions: native decision items, "Decision:" lines, and sentences like "we decided to…". Each record keeps what was decided, the reason, who decided, when, the source page, and the options that were ruled out (for example "instead of a document database" or "decided against a third-party feature flag SDK").
- **Conflict warnings in Jira.** When an issue is created or its summary or description changes, Decision Memory checks it. If the issue revives a ruled-out option, it posts one warning comment with the decision, the reason and a link to the source.
- **Issue panel.** Every issue shows the decisions it conflicts with or relates to. One click marks a conflict as an intentional revisit, which stops the warning and records the revisit in the decision's history.
- **Decision Log page.** Search, log, supersede and review decisions; import from Confluence on demand; paste a proposal to see which decisions it touches before writing a ticket.
- **Decision Keeper (Rovo agent).** Ask "did we decide anything about this?" or "why do we use a relational database?", or tell it about a new decision to log.
- **MCP server.** The same tools (find, check conflicts, log, supersede) are exposed through `rovo:mcp`, so AI coding assistants can check a plan against team decisions before writing code.

## How we built it
- **Forge only, Runs on Atlassian eligible.** Modules: `rovo:agent`, `action` (6 actions), `rovo:mcp`, `jira:issuePanel`, `jira:issueContext`, `jira:globalPage`, `trigger` (issue created/updated), `scheduledTrigger` (Confluence scan every 5 minutes, daily personal data report), Forge KVS storage, UI Kit.
- **Decision extractor:** reads Confluence storage format, including native decision-list items, and plain-language decision statements. It splits out the reason ("because…") and the ruled-out options.
- **Matcher:** term weighting over the decision log plus ruled-out option detection. A decision that says "a relational database instead of a document database" stores "document database" as ruled out. An issue that brings it back on the same topic is a *conflict*; one that shares the topic is *related*. It's deterministic: no LLM calls, no LLM cost, the same answer every time, and fast enough to run on every issue event.
- **Rovo does the language work:** answering questions, explaining conflicts, and turning conversations into decision records.
- **Privacy:** data stays in Forge storage on the customer's site, with no external egress. A daily job uses Atlassian's personal data reporting API to remove closed accounts.
- **Tests:** unit tests for the extractor and matcher, plus end-to-end tests that run the real backend against in-memory fakes of Jira, Confluence and storage.

## Challenges we ran into
- **Finding decisions in Confluence.** A keyword search (CQL) missed pages whose decisions use Confluence's native decision element. We switched to scanning recently edited pages and letting the extractor decide, which is simpler and more reliable.
- **Avoiding noise.** A tool that comments on every issue gets muted fast. We separated *conflicts* (comment once per decision) from *related* (panel only), and added "intentional revisit" so people can reopen decisions on purpose without fighting the tool.
- **Duplicates.** The same decision appears in many pages and meetings. The log checks for near-duplicates before saving, and imports are idempotent.

## Accomplishments that we're proud of
- It works on a real site end to end: Confluence pages in, decisions logged with their reasons and ruled-out options, conflicting issues flagged within seconds, and unrelated issues left alone.
- The ruled-out-options idea: storing what a decision rejected, not just what it chose, is what makes conflict detection precise.

## What we learned
Most "AI context" problems are really memory problems. The decision usually exists already; the value is in connecting it to the moment someone is about to contradict it.

## What's next for Decision Memory
- Capture decisions from Jira comments and Bitbucket pull request discussions.
- Teamwork Graph integration, so decisions link to goals, people and projects.
- Decision review reminders ("this decision is a year old; still true?").
- Marketplace listing.
