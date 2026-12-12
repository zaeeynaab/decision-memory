# Devpost "Additional info" page: what to put in each box

**Submitter Type:** Individual

**Submitter Country of Residence:** Nigeria

**If you or any team members reside in Canada, please indicate the province:**
N/A

**Organization Name:**
N/A

**What date did you start this project?**
12/10/2026  (10 December 2026, written month/day/year)

**Is your project new, or did it exist before October 27, 2026?** New

**If it existed before, explain…:** leave empty

**Installation link:** paste the link from the Atlassian developer console
(Distribution page, with Jira and Confluence ticked)

**Testing instructions:** copy this:

1. Open the installation link and install on your test site. Choose both Jira and Confluence on the same site.
2. In Confluence, create a page in any space with a decision. Type /decision and write: "Use a relational database for the user service instead of a document database, because billing needs transactions." Publish it.
3. In Jira, open Apps → Decision Memory, go to Import from Confluence, and click Import decisions from Confluence. The decision appears in the Decision log. (It is also imported automatically within about 5 minutes.)
4. In any Jira project, create an issue: "Migrate user service storage to a document database". Within about a minute, the issue gets a Decision Memory warning comment, and the Decision Memory panel on the issue (in the Details area on the right, or via the Apps button under the title) shows a "Conflicts" card.
5. In the panel, click "This is an intentional revisit". The warning clears, and the decision's history records the revisit.
6. Create an unrelated issue, such as "Fix typo in footer": no comment, empty panel.
7. Open Rovo chat, click "Rovo ▾" at the top and choose the Decision Keeper agent. Ask "What have we decided about databases?" or "Log a decision: we will version public APIs in the URL path instead of headers."
8. On the Decision Memory page, open the "Check a proposal" tab and paste any plan to see which decisions it touches.

No configuration, API keys or external services are needed.

**App ID located in the Developer Console:**
222cc667-1017-41c4-979a-514351c39fba

**Explain how your project meets the main technology requirement:** copy this:

Decision Memory is built entirely on Atlassian Forge (Runs on Atlassian eligible, no external egress) and integrates with Jira, Confluence and Rovo.
- Rovo: a rovo:agent ("Decision Keeper") with six Forge action modules (find decisions, check conflicts, log, supersede, import from Confluence, read a page), plus a rovo:mcp server that exposes four of those actions as MCP tools.
- Jira: a trigger on issue created/updated events checks each issue against the decision log and posts one warning comment per conflicting decision through the Jira REST API; a jira:issuePanel and jira:issueContext show conflicts and related decisions on every issue; a jira:globalPage is the Decision Log (search, log, supersede, import, check a proposal).
- Confluence: a scheduledTrigger scans recently edited pages every 5 minutes through the Confluence REST API, extracts native decision items and decision sentences, and keeps the log in sync when a page is edited.
- Storage and privacy: Forge KVS; a daily scheduled job uses the personal data reporting API.

**Which Category are you submitting your project into?** Apps for Software Teams

**Please explain why you chose the above track:** copy this:

Software teams make architecture and process decisions constantly (which database, which libraries, how APIs are versioned) and record them in Confluence, but the decisions are forgotten by the time new Jira work is planned. Teams then re-argue settled questions or build the option they already rejected. Decision Memory sits directly in the software team's Jira and Confluence workflow: it warns on the ticket the moment work reopens a past decision, and lets developers and AI coding assistants (through Rovo and MCP) check plans against team decisions before writing code.

**Which Bonus Prize are you submitting your project into?**
Pick the Rovo agents one (for example "Best Agents" / "Best Rovo app"). If the list has an MCP one instead, the Rovo agent one is still the better pick.

**Best Marketplace published app URL:** leave empty

**Please tell us about your experience building with Forge…:** copy this:

What worked well: Forge let me ship a Jira + Confluence + Rovo app with no servers to run. Triggers, scheduled triggers, KVS storage and UI Kit covered everything, and one manifest declares the Rovo agent, its actions and an MCP server. forge deploy and forge logs made the deploy-and-check loop fast, and the Runs on Atlassian eligibility came for free.
What I struggled with: each product installation has its own KVS storage, so the Jira and Confluence installs initially both imported decisions and I had to make only the Jira install own the log. A keyword CQL search missed Confluence's native decision items, so I switched to scanning recently edited pages. Adding the issue panel from the issue view once failed with a generic error, so I also added a jira:issueContext module.
What I would improve: clearer documentation on per-product storage for multi-product apps, a local emulator for triggers and Rovo actions, and more specific error messages when an issue panel fails to open.

**Which AI tools have you leveraged while working on this project?** copy this:

Claude Code (Anthropic) helped me plan, write, test, deploy and document the app. Rovo is part of the product itself (the Decision Keeper agent and MCP server).

**How much did this hackathon help you develop new skills or knowledge?** pick what is true for you (for example "A lot")

**How likely are you to use Forge and/or Atlassian products again?** pick what is true for you

**The three checkboxes:** tick them only if they are true for you:
- you are at least 18 (the age of majority where you live)
- you live in an eligible country (Nigeria is eligible; the excluded list is Brazil, Quebec, Russia, Belarus, Crimea, Cuba, Iran, North Korea, Syria, Sudan, Myanmar and other US-sanctioned places)
- you don't work for Atlassian or Devpost

Then click **Save & continue**.
