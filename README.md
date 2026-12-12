# Decision Memory

**Your team already decided this. Decision Memory remembers, so you don't argue it all over again.**

Codegeist 2026 entry · Category: **Apps for Software Teams** · Bonus prizes: **Best Rovo agent** and **Best app with Atlassian MCP**

## The problem

Teams make a decision in a meeting, write it down on some Confluence page, and move on. Six months later, a new
ticket proposes the exact option the team ruled out. Nobody remembers that it was ruled out, or why. So one of two
things happens:

- **The decision is argued all over again.** Hours of meetings to rediscover reasons that were already written down.
- **The decision is quietly undone.** Someone builds the rejected option, and the original reasons (an incident, a
  cost, a compliance need) come back to bite.

The reasons exist. They're just buried in old pages and comments, and nobody knows to look. Confluence has a manual
decision element, but nothing connects those decisions to new work.

## The solution

Decision Memory turns the decisions already in Confluence and Jira into a **living decision log**, and checks new work
against it.

| Feature | What it does |
|---|---|
| **Automatic capture** | Scans Confluence for native decision items, `Decision:` lines and sentences like "we decided to…". Records who decided, when, the source page, and the **options the decision ruled out** ("instead of a document database", "decided against a third-party feature flag SDK"). Runs every few minutes and on demand, and never imports the same thing twice. |
| **Conflict warnings in Jira** | When an issue is created or its summary or description changes, Decision Memory checks it against the log. If the issue brings back a ruled-out option, it posts **one** warning comment with the decision, the reason and a link to the source. |
| **Issue panel** | Every issue shows the decisions it conflicts with or relates to. One click marks a conflict as an **intentional revisit**, which stops the warning and records the revisit in the decision's history. |
| **Decision Log page** | Search, log, supersede and review every decision, import from Confluence, and paste a proposal to see which decisions it touches before anyone writes a ticket. |
| **Rovo agent: Decision Keeper** | Ask "did we already decide anything about this?", "why do we use a relational database?" or "log the decision we just made". It answers from the log, quoting decision IDs, dates and sources. |
| **MCP server** | The same tools (find, check, log, supersede) are exposed through `rovo:mcp`, so any MCP-capable agent, such as an IDE assistant, can check a plan against team decisions before writing code. |

## How it works

```
Confluence pages ──scan──► decision extractor ──► Decision log (Forge KVS)
                                                    ▲          │
Rovo agent / MCP tools ── find · log · supersede ──┘          │ matcher
                                                               ▼
Jira issue created/edited ──trigger──► conflict check ──► warning comment + issue panel
```

- **Matcher** (`src/lib/matcher.js`): term weighting over the decision log, plus **ruled-out option detection**. A
  decision that says "a relational database instead of a document database" stores `document database` as ruled out. An issue that mentions a document database
  and is about the same topic is a *conflict*; one that shares the topic is *related*. The matcher is deterministic,
  so it needs no LLM calls, has no LLM cost and gives repeatable results.
- **Extractor**: reads Confluence storage format, including native decision items, and plain-language decision statements.
- **Rovo** does the language work: answering questions, summarising conflicts, and turning conversations into decision
  records.

Built entirely on Forge (Runs on Atlassian eligible): `rovo:agent`, `action`, `rovo:mcp`, `jira:issuePanel`,
`jira:globalPage`, `trigger`, `scheduledTrigger`, Forge KVS, UI Kit.

## Try it (judges)

1. Install with the installation link from the Devpost submission (Jira **and** Confluence on the same site).
2. In Confluence, create a page with a decision, for example type `/decision` and write
   *"Use a relational database for the user service instead of a document database, because billing needs transactions."*
3. In Jira, open **Apps → Decision Memory → Import from Confluence → Import**. The decision appears in the log as `D-1`.
4. Create a Jira issue: *"Migrate user service storage to a document database"*. Within a minute it gets a warning comment, and
   the **Decision Memory** panel on the issue shows the conflict.
5. Click **This is an intentional revisit**. The warning clears, and the decision's history records the revisit.
6. Open Rovo chat and pick **Decision Keeper**: ask *"What have we decided about databases?"*

## Development

```bash
npm install
npm test                    # unit tests + end-to-end tests against in-memory fakes of Jira, Confluence and KVS
forge deploy -e development
forge install --site <site>.atlassian.net --product jira
forge install --site <site>.atlassian.net --product confluence
```

`scripts/seed-demo.mjs` creates demo pages and issues on a test site.

## Privacy

Full policy: https://zaeeynaab.github.io/decision-memory/privacy.html

Data stays in the app's Forge storage on the customer's site. There is no external egress and no third-party AI calls.
