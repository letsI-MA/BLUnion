using BLUnion.Models;
using BLUnion.Services;
using Dalamud.Bindings.ImGui;

namespace BLUnion.UI;

public sealed partial class MainWindow
{
    private void DrawPartyOverviewTab()
    {
        this.DrawLastMessage();

        this.DrawSectionHeader(UiStrings.Get(UiStrings.Key.PartyOverviewHeader, this.displayLanguage));
        this.DrawImportCodeInput();
        DrawSectionGap();

        // Nach dem Eingabefeld, damit ein eben importierter Spieler sofort erscheint.
        var partyStatus = this.syncProvider.GetKnownPartyStatus();

        if (partyStatus.Count == 0)
        {
            this.DrawEmptyState(
                UiStrings.Format(UiStrings.Key.NoPlayerDataLoaded, this.displayLanguage, UiStrings.Get(UiStrings.Key.TabSettings, this.displayLanguage)),
                (UiStrings.Get(UiStrings.Key.DashboardGoToSettingsButton, this.displayLanguage), () => this.pendingActiveCategoryTabId = "TabSettings"));
            return;
        }

        var totalSpellCount = this.spellDataService.Spells.Count;

        const ImGuiTableFlags tableFlags =
            ImGuiTableFlags.Borders | ImGuiTableFlags.RowBg | ImGuiTableFlags.SizingStretchProp | ImGuiTableFlags.ScrollY;

        if (ImGui.BeginTable("PartyOverviewTable", 4, tableFlags, new System.Numerics.Vector2(0, ScrollingTableHeight)))
        {
            ImGui.TableSetupColumn(UiStrings.Get(UiStrings.Key.ColumnPlayer, this.displayLanguage));
            ImGui.TableSetupColumn(UiStrings.Get(UiStrings.Key.ColumnProgress, this.displayLanguage), ImGuiTableColumnFlags.WidthFixed, 100);
            // Dritte Spalte ohne eigene Überschrift (gleiches Muster wie die Icon-Spalte in
            // DrawComparisonTab/DrawSpellbookTab) - der Zellentext "X fehlend" ist als kompaktes
            // Badge bereits selbsterklärend, siehe Aufgabenstellung.
            ImGui.TableSetupColumn("", ImGuiTableColumnFlags.WidthFixed, 90);
            // Entfernen-Knopf, nur bei von Hand hinzugefügten Einträgen.
            ImGui.TableSetupColumn("", ImGuiTableColumnFlags.WidthFixed, 24);
            ImGui.TableSetupScrollFreeze(0, 1);
            ImGui.TableHeadersRow();

            foreach (var status in partyStatus)
                this.DrawPartyOverviewPlayerRow(status, totalSpellCount);

            ImGui.EndTable();
        }
    }

    // Zählt trotzdem im Vergleich mit - viele wechseln zwischendurch nur kurz den Job.
    private string AppendOtherJobSuffix(string text, string characterName) =>
        this.partyRosterTracker.IsOnOtherJob(characterName)
            ? text + UiStrings.Get(UiStrings.Key.OtherJobSuffix, this.displayLanguage)
            : text;

    // "allSpellIds minus LearnedSpellIds" direkt hier berechnet (siehe Aufgabenstellung: keine neue
    // Service-Methode nötig, PlayerSpellStatus.LearnedSpellIds ist bereits Teil von
    // GetKnownPartyStatus()) - analog zur bestehenden Fortschrittsberechnung in DrawStatusBar, nur
    // pro Party-Mitglied statt für den lokalen Spieler.
    private void DrawPartyOverviewPlayerRow(PlayerSpellStatus status, int totalSpellCount)
    {
        var missingSpells = this.spellDataService.Spells.Values
            .Where(s => !status.LearnedSpellIds.Contains(s.Id))
            .OrderBy(s => s.SpellbookOrder)
            .ToList();

        var name = status.CharacterName;
        if (status.IsLocalPlayer)
            name += UiStrings.Get(UiStrings.Key.YouSuffix, this.displayLanguage);
        if (status.IsManual)
            name += UiStrings.Get(UiStrings.Key.ManualEntrySuffix, this.displayLanguage);
        name = this.AppendOtherJobSuffix(name, status.CharacterName);

        ImGui.TableNextRow();

        ImGui.TableSetColumnIndex(0);
        // SpanFullWidth: die gesamte Zeile (nicht nur das Namens-Label) ist klickbar, siehe
        // Aufgabenstellung "Der Badge/die Zeile ist ... aufklappbar".
        // "###": die Zeile bleibt aufgeklappt, auch wenn sich der Zusatz hinter dem Namen ändert.
        var expanded = ImGui.TreeNodeEx(
            $"{name}###PartyOverviewNode{status.CharacterName}",
            ImGuiTreeNodeFlags.SpanFullWidth | ImGuiTreeNodeFlags.AllowItemOverlap);
        if (ImGui.IsItemHovered())
            ImGui.SetTooltip(name + this.FormatRelativeTimestamp(status.Timestamp));

        ImGui.TableSetColumnIndex(1);
        ImGui.TextUnformatted(UiStrings.Format(
            UiStrings.Key.StatusBarProgressFormat, this.displayLanguage, status.LearnedSpellIds.Count, totalSpellCount));

        ImGui.TableSetColumnIndex(2);
        ImGui.TextUnformatted(UiStrings.Format(
            UiStrings.Key.PartyOverviewMissingCountFormat, this.displayLanguage, missingSpells.Count));

        if (status.IsManual)
        {
            ImGui.TableSetColumnIndex(3);
            ImGui.PushStyleColor(ImGuiCol.Button, new System.Numerics.Vector4(0.75f, 0.2f, 0.2f, 0.45f));
            ImGui.PushStyleColor(ImGuiCol.ButtonHovered, new System.Numerics.Vector4(0.8f, 0.22f, 0.22f, 0.7f));
            ImGui.PushStyleColor(ImGuiCol.ButtonActive, new System.Numerics.Vector4(0.85f, 0.25f, 0.25f, 0.9f));
            var removeClicked = ImGui.SmallButton($"X##PartyOverviewRemove{status.CharacterName}");
            ImGui.PopStyleColor(3);
            if (removeClicked)
                this.syncProvider.RemovePlayer(status.CharacterName);
            if (ImGui.IsItemHovered())
                ImGui.SetTooltip(UiStrings.Get(UiStrings.Key.RemoveButton, this.displayLanguage));
        }

        if (!expanded)
            return;

        if (missingSpells.Count == 0)
        {
            ImGui.TableNextRow();
            ImGui.TableSetColumnIndex(0);
            this.DrawHintText(UiStrings.Get(UiStrings.Key.PartyOverviewNoMissingSpells, this.displayLanguage));
        }
        else
        {
            foreach (var spell in missingSpells)
            {
                ImGui.TableNextRow();
                ImGui.TableSetColumnIndex(0);
                this.DrawSpellIcon(spell.IconId);
                ImGui.SameLine();

                var label = this.GetSpellName(spell) + $"##PartyMissingSpell{status.CharacterName}_{spell.Id}";
                if (ImGui.Selectable(label, false, ImGuiSelectableFlags.SpanAllColumns))
                    this.JumpToSpellInSpellbook(spell.Id);
            }
        }

        ImGui.TreePop();
    }
}
