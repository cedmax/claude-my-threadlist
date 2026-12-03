#!/usr/bin/env node
// playlist.mjs — minimal YouTube Data API v3 client for the edit-playlist skill
// Env: YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN
// Every command prints a single JSON object to stdout.

const API = `https://www.googleapis.com/youtube/v3`;

const { YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN } = process.env;

const fail = (message, extra = {}) => {
  console.log(JSON.stringify({ ok: false, error: message, ...extra }));
  process.exit(1);
};

if (!YT_CLIENT_ID || !YT_CLIENT_SECRET || !YT_REFRESH_TOKEN) {
  fail(`Missing env vars: YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN`);
}

const getAccessToken = async () => {
  const res = await fetch(`https://oauth2.googleapis.com/token`, {
    method: `POST`,
    headers: { 'Content-Type': `application/x-www-form-urlencoded` },
    body: new URLSearchParams({
      client_id: YT_CLIENT_ID,
      client_secret: YT_CLIENT_SECRET,
      refresh_token: YT_REFRESH_TOKEN,
      grant_type: `refresh_token`,
    }),
  });
  const data = await res.json();
  if (!res.ok) fail(`Token refresh failed`, { details: data });
  return data.access_token;
};

const request = async (token, method, path, body) => {
  const res = await fetch(`${API}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': `application/json` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (res.status === 204) return { ok: true, status: 204, data: {} };
  const data = await res.json();
  return { ok: res.ok, status: res.status, data };
};

const playlistUrl = (id) => `https://www.youtube.com/playlist?list=${id}`;

// All items of a playlist, in playlist order
const items = async (token, playlistId) => {
  const all = [];
  let pageToken = ``;
  do {
    const page = pageToken ? `&pageToken=${pageToken}` : ``;
    const { ok, data } = await request(
      token,
      `GET`,
      `playlistItems?part=snippet&playlistId=${playlistId}&maxResults=50${page}`,
    );
    if (!ok) fail(`Playlist read failed: ${playlistId}`, { details: data });
    all.push(...(data.items ?? []));
    pageToken = data.nextPageToken ?? ``;
  } while (pageToken);
  return all
    .map((i) => ({
      itemId: i.id,
      position: i.snippet.position,
      videoId: i.snippet.resourceId.videoId,
      title: i.snippet.title,
      channel: i.snippet.videoOwnerChannelTitle ?? ``,
    }))
    .sort((a, b) => a.position - b.position);
};

const list = async (token, playlistId) => {
  const all = await items(token, playlistId);
  return { ok: true, playlistId, url: playlistUrl(playlistId), count: all.length, items: all };
};

// Insert a video at a 0-based position; omit position to append
const insert = async (token, playlistId, videoId, position) => {
  const snippet = {
    playlistId,
    resourceId: { kind: `youtube#video`, videoId },
    ...(position === undefined ? {} : { position }),
  };
  const { ok, data } = await request(token, `POST`, `playlistItems?part=snippet`, { snippet });
  if (!ok) fail(`Insert failed`, { details: data });
  return {
    ok: true,
    playlistId,
    url: playlistUrl(playlistId),
    videoId,
    position: data.snippet.position,
  };
};

// First playlist item matching a video ID
const findItem = async (token, playlistId, videoId) => {
  const match = (await items(token, playlistId)).find((i) => i.videoId === videoId);
  if (!match) fail(`Video ${videoId} is not in playlist ${playlistId}`);
  return match;
};

const remove = async (token, playlistId, videoId) => {
  const match = await findItem(token, playlistId, videoId);
  const { ok, data } = await request(token, `DELETE`, `playlistItems?id=${match.itemId}`);
  if (!ok) fail(`Remove failed`, { details: data });
  return { ok: true, playlistId, url: playlistUrl(playlistId), removed: match };
};

// Move a video already in the playlist to a 0-based position
const move = async (token, playlistId, videoId, position) => {
  const match = await findItem(token, playlistId, videoId);
  const { ok, data } = await request(token, `PUT`, `playlistItems?part=snippet`, {
    id: match.itemId,
    snippet: {
      playlistId,
      resourceId: { kind: `youtube#video`, videoId },
      position,
    },
  });
  if (!ok) fail(`Move failed`, { details: data });
  return {
    ok: true,
    playlistId,
    url: playlistUrl(playlistId),
    videoId,
    from: match.position,
    to: data.snippet.position,
  };
};

const usage = `Commands:
  list <playlistId>
  insert <playlistId> <videoId> [position]
  remove <playlistId> <videoId>
  move <playlistId> <videoId> <position>
Positions are 0-based.`;

const [command, ...args] = process.argv.slice(2);
if (!command) fail(usage);

const asPosition = (value) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) fail(`Position must be a non-negative integer, got "${value}"`);
  return n;
};

const token = await getAccessToken();
const out = (result) => console.log(JSON.stringify(result, null, 2));

switch (command) {
  case `list`:
    if (!args[0]) fail(usage);
    out(await list(token, args[0]));
    break;
  case `insert`:
    if (!args[0] || !args[1]) fail(usage);
    out(await insert(token, args[0], args[1], args[2] === undefined ? undefined : asPosition(args[2])));
    break;
  case `remove`:
    if (!args[0] || !args[1]) fail(usage);
    out(await remove(token, args[0], args[1]));
    break;
  case `move`:
    if (!args[0] || !args[1] || args[2] === undefined) fail(usage);
    out(await move(token, args[0], args[1], asPosition(args[2])));
    break;
  default:
    fail(`Unknown command "${command}".\n${usage}`);
}
