import { eq, desc, and } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  InsertUser,
  users,
  eventPlans,
  InsertEventPlan,
  EventPlan,
  chatHistory,
  InsertChatHistory,
  ChatHistory,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

// 简单的内存数据存储，用于本地开发时在没有数据库的情况下体验完整功能。
const inMemory = {
  plans: [] as EventPlan[],
  chat: [] as ChatHistory[],
  nextPlanId: 1,
  nextChatId: 1,
};

const isDev = process.env.NODE_ENV === "development";

export async function getDb() {
  // 本地开发默认不连接真实数据库，走内存模式，避免必须启动 MySQL。
  if (isDev) {
    return null;
  }

  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ========== User Operations ==========

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

// ========== Event Plan Operations ==========

export async function createEventPlan(plan: InsertEventPlan): Promise<EventPlan> {
  const db = await getDb();
  if (!db) {
    if (!isDev) {
      throw new Error("Database not available");
    }
    // 内存模式: 为本地开发提供无数据库的完整体验
    const now = new Date();
    const created: EventPlan = {
      id: inMemory.nextPlanId++,
      userId: plan.userId,
      title: plan.title,
      eventType: plan.eventType,
      budget: (plan as any).budget ?? null,
      attendeeCount: plan.attendeeCount ?? null,
      eventDate: (plan as any).eventDate ?? null,
      location: (plan as any).location ?? null,
      logoUrl: (plan as any).logoUrl ?? null,
      theme: (plan as any).theme ?? null,
      schedule: (plan as any).schedule ?? null,
      materials: (plan as any).materials ?? null,
      staffing: (plan as any).staffing ?? null,
      venue: (plan as any).venue ?? null,
      budgetBreakdown: (plan as any).budgetBreakdown ?? null,
      status: (plan as any).status ?? "draft",
      createdAt: now,
      updatedAt: now,
    };
    inMemory.plans.push(created);
    return created;
  }

  const result = await db.insert(eventPlans).values(plan);
  const insertedId = Number(result[0].insertId);

  const created = await db
    .select()
    .from(eventPlans)
    .where(eq(eventPlans.id, insertedId))
    .limit(1);
  if (!created[0]) throw new Error("Failed to retrieve created plan");

  return created[0];
}

export async function getEventPlanById(id: number, userId: number): Promise<EventPlan | undefined> {
  const db = await getDb();
  if (!db) {
    if (!isDev) return undefined;
    return inMemory.plans.find(p => p.id === id && p.userId === userId);
  }

  const result = await db
    .select()
    .from(eventPlans)
    .where(and(eq(eventPlans.id, id), eq(eventPlans.userId, userId)))
    .limit(1);

  return result[0];
}

export async function getUserEventPlans(userId: number): Promise<EventPlan[]> {
  const db = await getDb();
  if (!db) {
    if (!isDev) return [];
    return inMemory.plans
      .filter(p => p.userId === userId)
      .sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt));
  }

  return db
    .select()
    .from(eventPlans)
    .where(eq(eventPlans.userId, userId))
    .orderBy(desc(eventPlans.updatedAt));
}

export async function updateEventPlan(
  id: number,
  userId: number,
  updates: Partial<Omit<EventPlan, 'id' | 'userId' | 'createdAt'>>
): Promise<EventPlan | undefined> {
  const db = await getDb();
  if (!db) {
    if (!isDev) return undefined;
    const idx = inMemory.plans.findIndex(p => p.id === id && p.userId === userId);
    if (idx === -1) return undefined;
    const current = inMemory.plans[idx];
    const updated: EventPlan = {
      ...current,
      ...updates,
      id: current.id,
      userId: current.userId,
      createdAt: current.createdAt,
      updatedAt: new Date(),
    };
    inMemory.plans[idx] = updated;
    return updated;
  }

  await db
    .update(eventPlans)
    .set(updates)
    .where(and(eq(eventPlans.id, id), eq(eventPlans.userId, userId)));

  return getEventPlanById(id, userId);
}

export async function deleteEventPlan(id: number, userId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) {
    if (!isDev) return false;
    // 内存模式删除
    inMemory.chat = inMemory.chat.filter(c => c.planId !== id);
    const before = inMemory.plans.length;
    inMemory.plans = inMemory.plans.filter(p => !(p.id === id && p.userId === userId));
    return inMemory.plans.length < before;
  }

  // Delete associated chat history first
  await db.delete(chatHistory).where(eq(chatHistory.planId, id));

  // Delete the plan
  const result = await db
    .delete(eventPlans)
    .where(and(eq(eventPlans.id, id), eq(eventPlans.userId, userId)));

  return result[0].affectedRows > 0;
}

// ========== Chat History Operations ==========

export async function addChatMessage(message: InsertChatHistory): Promise<ChatHistory> {
  const db = await getDb();
  if (!db) {
    if (!isDev) {
      throw new Error("Database not available");
    }
    const now = new Date();
    const created: ChatHistory = {
      id: inMemory.nextChatId++,
      planId: message.planId,
      role: message.role,
      content: message.content,
      createdAt: now,
    };
    inMemory.chat.push(created);
    return created;
  }

  const result = await db.insert(chatHistory).values(message);
  const insertedId = Number(result[0].insertId);

  const created = await db
    .select()
    .from(chatHistory)
    .where(eq(chatHistory.id, insertedId))
    .limit(1);
  if (!created[0]) throw new Error("Failed to retrieve created message");

  return created[0];
}

export async function getChatHistory(planId: number): Promise<ChatHistory[]> {
  const db = await getDb();
  if (!db) {
    if (!isDev) return [];
    return inMemory.chat
      .filter(c => c.planId === planId)
      .sort((a, b) => Number(a.createdAt) - Number(b.createdAt));
  }

  return db
    .select()
    .from(chatHistory)
    .where(eq(chatHistory.planId, planId))
    .orderBy(chatHistory.createdAt);
}

export async function clearChatHistory(planId: number): Promise<void> {
  const db = await getDb();
  if (!db) {
    if (!isDev) return;
    inMemory.chat = inMemory.chat.filter(c => c.planId !== planId);
    return;
  }

  await db.delete(chatHistory).where(eq(chatHistory.planId, planId));
}
