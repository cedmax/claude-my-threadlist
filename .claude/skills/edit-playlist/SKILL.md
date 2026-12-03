---
name: edit-playlist
description: Edits an existing YouTube playlist on the bot channel - list its tracks, insert a song at a position, remove a song, or move one. Takes a playlist link or ID and video links or IDs.
---

# Edit playlist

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

## Updating the Slack reply

When the edited playlist is a weekly one (its title looks like `{NAME} – week of {DATE}`), the thread it came from has a reply with the track order that is now stale. After the playlist change:

1. Find the thread in the channel `SLACK_CHANNEL_ID`: the bot's reply whose first line starts with `🎧 This week's playlist:` and contains this playlist's ID. Search by the playlist ID; if nothing turns up, say so and skip the rest.
2. Rebuild that reply's text with the new order from the post-change `list`: keep every line as it is and change only the track list (Artist – Title, playlist order).
3. The Slack connection cannot edit a sent message, so don't try. Give the user the rebuilt text to paste over the old reply themselves. If they'd rather not, offer to post it as a new reply in the same thread, starting with `🎧 Updated playlist:` (not the original marker), and only post on their yes.

## Quota

Each `insert`, `remove` or `move` costs 50 API units (the daily default is 10,000); `list` costs 1 per 50 tracks. `remove` and `move` also run a `list` internally.
