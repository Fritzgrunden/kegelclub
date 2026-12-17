/**
 * Erzeugt einen Link, mit dem der Betreiber-Zugang eingerichtet bzw. das Passwort neu gesetzt wird.
 *   npm run betreiber:link -- name@example.org          → lokale Datenbank
 *   npm run betreiber:link:prod -- name@example.org     → Live-Datenbank (.env.live)
 * Das Passwort tippt man selbst im Browser ein; es läuft nie durch dieses Skript.
 */
import "./load-env";
import { createOperatorSetupToken } from "../src/server/services/operator";
import { resetDbConnection } from "../src/server/db/client";

const username = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!username) {
  console.error("✖ Bitte die E-Mail-Adresse des Betreibers angeben.");
  process.exit(1);
}
const fallback = process.argv.includes("--prod") ? "https://kc-kegelclub.vercel.app" : "http://localhost:3000";
const base = (process.env.APP_URL || fallback).replace(/\/$/, "");

const token = await createOperatorSetupToken(username);
console.log(`\n✔ Einrichtungslink für Betreiber „${username}“ (48 Stunden gültig, einmal nutzbar):\n\n   ${base}/betreiber/einrichten?token=${token}\n`);
await resetDbConnection();
