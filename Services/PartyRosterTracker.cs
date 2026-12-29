namespace BLUnion.Services;

// Hält die geladenen Spieler passend zur aktuellen Party: Automatisch geladene Einträge (Live-Sync,
// Party-Chat) verschwinden kurz nach dem Verlassen der Gruppe, von Hand hinzugefügte bleiben bis zum
// Entfernen in der Party-Übersicht. Ohne Spielzugriff, daher testbar (siehe PartyRosterTrackerTests).
public sealed class PartyRosterTracker
{
    // Beim Gebietswechsel ist die Party-Liste kurz unvollständig - ohne Wartezeit würden Einträge flackern.
    internal static readonly TimeSpan DepartureGracePeriod = TimeSpan.FromSeconds(10);

    private readonly ManualCodeSyncProvider syncProvider;
    private readonly Dictionary<string, DateTimeOffset> absentSince = new(StringComparer.Ordinal);
    private HashSet<string> namesOnOtherJob = new(StringComparer.Ordinal);

    public PartyRosterTracker(ManualCodeSyncProvider syncProvider)
    {
        this.syncProvider = syncProvider;
    }

    // Mitglied der aktuellen Party, dessen Job bekannt und nicht Blaumagier ist.
    public bool IsOnOtherJob(string characterName) => this.namesOnOtherJob.Contains(characterName);

    // Aufruf einmal pro Sekunde (siehe Plugin.OnFrameworkUpdate), auch ohne Live-Sync.
    public void Update(string? localPlayerName, IReadOnlyList<PartyMemberInfo> partyMembers, DateTimeOffset now)
    {
        // Ladebildschirm oder ausgeloggt: nichts entfernen und die Wartezeit danach neu beginnen.
        if (string.IsNullOrEmpty(localPlayerName))
        {
            this.absentSince.Clear();
            return;
        }

        this.namesOnOtherJob = partyMembers
            .Where(member => member.IsJobKnown && !member.IsBlueMage && member.Name != localPlayerName)
            .Select(member => member.Name)
            .ToHashSet(StringComparer.Ordinal);

        var presentNames = partyMembers.Select(member => member.Name).ToHashSet(StringComparer.Ordinal);

        foreach (var status in this.syncProvider.GetKnownPartyStatus())
        {
            var name = status.CharacterName;

            if (status.IsLocalPlayer)
            {
                // Eigener Eintrag eines anderen Charakters: nach dem Charakterwechsel veraltet.
                if (name != localPlayerName)
                    this.syncProvider.RemovePlayer(name);
                continue;
            }

            if (status.IsManual || presentNames.Contains(name))
            {
                this.absentSince.Remove(name);
                continue;
            }

            if (!this.absentSince.TryGetValue(name, out var since))
            {
                this.absentSince[name] = now;
            }
            else if (now - since >= DepartureGracePeriod)
            {
                this.syncProvider.RemovePlayer(name);
                this.absentSince.Remove(name);
            }
        }
    }
}
