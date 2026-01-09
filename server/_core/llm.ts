import { ENV } from "./env";

export type Role = "system" | "user" | "assistant" | "tool" | "function";

export type TextContent = {
  type: "text";
  text: string;
};

export type ImageContent = {
  type: "image_url";
  image_url: {
    url: string;
    detail?: "auto" | "low" | "high";
  };
};

export type FileContent = {
  type: "file_url";
  file_url: {
    url: string;
    mime_type?: "audio/mpeg" | "audio/wav" | "application/pdf" | "audio/mp4" | "video/mp4" ;
  };
};

export type MessageContent = string | TextContent | ImageContent | FileContent;

export type Message = {
  role: Role;
  content: MessageContent | MessageContent[];
  name?: string;
  tool_call_id?: string;
};

export type Tool = {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
};

export type ToolChoicePrimitive = "none" | "auto" | "required";
export type ToolChoiceByName = { name: string };
export type ToolChoiceExplicit = {
  type: "function";
  function: {
    name: string;
  };
};

export type ToolChoice =
  | ToolChoicePrimitive
  | ToolChoiceByName
  | ToolChoiceExplicit;

export type InvokeParams = {
  messages: Message[];
  tools?: Tool[];
  toolChoice?: ToolChoice;
  tool_choice?: ToolChoice;
  maxTokens?: number;
  max_tokens?: number;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
};

export type ToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

export type InvokeResult = {
  id: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: Role;
      content: string | Array<TextContent | ImageContent | FileContent>;
      tool_calls?: ToolCall[];
    };
    finish_reason: string | null;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
};

export type JsonSchema = {
  name: string;
  schema: Record<string, unknown>;
  strict?: boolean;
};

export type OutputSchema = JsonSchema;

export type ResponseFormat =
  | { type: "text" }
  | { type: "json_object" }
  | { type: "json_schema"; json_schema: JsonSchema };

const ensureArray = (
  value: MessageContent | MessageContent[]
): MessageContent[] => (Array.isArray(value) ? value : [value]);

const normalizeContentPart = (
  part: MessageContent
): TextContent | ImageContent | FileContent => {
  if (typeof part === "string") {
    return { type: "text", text: part };
  }

  if (part.type === "text") {
    return part;
  }

  if (part.type === "image_url") {
    return part;
  }

  if (part.type === "file_url") {
    return part;
  }

  throw new Error("Unsupported message content part");
};

const normalizeMessage = (message: Message) => {
  const { role, name, tool_call_id } = message;

  if (role === "tool" || role === "function") {
    const content = ensureArray(message.content)
      .map(part => (typeof part === "string" ? part : JSON.stringify(part)))
      .join("\n");

    return {
      role,
      name,
      tool_call_id,
      content,
    };
  }

  const contentParts = ensureArray(message.content).map(normalizeContentPart);

  // If there's only text content, collapse to a single string for compatibility
  if (contentParts.length === 1 && contentParts[0].type === "text") {
    return {
      role,
      name,
      content: contentParts[0].text,
    };
  }

  return {
    role,
    name,
    content: contentParts,
  };
};

const normalizeToolChoice = (
  toolChoice: ToolChoice | undefined,
  tools: Tool[] | undefined
): "none" | "auto" | ToolChoiceExplicit | undefined => {
  if (!toolChoice) return undefined;

  if (toolChoice === "none" || toolChoice === "auto") {
    return toolChoice;
  }

  if (toolChoice === "required") {
    if (!tools || tools.length === 0) {
      throw new Error(
        "tool_choice 'required' was provided but no tools were configured"
      );
    }

    if (tools.length > 1) {
      throw new Error(
        "tool_choice 'required' needs a single tool or specify the tool name explicitly"
      );
    }

    return {
      type: "function",
      function: { name: tools[0].function.name },
    };
  }

  if ("name" in toolChoice) {
    return {
      type: "function",
      function: { name: toolChoice.name },
    };
  }

  return toolChoice;
};

const resolveApiUrl = () =>
  ENV.forgeApiUrl && ENV.forgeApiUrl.trim().length > 0
    ? `${ENV.forgeApiUrl.replace(/\/$/, "")}/v1/chat/completions`
    : "https://forge.manus.im/v1/chat/completions";

const assertApiKey = () => {
  if (!ENV.forgeApiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }
};

const normalizeResponseFormat = ({
  responseFormat,
  response_format,
  outputSchema,
  output_schema,
}: {
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
}):
  | { type: "json_schema"; json_schema: JsonSchema }
  | { type: "text" }
  | { type: "json_object" }
  | undefined => {
  const explicitFormat = responseFormat || response_format;
  if (explicitFormat) {
    if (
      explicitFormat.type === "json_schema" &&
      !explicitFormat.json_schema?.schema
    ) {
      throw new Error(
        "responseFormat json_schema requires a defined schema object"
      );
    }
    return explicitFormat;
  }

  const schema = outputSchema || output_schema;
  if (!schema) return undefined;

  if (!schema.name || !schema.schema) {
    throw new Error("outputSchema requires both name and schema");
  }

  return {
    type: "json_schema",
    json_schema: {
      name: schema.name,
      schema: schema.schema,
      ...(typeof schema.strict === "boolean" ? { strict: schema.strict } : {}),
    },
  };
};

export async function invokeLLM(params: InvokeParams): Promise<InvokeResult> {
  const {
    messages,
    tools,
    toolChoice,
    tool_choice,
    outputSchema,
    output_schema,
    responseFormat,
    response_format,
  } = params;

  // 开发环境且未配置 Forge API key 时,返回本地模拟结果,避免网络依赖。
  const isDev = !ENV.isProduction;
  const explicitFormat = responseFormat || response_format;
  const schemaName =
    explicitFormat && explicitFormat.type === "json_schema"
      ? explicitFormat.json_schema?.name
      : undefined;

  if (isDev && !ENV.forgeApiKey) {
    const now = Date.now();
    let content: string;

    switch (schemaName) {
      case "theme":
        content = JSON.stringify({
          title: "示例主题：AI 团建活动",
          concept: "通过轻松有趣的团建活动增强团队凝聚力",
          keywords: ["团建", "团队协作", "互动游戏"],
          description:
            "这是本地开发环境生成的示例主题，用于预览整体功能效果。实际线上环境会由真实大模型根据你的表单信息生成更详细的主题方案。",
        });
        break;
      case "schedule":
        content = JSON.stringify({
          items: [
            {
              time: "14:00",
              activity: "签到与暖场音乐",
              duration: "30分钟",
              notes: "播放轻松背景音乐，发放胸牌与资料",
            },
            {
              time: "14:30",
              activity: "开场介绍与破冰游戏",
              duration: "30分钟",
              notes: "主持人介绍活动目标，进行简单破冰互动",
            },
            {
              time: "15:00",
              activity: "团队分组挑战赛",
              duration: "90分钟",
              notes: "设置 3–4 个团队协作项目，强化沟通与配合",
            },
          ],
        });
        break;
      case "materials":
        content = JSON.stringify({
          categories: [
            {
              category: "现场布置",
              items: [
                { name: "背景板与品牌物料", quantity: 1, unit: "套", notes: "含主题主视觉" },
                { name: "签到台与易拉宝", quantity: 1, unit: "套", notes: "放置在入口区域" },
              ],
            },
            {
              category: "活动道具",
              items: [
                { name: "团队分组标识牌", quantity: 4, unit: "套", notes: "用于分组与拍照" },
                { name: "小游戏道具包", quantity: 1, unit: "套", notes: "含绳子、卡片等" },
              ],
            },
          ],
        });
        break;
      case "staffing":
        content = JSON.stringify({
          roles: [
            {
              role: "活动总负责人",
              count: 1,
              responsibilities: ["整体统筹", "时间节点把控", "与场地方沟通"],
              requirements: "熟悉活动执行流程，有项目管理经验",
            },
            {
              role: "主持人",
              count: 1,
              responsibilities: ["控场", "串联各个环节", "调动气氛"],
            },
          ],
        });
        break;
      case "venue":
        content = JSON.stringify({
          recommendations: [
            {
              name: "城市河畔会议中心多功能厅",
              type: "酒店/会议中心",
              capacity: "80–120 人",
              features: ["可分组区域", "投影音响设备", "舞台灯光"],
              suitability: "适合公司团建及节日主题活动，交通便利，周边配套完善。",
            },
          ],
          requirements: [
            "场地可灵活分区，适合团队分组活动",
            "具备基础音视频设备与无线网络",
          ],
        });
        break;
      case "budget":
        content = JSON.stringify({
          categories: [
            {
              category: "场地与布置",
              items: [
                {
                  name: "场地租赁费",
                  cost: 8000,
                  quantity: 1,
                  subtotal: 8000,
                  notes: "半天使用，含基础设备",
                },
                {
                  name: "现场布置与物料",
                  cost: 4000,
                  quantity: 1,
                  subtotal: 4000,
                },
              ],
              categoryTotal: 12000,
            },
          ],
        });
        break;
      default: {
        const lastUserMessage =
          [...messages].reverse().find(m => m.role === "user")?.content ?? "";
        content =
          typeof lastUserMessage === "string"
            ? `【本地模拟回复】你刚刚说的是：「${lastUserMessage}」。在正式环境下这里会由真实 AI 给出更详细的策划建议。`
            : "【本地模拟回复】这是开发环境的示例回答，用于帮助你验证对话与流程是否正常。";
      }
    }

    return {
      id: "dev-mock",
      created: Math.floor(now / 1000),
      model: "dev-mock",
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content,
          },
          finish_reason: "stop",
        },
      ],
    };
  }

  // 生产环境或已配置 API Key 时,走真实 LLM 调用。
  assertApiKey();

  const payload: Record<string, unknown> = {
    model: "gemini-2.5-flash",
    messages: messages.map(normalizeMessage),
  };

  if (tools && tools.length > 0) {
    payload.tools = tools;
  }

  const normalizedToolChoice = normalizeToolChoice(
    toolChoice || tool_choice,
    tools
  );
  if (normalizedToolChoice) {
    payload.tool_choice = normalizedToolChoice;
  }

  payload.max_tokens = 32768
  payload.thinking = {
    "budget_tokens": 128
  }

  const normalizedResponseFormat = normalizeResponseFormat({
    responseFormat,
    response_format,
    outputSchema,
    output_schema,
  });

  if (normalizedResponseFormat) {
    payload.response_format = normalizedResponseFormat;
  }

  const response = await fetch(resolveApiUrl(), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${ENV.forgeApiKey}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `LLM invoke failed: ${response.status} ${response.statusText} – ${errorText}`
    );
  }

  return (await response.json()) as InvokeResult;
}
