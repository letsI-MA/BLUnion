// Aufbau und Texte des Discord-Servers, angewendet von setup-server.mjs.

export const WELCOME = "👋・welcome";
export const ANNOUNCEMENTS = "📢・announcements";
export const DELETE_CATEGORY = "📚 RESOURCES";

const GROUP_FINDER_TOPIC = "Group Finder entries posted from the plugin. Read-only, reply in party-finder.";

export const CATEGORIES = [
  {
    name: "📌 INFO",
    channels: [
      { name: WELCOME, topic: "Start here: what BLUnion is, and the rules.", readOnly: true },
      { name: ANNOUNCEMENTS, topic: "New versions and other BLUnion news.", readOnly: true },
    ],
  },
  {
    name: "💬 COMMUNITY",
    channels: [
      { name: "💬・general", topic: "Chat about anything." },
      { name: "🔵・blue-mage-chat", topic: "Everything Blue Mage: spells, loadouts, Masked Carnivale." },
      { name: "🎮・party-finder", topic: "Look for a group, or answer a Group Finder entry." },
      { name: "📸・screenshots", topic: "Show off your Blue Mage moments." },
    ],
  },
  {
    name: "🌍 GROUP FINDER",
    channels: [
      { name: "🌍・europe", formerName: "europe", topic: `Chaos, Light. ${GROUP_FINDER_TOPIC}`, readOnly: true },
      { name: "🌎・north-america", formerName: "north-america", topic: `Aether, Crystal, Dynamis, Primal. ${GROUP_FINDER_TOPIC}`, readOnly: true },
      { name: "🌏・japan", formerName: "japan", topic: `Elemental, Gaia, Mana, Meteor. ${GROUP_FINDER_TOPIC}`, readOnly: true },
      { name: "🌏・oceania", formerName: "oceania", topic: `Materia. ${GROUP_FINDER_TOPIC}`, readOnly: true },
    ],
  },
  {
    name: "🛠️ BLUnion",
    channels: [
      { name: "💡・suggestions", topic: "Ideas for the plugin or the website." },
      { name: "🐛・bug-reports", topic: "Something broken? Tell us what you did, what happened, and your plugin version." },
      { name: "❓・support", topic: "Help with installing and using BLUnion, or an existing profile for your character." },
      { name: "🔧・development", topic: "Code, pull requests and technical questions." },
    ],
  },
  { name: "🔊 VOICE" },
];

export const MODERATOR = { name: "Moderator", color: 0xe8c547 };

export const SELF_ROLES = [
  {
    title: "Where do you play?",
    singleSelect: false,
    roles: [
      { name: "Europe", emoji: "🌍", color: 0x5b8dee, channel: "🌍・europe" },
      { name: "North America", emoji: "🌎", color: 0x5b8dee, channel: "🌎・north-america" },
      { name: "Japan", emoji: "🌏", color: 0x5b8dee, channel: "🌏・japan" },
      { name: "Oceania", emoji: "🌏", color: 0x5b8dee, channel: "🌏・oceania" },
    ],
  },
  {
    title: "Which languages do you speak?",
    singleSelect: false,
    roles: [
      { name: "English", emoji: "🇬🇧", color: 0 },
      { name: "Deutsch", emoji: "🇩🇪", color: 0 },
      { name: "Français", emoji: "🇫🇷", color: 0 },
      { name: "日本語", emoji: "🇯🇵", color: 0 },
    ],
  },
  {
    title: "What do you want to be pinged for?",
    singleSelect: false,
    roles: [
      { name: "Plugin Updates", emoji: "🔔", color: 0, description: "New BLUnion versions" },
      // Erwähnbar, damit Mitglieder in party-finder selbst danach fragen können.
      { name: "Looking for Group", emoji: "🎮", color: 0, description: "Someone needs Blue Mages", mentionable: true },
    ],
  },
];

const EMBED_COLOR = 0x5b8dee;

export function buildWelcomeMessage({ channelIds, honeypotId, isCommunity }) {
  // In der Vorschau gibt es neue Kanäle noch nicht - dann den Namen zeigen.
  const link = (name) => (channelIds[name] ? `<#${channelIds[name]}>` : `#${name}`);
  const honeypot = honeypotId ? `<#${honeypotId}>` : "#dont-do-it";

  const embeds = [
    {
      title: "Welcome to BLUnion",
      description: [
        "BLUnion is a Dalamud plugin that shows which Blue Mage spells you and your party are missing, and where to learn them.",
        "",
        "**Get it:** [Plugin and install guide](https://github.com/letsI-MA/BLUnion) · [Browser version](https://letsi-ma.github.io/BLUnion/)",
        "",
        `🎮 Find a group: ${link("🎮・party-finder")}`,
        `❓ Need help: ${link("❓・support")}`,
        `🐛 Found a bug: ${link("🐛・bug-reports")}`,
        ...(isCommunity ? ["🎭 Pick your region, languages and pings: <id:customize>"] : []),
      ].join("\n"),
      color: EMBED_COLOR,
    },
    {
      title: "Rules",
      description: [
        "1. Be kind. No harassment, hate speech or discrimination.",
        "2. No spam, advertising or NSFW content.",
        "3. Don't post other people's private information.",
        "4. Don't talk about plugins in the in-game chat.",
        "5. Don't publish profiles for characters that aren't yours. Report fake ones in " + link("❓・support") + ".",
        "",
        `⚠️ **Never post in ${honeypot}.** It's a trap for spam bots, and anyone who writes there gets removed automatically.`,
      ].join("\n"),
      color: EMBED_COLOR,
    },
    {
      title: "Good to know",
      description: "BLUnion is a fan project and not affiliated with Square Enix. Third-party tools are against the FINAL FANTASY XIV terms of service, so use them at your own risk.",
      color: EMBED_COLOR,
    },
  ];
  return { embeds, allowed_mentions: { parse: [] } };
}
