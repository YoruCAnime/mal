# AniMal Tracker

A Tampermonkey script that keeps your **MyAnimeList** and **AniList** up to date while you read manga and watch
anime. No extension and no API key: it uses the sign-ins your browser already has.

> [!TIP]
> **Install:** add [Tampermonkey](https://www.tampermonkey.net/) to your browser, then open
> [animal-tracker.user.js](https://raw.githubusercontent.com/YoruCAnime/mal/main/animal-tracker/animal-tracker.user.js)
> and press **Install**. It updates itself from here afterwards.

| Site | What | Counts at |
|---|---|---|
| atsu.moe, comix (comix.to / comix.li), hiperdex.com, mangadex.org | manga chapters | 85% of the chapter read |
| anikototv (also its Watch2Gether rooms), reanime | anime episodes | 80% of the episode watched |

## What it does

- **AniList is the main list.** A small pill in the bottom-left corner shows where your list is and where it
  is going ("AniList 110→112"). MyAnimeList follows after every save and is never lowered. A switch in the
  panel makes MyAnimeList the main list instead.
- **One save at the right moment.** Status and chapter / episode go up together when you pass the update point.
  Everything else on your entry (score, dates, tags, notes) is left as it is.
- **Asks before a series starts.** For a series that is Planning, Paused, Dropped or not on your list you get a
  small "Start reading?" / "Start watching?" card. Nothing is written before the update point.
- **A panel behind the pill:** status, chapter / episode, score, update now, pick another match, don't track this
  series, undo, and the settings (both percentages, "Update MyAnimeList", "Update AniList too", ...).
- **Add to list** from series pages on hiperdex (a button next to Favorite) and comix (the pill).
- **Plan to Read on atsu** becomes Planning on your list.
- **Nothing is lost** when a list is down or you are signed out: the chapter / episode is kept and sent later.
- **Works with auto scrolling:** chapters keep counting in a background tab and across automatic chapter changes.

## Sign-in

Be signed in on myanimelist.net and / or anilist.co in the same browser. That is all. (For AniList an API token can
be pasted in the panel if the sign-in way ever fails.)

## Good to know

- It can run next to the MAL-Sync extension. If MAL-Sync marks chapters on a timer, set its "Manga sync fallback" to
  Manual.
- The script only changes list entries. It never deletes activity posts.
- Tampermonkey asks once to let the script reach myanimelist.net, anilist.co and api.mangadex.org: choose
  "Always allow domain".

Made by YoruC.
