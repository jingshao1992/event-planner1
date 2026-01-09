import {
  AlignmentType,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { EventPlan } from "../drizzle/schema";

function decodeBase64DataUrl(dataUrl: string): Buffer | null {
  try {
    const match = dataUrl.match(/^data:(.+);base64,(.+)$/);
    if (!match) return null;
    const base64Data = match[2];
    return Buffer.from(base64Data, "base64");
  } catch {
    return null;
  }
}

export async function generateWordDocument(plan: EventPlan): Promise<Buffer> {
  const logoBuffer =
    typeof plan.logoUrl === "string" && plan.logoUrl.startsWith("data:")
      ? decodeBase64DataUrl(plan.logoUrl)
      : null;

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [
          ...(logoBuffer
            ? [
                new Paragraph({
                  children: [
                    new ImageRun({
                      data: logoBuffer,
                      transformation: {
                        width: 120,
                        height: 120,
                      },
                    }),
                  ],
                  alignment: AlignmentType.RIGHT,
                }),
              ]
            : []),
          // Title
          new Paragraph({
            text: plan.title,
            heading: HeadingLevel.TITLE,
            alignment: AlignmentType.CENTER,
            spacing: { after: 400 },
          }),

          // Basic Information Section
          new Paragraph({
            text: "基本信息",
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 400, after: 200 },
          }),
          new Paragraph({
            children: [
              new TextRun({ text: "活动类型: ", bold: true }),
              new TextRun(plan.eventType),
            ],
            spacing: { after: 100 },
          }),
          ...(plan.budget
            ? [
                new Paragraph({
                  children: [
                    new TextRun({ text: "预算: ", bold: true }),
                    new TextRun(`¥${plan.budget}`),
                  ],
                  spacing: { after: 100 },
                }),
              ]
            : []),
          ...(plan.attendeeCount
            ? [
                new Paragraph({
                  children: [
                    new TextRun({ text: "参与人数: ", bold: true }),
                    new TextRun(`${plan.attendeeCount}人`),
                  ],
                  spacing: { after: 100 },
                }),
              ]
            : []),
          ...(plan.eventDate
            ? [
                new Paragraph({
                  children: [
                    new TextRun({ text: "活动日期: ", bold: true }),
                    new TextRun(new Date(plan.eventDate).toLocaleDateString("zh-CN")),
                  ],
                  spacing: { after: 100 },
                }),
              ]
            : []),
          ...(plan.location
            ? [
                new Paragraph({
                  children: [
                    new TextRun({ text: "活动地点: ", bold: true }),
                    new TextRun(plan.location),
                  ],
                  spacing: { after: 100 },
                }),
              ]
            : []),

          // Theme Section
          ...(plan.theme
            ? [
                new Paragraph({
                  text: "活动主题",
                  heading: HeadingLevel.HEADING_1,
                  spacing: { before: 400, after: 200 },
                }),
                new Paragraph({
                  children: [
                    new TextRun({ text: "主题名称: ", bold: true }),
                    new TextRun(plan.theme.title),
                  ],
                  spacing: { after: 100 },
                }),
                new Paragraph({
                  children: [
                    new TextRun({ text: "核心概念: ", bold: true }),
                    new TextRun(plan.theme.concept),
                  ],
                  spacing: { after: 100 },
                }),
                new Paragraph({
                  children: [
                    new TextRun({ text: "关键词: ", bold: true }),
                    new TextRun(plan.theme.keywords.join(", ")),
                  ],
                  spacing: { after: 100 },
                }),
                new Paragraph({
                  children: [
                    new TextRun({ text: "详细描述: ", bold: true }),
                  ],
                  spacing: { after: 100 },
                }),
                new Paragraph({
                  text: plan.theme.description,
                  spacing: { after: 200 },
                }),
              ]
            : []),

          // Schedule Section
          ...(plan.schedule && plan.schedule.length > 0
            ? [
                new Paragraph({
                  text: "流程安排",
                  heading: HeadingLevel.HEADING_1,
                  spacing: { before: 400, after: 200 },
                }),
                new Table({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  rows: [
                    new TableRow({
                      children: [
                        new TableCell({
                          children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "时间", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                          ],
                          width: { size: 20, type: WidthType.PERCENTAGE },
                        }),
                        new TableCell({
                          children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "活动内容", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                          ],
                          width: { size: 40, type: WidthType.PERCENTAGE },
                        }),
                        new TableCell({
                          children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "持续时长", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                          ],
                          width: { size: 20, type: WidthType.PERCENTAGE },
                        }),
                        new TableCell({
                          children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "备注", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                          ],
                          width: { size: 20, type: WidthType.PERCENTAGE },
                        }),
                      ],
                    }),
                    ...plan.schedule.map(
                      (item) =>
                        new TableRow({
                          children: [
                            new TableCell({
                              children: [new Paragraph(item.time)],
                            }),
                            new TableCell({
                              children: [new Paragraph(item.activity)],
                            }),
                            new TableCell({
                              children: [new Paragraph(item.duration)],
                            }),
                            new TableCell({
                              children: [new Paragraph(item.notes || "-")],
                            }),
                          ],
                        })
                    ),
                  ],
                }),
                new Paragraph({ text: "", spacing: { after: 200 } }),
              ]
            : []),

          // Materials Section
          ...(plan.materials && plan.materials.length > 0
            ? [
                new Paragraph({
                  text: "物料清单",
                  heading: HeadingLevel.HEADING_1,
                  spacing: { before: 400, after: 200 },
                }),
                ...plan.materials.flatMap((category) => [
                  new Paragraph({
                    text: category.category,
                    heading: HeadingLevel.HEADING_2,
                    spacing: { before: 200, after: 100 },
                  }),
                  new Table({
                    width: { size: 100, type: WidthType.PERCENTAGE },
                    rows: [
                      new TableRow({
                        children: [
                          new TableCell({
                            children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "物品名称", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                            ],
                          }),
                          new TableCell({
                            children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "数量", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                            ],
                          }),
                          new TableCell({
                            children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "备注", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                            ],
                          }),
                        ],
                      }),
                      ...category.items.map(
                        (item) =>
                          new TableRow({
                            children: [
                              new TableCell({
                                children: [new Paragraph(item.name)],
                              }),
                              new TableCell({
                                children: [
                                  new Paragraph(`${item.quantity} ${item.unit}`),
                                ],
                              }),
                              new TableCell({
                                children: [new Paragraph(item.notes || "-")],
                              }),
                            ],
                          })
                      ),
                    ],
                  }),
                  new Paragraph({ text: "", spacing: { after: 100 } }),
                ]),
              ]
            : []),

          // Staffing Section
          ...(plan.staffing && plan.staffing.length > 0
            ? [
                new Paragraph({
                  text: "人员配置",
                  heading: HeadingLevel.HEADING_1,
                  spacing: { before: 400, after: 200 },
                }),
                ...plan.staffing.flatMap((staff) => [
                  new Paragraph({
                    children: [
                      new TextRun({ text: `${staff.role} `, bold: true }),
                      new TextRun(`(${staff.count}人)`),
                    ],
                    spacing: { before: 200, after: 100 },
                  }),
                  new Paragraph({
                    children: [new TextRun({ text: "职责:", bold: true })],
                    spacing: { after: 50 },
                  }),
                  ...staff.responsibilities.map(
                    (resp) =>
                      new Paragraph({
                        text: `• ${resp}`,
                        spacing: { after: 50 },
                      })
                  ),
                  ...(staff.requirements
                    ? [
                        new Paragraph({
                          children: [
                            new TextRun({ text: "要求: ", bold: true }),
                            new TextRun(staff.requirements),
                          ],
                          spacing: { after: 100 },
                        }),
                      ]
                    : []),
                ]),
              ]
            : []),

          // Venue Section
          ...(plan.venue
            ? [
                new Paragraph({
                  text: "场地建议",
                  heading: HeadingLevel.HEADING_1,
                  spacing: { before: 400, after: 200 },
                }),
                new Paragraph({
                  text: "场地要求",
                  heading: HeadingLevel.HEADING_2,
                  spacing: { before: 200, after: 100 },
                }),
                ...(plan.venue.requirements || []).map(
                  (req) =>
                    new Paragraph({
                      text: `• ${req}`,
                      spacing: { after: 50 },
                    })
                ),
                new Paragraph({
                  text: "推荐场地",
                  heading: HeadingLevel.HEADING_2,
                  spacing: { before: 200, after: 100 },
                }),
                ...(plan.venue.recommendations || []).flatMap((venue) => [
                  new Paragraph({
                    text: venue.name,
                    heading: HeadingLevel.HEADING_3,
                    spacing: { before: 150, after: 50 },
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({ text: "类型: ", bold: true }),
                      new TextRun(venue.type),
                    ],
                    spacing: { after: 50 },
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({ text: "容纳人数: ", bold: true }),
                      new TextRun(venue.capacity),
                    ],
                    spacing: { after: 50 },
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({ text: "场地特色: ", bold: true }),
                      new TextRun(venue.features.join(", ")),
                    ],
                    spacing: { after: 50 },
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({ text: "适用性: ", bold: true }),
                      new TextRun(venue.suitability),
                    ],
                    spacing: { after: 100 },
                  }),
                ]),
              ]
            : []),

          // Budget Section
          ...(plan.budgetBreakdown && plan.budgetBreakdown.length > 0
            ? [
                new Paragraph({
                  text: "预算表",
                  heading: HeadingLevel.HEADING_1,
                  spacing: { before: 400, after: 200 },
                }),
                ...plan.budgetBreakdown.flatMap((category) => [
                  new Paragraph({
                    text: `${category.category} (小计: ¥${category.categoryTotal.toLocaleString()})`,
                    heading: HeadingLevel.HEADING_2,
                    spacing: { before: 200, after: 100 },
                  }),
                  new Table({
                    width: { size: 100, type: WidthType.PERCENTAGE },
                    rows: [
                      new TableRow({
                        children: [
                          new TableCell({
                            children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "项目", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                            ],
                          }),
                          new TableCell({
                            children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "单价", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                            ],
                          }),
                          new TableCell({
                            children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "数量", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                            ],
                          }),
                          new TableCell({
                            children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "小计", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                            ],
                          }),
                          new TableCell({
                            children: [
                            new Paragraph({
                              children: [
                                new TextRun({ text: "备注", bold: true }),
                              ],
                              alignment: AlignmentType.CENTER,
                            }),
                            ],
                          }),
                        ],
                      }),
                      ...category.items.map(
                        (item) =>
                          new TableRow({
                            children: [
                              new TableCell({
                                children: [new Paragraph(item.name)],
                              }),
                              new TableCell({
                                children: [
                                  new Paragraph(`¥${item.cost.toLocaleString()}`),
                                ],
                              }),
                              new TableCell({
                                children: [new Paragraph(item.quantity.toString())],
                              }),
                              new TableCell({
                                children: [
                                  new Paragraph(`¥${item.subtotal.toLocaleString()}`),
                                ],
                              }),
                              new TableCell({
                                children: [new Paragraph(item.notes || "-")],
                              }),
                            ],
                          })
                      ),
                    ],
                  }),
                  new Paragraph({ text: "", spacing: { after: 100 } }),
                ]),
                new Paragraph({
                  children: [
                    new TextRun({ text: "总预算: ", bold: true, size: 28 }),
                    new TextRun({
                      text: `¥${plan.budgetBreakdown.reduce((sum, cat) => sum + cat.categoryTotal, 0).toLocaleString()}`,
                      bold: true,
                      size: 28,
                    }),
                  ],
                  spacing: { before: 200 },
                  alignment: AlignmentType.RIGHT,
                }),
              ]
            : []),
        ],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return buffer;
}
