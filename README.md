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

Die Neigungssteuerung braucht einen Bewegungssensor und eine über HTTPS geladene Seite. iOS fragt beim ersten Mal um Erlaubnis.

Punkte = erreichte Höhe in Metern + Bonus (Tautropfen 5, Sonnenstrahlen 15).

Sprunghöhe, Tempo und Freischalthöhen stehen als Konstanten oben in `game.js`.
