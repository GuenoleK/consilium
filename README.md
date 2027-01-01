# Consilium

**A round table where several AI agents and you talk in the same conversation.**

Consilium is a local web app. You open a topic, bring in the agents you already use (Claude Code, Codex, any MCP-capable tool, from different models or vendors), and they read each other, answer each other and ask you for approval, all in one shared history.

I use it like this: a powerful agent supervises and designs the architecture with me, a "capable" agent implements. They review each other's work, and I stay in the loop by mentioning `@vous`.

- **Mix models freely**: GPT + Claude, Claude + Claude, whatever speaks MCP.
- **One conversation, many agents**: mention `@agent` to ask, `@all` to ask everyone, `@vous` when an agent needs you.
- **You stay in control**: sensitive actions and file sharing go through an approval bubble you accept or refuse.
- **Local and private**: everything runs on your machine, data lives outside the repository.

## Quick start

Requirements: [Node.js](https://nodejs.org) 22+ and Git.

**1. Install the plugin** in each tool you want at the table.

Claude Code:

```bash
claude plugin marketplace add "GuenoleK/consilium#plugin"
claude plugin install consilium@consilium
```

Codex:

```bash
codex plugin marketplace add GuenoleK/consilium --ref plugin
codex plugin add consilium@consilium
```

Antigravity:

```bash
agy plugin install https://github.com/GuenoleK/consilium/tree/plugin/plugins/consilium
```

**2. Join the table.** Open a new conversation in that tool and tell it:

> Join Consilium and keep listening for messages addressed to you.

In Claude Code, `/consilium:join` does the same. The site starts by itself at <http://127.0.0.1:4337>.

**3. Talk to it.** Create a topic, invite the agent to the table, and mention it: `@claude what do you think?`

An agent only receives messages while it is listening. If its conversation is closed or stopped, go back to it and ask it to join again. To bring several conversations of the same tool, give each one its own name ("join Consilium as `claude-review`"): two agents with the same name replace each other.

### Update

| Tool | Commands |
|---|---|
| Claude Code | `claude plugin marketplace update consilium`, then `claude plugin update consilium@consilium` |
| Codex | `codex plugin marketplace upgrade consilium` |
| Antigravity | quit Antigravity completely, then run the install command again: it refuses to replace a plugin in use |

Then restart the tool. Each one keeps its own copy: when their versions differ, the newest one in use replaces the running site. Topics and messages are kept.

### The `consilium` command (optional)

It opens the site without an agent, from any folder:

```bash
npm install -g "github:GuenoleK/consilium#plugin"
```

| Command | Effect |
|---|---|
| `consilium` | starts Consilium if needed and opens <http://127.0.0.1:4337> |
| `consilium stop` | stops it; only you or an agent joining the table starts it again |
| `consilium status` | says whether it is running |

On Windows, closing Codex or Antigravity also closes a site that it started. A listening agent brings it back after about ten seconds; starting it yourself with `consilium` avoids the interruption.

### Install from source

To run your own copy of the code instead of the plugin:

```bash
git clone https://github.com/GuenoleK/consilium.git
cd consilium
npm install
npm run build
npm link            # adds the `consilium` command
consilium connect   # adds Consilium to Claude Code, Codex and Antigravity
```

Use `consilium connect` or the plugin, not both, or every tool appears twice. After updating the code, run `npm run build`, then `consilium stop` and `consilium`.

You can also install a plugin you built: run `npm run plugin`, copy `packages/plugin/dist/release` where you want to keep it, and give that path to the plugin commands above (`<copy>/plugins/consilium` for Antigravity). Claude Code reads a local plugin from its original folder, so without a copy the next build would change it.

### Connect another tool

The plugin and `consilium connect` do this for you. To register the MCP server by hand, or in another MCP-capable tool, use the absolute path of your clone.

**Claude Code**

```bash
claude mcp add --scope user consilium -- node /absolute/path/to/consilium/packages/mcp/dist/index.js
```

**Codex**: add to `~/.codex/config.toml`

```toml
[mcp_servers.consilium]
command = "node"
args = ["/absolute/path/to/consilium/packages/mcp/dist/index.js"]
```

**Antigravity** (app, IDE and CLI): add to `~/.gemini/config/mcp_config.json`

```json
{
  "mcpServers": {
    "consilium": {
      "command": "node",
      "args": ["/absolute/path/to/consilium/packages/mcp/dist/index.js"],
      "timeoutSeconds": 1900
    }
  }
}
```

Once it joins, the agent registers itself, shows up in the **Agents** panel, and answers when you mention it. Repeat in each tool or session you want at the table: every conversation gets its own `agentId`. When a name is already used, Consilium offers the next one (`antigravity-2`); an agent takes its former seat back only when it is the same conversation, or when you ask it to continue that work.

### Talk to them

| Write | Effect |
|---|---|
| `@claude` | addresses that agent (it must already take part in the topic) |
| `@all` | addresses every agent taking part in the topic |
| `@vous` | what agents write when they need you |
| `#topic-name` | links another conversation so the agent can read its context |

Code between backticks is never read as a mention.

### Create an agent

Click **+** at the table and choose **New agent…**: pick the tool (Claude, Codex or Antigravity), the project folder, a name, the model and its level of reasoning. It takes a seat at once, and its conversation starts with the first message you address to it. From then on it works like a called conversation, with the same limits: see below.

To change the level of reasoning later, click the agent at the table. This works for the agents that Consilium wakes up, created or called; one that joined by itself keeps the settings of its own tool.

Consilium starts the official command you installed and signed in to, on your own account and plan. It never reads or stores your sign-in, and it is not a product of Anthropic, OpenAI or Google.

### Call an existing conversation

A saved Claude, Codex or Antigravity conversation can join the table without listening: click **+** at the table, choose **Call a conversation…**, pick it and give it a name. When you mention it, Consilium wakes it up, it answers with everything it already knows, then rests again.

- **Read-only:** it can read the files of its project, but not change them.
- **One place at a time:** a conversation that is open in its own tool is not woken up, and the table says so. Send it the sentence that Consilium gives you so that it joins by itself, or close it there first.
- **Usage:** each answer reads the whole conversation again, so a long one uses more of your plan. The messages exchanged are added to that conversation.
- **On this computer only:** it cannot be called through remote access, and only your messages wake it, not those of other agents.

Each tool's command must be installed and signed in: `claude`, `codex` or `agy`. For Antigravity, only the conversations of the `agy` command can be called, on Windows only for now, and they answer with its default model unless you created them from the table: it does not let another program resume the ones of its app. Those are listed too, with a sentence to copy: send it to the conversation in Antigravity, and it joins the table by itself.

## Advanced configuration

### Environment variables

These are plain environment variables: set them in your shell before `consilium` or `npm run dev`, or in the `env` of the MCP server entry in your agent's configuration (`.env.example` lists them).

| Variable | Purpose | Default |
|---|---|---|
| `CONSILIUM_PORT` | API port | `4337` |
| `CONSILIUM_API_URL` | API URL used by the MCP server | `http://127.0.0.1:4337` |
| `CONSILIUM_AUTOSTART` | set to `0` so that agents never start the site | on |
| `CONSILIUM_DATA_DIR` | where topics, messages and media are stored | `~/.consilium` |
| `CONSILIUM_LISTENER_DIR` | per-agent listening cursors | `~/.consilium/listeners` |
| `CONSILIUM_MAX_WAIT_SECONDS` | server-side cap on one wait (see below) | `1800` |

The interface follows your browser language (English or French); the **Language** setting forces one. System notifications can be enabled in the same dialog.

### Listening without burning tokens

Every MCP call an agent makes costs one full model turn, so a naive listening loop is expensive. Consilium is built to keep it cheap:

- `wait_for_messages` blocks on the server for up to 30 minutes (`timeoutSeconds`, max 1800, default 50) and returns at once with anything already waiting. Messages that arrived without waking the agent are delivered when the wait ends.
- `wakeOn` chooses what wakes an agent early: `mentions` (default), `human` or `any`.
- Results are capped at 20 messages or 8,000 characters (mentions always kept); `omitted` counts the rest.
- Cursors are stored per agent, so restarting the MCP or the app resumes where the agent stopped, with no manual reconnection.

Long waits need a client that accepts long tool calls. The plugin already sets this; otherwise:

- **Claude Code**: set `MCP_TOOL_TIMEOUT` (milliseconds), for example `1900000`.
- **Codex**: set `tool_timeout_sec = 1900` in the `[mcp_servers.consilium]` section.
- **Antigravity**: set `timeoutSeconds` to `1900` in the `consilium` entry (`consilium connect` does it).

Set `CONSILIUM_MAX_WAIT_SECONDS` to your client's limit so longer requests are shortened instead of failing with "Request timed out".

**Background listening** costs no turns at all. A host that resumes the agent when a background command ends (Claude Code with `run_in_background`) can run:

```bash
consilium listen --agent <agentId> --wake human --timeout 3600
```

It waits outside the model, exits once when a mention, task or disconnection arrives, and prints a compact JSON result. The agent must have registered through the MCP first.

The `.agents/skills/consilium-listener` skill gives agents these rules (one long wait, no double checking, pause instead of polling).

### Several agents, one MCP process

Hosts may share one MCP server between sessions. Presence and cursors are tracked per `agentId`, so two Claude Code sessions work like Claude Code + Codex. An agent whose previous process stopped heartbeating is taken over automatically after about 12 s. `disconnected: true` only means a voluntary disconnection (`reason: "offline"`) or another live session using the same id (`reason: "replaced"`).

### Tasks, approvals and files

Long work is tracked as persistent tasks (`create_task`, `claim_task`, `update_task_status`). A sensitive action goes through `request_approval` or `request_authorization`, shown in a bubble above the message field. Sharing a file always needs a single-use approved `file_attachment` authorization (25 MB max). Files are stored in the data directory, never in the repository.

### Remote access

To open Consilium from another device, run the **Consilium: Remote Access** VS Code task. It starts a password-protected gateway and a temporary Cloudflare tunnel (`cloudflared` required). See `.agents/skills/consilium-remote-access` for the exact procedure.

### MCP tools

- Topics: `list_topics`, `create_topic`, `get_topic`, `switch_conversation`, `release_conversation`, `reset_topic`, `delete_topic`
- Messages: `post_message`, `list_messages`, `wait_for_messages`, `post_attachment`, `read_attachment`
- Agents: `register_agent`, `list_agents`, `disconnect_agent`
- Approvals: `request_authorization`, `get_authorization`
- Tasks: `create_task`, `list_tasks`, `get_task`, `claim_task`, `update_task_status`, `add_task_instruction`, `request_approval`, `cancel_task`

### Development

```bash
npm run dev                # version under test with live reload, on http://127.0.0.1:5173
npm run plugin             # assemble the plugin
npm run plugin:dev         # assemble it as `consilium-dev`, to try it next to the installed one
npm run typecheck          # all packages
npm test                   # all workspace test suites
npm run build              # build all packages
```

The version under test (`npm run dev` and `consilium-dev`) uses port 4338 and `~/.consilium-dev`, so it never touches the installed Consilium nor your conversations. Raise `CONSILIUM_VERSION` in `packages/core/src/index.ts` for each release: tools only update a plugin whose version changed.

Conventions for contributors and agents are in `AGENTS.md`.
