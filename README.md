# Nature Jump

Gemütlicher Vertical-Platformer im Browser: Ein kleiner Moosgeist hüpft von der Blumenwiese bis in den Abendhimmel.
HTML5 Canvas, Vanilla JavaScript und CSS, ohne Build-Schritt und ohne externe Assets. Grafik und Klang entstehen komplett im Code.

**Starten:** `index.html` im Browser öffnen.

| Aktion | Steuerung |
| --- | --- |
| Bewegen | `←` `→`, `A` `D`, oder mit Finger bzw. Maus ziehen |
| Neigen (Handy, wählbar im Start- und Pausebildschirm) | Gerät nach links und rechts kippen |
| Start / Nochmal | `Leertaste` oder `Enter` |
| Pause | `P` oder `Esc` |
| Ton an/aus | `M` |

Auf Handys mit 120-Hz-Display zeichnet das Spiel standardmäßig 60 Bilder pro Sekunde, damit sie kühler bleiben. Der 120-Hz-Modus im Pausebildschirm schaltet auf die volle Bildrate um.

Tutorial-Hinweise lassen sich ebenfalls dort ausblenden. Auf jeder dornigen Ranke kann man einmal landen, die zweite Landung beendet den Run.

Die Neigungssteuerung braucht einen Bewegungssensor und eine über HTTPS geladene Seite. iOS fragt beim ersten Mal um Erlaubnis.

Punkte = erreichte Höhe in Metern + Bonus (Tautropfen 5, Sonnenstrahlen 15).

Bestäubungs-Combo: Pusteblumen, Pilze und Knospen nacheinander zu treffen erhöht einen Multiplikator bis ×3. Er gilt nur für Bonuspunkte, nicht für das Tautropfen-Guthaben. Blätter, Netze, Marienkäfer und Ranken halten die Combo. Das erste Holz verzeiht sie, das zweite beendet sie, ebenso die Wiese. Die Stufen stehen in `COMBO_FACTORS`.

Knospen (ab 120 m) blühen bei der ersten Landung auf, werden breiter und geben drei Tautropfen. In Spinnennetze (ab 350 m) sinkt man kurz ein, kann dabei zielen und fliegt 2,8-mal so hoch wie normal. Tagsüber sind sie Traumfänger in einer Mondsichel (`WEB_DAY`), in der Glühwürmchen-Nacht Netze in einem Blütenkranz (`WEB_NIGHT`). Die Werte stehen in `BUD` und `WEB`.

Bei etwa 2.000 m wartet in jedem Run ein Schmetterling, weitere erscheinen danach nur selten. Der Schmetterling funktioniert wie die Hummel, trägt aber dreimal so hoch (`FLIGHTS`, `BUTTERFLY_CHANCE`).

Auf 500, 1.000, 2.000, 3.000, 5.000 und 10.000 m stehen verzierte Meilensteine (Tabelle `MILESTONES`). Eine Blumengirlande hängt auf der größten bisher erreichten Höhe. Sie richtet sich nach Metern, nicht nach dem Punkte-Highscore.

Tautropfen wandern nach jedem Run ins dauerhafte Guthaben, Sonnenstrahlen zählen dreifach. Drei Garten-Quests geben Extra-Tautropfen, ihr Stand steht im Gewächshaus.
Im Gewächshaus lassen sich damit acht weitere Skins und drei Tageszeiten freischalten. Sie ändern nur Aussehen und Partikel, nicht die Physik. Namen, Preise und Farben stehen in den Tabellen `SKINS` und `THEMES`.
Guthaben und Quests liegen als `naturejump.garden` im `localStorage`, gelten also nur für diesen Browser. Quests und Belohnungen stehen in der Tabelle `QUESTS`.

Sprunghöhe, Tempo und Freischalthöhen stehen als Konstanten oben in `game.js`.
