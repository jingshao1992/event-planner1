import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { z } from "zod";
import {
  createEventPlan,
  getEventPlanById,
  getUserEventPlans,
  updateEventPlan,
  deleteEventPlan,
  addChatMessage,
  getChatHistory,
} from "./db";
import { invokeLLM } from "./_core/llm";
import { generateWordDocument } from "./exportWord";

// Zod schemas for validation
const eventPlanFormSchema = z.object({
  title: z.string().min(1),
  eventType: z.string().min(1),
  budget: z.string().optional(),
  attendeeCount: z.number().int().positive().optional(),
  eventDate: z.date().optional(),
  location: z.string().optional(),
});

const updatePlanSchema = z.object({
  title: z.string().optional(),
  eventType: z.string().optional(),
  budget: z.string().optional(),
  attendeeCount: z.number().int().positive().optional(),
  eventDate: z.date().optional(),
  location: z.string().optional(),
  logoUrl: z.string().nullable().optional(),
  theme: z.any().optional(),
  schedule: z.any().optional(),
  materials: z.any().optional(),
  staffing: z.any().optional(),
  venue: z.any().optional(),
  budgetBreakdown: z.any().optional(),
  status: z.enum(["draft", "generating", "completed"]).optional(),
});

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  plans: router({
    // Create a new event plan
    create: protectedProcedure
      .input(eventPlanFormSchema)
      .mutation(async ({ ctx, input }) => {
        const plan = await createEventPlan({
          userId: ctx.user.id,
          title: input.title,
          eventType: input.eventType,
          budget: input.budget || null,
          attendeeCount: input.attendeeCount || null,
          eventDate: input.eventDate || null,
          location: input.location || null,
          status: "draft",
        });
        return plan;
      }),

    // Get all plans for current user
    list: protectedProcedure.query(async ({ ctx }) => {
      return getUserEventPlans(ctx.user.id);
    }),

    // Get a specific plan by ID
    get: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ ctx, input }) => {
        return getEventPlanById(input.id, ctx.user.id);
      }),

    // Update a plan
    update: protectedProcedure
      .input(
        z.object({
          id: z.number(),
          data: updatePlanSchema,
        })
      )
      .mutation(async ({ ctx, input }) => {
        return updateEventPlan(input.id, ctx.user.id, input.data);
      }),

    // Delete a plan
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const success = await deleteEventPlan(input.id, ctx.user.id);
        return { success };
      }),

    // Duplicate a plan
    duplicate: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const original = await getEventPlanById(input.id, ctx.user.id);
        if (!original) throw new Error("Plan not found");

        const duplicated = await createEventPlan({
          userId: ctx.user.id,
          title: `${original.title} (副本)`,
          eventType: original.eventType,
          budget: original.budget,
          attendeeCount: original.attendeeCount,
          eventDate: original.eventDate,
          location: original.location,
          theme: original.theme,
          schedule: original.schedule,
          materials: original.materials,
          staffing: original.staffing,
          venue: original.venue,
          budgetBreakdown: original.budgetBreakdown,
          status: "draft",
        });
        return duplicated;
      }),
  }),

  chat: router({
    // Get chat history for a plan
    getHistory: protectedProcedure
      .input(z.object({ planId: z.number() }))
      .query(async ({ input }) => {
        return getChatHistory(input.planId);
      }),

    // Send a message and get AI response
    sendMessage: protectedProcedure
      .input(
        z.object({
          planId: z.number(),
          message: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        // Verify plan ownership
        const plan = await getEventPlanById(input.planId, ctx.user.id);
        if (!plan) throw new Error("Plan not found");

        // Save user message
        await addChatMessage({
          planId: input.planId,
          role: "user",
          content: input.message,
        });

        // Get chat history for context
        const history = await getChatHistory(input.planId);

        // Build context from plan data
        const planContext = `
活动策划方案信息:
- 标题: ${plan.title}
- 活动类型: ${plan.eventType}
- 预算: ${plan.budget || "未设定"}
- 参与人数: ${plan.attendeeCount || "未设定"}
- 活动日期: ${plan.eventDate ? new Date(plan.eventDate).toLocaleDateString('zh-CN') : "未设定"}
- 地点: ${plan.location || "未设定"}
${plan.theme ? `\n当前主题: ${JSON.stringify(plan.theme, null, 2)}` : ""}
${plan.schedule ? `\n当前流程: ${JSON.stringify(plan.schedule, null, 2)}` : ""}
${plan.materials ? `\n当前物料: ${JSON.stringify(plan.materials, null, 2)}` : ""}
${plan.staffing ? `\n当前人员配置: ${JSON.stringify(plan.staffing, null, 2)}` : ""}
${plan.venue ? `\n当前场地建议: ${JSON.stringify(plan.venue, null, 2)}` : ""}
${plan.budgetBreakdown ? `\n当前预算表: ${JSON.stringify(plan.budgetBreakdown, null, 2)}` : ""}
        `.trim();

        // Prepare messages for LLM
        const messages = [
          {
            role: "system" as const,
            content: `你是一位专业的活动策划助手。你的任务是帮助用户优化和完善活动策划方案。请基于用户提供的信息,给出专业、详细、可执行的建议。

${planContext}

请根据上述方案信息和用户的问题,提供专业的建议和优化方案。回答要具体、实用,并考虑实际执行的可行性。`,
          },
          ...history.slice(-10).map(msg => ({
            role: msg.role as "user" | "assistant",
            content: msg.content,
          })),
        ];

        // Get AI response
        const response = await invokeLLM({ messages });
        const responseContent = response.choices[0]?.message?.content;
        const assistantMessage = typeof responseContent === 'string' ? responseContent : "抱歉,我现在无法回答。";

        // Save assistant message
        await addChatMessage({
          planId: input.planId,
          role: "assistant",
          content: assistantMessage,
        });

        return { message: assistantMessage };
      }),
  }),

  export: router({
    // Export plan as Word document
    word: protectedProcedure
      .input(z.object({ planId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const plan = await getEventPlanById(input.planId, ctx.user.id);
        if (!plan) throw new Error("Plan not found");

        const buffer = await generateWordDocument(plan);
        const base64 = buffer.toString("base64");
        
        return {
          data: base64,
          filename: `${plan.title.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "_")}.docx`,
        };
      }),
  }),

  generate: router({
    // Generate all modules at once
    generateAll: protectedProcedure
      .input(z.object({ planId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const plan = await getEventPlanById(input.planId, ctx.user.id);
        if (!plan) throw new Error("Plan not found");

        // Update status to generating
        await updateEventPlan(input.planId, ctx.user.id, { status: "generating" });

        const planInfo = `
活动标题: ${plan.title}
活动类型: ${plan.eventType}
预算: ${plan.budget || "未设定"}
参与人数: ${plan.attendeeCount || "未设定"}
活动日期: ${plan.eventDate ? new Date(plan.eventDate).toLocaleDateString('zh-CN') : "未设定"}
地点: ${plan.location || "未设定"}
        `.trim();

        // Generate theme
        const themeResponse = await invokeLLM({
          messages: [
            {
              role: "system",
              content: "你是一位创意活动策划专家。请根据活动信息生成一个创意主题方案。",
            },
            {
              role: "user",
              content: `请为以下活动生成创意主题:\n\n${planInfo}\n\n请以JSON格式返回,包含: title(主题名称), concept(核心概念), keywords(关键词数组), description(详细描述)`,
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "theme",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  concept: { type: "string" },
                  keywords: { type: "array", items: { type: "string" } },
                  description: { type: "string" },
                },
                required: ["title", "concept", "keywords", "description"],
                additionalProperties: false,
              },
            },
          },
        });

        const themeContent = themeResponse.choices[0]?.message?.content;
        const theme = JSON.parse(typeof themeContent === 'string' ? themeContent : "{}");

        // Generate schedule
        const scheduleResponse = await invokeLLM({
          messages: [
            {
              role: "system",
              content: "你是一位活动流程规划专家。请根据活动信息生成详细的时间流程安排。",
            },
            {
              role: "user",
              content: `请为以下活动生成流程安排:\n\n${planInfo}\n主题: ${theme.title}\n\n请以JSON格式返回数组,每项包含: time(时间), activity(活动内容), duration(持续时长), notes(备注,可选)`,
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "schedule",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  items: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        time: { type: "string" },
                        activity: { type: "string" },
                        duration: { type: "string" },
                        notes: { type: "string" },
                      },
                      required: ["time", "activity", "duration"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["items"],
                additionalProperties: false,
              },
            },
          },
        });

        const scheduleContent = scheduleResponse.choices[0]?.message?.content;
        const schedule = JSON.parse(typeof scheduleContent === 'string' ? scheduleContent : '{"items":[]}').items;

        // Generate materials
        const materialsResponse = await invokeLLM({
          messages: [
            {
              role: "system",
              content: "你是一位活动物料管理专家。请根据活动信息生成详细的物料清单。",
            },
            {
              role: "user",
              content: `请为以下活动生成物料清单:\n\n${planInfo}\n主题: ${theme.title}\n\n请以JSON格式返回,按类别分组,每个类别包含: category(类别名), items(物品数组,每项包含name/quantity/unit/notes)`,
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "materials",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  categories: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        category: { type: "string" },
                        items: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              name: { type: "string" },
                              quantity: { type: "number" },
                              unit: { type: "string" },
                              notes: { type: "string" },
                            },
                            required: ["name", "quantity", "unit"],
                            additionalProperties: false,
                          },
                        },
                      },
                      required: ["category", "items"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["categories"],
                additionalProperties: false,
              },
            },
          },
        });

        const materialsContent = materialsResponse.choices[0]?.message?.content;
        const materials = JSON.parse(typeof materialsContent === 'string' ? materialsContent : '{"categories":[]}').categories;

        // Generate staffing
        const staffingResponse = await invokeLLM({
          messages: [
            {
              role: "system",
              content: "你是一位活动人员配置专家。请根据活动信息生成人员配置方案。",
            },
            {
              role: "user",
              content: `请为以下活动生成人员配置:\n\n${planInfo}\n主题: ${theme.title}\n\n请以JSON格式返回数组,每项包含: role(岗位), count(人数), responsibilities(职责数组), requirements(要求,可选)`,
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "staffing",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  roles: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        role: { type: "string" },
                        count: { type: "number" },
                        responsibilities: { type: "array", items: { type: "string" } },
                        requirements: { type: "string" },
                      },
                      required: ["role", "count", "responsibilities"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["roles"],
                additionalProperties: false,
              },
            },
          },
        });

        const staffingContent = staffingResponse.choices[0]?.message?.content;
        const staffing = JSON.parse(typeof staffingContent === 'string' ? staffingContent : '{"roles":[]}').roles;

        // Generate venue recommendations
        const venueResponse = await invokeLLM({
          messages: [
            {
              role: "system",
              content: "你是一位活动场地选择专家。请根据活动信息推荐合适的场地。",
            },
            {
              role: "user",
              content: `请为以下活动推荐场地:\n\n${planInfo}\n主题: ${theme.title}\n\n请以JSON格式返回,包含: recommendations(场地推荐数组,每项包含name/type/capacity/features/suitability), requirements(场地要求数组)`,
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "venue",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  recommendations: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        name: { type: "string" },
                        type: { type: "string" },
                        capacity: { type: "string" },
                        features: { type: "array", items: { type: "string" } },
                        suitability: { type: "string" },
                      },
                      required: ["name", "type", "capacity", "features", "suitability"],
                      additionalProperties: false,
                    },
                  },
                  requirements: { type: "array", items: { type: "string" } },
                },
                required: ["recommendations", "requirements"],
                additionalProperties: false,
              },
            },
          },
        });

        const venueContent = venueResponse.choices[0]?.message?.content;
        const venue = JSON.parse(typeof venueContent === 'string' ? venueContent : '{"recommendations":[],"requirements":[]}');

        // Generate budget breakdown
        const budgetResponse = await invokeLLM({
          messages: [
            {
              role: "system",
              content: "你是一位活动预算管理专家。请根据活动信息生成详细的预算分配表。",
            },
            {
              role: "user",
              content: `请为以下活动生成预算表:\n\n${planInfo}\n主题: ${theme.title}\n\n请以JSON格式返回,按类别分组,每个类别包含: category(类别), items(预算项数组,每项包含name/cost/quantity/subtotal/notes), categoryTotal(类别小计)`,
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "budget",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  categories: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        category: { type: "string" },
                        items: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              name: { type: "string" },
                              cost: { type: "number" },
                              quantity: { type: "number" },
                              subtotal: { type: "number" },
                              notes: { type: "string" },
                            },
                            required: ["name", "cost", "quantity", "subtotal"],
                            additionalProperties: false,
                          },
                        },
                        categoryTotal: { type: "number" },
                      },
                      required: ["category", "items", "categoryTotal"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["categories"],
                additionalProperties: false,
              },
            },
          },
        });

        const budgetContent = budgetResponse.choices[0]?.message?.content;
        const budgetBreakdown = JSON.parse(typeof budgetContent === 'string' ? budgetContent : '{"categories":[]}').categories;

        // Update plan with all generated content
        const updated = await updateEventPlan(input.planId, ctx.user.id, {
          theme,
          schedule,
          materials,
          staffing,
          venue,
          budgetBreakdown,
          status: "completed",
        });

        return updated;
      }),
  }),
});

export type AppRouter = typeof appRouter;
