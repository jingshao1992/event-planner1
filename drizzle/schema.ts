import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, decimal, json } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Event plans table - stores all event planning proposals
 */
export const eventPlans = mysqlTable("event_plans", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  
  // Basic form data
  title: varchar("title", { length: 255 }).notNull(),
  eventType: varchar("eventType", { length: 100 }).notNull(),
  budget: decimal("budget", { precision: 12, scale: 2 }),
  attendeeCount: int("attendeeCount"),
  eventDate: timestamp("eventDate"),
  location: text("location"),
  // Optional company logo (data URL or external URL)
  logoUrl: text("logoUrl"),
  
  // Generated content modules (stored as JSON for flexibility)
  theme: json("theme").$type<{
    title: string;
    concept: string;
    keywords: string[];
    description: string;
  }>(),
  
  schedule: json("schedule").$type<Array<{
    time: string;
    activity: string;
    duration: string;
    notes?: string;
  }>>(),
  
  materials: json("materials").$type<Array<{
    category: string;
    items: Array<{
      name: string;
      quantity: number;
      unit: string;
      notes?: string;
    }>;
  }>>(),
  
  staffing: json("staffing").$type<Array<{
    role: string;
    count: number;
    responsibilities: string[];
    requirements?: string;
  }>>(),
  
  venue: json("venue").$type<{
    recommendations: Array<{
      name: string;
      type: string;
      capacity: string;
      features: string[];
      suitability: string;
    }>;
    requirements: string[];
  }>(),
  
  budgetBreakdown: json("budgetBreakdown").$type<Array<{
    category: string;
    items: Array<{
      name: string;
      cost: number;
      quantity: number;
      subtotal: number;
      notes?: string;
    }>;
    categoryTotal: number;
  }>>(),
  
  // Status and metadata
  status: mysqlEnum("status", ["draft", "generating", "completed"]).default("draft").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type EventPlan = typeof eventPlans.$inferSelect;
export type InsertEventPlan = typeof eventPlans.$inferInsert;

/**
 * Chat history table - stores AI conversation history for each plan
 */
export const chatHistory = mysqlTable("chat_history", {
  id: int("id").autoincrement().primaryKey(),
  planId: int("planId").notNull(),
  role: mysqlEnum("role", ["user", "assistant"]).notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ChatHistory = typeof chatHistory.$inferSelect;
export type InsertChatHistory = typeof chatHistory.$inferInsert;
