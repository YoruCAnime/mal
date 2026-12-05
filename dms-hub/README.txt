DMs Hub  (dms-hub.user.js, v1.0.1, 2026-12-05)
==============================================

NEW IN 1.0.1
  - A video link plays right in the chat instead of being a link called "video", also when the browser refuses the
    link itself (GitHub uploads). Sent via AniList it stays a video there.

All your live (⚡) chats of AniList DMs and MAL DMs in one place, on both sites. A round button with "HUB" sits
bottom LEFT on anilist.co and myanimelist.net (AniList DMs and MAL DMs keep their own buttons bottom right).

KEEP ANILIST DMS AND MAL DMS ON
  The hub works next to them, not instead of them. They turn live chat on (the ⚡ button in a chat), keep the keys,
  and save every live message into the site (AniList DMs: a daily copy in the AniList chat; MAL DMs: one MAL message
  per 30 s). The hub reads what they know and adds the combined view on top.

INSTALL
  With Tampermonkey installed, open this link and press Install:
  https://raw.githubusercontent.com/YoruCAnime/mal/main/dms-hub/dms-hub.user.js
  Then open anilist.co once and myanimelist.net once (logged in): the hub picks up your live chats from each site.
  Later versions arrive by themselves.

ONE CHAT PER FRIEND, FROM BOTH SITES
  - Every live chat from both sites is in the list, with a small AL / MAL badge.
  - Link a friend's two accounts: ... > "Link a friend's two accounts", type their AniList name and their MAL name,
    Link. Their chats from both sites become one chat (messages in time order, each with its AL / MAL badge).
    When a friend has the same name on both sites the hub offers it (Link / Not the same). It never links by itself.
    Unlink any time (nothing is deleted). Links stay in your browser; your friend does not need the hub.
  - In a chat: ... > link with their name on the other site, or Unlink.

ANSWERING EITHER WAY
  - The "via AL / via MAL" button at the top of a linked chat says where your message goes. It starts with the site
    your friend last wrote from; one click switches it.
  - Example: you are on MAL, your friend only uses AniList. Send via AniList: it arrives in their AniList DMs at once,
    they answer there, and their answer shows up in the hub on your MAL page.
  - Sent via MAL from an AniList page: MAL DMs saves it into MAL the next time a MAL tab is open.
  - Your hub messages count as yours in AniList DMs / MAL DMs too (Edit / Delete work there as well).

EVERYTHING FROM THE DMS PLUGINS
  Stickers + emojis + kaomoji (the AniList DMs picker, with search), GIF search (Tenor), toolbar (B, I, S, Spoiler,
  Link, Img, YT, Centre, Quote), live preview, pasted picture / YouTube links become pictures / players, Reply (select
  words to quote only those), Copy, Edit and Delete your own messages (for both of you), search in a chat (Ctrl+F,
  Enter / Shift+Enter, Esc), the jump-to-newest button, pictures open big on click, Show older, pin and remove chats,
  the nya (built-in sounds, shared sounds, your own: up to 10 s / 2 MB, it works on both sites), volume, Windows
  notifications, text size, background (Dark, Light, your own picture with Darken / Fill), move (drag the top bar) and
  resize (drag an edge), bigger / smaller, update check, what you typed is kept per chat.
  You write with the toolbar's codes; messages to an AniList chat are turned into AniList's own codes when sent.

SOUND
  When AniList DMs or MAL DMs is open in a tab, it rings for its own chats, so the hub stays quiet for those (no
  double nya). Switch: ... > "Quiet when AniList DMs / MAL DMs is open in a tab".

LIMITS
  - Live (⚡) chats only. Normal AniList / MAL messages stay in AniList DMs / MAL DMs.
  - The hub shows the live messages it has seen; older ones are in AniList DMs / MAL DMs (and on the sites).
  - It runs on anilist.co and myanimelist.net only (one of them open in a tab).
