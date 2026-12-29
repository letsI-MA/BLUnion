using BLUnion.Models;
using BLUnion.Services;
using BLUnion.Tests.Fakes;
using Xunit;

namespace BLUnion.Tests;

public class PartyRosterTrackerTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 29, 12, 0, 0, TimeSpan.Zero);
    private static readonly PartyMemberInfo Me = new("Ich", "Raiden", 1, true, 80);
    private static readonly PartyMemberInfo Alice = new("Alice", "Raiden", 2, true, 80);

    private readonly ManualCodeSyncProvider provider;
    private readonly PartyRosterTracker tracker;

    public PartyRosterTrackerTests()
    {
        var spellData = new SpellDataService(new TestPluginLog());
        spellData.Load(Path.Combine(AppContext.BaseDirectory, "Fixtures", "SpellData"));
        this.provider = new ManualCodeSyncProvider(spellData);
        this.tracker = new PartyRosterTracker(this.provider);
        this.provider.PublishLocalStatus(Status("Ich") with { IsLocalPlayer = true });
    }

    private static PlayerSpellStatus Status(string name) => new() { CharacterName = name, LearnedSpellIds = [1] };

    private string[] Names => this.provider.GetKnownPartyStatus().Select(status => status.CharacterName).ToArray();

    private void UpdateAt(int seconds, params PartyMemberInfo[] members) =>
        this.tracker.Update("Ich", members, Start.AddSeconds(seconds));

    [Fact]
    public void AutomaticEntry_IsRemovedOnlyAfterGracePeriod()
    {
        this.provider.PublishPartyMemberStatus(Status("Alice"));

        this.UpdateAt(0, Me, Alice);
        this.UpdateAt(1, Me);
        this.UpdateAt(10, Me);
        Assert.Equal(["Ich", "Alice"], this.Names);

        this.UpdateAt(11, Me);
        Assert.Equal(["Ich"], this.Names);
    }

    [Fact]
    public void ReturningMember_RestartsGracePeriod()
    {
        this.provider.PublishPartyMemberStatus(Status("Alice"));

        this.UpdateAt(0, Me);
        this.UpdateAt(8, Me, Alice);
        this.UpdateAt(12, Me);

        Assert.Contains("Alice", this.Names);
    }

    [Fact]
    public void LoadingScreen_RemovesNothingAndRestartsGracePeriod()
    {
        this.provider.PublishPartyMemberStatus(Status("Alice"));

        this.UpdateAt(0, Me);
        this.tracker.Update(null, [], Start.AddSeconds(30));
        this.UpdateAt(31, Me);

        Assert.Contains("Alice", this.Names);
    }

    [Fact]
    public void ManualEntry_StaysEvenAfterLiveSyncUpdateAndDeparture()
    {
        this.provider.ImportCode(this.provider.ExportToCode(Status("Alice")));
        this.provider.PublishPartyMemberStatus(Status("Alice"));

        this.UpdateAt(0, Me, Alice);
        this.UpdateAt(1, Me);
        this.UpdateAt(60, Me);

        Assert.True(this.provider.GetKnownPartyStatus().Single(status => status.CharacterName == "Alice").IsManual);
    }

    [Fact]
    public void PartyChatImport_IsRemovedAfterDeparture_ButKeepsExistingManualFlag()
    {
        this.provider.ImportCode(this.provider.ExportToCode(Status("Bob")));
        foreach (var name in new[] { "Alice", "Bob" })
            this.provider.TryImportCode(this.provider.ExportToCode(Status(name)), _ => true, out _);

        this.UpdateAt(0, Me);
        this.UpdateAt(10, Me);

        Assert.Equal(["Ich", "Bob"], this.Names);
    }

    [Fact]
    public void JobChange_KeepsEntryAndMarksIt_UnknownJobDoesNot()
    {
        this.provider.PublishPartyMemberStatus(Status("Alice"));

        this.UpdateAt(0, Me, Alice with { IsBlueMage = false });
        Assert.True(this.tracker.IsOnOtherJob("Alice"));

        this.UpdateAt(60, Me, Alice with { IsBlueMage = false, IsJobKnown = false });
        Assert.False(this.tracker.IsOnOtherJob("Alice"));
        Assert.Contains("Alice", this.Names);

        this.UpdateAt(61, Me with { IsBlueMage = false }, Alice);
        Assert.False(this.tracker.IsOnOtherJob("Ich"));
    }

    [Fact]
    public void CharacterSwitch_RemovesPreviousOwnEntry()
    {
        this.tracker.Update("Zweitcharakter", [], Start);

        Assert.Empty(this.Names);
    }
}
