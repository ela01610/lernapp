# Lernapp – fürs Wirtschaftsstudium (iPad)

Web-App für BWL, VWL, Marketing und jedes andere Fach. Läuft in Safari auf dem iPad und lässt sich wie eine echte App auf den Home-Bildschirm legen. Gehostet kostenlos über **GitHub Pages**.

## Funktionen

- **Upload**: PDF, PowerPoint (.pptx), Word (.docx), Fotos/Bilder (PNG, JPG, HEIC). Mehrere Dateien → eine Lerneinheit.
- **KI-Analyse** (Claude): genaue Zusammenfassung mit Gliederung, Definitionen, Formeln, erklärten Grafiken, „Merke“-Boxen und prüfungsrelevanten Punkten.
- **Zusammenfassungen lesen** mit Inhaltsverzeichnis und einstellbarer Schriftgröße.
- **Karteikarten**: antippen → Antwort, **nach rechts wischen = gewusst, nach links = nicht gewusst** (umstellbar). Falsche Karten kommen in derselben Runde wieder, bis du sie weißt. Wiederholungsplan in Fächern (1 Tag, 3 Tage, 1 Woche, 2 Wochen, 1 Monat).
- **Fragen üben**: Multiple Choice mit Erklärung und offene Fragen mit KI-Bewertung (Punkte und was fehlt).
- **Testprüfung** mit Zeitlimit, MC- und offenen Fragen (aus dem Pool oder neu von der KI erstellt). Danach: Punkte, Note als Richtwert, **„Das musst du noch genauer lernen“**, Stärken und alle Fragen im Detail. Schwachstellen lassen sich direkt mit Karteikarten üben oder in den Lernplan einplanen.
- **Lernplan**: Prüfungstermine und Lernaufwand pro Fach, Lerntage und Uhrzeiten wählen → die App verteilt die Einheiten, mit Wiederholungstagen vor jeder Prüfung.
- **Kalender-Abo**: Der Plan wird als `lernplan.ics` in dieses Repository geschrieben, die App zeigt einen `webcal://`-Link zum Abonnieren in Apple Kalender, Google oder Outlook. Änderungen werden automatisch übertragen.
- Offline nutzbar (außer KI-Funktionen), Sicherung als JSON exportieren/importieren.

## Lernmaterial ohne KI-Schlüssel (empfohlen)

Du brauchst **keinen** API-Schlüssel. Das Lernmaterial erstellst du im Claude-Chat (über dein Claude-Abo):

1. In der Lernapp: **Upload & Fächer → Fach + Namen wählen → „Auftrag für Claude kopieren“**.
2. In der Claude-App einen neuen Chat öffnen, Folien/PDFs/Fotos anhängen, Auftrag einfügen, senden.
3. Die Datei **Lernpaket.json** in der Dateien-App sichern und in der Lernapp unter „Lernpaket-Datei auswählen“ öffnen. Wenn Claude nur Text liefert: kopieren und bei „Stattdessen Text einfügen“ einfügen.

Offene Fragen in der Testprüfung bewertest du dann selbst anhand der Musterlösung (Punkte eintragen, das Ergebnis wird sofort neu berechnet).

Format eines Lernpakets (mehrere Pakete als Liste in einer Datei sind auch möglich):

```json
{"lernapp":"paket","version":1,"fach":"BWL","name":"Kapitel 3","quellen":["folien.pdf"],"topics":["…"],
 "summary":"# Markdown …",
 "flashcards":[{"q":"…","a":"…","topic":"…"}],
 "mc":[{"q":"…","options":["…","…","…","…"],"correct":0,"explanation":"…","topic":"…"}],
 "open":[{"q":"…","answer":"…","points":6,"topic":"…"}]}
```

## Einrichtung (einmalig, ca. 10 Minuten)

### 1. Repository anlegen
1. Auf github.com: **New repository**, z. B. `lernapp`, **Public**.
2. **Add file → Upload files**: alle Dateien und Ordner aus diesem Paket hochladen (`index.html`, `app.js`, `styles.css`, `sw.js`, `manifest.webmanifest`, `.nojekyll`, Ordner `icons`). → **Commit changes**.

### 2. GitHub Pages einschalten
**Settings → Pages → Source: Deploy from a branch → Branch: `main` / `(root)` → Save.**
Nach 1–2 Minuten ist die App unter `https://DEIN-NAME.github.io/lernapp/` erreichbar.

### 3. Auf dem iPad installieren
Link in **Safari** öffnen → Teilen-Symbol → **Zum Home-Bildschirm**.

### 4. KI-Schlüssel (optional)
Nur nötig, wenn die App Unterlagen selbst analysieren und offene Antworten automatisch bewerten soll.

1. Auf [console.anthropic.com](https://console.anthropic.com) Konto anlegen, Guthaben aufladen, unter **API Keys** einen Schlüssel erstellen.
2. In der App: **Einstellungen → KI** einfügen → „Verbindung testen“.

Der Schlüssel wird nur lokal auf dem iPad gespeichert. Abgerechnet wird pro Nutzung; eine normale Folien-Einheit kostet typischerweise wenige Cent bis ca. 30 Cent, je nach Umfang und Modell.

### 5. Kalender-Abo (optional, empfohlen)
1. github.com → Profilbild → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**
2. Repository access: **Only select repositories** → `lernapp`
3. Permissions → Repository permissions → **Contents: Read and write** → Generate → Token kopieren.
4. In der App: **Einstellungen → Kalender-Abo**: Benutzername, Repository-Name, Token → „Speichern & veröffentlichen“.
5. **Lernplan → „In Kalender abonnieren“** antippen.

## Datenschutz
- Unterlagen, Zusammenfassungen, Karten und Ergebnisse bleiben **nur auf dem iPad** (IndexedDB). Zur Analyse werden die Dateien direkt an die Anthropic-API geschickt.
- Nur der Lernplan (`lernplan.ics`) landet im Repository und ist bei einem öffentlichen Repository öffentlich lesbar.
- Tipp: regelmäßig **Einstellungen → Sicherung exportieren** (z. B. in iCloud Drive).

## Hinweise
- Alte Formate `.ppt` / `.doc` bitte vorher als `.pptx` / `.docx` oder PDF speichern.
- Sehr große Skripten (> ca. 90 Seiten oder > 18 MB) werden als Text gelesen; Grafiken gehen dabei verloren. Besser in Kapitel aufteilen.
- Während der Analyse die App geöffnet lassen (nicht in den Hintergrund wechseln).
