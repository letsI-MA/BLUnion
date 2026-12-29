// Liest den Aufbau des Discord-Servers aus und speichert ihn lokal unter tools/discord/export/.
// Nur GET-Anfragen, am Server wird nichts verändert. Keine Mitgliederliste.
//
// Aufruf: node tools/discord/export-server.mjs   (Zugangsdaten in tools/discord/.env)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
process.loadEnvFile(path.join(directory, ".env"));

const { DISCORD_BOT_TOKEN: token, DISCORD_GUILD_ID: guildId } = process.env;
if (!token || !guildId) {
  console.error("DISCORD_BOT_TOKEN oder DISCORD_GUILD_ID fehlt in tools/discord/.env.");
  process.exit(1);
}

const CHANNEL_TYPES = { 0: "Text", 2: "Sprache", 4: "Kategorie", 5: "Ankündigungen", 13: "Bühne", 15: "Forum", 16: "Medien" };
const TYPES_WITH_MESSAGES = [0, 5];
const PERMISSION_VIEW_CHANNEL = 1n << 10n;
const PERMISSION_READ_HISTORY = 1n << 16n;
const PERMISSION_SEND_MESSAGES = 1n << 11n;

async function get(route) {
  for (;;) {
    const response = await fetch(`https://discord.com/api/v10${route}`, { headers: { Authorization: `Bot ${token}` } });
    const body = await response.json().catch(() => null);
    if (response.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, (body?.retry_after ?? 1) * 1000));
      continue;
    }
    return { ok: response.ok, status: response.status, body };
  }
}

const guild = await get(`/guilds/${guildId}`);
if (guild.status === 401) {
  console.error("Discord lehnt das Token ab. Bitte im Developer Portal ein neues erzeugen und in .env eintragen.");
  process.exit(1);
}
if (!guild.ok) {
  const application = await get("/applications/@me");
  const permissions = PERMISSION_VIEW_CHANNEL | PERMISSION_READ_HISTORY;
  console.error(`Der Bot hat keinen Zugriff auf den Server (HTTP ${guild.status}). Einladen mit reinen Leserechten:`);
  console.error(`https://discord.com/oauth2/authorize?client_id=${application.body?.id}&scope=bot&permissions=${permissions}&guild_id=${guildId}`);
  process.exit(1);
}

const [channels, roles, onboarding, welcomeScreen] = await Promise.all([
  get(`/guilds/${guildId}/channels`),
  get(`/guilds/${guildId}/roles`),
  get(`/guilds/${guildId}/onboarding`),
  get(`/guilds/${guildId}/welcome-screen`),
]);
for (const [name, result] of Object.entries({ Kanäle: channels, Rollen: roles })) {
  if (!result.ok) {
    console.error(`${name} konnten nicht gelesen werden (HTTP ${result.status}).`);
    process.exit(1);
  }
}

// Texte nur aus Kanälen, in denen @everyone nicht schreiben darf (Regeln, Ankündigungen) - normale
// Unterhaltungen bleiben außen vor. Die ID der @everyone-Rolle ist die Server-ID.
const everyonePermissions = BigInt(roles.body.find((role) => role.id === guildId).permissions);
function isReadOnlyForEveryone(channel) {
  const parent = channels.body.find((candidate) => candidate.id === channel.parent_id);
  const overwrite = (channel.permission_overwrites ?? parent?.permission_overwrites ?? []).find((entry) => entry.id === guildId);
  const effective = overwrite ? (everyonePermissions & ~BigInt(overwrite.deny)) | BigInt(overwrite.allow) : everyonePermissions;
  return (effective & PERMISSION_SEND_MESSAGES) === 0n && (effective & PERMISSION_VIEW_CHANNEL) !== 0n;
}

const messages = {};
const unreadable = [];
let hasEmptyContent = false;
for (const channel of channels.body.filter((entry) => TYPES_WITH_MESSAGES.includes(entry.type) && isReadOnlyForEveryone(entry))) {
  const result = await get(`/channels/${channel.id}/messages?limit=20`);
  if (!result.ok) {
    unreadable.push(channel.name);
    continue;
  }

  // Ohne Autor. Nur normale Nachrichten (0), keine Systemmeldungen wie Beitritte.
  messages[channel.name] = result.body
    .filter((message) => message.type === 0)
    .reverse()
    .map(({ content, embeds }) => ({ content, embeds }));
  hasEmptyContent ||= messages[channel.name].some(({ content, embeds }) => !content && embeds.length === 0);
}

const { name, description, features, preferred_locale, verification_level, rules_channel_id, system_channel_id } = guild.body;
const result = {
  guild: { name, description, features, preferred_locale, verification_level, rules_channel_id, system_channel_id },
  emojis: (guild.body.emojis ?? []).map((emoji) => emoji.name),
  roles: roles.body.sort((a, b) => b.position - a.position),
  channels: channels.body.sort((a, b) => a.position - b.position),
  onboarding: onboarding.ok ? onboarding.body : null,
  welcomeScreen: welcomeScreen.ok ? welcomeScreen.body : null,
  messages,
};

const outputPath = path.join(directory, "export", "server.json");
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, JSON.stringify(result, null, 2));

console.log(`${name}\n\nRollen: ${result.roles.map((role) => role.name).join(", ")}\n`);
const describe = (channel) => `${channel.name} [${CHANNEL_TYPES[channel.type] ?? channel.type}]${channel.topic ? ` - ${channel.topic}` : ""}`;
for (const channel of result.channels.filter((entry) => !entry.parent_id)) {
  console.log(describe(channel));
  for (const child of result.channels.filter((entry) => entry.parent_id === channel.id)) console.log(`  ${describe(child)}`);
}
if (unreadable.length > 0) console.log(`\nOhne Leserecht, Texte fehlen: ${unreadable.join(", ")}`);
if (hasEmptyContent) console.log('\nTexte sind leer: Im Developer Portal unter "Bot" den Schalter "Message Content Intent" einschalten.');
console.log(`\nGespeichert: ${outputPath}`);
