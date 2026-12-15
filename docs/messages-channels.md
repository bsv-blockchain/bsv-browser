# Messages: workspaces, channels, threads, reactions

Messages works like Slack, in BSV Browser's own style, on desktop and on the phone. The core (`src/lib/services/messaging/` here, `components/wallet/messages/core/` in bsv-browser) is the same file for file in both apps; the screens differ.

## What people see

- **DMs:** chats with one person or a few (group DMs). Every chat from before this change is a DM. DMs don't belong to a workspace.
- **Workspaces:** a group of people with channels. Starting one makes a #general channel. Each workspace has a member list and a directory of its open channels.
- **Channels:** `#name` and a topic, in one workspace.
  - **Open channels** are listed in the workspace's directory, and anyone in the workspace can join one.
  - **Private channels** aren't listed. A member invites people, and anyone in the same workspace is added straight away.
- **Admins:** a channel's or workspace's creator is its admin, and can make other people admins. Only admins can rename, change the topic, archive, or remove people. Anyone can post, react, reply in threads, invite people, and leave.
- **Joining a workspace:**
  - **By identifier:** the invitation goes to the person's Requests. A contact's invitation is accepted straight away.
  - **By invite link or QR code:** any member can make one. If the link needs approval, its maker lets each person in.
- **Threads:**
  - **Replying:** "Reply in thread" opens the replies to a message. On desktop they open in a panel on the right; on the phone they open full screen.
  - **In the chat:** the message shows "3 replies", the faces of the people who replied, and the time of the last reply. The replies themselves stay out of the chat.
  - **Also send to the chat:** a box under the thread composer posts the reply in the chat too. There it shows as "replied to a thread: …" and links back to the thread.
  - **Following:** you follow a thread when you wrote its message, replied in it, or were mentioned in it. You can follow or unfollow any thread.
  - **The Threads view:** it lists the threads you follow, newest reply first, with unread counts.
  - **Notifications:** only followed threads notify.
- **Reactions:**
  - **Picker:** a full emoji picker with search, a Frequently used row and category tabs.
  - **Pills:** each reaction shows as a pill with a count. Tapping a pill adds your reaction, or takes it away if you've already reacted. Hovering (desktop) or long-pressing (phone) shows who reacted.
- **Mentions:** `@` in the composer lists the chat's people. A mention notifies the person even in a muted chat.
- **Formatting:** the composer toolbar has bold, italic, strike, link, bulleted and numbered lists, code and quote.
- **Quoted replies:** the existing quoted replies still show in old messages, but new replies are thread replies.

## Core API (messenger.ts)

Snapshot (`getSnapshot()`):

- `chats: ChatSummary[]`: each has a `kind` (`'dm' | 'channel' | 'workspace'`).
  - A channel has `x.ws` (its workspace), `x.name`, `x.topic`, `x.private`, `x.admins` and `x.archived`.
  - A workspace has `x.name` and `x.admins`, plus `knocks` (people waiting for approval, on the link maker's devices only).
- `requests`: invitations to accept. `space` says whether one is a workspace or a channel invitation.
- `threads: ThreadSummary[]`: followed threads (`chat`, `parent`, `count`, `unread`, `lastAt`, `persons`). `threadUnread` is the number of unread replies in them.
- `unread`: everything unread, followed threads included.

Calls:

| Area | Calls |
|---|---|
| Messages | `send(chat, text, { thread?, alsoChat? })`: `text` may use the formatting below and mention tokens. `messagesOf(chat)` returns the chat's own messages, without thread-only replies. |
| Threads | `threadInfo(chat, parent)` gives `count`, `unread`, `persons`, `lastAt` and `followed`. `thread(chat, parent)` returns `{ parent, replies }` (async). `followThread(chat, parent, on)`, `markThreadRead(chat, parent)` |
| Reactions | `react(chat, id, emoji)` adds your reaction, or takes it away if you've already reacted. `message.reactions` maps each emoji to the people who reacted. |
| Workspaces | `createWorkspace(name)`, `channelDirectory(ws)` (with `joined`), `channelsOf(ws)`, `membersOf(chat)` (`person`, `admin`, `devices`), `leave(ws)` (leaves its channels too) |
| Channels | `createChannel(ws, name, { topic?, private? })`, `joinChannel(id)`, `updateSpace(chat, { name?, topic?, archived?, admins? })`, `removePerson(chat, person)`, `convertToChannel(chat, ws, name)` |
| Inviting | `addPeople(chat, persons)` works for DMs, channels and workspaces alike. |
| Invite links | `createInviteLink(ws, { approve?, days? })` returns `{ ws, by, token, name }`. `joinWithLink({ ws, by, token, name })`, `answerKnock(ws, person, allow)`, `revokeInviteLink(ws, h)` |
| Messenger setup | `onNotify` gets `{ thread?, mention? }`. Pass `nameOf(person)` so mentions read as names in plain text. |

**Invite link format:** `bsv-browser://join?w=<ws>&i=<by>&t=<token>&n=<name>` (the phone app already opens `bsv-browser://` links). It's shared as a link or a QR code. Desktop accepts it pasted into "Join with a link"; the phone opens it from a tap or a scan.

## Shared helpers

**format.ts**
- `parse(source)` returns blocks (`p`, `quote`, `code`, `list`) of inline pieces (`text`, `bold`, `italic`, `strike`, `code`, `link`, `mention`). Each app draws them with its own components.
- `plain(source, nameOf)` gives the plain text.
- `applyFormat(value, start, end, action)` is for the toolbar.
- `mentionQuery`, `insertMention` and `encodeMentions` drive the `@` picker. The composer shows `@Name`, and `encodeMentions` turns each name into a `<@03…>` token on sending.
- Links are `http(s)` only, with no HTML.

**emoji.ts:** `emojiByGroup()`, `searchEmoji(query)`, `frequentEmoji(store)`, `noteEmojiUse(store, emoji)` and `EMOJI_GROUPS`. The data, `emojiData.ts`, is generated from emojibase-data (MIT) by `scripts/generate-emoji-data.py`.

## On the wire

Every message is MLS content (`@bsv/group-messaging` `MessageContent`) inside one chat's group. A message's type decides whether it's shown.

**Shown types:** `text`, `reply`, `markdown`, `bsv.payment` and `bsv.request`. Formatted text goes in `markdown`, with its plain text in `body`, so older apps show the plain text. A thread reply is a shown message with `extra.thread = <parent id>`, plus `extra.alsoChat` when it's also posted to the chat. A question with buttons (an agent asking its owner) is a `text` message with `extra.ask`: `kind` (pairing, payment, policy or exec), `choices` (once, always, deny), `expires`, `lines` (how many of the text's first lines the card shows; the rest say how to answer without it) and `ref`. The buttons send what a person would: ✅ or ❌ as a reaction, or "always" as a thread reply. Apps draw the card only in a one-to-one chat with an agent, with their own button labels, never the sender's. `reaction` (the library's type) adds or removes one emoji from one person.

**Hidden types:** applied, never shown, counted or notified. Their `body` is always empty, so an app that doesn't know a type shows nothing.

| Type | `extra` | Who may send it | Applied when | Merge rule |
|---|---|---|---|---|
| `bsv.devices` | `devices` (certificates), `persons`, `name`, `sp` (space copy) | any member, on adding a device | the listed devices are members of the group | devices and persons only from the group's own members; `sp` only if `mayIntroduce` |
| `bsv.state` | `state`: kind, ws, name, topic, private, admins, archived, about, icon, defaults, `more`, rev, by, at | an admin of the current state (anyone for the first state, if trusted to introduce it) | `isNewer` (higher rev by at most 1,000, or same rev from a higher key) | the newer state replaces the old one whole |
| `bsv.dir` | `entry`: id, name, topic, archived, by, rev, at, `more` | a new entry from anyone in the workspace; a change from its lister or a workspace admin | newer rev | per entry; entries are never deleted (archived instead) |
| `bsv.link` | `link`: h (hash of the secret), by, approve, until, revoked, `more` | a new link from its maker; revoking from its maker or an admin | not seen before, or revoking a live one | revoked links stay revoked |
| `bsv.join` | `channel` | any workspace member | the channel is open and listed | the channel's creator answers first, admins after 3 s, any member after 8 s |
| `bsv.kick` | `person` | an admin of the chat, or of its workspace | the person isn't the sender | a workspace kick reaches its channels; kicked people aren't let back in by a link |
| `bsv.left` | none | the person leaving | always | their devices leave the group |
| `bsv.pin` | `message`, `on` | any member | always | at most 50 pins; past that the oldest goes |
| `bsv.edit` | `message`, `text`, `markdown` | the message's sender | the message is theirs and not deleted | newest edit wins |
| `bsv.delete` | `message` | the sender, or an admin of the chat | always | a deleted message stays deleted |
| `bsv.cancel` | `message` | the person who sent the request | the request is theirs and not paid | a cancelled request stays cancelled |
| `bsv.answered` | `message`, `state` (approved, denied, expired, withdrawn), `choice` | the person who asked the question | the question card is theirs | the first answer stays |
| `bsv.profile` | `name` | anyone | only from that person's own devices | newest wins; capped at 5,000 names |

**Lobby items** (in each person's lobby, outside any group): `hello` (a new device of mine), `request` (`chat`, `name`, `persons`, `space: { kind, ws?, private? }`, `who`), `accepted`, `declined`, `left`, `removed` (`device`, one of my devices was unlinked) and `knock` (`chat`, `t`, `who`, sent to a link maker's lobby). **Device notes** (one device to another): `join-me` (`chat`, `again` when the first Welcome may have been lost) and the history notes.

**Rules for newer versions:**
- A new hidden type is ignored by older apps: it's applied by nothing, shown by nothing, and never notifies.
- New fields in state, directory entries and links go in `more`, which every version carries unchanged (plain JSON, at most 8,000 characters in state, 2,000 elsewhere), so an older admin's edit doesn't erase them. A field outside `more` that an app doesn't know is dropped.
- A lobby item of a kind an app doesn't know, from one of its own devices, is left on the server for a newer sibling (it expires on its own). Unknown kinds from anyone else are deleted.
- A message whose delivery failed after the group encrypted it is retried with backoff (15 s up to 3 hours), never re-encrypted. A device stuck joining asks again after 10 minutes; its inviter removes and re-adds it, at most once an hour.

## Copy (English; the same on desktop and phone)

Follow the existing Messages tone: a short title, then one plain sentence. Use sentence case, no em dashes, and "identifier" (never "identity key"). Reuse an existing `msg_*` string wherever one already says the thing.

**Naming:**
- Sections: "Threads", "Channels", "Direct messages", "Requests ({{count}})".
- DMs keep their existing wording ("New chat", "Start chat", "Leave chat").

**Workspaces:**

| Where | Copy |
|---|---|
| Switcher | "Start a workspace", "Join with a link", "Workspace settings", "Leave workspace" |
| Start sheet | Title "Start a workspace". Field "Workspace name". Line: "You can invite people and add channels next." Button "Start". |
| Invite | "Invite people", "Invite link", "Copy link", "Share link" |
| Approval switch | "People need approval", with the line "You let each person in." |
| Link lasts | "Link works for": "7 days", "30 days", "Until you stop it". Stopping a link: "Stop link". |
| No links | "No invite links yet." |
| Knock | "{{name}} asks to join {{workspace}}", with "Let in" and "Turn away" |
| Join sheet | Title "Join with a link". Field "Paste an invite link". Button "Join". Error: "This invite link isn't valid." |
| Waiting state | Title "Waiting to join {{workspace}}". Body: "{{name}} lets you in when they next open Messages." With approval: "{{name}} needs to let you in." |
| Request | "{{name}} invites you to {{workspace}}" |
| Leave confirm | Title "Leave {{workspace}}?" Body: "You'll leave its channels on all your devices." |

**Channels:**

| Where | Copy |
|---|---|
| List | "Browse channels", "Create a channel" |
| Create sheet | Title "Create a channel". Fields "Name" (live preview `#name`) and "Topic (optional)". |
| Private switch | "Private", with the line "Only people you invite can see and join it." Button "Create". |
| Browse sheet | Title "Browse channels". Search "Search channels". Buttons "Join" / "Open". Count: "{{count}} members". |
| No open channels | "No open channels yet. Create the first one." |
| Joining state | Title "Joining #{{name}}". Body: "Someone in the channel adds you when they next open Messages." |
| Channel menu | "Channel details", "Members", "Invite people", "Mute"/"Unmute", "Archive channel", "Leave channel" |
| Members | "Make admin", "Remove from channel", badge "Admin" |
| Archived banner | "This channel is archived. You can read it, but not post." |
| Removed | Title "You were removed from #{{name}}". Body: "Nothing new will arrive here." |
| Channel invitation | "{{name}} adds you to #{{channel}} in {{workspace}}" |
| Start of a channel | Title "This is the start of #{{name}}". Body: the topic, else "Only the people in this channel can read what you send here." Action "Invite people". |
| Composer placeholder | "Message #{{name}}" (DMs keep "Message {{name}}") |

**Threads:**

| Where | Copy |
|---|---|
| Actions | "Reply in thread", "Follow thread", "Unfollow thread" |
| Thread header | "Thread", with "#{{name}}" or the chat's name under it |
| Reply count | "1 reply" / "{{count}} replies" |
| Last reply | "Last reply {{time}}" |
| Composer | Placeholder "Reply…". Check box "Also send to #{{name}}" / "Also send to chat". |
| Also-sent reply in the chat | "replied to a thread: {{excerpt}}" |
| Threads view, empty | Title "No threads yet". Body: "Threads you start, reply to or are mentioned in show here." |

**Reactions:**

| Where | Copy |
|---|---|
| Picker | "Add reaction". Search "Search emoji". "Frequently used". |
| Categories | "Smileys", "People", "Nature", "Food", "Travel", "Activities", "Objects", "Symbols", "Flags" |
| No results | "No emoji found." |
| Who reacted | "{{names}} reacted with {{emoji}}" |

**Composer:**

| Where | Copy |
|---|---|
| Toolbar | "Bold", "Italic", "Strikethrough", "Link", "Bulleted list", "Numbered list", "Code", "Quote" |
| Link dialog | Title "Add link". Fields "Text" and "Link". Buttons "Cancel" and "Save". |

**General empty states:**

| Where | Copy |
|---|---|
| No workspaces | Title "No workspaces yet". Body: "Start one for your team or community, or join one with an invite link." |
| No DMs | Reuse `msg_empty_title` / `msg_empty_body`, with "New chat" |

## Chat commands (BRC-218)

Commands follow [BRC-218](https://www.beersy.dev/brc/218). BSV Browser runs a basic, useful set. Every other global verb is still recognised and reported as not available here, never given another meaning. The core lives in `commands.ts` (grammar, amounts, registry) and `messenger.ts` (requests and payment links).

**The commands BSV Browser runs:**
- **`/pay <recipient> <amount> [memo]`:** opens the app's usual payment confirmation, filled in. Once paid, a payment card goes into the chat. Its text is the command line, and it carries `verb: 'pay'` and the memo.
- **`/request <recipient> <amount> [memo]`:** posts a request card (`sendRequest`). The person asked sees a Pay button, which goes through the same confirmation and pays with `for: <request id>`. The card then shows "Paid". A smaller payment doesn't settle it.
- **`/cancel`:** reply to your own unpaid request to withdraw it (`cancelRequest`). Typed with nothing it applies to, it takes your one open request in that chat (with more than one, it asks you to pick from the request's menu). The other side stops showing it as owed.
- **`/tip [amount]`:** reply to a message to pay its sender (`verb: 'tip'`, `bound: <message id>`). With no amount, the app offers a default (100 sats), and it's still confirmed.
- **`/whois <recipient>`:** looks someone up and shows, inline, as a local response:
  - their identifier;
  - whether they're a contact;
  - a certified name and certifier, if any;
  - their chosen name, labelled "Name they chose";
  - how many devices they use, and whether it's an agent;
  - when it was checked.
  
  Nothing is sent.
- **`/standing`:** lists what keeps acting for you: apps that can pay automatically and their limits, payment requests you sent that are still open, and invite links you made that still work. It also says that BSV Browser has no delegations, subscriptions, tolls or reachability scope. Nothing is sent.
- **`/help [command]`:** lists commands. "Works here" comes first, then "Not available in BSV Browser" (declined), then "Reserved" (not specified yet). Each command opens a fuller description. It accepts `/help pay` or `/help /pay`.

**Rules:**
- Only text typed in your own composer is read as a command; nothing received ever is.
- "//" at the start sends a message that begins with "/".
- Nothing moves without the wallet's confirmation.

**Fiat amounts** (`$2.18`, `AUD 5`) are converted at send time with the app's rate, and both figures are shown. A rate that can't be had means the command is refused. More than two decimals are refused, not rounded.

**Local responses** are `/help`, `/whois`, `/standing`, errors and "not available".
- They show inline in the chat, styled apart from messages and dismissible.
- Their label is "Only you can see this. Nothing was sent, to people or to agents."
- They're never sent or saved, and never read as commands.

**How commands show:**
- **In the chat:** a sent command shows as the line that was typed, with the parts made legible. The recipient gets their face, and the amount gets the amount style.
- **In the chat list:** the preview is the line itself, for example "You: /pay @Alice 1,000 sats".
- **Request cards:** they show who's asked and how much, then the status: "Waiting", "Paid", or "Cancelled".

**Composer:**
- Typing "/" lists commands, with their usage line and a one-line summary.
- After the verb, the next argument is hinted (`<recipient>`, `<amount>`, `[memo]`). Recipients are suggested from the chat's people, and picking one inserts it.
- Enter on a value-moving command opens the confirmation, never sends straight away.
