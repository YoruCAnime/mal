MAL AniList Look  (mal-anilist-look.user.js, v1.2.2, 2026-12-04)
=================================================================

NEW IN 1.2.0 - 1.2.2  (1.2.2: on GitHub, updates by itself)
  - AIRING cards have a + button too (one more episode, saved at once) and show where you are ("you: Ep 9 / 12").
  - RED = an episode is out that you have not watched: the card turns red with "2 to watch", in Airing and in
    In Progress (those cards come first there). The + on a red card is red.
  - TODAY: an episode that already came out today stays in the list with a tag: green "Watched" or red
    "Not watched yet" ("Ep 11 aired 2 hours ago").
  - English names everywhere in these blocks (MAL's own English title; the Japanese / Korean name only when MAL
    has no English one).
  - Times in Activity were wrong when MAL's clock (your MAL time zone) is not this PC's: every line said
    "just now". Fixed, old lines repair themselves.
  - Chapter / episode ranges from your AniList activity ("read chapter 1 - 187"), also with a PRIVATE AniList
    profile: the script has a small second half that runs on anilist.co. Whenever you have anilist.co open and
    are logged in, it reads your own list activity there (every 5 minutes at most, the first time the last 300
    lines) and hands it to the MAL half through Tampermonkey. No password or key is read or kept. At the right
    of the Activity heading: "AniList: YoruC - 2 min ago" (or "open anilist.co once"). A title with AniList
    activity takes its range from there and keeps growing; titles without it use MAL's History as before.
  - In Progress cards: a minus button (one back) next to the +, and a pencil that opens MAL's own edit page for
    everything else (status, dates, rewatches, notes).
  - MAL is checked every minute at most (was 3), so marking something on MAL shows up when you come back to the
    tab. A + pressed here shows in Activity at once.

NEW IN 1.1.0  (your own profile, and the same three blocks at the top of MAL's home page)
  - ACTIVITY, the main thing on your profile, right under your About text. One line per title with ONE range
    that never resets: "Watched episode 1 - 20 of ...", "Read chapter 50 - 70 of ...". Start at chapter 50, read
    to 70, come back a month later and read to 80: it says 50 - 80. Newest on top, 8 lines, "Show more" for the
    rest. It is built from MAL's own History page and kept by Tampermonkey, so it keeps growing after MAL's
    History has forgotten the old rows (MAL keeps about three weeks). The first start fills it from what History
    still shows. The round arrow next to "Activity" checks MAL at once.
  - AIRING: the shows you are watching that air today / in the next 7 days, soonest first, with a countdown
    ("Ep 10 in 6h 28m", "Sat 13:30") and "1 behind" when you have episodes to catch up. Times come from AniList's
    public schedule (asked once an hour, only with the MAL numbers of the airing shows you watch).
  - IN PROGRESS: what you are watching / reading (started ones first, 6 shown, "Show all"). On each card:
      +      one more episode / chapter, saved to your MAL list at once (the last one marks it Completed)
      star   your score, saved at once
    These send exactly what MAL's own Update button sends. A small note at the bottom says "Episode 10 saved" or,
    if MAL refuses, "Not saved" (and the card goes back).
  - Anime Stats / Manga Stats on profiles start folded: click "Statistics" (Show / Hide), it is remembered.
  - Checks MAL every 3 minutes at most, and only in the tab you are looking at.

MyAnimeList in AniList's design. Only the look and the ease of use change: every MAL page, button, menu and
feature is still there and works the same.

WHAT YOU SEE
  - AniList's colours everywhere: dark navy page, lighter navy cards, sky-blue links and buttons.
  - AniList's fonts (Roboto for text, Overpass for titles), a little larger and cleaner than MAL's Verdana.
  - One slim top bar: logo, Anime / Manga / Community / Industry / Events / Help (same menus as before), search,
    your list / messages / notifications / profile menu. It slides away while you scroll down and comes back as
    soon as you scroll up.
  - Search: a short box in the bar. Click it (or hover) and it opens into MAL's full search box with the type
    chooser and the live results.
  - Profiles: a banner with the picture and name over a soft backdrop made from the picture, and under it one row
    of tabs (Overview, Anime List, Manga List, Favorites, Stats, History, Friends, Clubs, Reviews,
    Recommendations, Comments). Stats and comments are rounded cards.
  - Rounded pictures, cards, buttons and fields; tabs with a blue underline; soft shadows on menus.
  - The editor (profile comments, forum posts, messages, clubs): a card with a tidy toolbar and a bigger, calmer
    text box. Pictures and GIFs in comments never get wider than the comment.
    The GIF button of "MAL GIF & Picture Picker" (Tenor, booru pictures, your GitHub uploads) keeps working in it.
  - "Hide Ads" (MAL's supporter link) moved from the top bar into your profile menu (last line).

SPEED
  - The colours are made once from MAL's own dark style sheet (about 0.05 s) and kept in the browser. Every page
    after that gets them before it is drawn: no flash of the old colours, no waiting.
  - When MAL changes its style sheet, the script notices and makes the colours again by itself.
  - Nothing heavy in the background: one tiny scroll check for the top bar, the Airing countdowns tick once a
    minute, and your list / History are read at most every 3 minutes (3 small requests).

NOT CHANGED ON PURPOSE
  - Anime / manga LIST pages (myanimelist.net/animelist/NAME, /mangalist/NAME): they wear their owner's own list
    theme, so the script leaves them alone.
  - The page width (MAL's pages are built 1060 wide; stretching them breaks tables).
  - MAL's phone layout.

INSTALL
  With Tampermonkey installed, open this link and press Install, then reload your MAL tabs:
  https://raw.githubusercontent.com/YoruCAnime/mal/main/myanimelist/mal-anilist-look.user.js
  It updates by itself from there. It works for any MAL account: Activity / Airing / In Progress show on your own
  profile and on MAL's home page while you are logged in. MAL is shown in its dark colours while the script is on.
  The AniList ranges are optional: they only appear when you are also logged in on anilist.co in the same browser.
  To switch the look off for a moment: Tampermonkey icon > untick "MAL AniList Look" > reload.

HOW IT IS MADE (for later changes)
  The .user.js is BUILT, never edit it by hand:
    _dev\look\src\header.txt   name, version
    _dev\look\src\recolor.js   turns MAL's dark sheet into AniList colours (grey ramp -> navy, royal blue -> sky blue)
    _dev\look\src\look.css     shapes, fonts, top bar, profile, editor
    _dev\look\src\main.js      start-up, cache, top bar hide, profile banner / tabs
    _dev\look\src\activity.js  Activity log, Airing, In Progress (+ and score), folded statistics
    _dev\look\build.py         writes mal-anilist-look.user.js
  Test without touching the real site: _dev\look\serve.py (a local copy of MAL pages with the script in them,
  http://localhost:8799/profile/NAME ; add ?noscript=1 for MAL as it is). _dev\look\recolor_test.js checks the
  colour maker, _dev\look\activity_test.js the Activity rules (29 checks).
