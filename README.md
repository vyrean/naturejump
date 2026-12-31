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

Tautropfen wandern nach jedem Run ins dauerhafte Guthaben, Sonnenstrahlen zählen dreifach. Drei Garten-Quests geben Extra-Tautropfen, ihr Stand steht im Gewächshaus.
Im Gewächshaus lassen sich damit vier weitere Skins und drei Tageszeiten freischalten. Sie ändern nur Aussehen und Partikel, nicht die Physik. Namen, Preise und Farben stehen in den Tabellen `SKINS` und `THEMES`.
Guthaben und Quests liegen als `naturejump.garden` im `localStorage`, gelten also nur für diesen Browser. Quests und Belohnungen stehen in der Tabelle `QUESTS`.

Sprunghöhe, Tempo und Freischalthöhen stehen als Konstanten oben in `game.js`.
