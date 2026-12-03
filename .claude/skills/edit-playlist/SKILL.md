---
name: edit-playlist
description: Edits an existing YouTube playlist on the bot channel - list its tracks, insert a song at a position, remove a song, move one, or re-sync a weekly playlist from its Slack thread. Takes a playlist link or ID and video links or IDs.
---

# Edit playlist

## What the request means

- A video link or ID is given ("add this", "remove X", "move X after Y"): a single edit. Follow **Rules** below.
- "Update the playlist" (or similar) with no video given: the Slack thread is the source of truth. Follow **Mode: resync**.
- Either way, finish with **Updating the Slack reply**.

## Script

`node .claude/skills/edit-playlist/playlist.mjs <command> …` (run from the repo root). Every command prints one JSON object; check `ok` before continuing.

```
list   <playlistId>
insert <playlistId> <videoId> [position]   # omit position to append
remove <playlistId> <videoId>
move   <playlistId> <videoId> <position>
```

Positions are 0-based. `remove` and `move` act on the first occurrence of the video in the playlist.

## Working out IDs

- Playlist ID: the `list=` value of a `youtube.com/playlist?list=…` link, used as given.
- Video ID: the 11-character ID from `youtube.com/watch?v=`, `youtu.be/`, `music.youtube.com/watch?v=` or `youtube.com/shorts/` links. Ignore query extras like `?si=`.

## Rules

1. Always run `list` first and show the current order before changing anything, so positions are worked out from what's actually there, not from memory.
2. When the user says where the song goes in words ("after X", "between X and Y", "third"), translate to the 0-based position of the track it should land *on*: inserting at position N pushes the current occupant of N down.
3. When the user doesn't say where it goes, suggest a position from the playlist's flow (genre, mood, energy) and ask, or append if they just want it added.
4. `remove` is destructive: confirm with the user before running it unless they named the exact song to remove.
5. The script edits only playlists the bot channel owns; a 403/404 on another channel's playlist is expected, not a bug to work around.
6. After any change, run `list` again and show the resulting order.
7. Only send playlist IDs and video IDs to the script; never message text or user names.

## Mode: resync

When asked to update a playlist without a new video:

1. **Find the thread** in the channel `SLACK_CHANNEL_ID`: a top-level message whose first line starts with `{NAME} – week of` (NAME from `PLAYLIST_NAME`). Use the week the user names, otherwise the most recent such thread. If there is none, stop and say so.
2. **Find the playlist**: run the weekly-playlist script `node .claude/skills/weekly-playlist/youtube.mjs find "{NAME} – week of {DATE}"` with DATE from the marker line. If it isn't found, stop and say so; creating playlists is the weekly-playlist skill's job.
3. **Re-parse the replies** exactly as the weekly-playlist skill's collect mode does: extract video IDs, check availability with its `info` command, skip rickrolls, one song per person with the same fallback order. The result is the thread's current song list.
4. **Diff against the playlist** (`list`):
   - Songs in the thread but not the playlist: `insert` each where it fits the flow (genre, mood, energy), as in the Rules.
   - Songs in the playlist but not the thread: list them and ask before each `remove`; someone's deleted link may still be a song worth keeping.
5. Show the resulting order and go to **Updating the Slack reply**.

## Updating the Slack reply

When the edited playlist is a weekly one (its title looks like `{NAME} – week of {DATE}`), the thread has a reply whose track order is now stale. After the playlist change, and **before** looking anything up in Slack:

1. **Ask the user** whether they want a new message in the thread with the updated tracklist.
2. **If yes**: find the bot's reply in `SLACK_CHANNEL_ID` whose first line starts with `🎧 This week's playlist:` and contains this playlist's ID (if it can't be found, say so and fall back to "if no"). Post a new reply in that thread, in the same format as the original but starting with `🎧 Updated playlist:` (never the original marker), with the new order and the "_This is an automated message._" last line.
3. **If no**: don't touch Slack. Put the updated tracklist (Artist – Title, playlist order) in your answer as a copy-pasteable block so the user can edit the old reply themselves.

The Slack connection cannot edit a sent message, so never try to update the original reply directly.

## Quota

Each `insert`, `remove` or `move` costs 50 API units (the daily default is 10,000); `list` costs 1 per 50 tracks. `remove` and `move` also run a `list` internally.
