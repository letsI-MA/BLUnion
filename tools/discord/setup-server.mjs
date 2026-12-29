// Richtet den BLUnion-Discord-Server ein. Ohne Zusatz nur Vorschau, es wird nichts verändert:
//
//   node tools/discord/setup-server.mjs            Vorschau
//   node tools/discord/setup-server.mjs --apply    Ausführen
//
// Mehrfach aufrufbar: Bereits Erledigtes wird übersprungen. Die Rollenauswahl braucht die Community-Funktion,
// die nur ein Administrator einschalten kann - danach das Skript ein zweites Mal ausführen.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ANNOUNCEMENTS, CATEGORIES, DELETE_CATEGORY, MODERATOR, SELF_ROLES, WELCOME, buildWelcomeMessage } from "./server-layout.mjs";

const directory = path.dirname(fileURLToPath(import.meta.url));
process.loadEnvFile(path.join(directory, ".env"));
const { DISCORD_BOT_TOKEN: token, DISCORD_GUILD_ID: guildId } = process.env;
const isApply = process.argv.includes("--apply");

const TEXT = 0;
const CATEGORY = 4;
const ANNOUNCEMENT = 5;
const PERMISSIONS = {
  CREATE_INVITE: 1n << 0n, KICK: 1n << 1n, BAN: 1n << 2n, ADMINISTRATOR: 1n << 3n, MANAGE_CHANNELS: 1n << 4n,
  MANAGE_GUILD: 1n << 5n, VIEW_AUDIT_LOG: 1n << 7n, VIEW_CHANNEL: 1n << 10n, SEND_MESSAGES: 1n << 11n,
  MANAGE_MESSAGES: 1n << 13n, EMBED_LINKS: 1n << 14n, READ_HISTORY: 1n << 16n, MENTION_EVERYONE: 1n << 17n,
  MANAGE_ROLES: 1n << 28n, MANAGE_THREADS: 1n << 34n, CREATE_PUBLIC_THREADS: 1n << 35n,
  CREATE_PRIVATE_THREADS: 1n << 36n, SEND_IN_THREADS: 1n << 38n, MODERATE_MEMBERS: 1n << 40n,
};
const bits = (...names) => names.reduce((sum, name) => sum | PERMISSIONS[name], 0n);
// Discord lässt einen Bot nur Rechte vergeben oder entziehen, die er selbst hat.
const REQUIRED_PERMISSIONS = bits(...Object.keys(PERMISSIONS).filter((name) => name !== "ADMINISTRATOR"));
const MODERATOR_PERMISSIONS = bits("KICK", "BAN", "VIEW_AUDIT_LOG", "MANAGE_MESSAGES", "MANAGE_THREADS", "MODERATE_MEMBERS");
const WRITE_PERMISSIONS = bits("SEND_MESSAGES", "CREATE_PUBLIC_THREADS", "CREATE_PRIVATE_THREADS", "SEND_IN_THREADS");

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function api(method, route, body) {
  if (method !== "GET" && !isApply) throw new Error("Schreibzugriff in der Vorschau");
  for (;;) {
    const response = await fetch(`https://discord.com/api/v10${route}`, {
      method,
      headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    if (response.status === 204) return null;
    const json = await response.json().catch(() => null);
    if (response.status === 429) {
      const seconds = json?.retry_after ?? 1;
      if (seconds > 5) console.log(`  Discord bremst, warte ${Math.ceil(seconds)} Sekunden...`);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      continue;
    }
    if (!response.ok) throw new Error(`${method} ${route}: HTTP ${response.status} ${JSON.stringify(json)}`);
    return json;
  }
}

let stepCount = 0;
// Zeigt den Schritt an und führt ihn nur mit --apply aus. In der Vorschau ist das Ergebnis undefined.
async function step(text, action) {
  stepCount++;
  console.log(`${isApply ? "✔" : "•"} ${text}`);
  return isApply ? action() : undefined;
}

if (!token || !guildId) fail("DISCORD_BOT_TOKEN oder DISCORD_GUILD_ID fehlt in tools/discord/.env.");

const [me, guild, roles, channels] = await Promise.all([
  api("GET", "/users/@me"), api("GET", `/guilds/${guildId}`), api("GET", `/guilds/${guildId}/roles`), api("GET", `/guilds/${guildId}/channels`),
]).catch((error) => fail(`Der Server konnte nicht gelesen werden. ${error.message}`));

const botRole = roles.find((role) => role.tags?.bot_id === me.id);
const botPermissions = BigInt(botRole?.permissions ?? 0);
const hasPermissions = (botPermissions & PERMISSIONS.ADMINISTRATOR) !== 0n || (botPermissions & REQUIRED_PERMISSIONS) === REQUIRED_PERMISSIONS;
const authorizeUrl = `https://discord.com/oauth2/authorize?client_id=${me.id}&scope=bot&permissions=${REQUIRED_PERMISSIONS}&guild_id=${guildId}`;
if (isApply && !hasPermissions) fail(`Dem Bot fehlen Rechte, es wurde nichts verändert. Zuerst hier bestätigen:\n${authorizeUrl}`);

console.log(isApply ? `Richte "${guild.name}" ein:\n` : `VORSCHAU für "${guild.name}" - es wird nichts verändert:\n`);

// --- Sicherheit
if (guild.verification_level < 1 || guild.explicit_content_filter < 2 || guild.default_message_notifications !== 1) {
  await step("Sicherheit: bestätigte E-Mail nötig, Medienfilter für alle, Benachrichtigung nur bei Erwähnung", () =>
    api("PATCH", `/guilds/${guildId}`, {
      verification_level: Math.max(guild.verification_level, 1), explicit_content_filter: 2, default_message_notifications: 1,
    }));
}
const everyone = roles.find((role) => role.id === guildId);
if (BigInt(everyone.permissions) & PERMISSIONS.MENTION_EVERYONE) {
  await step("@everyone: darf nicht mehr alle anpingen", () =>
    api("PATCH", `/guilds/${guildId}/roles/${guildId}`, { permissions: String(BigInt(everyone.permissions) & ~PERMISSIONS.MENTION_EVERYONE) }));
}

// --- Rollen
const roleIds = {};
async function ensureRole({ name, color, mentionable = false }, options = {}) {
  const existing = roles.find((role) => role.name === name && !role.managed);
  const role = existing ?? await step(`Rolle anlegen: ${name}`, () =>
    api("POST", `/guilds/${guildId}/roles`, { name, color, mentionable, permissions: "0", ...options }));
  roleIds[name] = role?.id;
}
await ensureRole(MODERATOR, { permissions: String(MODERATOR_PERMISSIONS), hoist: true });
for (const role of SELF_ROLES.flatMap((prompt) => prompt.roles)) await ensureRole(role);

// --- Kategorien und Kanäle
const channelIds = {};
const readOnlyOverwrites = [
  { id: guildId, type: 0, allow: "0", deny: String(WRITE_PERMISSIONS) },
  { id: botRole?.id, type: 0, allow: String(bits("VIEW_CHANNEL", "SEND_MESSAGES", "EMBED_LINKS")), deny: "0" },
];
const isReadOnly = (channel) => {
  const overwrite = channel.permission_overwrites?.find((entry) => entry.id === guildId);
  return overwrite !== undefined && (BigInt(overwrite.deny) & PERMISSIONS.SEND_MESSAGES) !== 0n;
};

for (const [index, category] of CATEGORIES.entries()) {
  const existing = channels.find((channel) => channel.type === CATEGORY && channel.name === category.name);
  const parent = existing ?? await step(`Kategorie anlegen: ${category.name}`, () =>
    api("POST", `/guilds/${guildId}/channels`, { name: category.name, type: CATEGORY, position: index }));
  if (existing && existing.position !== index) {
    await step(`Kategorie einsortieren: ${category.name}`, () => api("PATCH", `/channels/${existing.id}`, { position: index }));
  }

  for (const [position, { name, formerName, topic, readOnly }] of (category.channels ?? []).entries()) {
    const current = channels.find((channel) => [TEXT, ANNOUNCEMENT].includes(channel.type) && [name, formerName].includes(channel.name));
    if (!current) {
      const created = await step(`Kanal anlegen: ${name}${readOnly ? " (nur lesen)" : ""}`, () =>
        api("POST", `/guilds/${guildId}/channels`, {
          name, type: TEXT, topic, position, parent_id: parent.id, ...(readOnly && { permission_overwrites: readOnlyOverwrites }),
        }));
      channelIds[name] = created?.id;
      continue;
    }

    channelIds[name] = current.id;
    const changes = {};
    const descriptions = [];
    if (current.name !== name) { changes.name = name; descriptions.push(`umbenennen in ${name}`); }
    if (!existing || current.parent_id !== existing.id) {
      changes.parent_id = parent?.id;
      changes.position = position;
      descriptions.push(`verschieben nach ${category.name}`);
    }
    if ((current.topic ?? "") !== topic) { changes.topic = topic; descriptions.push("Beschreibung setzen"); }
    if (readOnly && !isReadOnly(current)) { changes.permission_overwrites = readOnlyOverwrites; descriptions.push("nur lesen"); }
    if (descriptions.length > 0) await step(`${current.name}: ${descriptions.join(", ")}`, () => api("PATCH", `/channels/${current.id}`, changes));
  }
}

// --- Löschen: nur leere Kanäle, alles andere bleibt stehen
const doomedCategory = channels.find((channel) => channel.type === CATEGORY && channel.name === DELETE_CATEGORY);
if (doomedCategory) {
  let isEmpty = true;
  for (const channel of channels.filter((entry) => entry.parent_id === doomedCategory.id)) {
    const messages = channel.type === TEXT ? await api("GET", `/channels/${channel.id}/messages?limit=1`) : null;
    if (messages?.length !== 0) {
      isEmpty = false;
      console.log(`! ${channel.name} bleibt stehen: enthält Nachrichten oder ist kein Textkanal`);
      continue;
    }
    await step(`Löschen: ${channel.name}`, () => api("DELETE", `/channels/${channel.id}`));
  }
  if (isEmpty) await step(`Löschen: Kategorie ${DELETE_CATEGORY}`, () => api("DELETE", `/channels/${doomedCategory.id}`));
}

// --- Willkommensnachricht (die eigene wird aktualisiert statt doppelt gepostet)
const isCommunity = guild.features.includes("COMMUNITY");
const honeypotId = channels.find((channel) => channel.name === "dont-do-it")?.id;
const welcomeMessage = buildWelcomeMessage({ channelIds, honeypotId, isCommunity });
const knownMessages = channelIds[WELCOME] ? await api("GET", `/channels/${channelIds[WELCOME]}/messages?limit=50`) : [];
const ownMessage = knownMessages.find((message) => message.author.id === me.id);
const embedText = (embeds) => JSON.stringify(embeds.map(({ title, description }) => [title, description]));
if (!ownMessage) {
  await step(`Willkommensnachricht posten in ${WELCOME}`, () => api("POST", `/channels/${channelIds[WELCOME]}/messages`, welcomeMessage));
} else if (embedText(ownMessage.embeds) !== embedText(welcomeMessage.embeds)) {
  await step("Willkommensnachricht aktualisieren", () => api("PATCH", `/channels/${channelIds[WELCOME]}/messages/${ownMessage.id}`, welcomeMessage));
}

// --- Rollenauswahl (braucht Community)
if (isCommunity) {
  const announcements = channels.find((channel) => channel.id === channelIds[ANNOUNCEMENTS]);
  if (announcements?.type === TEXT) {
    await step(`${ANNOUNCEMENTS}: in echten Ankündigungskanal umwandeln`, () => api("PATCH", `/channels/${announcements.id}`, { type: ANNOUNCEMENT }));
  }

  const onboarding = await api("GET", `/guilds/${guildId}/onboarding`);
  if (!onboarding.enabled) {
    await step(`Rollenauswahl einrichten: ${SELF_ROLES.map((prompt) => prompt.title).join(" / ")}`, () => {
      // Discord verlangt für neue Einträge eigene IDs im Snowflake-Format.
      let nextId = (BigInt(Date.now()) - 1420070400000n) << 22n;
      const newId = () => String(nextId++);
      return api("PUT", `/guilds/${guildId}/onboarding`, {
        enabled: true,
        mode: 0,
        default_channel_ids: Object.values(channelIds),
        prompts: SELF_ROLES.map(({ title, singleSelect, roles: options }) => ({
          id: newId(), type: 0, title, single_select: singleSelect, required: false, in_onboarding: true,
          options: options.map(({ name, emoji, description, channel }) => ({
            id: newId(), title: name, description: description ?? null, emoji_name: emoji, emoji_id: null, emoji_animated: false,
            role_ids: [roleIds[name]], channel_ids: channel ? [channelIds[channel]] : [],
          })),
        })),
      });
    });
  }
}

// --- Dauerhafte Einladung, die in welcome landet statt im Honeypot
const invites = channelIds[WELCOME] && hasPermissions ? await api("GET", `/channels/${channelIds[WELCOME]}/invites`) : [];
const permanentInvite = invites.find((invite) => invite.max_age === 0 && invite.max_uses === 0)
  ?? await step(`Dauerhaften Einladungslink für ${WELCOME} erstellen`, () =>
    api("POST", `/channels/${channelIds[WELCOME]}/invites`, { max_age: 0, max_uses: 0, unique: true }));

console.log(stepCount === 0 ? "Alles schon erledigt." : `\n${stepCount} Schritte ${isApply ? "ausgeführt" : "geplant"}.`);
if (permanentInvite) console.log(`Einladungslink: https://discord.gg/${permanentInvite.code}`);
if (!isCommunity) console.log("Noch offen: Community einschalten, danach das Skript erneut ausführen (Rollenauswahl).");
if (!hasPermissions) console.log(`\nVor --apply muss der Bot mehr Rechte bekommen:\n${authorizeUrl}`);
if (!isApply) console.log(`\n--- Text für ${WELCOME} ---\n${welcomeMessage.embeds.map((embed) => `## ${embed.title}\n${embed.description}`).join("\n\n")}`);
