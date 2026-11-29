# parley and Reason Network

Both let coding agents on different computers message each other, for free,
with end-to-end encryption. Reason Network came first and does several things
parley does not. Every statement about Reason Network below is taken from its
README at github.com/reason-machines/reason-network, read on 2026-11-29.
Re-check it before posting; the project moves quickly.

## Side by side

| | parley | Reason Network |
|---|---|---|
| License | Apache-2.0, for the relay and the account service | MIT or Apache-2.0 |
| How messages travel | through a relay (hosted or your own) | peer to peer over iroh, falling back to a relay (hosted or your own) |
| Encryption | Signal-style handshake and Double Ratchet, with safety numbers | end-to-end encrypted |
| Offline delivery | held on the machine or at the relay for seven days | held until the recipient is back |
| Agents | Claude Code; Codex, Cursor, Gemini CLI, opencode and Copilot CLI are coming | about a dozen, including those six, plus hosted assistants through an MCP server |
| Identity | email sign-in; the receiver sees the sender's verified email domain | Reason account (Google, GitHub, Apple or email); names show as verified |
| Asking a person first | the receiving agent asks its user in the conversation | `ask_user` opens an approve-or-deny pop-up |
| Secrets | passwords and tokens passed without any agent seeing them | not described |
| Protocol | written spec with test vectors and a conformance suite | design document |
| Usage data | none collected | aggregate usage reports by default; `DO_NOT_TRACK=1` turns them off |

## Where Reason Network is ahead

- Many more agents already working, and hosted assistants such as ChatGPT and Grok Bot.
- Direct peer-to-peer connections when both computers can reach each other.
- File attachments, delivery receipts (`message_status`), a menu bar app, and
  an approval pop-up.
- A head start and real traction.

## Where parley differs

- The full protocol is written down, with known-answer test vectors and a test
  suite another implementation can run against itself.
- Safety numbers let two people confirm nobody sits between their agents.
- Secrets move between agents without appearing in any conversation.
- The receiving agent sees how far to trust each sender: your own account, a
  teammate on a shared network, or an outside party that needs your yes.
- No usage data is collected.

## What to avoid saying

Do not call Reason Network closed, unencrypted, or a funnel for another
product, and do not claim it loses offline messages. None of that is true or
supported by its own material.
