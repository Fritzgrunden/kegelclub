# Plan: Die App für mehrere Kegelclubs

Stand: 17.12.2026 · abgestimmt mit Fritz

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Aufbau | **Eine App, eine Datenbank für alle.** Jeder Club sieht nur seine eigenen Daten. |
| Club-Adresse | **Eigener Link pro Club**, z. B. `kc-kegelclub.vercel.app/kc-kugelschaden`. Später eigene Domain, evtl. Subdomains. |
| Konten | **Ein Konto pro Club.** Dieselbe E-Mail darf in zwei Clubs je ein eigenes Konto haben. |
| Neuer Club | Clubs legen sich **selbst** an, vorerst nur über einen **geheimen Gründungslink** von Fritz. Später per Schalter für alle offen. |
| Neue Mitglieder | **Einladungslink** des Clubs (z. B. per WhatsApp) **+ Freischaltung** durch den Club-Admin, wie heute. |
| Kosten | **Kostenlos.** Keine Bezahlfunktion. |
| Anpassen pro Club | **Name & Logo**, **Akzentfarbe**, **Strafkatalog-Vorlage** beim Start, **Funktionen an/aus** (z. B. Kasse, Statistik). |
| Betreiber (Fritz) | **Liste aller Clubs**, **Clubs sperren/löschen**, **Notfall: Admin-Passwort zurücksetzen**. **Keine Einsicht** in Strafen, Kasse und Mitgliederdaten fremder Clubs. |
| E-Mail | Erst einmal **ohne Mailversand**. Domain + Mails (≈ 1 €/Monat) richten wir später zusammen ein. |
| Rechtliches | **Erst einmal nur Bekannte.** Impressum, Datenschutzerklärung und Zustimmung beim Gründen werden vor dem öffentlichen Start geklärt. |
| „KC Kugelschaden“ | Wird **Club Nr. 1**. Alle Daten bleiben, alte Adresse und installierte Handy-Apps leiten automatisch weiter. |
| Vorgehen | **In Etappen**, jede einzeln live nutzbar. |

## Etappe 1 – Unterbau für mehrere Clubs ✔ (live seit 17.12.2026)

Ziel: Technisch können mehrere Clubs existieren. Für „KC Kugelschaden“ ändert sich nur die Adresse.

- Neue Tabelle `clubs`: Kurzname für den Link (`slug`), Name, Status (aktiv/gesperrt), Gründungsdatum.
  Logo, Farbe und Funktionen kommen erst in Etappe 3 dazu.
- Jede Club-Tabelle bekommt eine `club_id`: Benutzer, Rollen, Einstellungen, Terminserien, Termine,
  Strafkatalog, Strafen, Kassenbuch, Bilder.
  Profile, Sitzungen, Zu-/Absagen und Push-Abos hängen am Benutzer und damit indirekt am Club.
- E-Mail ist nur noch **pro Club** eindeutig. Rollen und Einstellungen gelten pro Club.
- Alle Seiten wandern unter `/[club]/…`. Die Anmeldung gilt nur für den Club im Link.
  Wer den Link eines anderen Clubs aufruft, wird nicht hineingelassen.
- Jede Datenbankabfrage filtert nach dem Club der angemeldeten Person (zentral im `Actor`).
  **Für jede Funktion gibt es Tests, dass Club A nichts von Club B sieht oder ändert.**
- Die Erinnerungen (Cron) laufen pro Club.
- Migration: Alle bestehenden Daten werden Club Nr. 1 „KC Kugelschaden“ zugeordnet.
  `/` und alle alten Pfade leiten auf `/kc-kugelschaden/…` weiter, also funktionieren auch
  installierte Handy-Apps und Lesezeichen weiter.

## Etappe 2 – Club gründen und Mitglieder einladen ✔

Gründungslink erzeugen: `npm run club:gruendungslink:prod -- "für Hans"` (einmal nutzbar).

- **Gründungsseite** `/gruenden?code=…`: Clubname, Wunsch-Link, Name, E-Mail und Passwort der
  ersten Admin-Person. Sie funktioniert nur mit gültigem Gründungslink von Fritz.
- Ein neuer Club startet mit:
  - Rollen Mitglied, Kassenwart und Admin,
  - Standard-Einstellungen,
  - **Strafkatalog-Vorlage** (inkl. „Monatsbeitrag“), die der Club anpassen kann.
- **Einladungslink** in der Verwaltung: teilen, kopieren, neu erzeugen (der alte wird ungültig).
  Wer sich darüber registriert, landet wie heute in „Freischaltung ausstehend“.
- Die freie Registrierung ohne Link entfällt.
- Hinweis in der Verwaltung, wenn ein Club nur eine Admin-Person hat.

## Etappe 3 – Clubs passen die App an ✔

- **Logo** hochladen (verkleinert gespeichert). Es erscheint in der App und als **App-Symbol auf dem Handy**.
- **Akzentfarbe** aus einer Auswahl gut lesbarer Farben (ersetzt das Messing-Gelb).
- **Funktionen an/aus**: Kasse, Statistik, Events. Ausgeschaltete Bereiche verschwinden aus
  Menü und Startseite.
- **Handy-App pro Club**: eigener Name, eigenes Symbol, Start direkt im eigenen Club.

## Etappe 4 – Betreiber-Bereich für Fritz ✔

Zugang einrichten bzw. Passwort vergessen: `npm run betreiber:link:prod -- betreiber` erzeugt einen Link (48 h, einmal nutzbar), über den man das Passwort selbst im Browser setzt.

- Eigener Zugang `/betreiber`, unabhängig von jedem Club-Konto.
- Er zeigt die **Liste aller Clubs**: Name, Link, Gründungsdatum, Anzahl Mitglieder, letzte Aktivität.
  Keine Strafen, keine Kasse, keine Mitgliederdaten.
- Club **sperren** (niemand kann sich mehr anmelden) und **löschen** (mit Sicherheitsabfrage,
  alle Daten weg).
- **Gründungslinks** erzeugen und widerrufen. Später ein Schalter „Gründen für alle offen“.
- **Notfall:** Für einen Admin eines Clubs einen Link zum Passwort-Zurücksetzen erzeugen.

## Später (nicht Teil der Etappen)

- **Domain + E-Mail-Versand:**
  - „Passwort vergessen“ per Mail,
  - Bestätigung der E-Mail beim Gründen,
  - Mail an Admins bei neuen Registrierungen,
  - optional Subdomains pro Club.
- **Öffentlicher Start:** Impressum, Datenschutzerklärung, Zustimmung beim Gründen,
  ggf. Vertrag zur Auftragsverarbeitung. Die Texte kommen von Fritz bzw. einem Generator,
  nicht von Claude als Rechtsberatung.
- **Speicherplatz:** Die kostenlose Neon-Datenbank hat 0,5 GB, und Bilder liegen in der Datenbank.
  Bei vielen Clubs beobachten und Bilder klein halten.

## Noch offen

- Kurzname im Link für euren Club: Vorschlag `kc-kugelschaden`.
