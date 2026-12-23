import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { renderPage } from "./layout";
import { PageHeader } from "./ui";

const markdown = `# Slack Bot Usage

Slash commands for managing indigest channels. Run these in Slack like:

\`\`\`
/in <command>
\`\`\`

## Channel Management

- \`/in pub\` — Enable indigest for this channel. New messages get a Yep!/No prompt.
- \`/in pub #channel\` — Enable for a specific channel.
- \`/in pub link\` — Toggle link mode: approved messages get an unfurlable permalink reply, and subscriber channels get a “Forwarded from …” footer with an unfurlable link. (\`/in pub link off\` disables.)
- \`/in unpub\` — Disable indigest for this channel. (Alias: \`/in pub off\`.)
- \`/in unpub #channel\` — Disable for a specific channel.

## Auto-Approve

- \`/in pub auto\` — Auto-approve all users' messages in this channel.
- \`/in pub auto @user\` — Auto-approve for a specific user.
- \`/in unpub auto\` — Disable auto-approve for all users.
- \`/in unpub auto @user\` — Disable auto-approve for a specific user.
- \`/in auto list\` — List users with auto-approve.

## Manual Mode

- \`/in pub manual\` — Every message gets a manual Yep!/No prompt.
- \`/in pub manual @user\` — Only that user's messages get a Yep!/No prompt; other users' posts are not published.

## Thread Replies

- \`/in pub replies\` — Track thread replies and store reply relationships.

## Subscriptions

- \`/in sub #channel\` — Subscribe this channel to receive messages from #channel.
- \`/in sub off #channel\` — Unsubscribe from a channel. (Alias for \`/in unsub #channel\`.)

## Webhooks

- \`/in webhook <url>\` — Set a webhook URL for new messages.
- \`/in webhook clear\` — Remove the webhook.

## Poster Permissions

- \`/in perms @user1 @user2\` — Restrict approvals to these specific users.
- \`/in perms poster\` — Let each message's author approve their own.
- \`/in perms @user1 poster\` — Combine specific users + poster mode.
- \`/in perms get\` — View current poster permissions.
- \`/in perms clear\` — Restore defaults (poster + managers only).

## Metadata Schema

- \`/in schema set <json>\` — Set a metadata schema for the channel.
- \`/in schema get\` — View the current schema.
- \`/in schema clear\` — Remove the schema.

## Channel Properties

Static key/value properties on a pubbing channel, referenced by subscriber
profile overrides (see below).

- \`/in prop set <json>\` — Set properties (e.g. \`{"title": "Hack Club"}\`).
- \`/in prop get\` — View the current properties.
- \`/in prop clear\` — Remove the properties.

## Static Metadata

Bold line(s) placed above every forward from this channel, with no modal.
Useful for auto-publishing channels, e.g. a \`#happenings\` forward in \`#news\`
that starts with **New Edition of Happenings!**.

- \`/in static set <text>\` — Set the line(s). One per row.
- \`/in static get\` — View the current static metadata.
- \`/in static clear\` — Remove it.

## Subscriber Profile Overrides

Customize how this channel's forwards appear. The value can be a static
string/URL, or a \`[property]\` that resolves against the source channel's
static properties. \`clear\` resets to the original author.

- \`/in sub pfp #source <url-or-[property]>\` — Pin a profile picture for forwards from #source.
- \`/in sub name #source <name-or-[property]>\` — Pin a bot username for forwards from #source.

## Backfill Shortcut

If you want to add an older message to the feed without waiting for the Yep!/No prompt:

- In Slack, open the message “More actions” menu (\`...\`) and run the indigest **message shortcut** (a “message action”).
- The bot posts a thread reply: “✅ Message backfilled and added to the feed!”

## Refresh Forward Shortcut

If the original message was edited after it was forwarded, run the **Refresh forward** message shortcut on the forward.

- The forward is redrawn from the original message's current text. Metadata is kept, and other channels' forwards are left as they are.
- The original poster (if allowed to approve), approved posters and managers of the original channel can use it.

## Status

- \`/in status\` — Show channel status, feeds, and permissions.`;

renderPage(
  "usage",
  <>
    <PageHeader
      title="Slack commands"
      description="Everything the dashboard does is also available as a /in slash command. Run these in Slack."
    />
    <div className="card card-pad markdown-body" style={{ maxWidth: 880 }}>
      <Markdown remarkPlugins={[remarkGfm]}>{markdown}</Markdown>
    </div>
  </>,
  { crumbs: [{ label: "Reference" }, { label: "Slack commands" }] },
);
