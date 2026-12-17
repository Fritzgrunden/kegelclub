/**
 * Erzeugt einen Gründungslink für einen neuen Club (einmal nutzbar).
 *   npm run club:gruendungslink -- "für Hans"          → lokale Datenbank
 *   npm run club:gruendungslink:prod -- "für Hans"     → Live-Datenbank (.env.live)
 */
import "./load-env";
import { createFoundingCode } from "../src/server/services/clubs";
import { resetDbConnection } from "../src/server/db/client";

const note = process.argv.slice(2).filter((a) => a !== "--prod").join(" ");
const fallback = process.argv.includes("--prod") ? "https://kc-kegelclub.vercel.app" : "http://localhost:3000";
const base = (process.env.APP_URL || fallback).replace(/\/$/, "");

const code = await createFoundingCode(note);
console.log(`\n✔ Gründungslink${note ? ` (${note})` : ""}:\n\n   ${base}/gruenden?code=${code}\n\nGilt für genau einen Club.`);
await resetDbConnection();
