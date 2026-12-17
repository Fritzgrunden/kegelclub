import {
  pgTable,
  pgEnum,
  uuid,
  text,
  timestamp,
  date,
  integer,
  boolean,
  jsonb,
  primaryKey,
  index,
  uniqueIndex,
  customType,
  foreignKey,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => "bytea",
  fromDriver: (value) => Buffer.from(value),
});

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

/* ───────────── Enums ───────────── */

export const userStatusEnum = pgEnum("user_status", ["AUSSTEHEND", "AKTIV", "PASSIV", "INAKTIV"]);
export const eventKindEnum = pgEnum("event_kind", ["KEGELABEND", "EVENT"]);
export const eventTypeEnum = pgEnum("event_type", [
  "KEGELTOUR",
  "WEIHNACHTSFEIER",
  "SOMMERFEST",
  "VEREINSFEIER",
  "GEBURTSTAG",
  "AUSFLUG",
  "SONSTIGES",
]);
export const eventStatusEnum = pgEnum("event_status", ["GEPLANT", "ABGESAGT", "ABGESCHLOSSEN"]);
export const recurrenceEnum = pgEnum("recurrence", [
  "KEINE",
  "TAEGLICH",
  "WOECHENTLICH",
  "ZWEIWOECHENTLICH",
  "MONATLICH",
  "INDIVIDUELL",
  /** z. B. jeden 2. Freitag im Monat – siehe `monthWeek` und `weekday` der Serie. */
  "MONATLICH_WOCHENTAG",
]);
export const rsvpEnum = pgEnum("rsvp_status", ["ZUGESAGT", "ABGESAGT"]);
export const cashEntryKindEnum = pgEnum("cash_entry_kind", ["EINNAHME", "AUSGABE"]);
export const clubStatusEnum = pgEnum("club_status", ["AKTIV", "GESPERRT"]);

/* ───────────── Clubs ───────────── */

/**
 * Ein Kegelclub. Alle Daten gehören genau einem Club; Mitglieder sehen nur ihren eigenen Club.
 * Erreichbar unter `/<slug>/…`.
 */
export const clubs = pgTable("clubs", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Kurzname im Link, z. B. "kc-kugelschaden". */
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  status: clubStatusEnum("status").notNull().default("AKTIV"),
  /** Geheimer Teil des Einladungslinks; neu erzeugen macht alte Links ungültig. */
  inviteCode: text("invite_code")
    .notNull()
    .unique()
    .$defaultFn(() => newSecretCode()),
  /** Akzentfarbe aus `ACCENT_COLORS` (lib/club-theme). */
  accentColor: text("accent_color").notNull().default("messing"),
  /** Logo in drei Größen (Bild-IDs), null = Kegel-Motiv. */
  logo: jsonb("logo").$type<ClubLogo>(),
  cashEnabled: boolean("cash_enabled").notNull().default(true),
  statsEnabled: boolean("stats_enabled").notNull().default(true),
  eventsEnabled: boolean("events_enabled").notNull().default(true),
  createdAt: createdAt(),
});

/** Bild-IDs des Club-Logos: groß (App), klein (Handy-Symbol), mit Rand (Android „maskable“, iPhone). */
export interface ClubLogo {
  large: string;
  small: string;
  maskable: string;
}

/** Zufälliger, nicht erratbarer Code für Einladungs- und Gründungslinks. */
export function newSecretCode() {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
}

/** Gründungslinks von Fritz: jeder Code gründet genau einen Club. */
export const foundingCodes = pgTable("founding_codes", {
  code: text("code").primaryKey(),
  note: text("note"),
  createdAt: createdAt(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  clubId: uuid("club_id").references(() => clubs.id, { onDelete: "set null" }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

/** Zugehörigkeit zu einem Club; wird der Club gelöscht, verschwinden seine Daten mit. */
const clubId = () =>
  uuid("club_id")
    .notNull()
    .references(() => clubs.id, { onDelete: "cascade" });

/* ───────────── Benutzer & Authentifizierung ───────────── */

/** Ein Konto gehört genau einem Club; dieselbe E-Mail darf es in mehreren Clubs geben. */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clubId: clubId(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    status: userStatusEnum("status").notNull().default("AUSSTEHEND"),
    passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_club_email_idx").on(t.clubId, t.email)],
);

export const images = pgTable("images", {
  id: uuid("id").primaryKey().defaultRandom(),
  clubId: clubId(),
  uploadedById: uuid("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
  mimeType: text("mime_type").notNull(),
  data: bytea("data").notNull(),
  createdAt: createdAt(),
});

export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  nickname: text("nickname"),
  birthday: date("birthday", { mode: "string" }),
  phone: text("phone"),
  avatarImageId: uuid("avatar_image_id").references(() => images.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
});

/**
 * Rollen mit frei wählbaren Rechten. MITGLIED und ADMIN sind Systemrollen (nicht löschbar),
 * weitere Rollen legt der Admin selbst an. Der Schlüssel neuer Rollen ist eine zufällige ID.
 */
export const roles = pgTable(
  "roles",
  {
    clubId: clubId(),
    key: text("key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    permissions: text("permissions").array().notNull().default([]),
    isSystem: boolean("is_system").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.clubId, t.key] })],
);

/** Mehrere Rollen pro Benutzer möglich (z. B. Admin + Kassenwart). MITGLIED gilt implizit für alle. */
export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clubId: clubId(),
    role: text("role").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.role] }),
    foreignKey({ columns: [t.clubId, t.role], foreignColumns: [roles.clubId, roles.key], name: "user_roles_club_role_fk" })
      .onDelete("cascade")
      .onUpdate("cascade"),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256-Hash des Session-Tokens; das Token selbst wird nie gespeichert. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
});

/** Web-Push-Abo eines Geräts. Ein Benutzer kann mehrere Geräte haben. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

/* ───────────── Termine ───────────── */

/** Regel einer wiederkehrenden Terminserie. Einzeltermine liegen in `events`. */
export const eventSeries = pgTable("event_series", {
  id: uuid("id").primaryKey().defaultRandom(),
  clubId: clubId(),
  kind: eventKindEnum("kind").notNull(),
  eventType: eventTypeEnum("event_type"),
  title: text("title").notNull(),
  description: text("description"),
  location: text("location"),
  startDate: date("start_date", { mode: "string" }).notNull(),
  startTime: text("start_time").notNull(),
  recurrence: recurrenceEnum("recurrence").notNull(),
  intervalDays: integer("interval_days"),
  /** Bei MONATLICH_WOCHENTAG: der wievielte im Monat (1–4, 5 = letzter) … */
  monthWeek: integer("month_week"),
  /** … und welcher Wochentag (0 = Sonntag … 6 = Samstag). */
  weekday: integer("weekday"),
  endDate: date("end_date", { mode: "string" }),
  /** Zu-/Absagen bis so viele Stunden vor Beginn; null = keine Frist. Wird an neue Serientermine vererbt. */
  rsvpDeadlineHours: integer("rsvp_deadline_hours"),
  imageId: uuid("image_id").references(() => images.id, { onDelete: "set null" }),
  createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Ein konkreter Termin – Kegelabend oder Event. Gehört optional zu einer Serie. */
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clubId: clubId(),
    seriesId: uuid("series_id").references(() => eventSeries.id, { onDelete: "set null" }),
    /** Ursprüngliches Datum innerhalb der Serie (bleibt auch bei Verschiebung erhalten). */
    seriesDate: date("series_date", { mode: "string" }),
    kind: eventKindEnum("kind").notNull(),
    eventType: eventTypeEnum("event_type"),
    title: text("title").notNull(),
    description: text("description"),
    location: text("location"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    status: eventStatusEnum("status").notNull().default("GEPLANT"),
    /** Zu-/Absagen bis so viele Stunden vor Beginn; null = keine Frist. */
    rsvpDeadlineHours: integer("rsvp_deadline_hours"),
    /** Wann die Erinnerung „Morgen ist … – sagst du zu?“ verschickt wurde (verhindert Doppelversand). */
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    imageId: uuid("image_id").references(() => images.id, { onDelete: "set null" }),
    /** true, sobald dieser Serientermin einzeln geändert wurde – Serienänderungen überschreiben ihn dann nicht mehr. */
    isDetached: boolean("is_detached").notNull().default(false),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("events_club_starts_at_idx").on(t.clubId, t.startsAt),
    uniqueIndex("events_series_date_idx").on(t.seriesId, t.seriesDate),
  ],
);

/**
 * Rückmeldung eines Mitglieds. Kein Datensatz = aktive Mitglieder gelten als zugesagt
 * (passive Mitglieder zählen erst, wenn sie selbst zusagen).
 */
export const eventParticipations = pgTable(
  "event_participations",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: rsvpEnum("status").notNull(),
    /** Optionaler Hinweis, z. B. „komme 30 Min. später“. */
    note: text("note"),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.userId] })],
);

/* ───────────── Strafen ───────────── */

export const penaltyTypes = pgTable("penalty_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  clubId: clubId(),
  name: text("name").notNull(),
  description: text("description"),
  amountCents: integer("amount_cents").notNull(),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const penalties = pgTable(
  "penalties",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clubId: clubId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    penaltyTypeId: uuid("penalty_type_id").references(() => penaltyTypes.id, { onDelete: "restrict" }),
    /** Nur bei „sonstiger Strafe“ ohne Katalogeintrag gesetzt. */
    customLabel: text("custom_label"),
    /** Gesamtbetrag zum Zeitpunkt der Vergabe (Katalogpreise können sich später ändern) – schon mal `quantity`. */
    amountCents: integer("amount_cents").notNull(),
    /** Wie oft die Strafe passiert ist, z. B. 3× Gosse. */
    quantity: integer("quantity").notNull().default(1),
    /** Teil des Betrags, der mit Guthaben (Auslagen des Mitglieds) verrechnet wurde – der Rest ist bar zu zahlen. */
    creditCents: integer("credit_cents").notNull().default(0),
    date: date("date", { mode: "string" }).notNull(),
    eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
    comment: text("comment"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("penalties_user_idx").on(t.userId), index("penalties_club_idx").on(t.clubId)],
);

/* ───────────── Kasse ───────────── */

/**
 * Kassenbuch: Einnahmen und Ausgaben, die nicht schon als Strafe erfasst sind (Monatsbeiträge sind Strafen).
 * Eine Ausgabe mit `paidByUserId` hat ein Mitglied aus eigener Tasche ausgelegt: Sie verändert
 * den Kassenstand nicht, sondern wird dem Mitglied als Guthaben gutgeschrieben.
 */
export const cashEntries = pgTable(
  "cash_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clubId: clubId(),
    kind: cashEntryKindEnum("kind").notNull(),
    amountCents: integer("amount_cents").notNull(),
    description: text("description").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    paidByUserId: uuid("paid_by_user_id").references(() => users.id, { onDelete: "restrict" }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("cash_entries_club_date_idx").on(t.clubId, t.date), index("cash_entries_paid_by_idx").on(t.paidByUserId)],
);

/* ───────────── Einstellungen ───────────── */

export const settings = pgTable(
  "settings",
  {
    clubId: clubId(),
    key: text("key").notNull(),
    value: text("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.clubId, t.key] })],
);

/** Schlüssel einer Rolle (MITGLIED, KASSENWART, ADMIN oder ID einer selbst angelegten Rolle). */
export type Role = string;
export type UserStatus = (typeof userStatusEnum.enumValues)[number];
export type EventKind = (typeof eventKindEnum.enumValues)[number];
export type EventType = (typeof eventTypeEnum.enumValues)[number];
export type EventStatus = (typeof eventStatusEnum.enumValues)[number];
export type Recurrence = (typeof recurrenceEnum.enumValues)[number];
export type RsvpStatus = (typeof rsvpEnum.enumValues)[number];
export type CashEntryKind = (typeof cashEntryKindEnum.enumValues)[number];
export type ClubStatus = (typeof clubStatusEnum.enumValues)[number];
export type Club = typeof clubs.$inferSelect;

/* ───────────── Betreiber (Fritz) – unabhängig von allen Clubs ───────────── */

export const operators = pgTable("operators", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Anmeldename: die E-Mail-Adresse, klein geschrieben. */
  username: text("username").notNull().unique(),
  /** Leer, bis das Passwort über den Einrichtungslink gesetzt wurde. */
  passwordHash: text("password_hash"),
  /** Hash des Einrichtungs-/Zurücksetzen-Links (einmal nutzbar). */
  setupTokenHash: text("setup_token_hash"),
  setupExpiresAt: timestamp("setup_expires_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const operatorSessions = pgTable("operator_sessions", {
  /** SHA-256-Hash des Tokens. */
  id: text("id").primaryKey(),
  operatorId: uuid("operator_id")
    .notNull()
    .references(() => operators.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

export type Operator = typeof operators.$inferSelect;
