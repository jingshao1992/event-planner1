import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(userId: number = 1): { ctx: TrpcContext } {
  const user: AuthenticatedUser = {
    id: userId,
    openId: "test-user",
    email: "test@example.com",
    name: "Test User",
    loginMethod: "manus",
    role: "user",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  };

  const ctx: TrpcContext = {
    user,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };

  return { ctx };
}

describe("plans router", () => {
  it("should create a new event plan", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const plan = await caller.plans.create({
      title: "测试活动",
      eventType: "企业年会",
      budget: "50000",
      attendeeCount: 100,
      eventDate: new Date("2025-12-31"),
      location: "北京某酒店",
    });

    expect(plan).toBeDefined();
    expect(plan.title).toBe("测试活动");
    expect(plan.eventType).toBe("企业年会");
    expect(plan.userId).toBe(ctx.user!.id);
    expect(plan.status).toBe("draft");
  });

  it("should list user's event plans", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // Create a plan first
    await caller.plans.create({
      title: "测试活动1",
      eventType: "团建活动",
    });

    const plans = await caller.plans.list();

    expect(Array.isArray(plans)).toBe(true);
    expect(plans.length).toBeGreaterThan(0);
    expect(plans[0]?.userId).toBe(ctx.user!.id);
  });

  it("should get a specific plan by id", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const created = await caller.plans.create({
      title: "测试活动2",
      eventType: "产品发布会",
    });

    const retrieved = await caller.plans.get({ id: created.id });

    expect(retrieved).toBeDefined();
    expect(retrieved?.id).toBe(created.id);
    expect(retrieved?.title).toBe("测试活动2");
  });

  it("should update a plan", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const created = await caller.plans.create({
      title: "原标题",
      eventType: "婚礼庆典",
    });

    const updated = await caller.plans.update({
      id: created.id,
      data: {
        title: "更新后的标题",
        status: "completed",
      },
    });

    expect(updated).toBeDefined();
    expect(updated?.title).toBe("更新后的标题");
    expect(updated?.status).toBe("completed");
  });

  it("should duplicate a plan", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const original = await caller.plans.create({
      title: "原方案",
      eventType: "音乐会/演出",
      budget: "100000",
    });

    const duplicated = await caller.plans.duplicate({ id: original.id });

    expect(duplicated).toBeDefined();
    expect(duplicated.title).toBe("原方案 (副本)");
    expect(duplicated.eventType).toBe(original.eventType);
    expect(duplicated.budget).toBe(original.budget);
    expect(duplicated.id).not.toBe(original.id);
  });

  it("should delete a plan", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const created = await caller.plans.create({
      title: "待删除方案",
      eventType: "其他活动",
    });

    const result = await caller.plans.delete({ id: created.id });

    expect(result.success).toBe(true);

    const retrieved = await caller.plans.get({ id: created.id });
    expect(retrieved).toBeUndefined();
  });
});

// Note: Chat router tests are skipped in unit tests as they require LLM API calls
// These features are tested through manual integration testing
