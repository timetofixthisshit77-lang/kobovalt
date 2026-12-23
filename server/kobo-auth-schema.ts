import {
  mysqlTable,
  varchar,
  text,
  boolean,
  timestamp,
  index,
  uniqueIndex,
  int,
} from "drizzle-orm/mysql-core";

export const authUsers = mysqlTable("auth_users", {
  id: varchar("id", { length: 64 }).primaryKey(),
  name: text("name").notNull(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  role: varchar("role", { length: 16 }).notNull().default("user"),
  emailVerified: boolean("emailVerified").notNull().default(false),
  image: text("image"),
  username: varchar("username", { length: 64 }).unique(),
  displayUsername: varchar("displayUsername", { length: 64 }),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow().onUpdateNow(),
});
export const authSessions = mysqlTable(
  "auth_sessions",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    expiresAt: timestamp("expiresAt").notNull(),
    token: varchar("token", { length: 255 }).notNull().unique(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow().onUpdateNow(),
    ipAddress: varchar("ipAddress", { length: 255 }),
    userAgent: text("userAgent"),
    userId: varchar("userId", { length: 64 })
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
  },
  t => [index("auth_sessions_userId_idx").on(t.userId)]
);
export const authAccounts = mysqlTable(
  "auth_accounts",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("accountId", { length: 255 }).notNull(),
    providerId: varchar("providerId", { length: 128 }).notNull(),
    userId: varchar("userId", { length: 64 })
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    accessToken: text("accessToken"),
    refreshToken: text("refreshToken"),
    idToken: text("idToken"),
    accessTokenExpiresAt: timestamp("accessTokenExpiresAt"),
    refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow().onUpdateNow(),
  },
  t => [index("auth_accounts_userId_idx").on(t.userId)]
);
export const authVerifications = mysqlTable(
  "auth_verifications",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    identifier: varchar("identifier", { length: 255 }).notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expiresAt").notNull(),
    createdAt: timestamp("createdAt").notNull().defaultNow(),
    updatedAt: timestamp("updatedAt").notNull().defaultNow().onUpdateNow(),
  },
  t => [index("auth_verifications_identifier_idx").on(t.identifier)]
);
export const authUserPhones = mysqlTable("auth_user_phones", {
  userId: varchar("userId", { length: 64 })
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  phone: varchar("phone", { length: 16 }).notNull().unique(),
});
export const authRuntimeSecrets = mysqlTable("auth_runtime_secrets", {
  name: varchar("name", { length: 64 }).primaryKey(),
  value: varchar("value", { length: 128 }).notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
});
