import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const settingsSchema = z.object({
  language: z.enum(["en", "ta"]),
  voice: z.enum(["friendly", "robot", "calm"]),
  voiceOn: z.boolean(),
  speed: z.number(),
  faceFollow: z.boolean(),
  mode: z.enum(["talk", "teacher", "home"]),
});

const logEntrySchema = z.object({
  id: z.number(),
  kind: z.string(),
  command: z.string().nullable(),
  message: z.string(),
  created_at: z.string(),
});

const reminderSchema = z.object({
  id: z.number(),
  title: z.string(),
  timeLabel: z.string().nullable(),
  done: z.boolean(),
  created_at: z.string(),
});

const chatMessageSchema = z.object({
  id: z.number(),
  role: z.enum(["user", "robot"]),
  text: z.string(),
  created_at: z.string(),
});

type Settings = z.infer<typeof settingsSchema>;

const DEFAULT_SETTINGS: Settings = {
  language: "en",
  voice: "friendly",
  voiceOn: true,
  speed: 100,
  faceFollow: false,
  mode: "talk",
};

async function loadSettings(ctx: Ctx): Promise<Settings> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings).where(eq(schema.settings.id, 1)).limit(1);
  const row = rows[0];
  if (!row) return DEFAULT_SETTINGS;
  return {
    language: row.language,
    voice: row.voice,
    voiceOn: row.voiceOn === 1,
    speed: row.speed,
    faceFollow: row.faceFollow === 1,
    mode: row.mode,
  };
}

async function writeLog(ctx: Ctx, kind: string, command: string | null, message: string) {
  const db = ctx.db<typeof schema>();
  const [inserted] = await db
    .insert(schema.activityLog)
    .values({ kind, command, message })
    .returning();
  if (!inserted) throw new Error("Could not write to the activity log.");
  return {
    id: inserted.id,
    kind: inserted.kind,
    command: inserted.command,
    message: inserted.message,
    created_at: inserted.createdAt.toISOString(),
  };
}

export const Actions = {
  getState: defineAction({
    description:
      "Loads BuddyOS demo state: saved settings, activity log, reminders and Talk Mode chat history.",
    request: z.object({}),
    response: z.object({
      settings: settingsSchema,
      log: z.array(logEntrySchema),
      reminders: z.array(reminderSchema),
      messages: z.array(chatMessageSchema),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [settings, logRows, reminderRows, messageRows] = await Promise.all([
        loadSettings(ctx),
        db.select().from(schema.activityLog).orderBy(desc(schema.activityLog.id)).limit(40),
        db.select().from(schema.reminders).orderBy(asc(schema.reminders.done), asc(schema.reminders.id)),
        db.select().from(schema.chatMessages).orderBy(asc(schema.chatMessages.id)).limit(100),
      ]);
      return {
        settings,
        log: logRows.map((r) => ({
          id: r.id,
          kind: r.kind,
          command: r.command,
          message: r.message,
          created_at: r.createdAt.toISOString(),
        })),
        reminders: reminderRows.map((r) => ({
          id: r.id,
          title: r.title,
          timeLabel: r.timeLabel,
          done: r.done === 1,
          created_at: r.createdAt.toISOString(),
        })),
        messages: messageRows.map((r) => ({
          id: r.id,
          role: r.role,
          text: r.text,
          created_at: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  saveSettings: defineAction({
    description: "Saves BuddyOS settings: language, voice style, voice on/off, movement speed, Face Follow and mode.",
    request: settingsSchema.extend({
      speed: z.number().int().min(50).max(150),
    }),
    response: z.object({ settings: settingsSchema }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const values = {
        id: 1,
        language: args.language,
        voice: args.voice,
        voiceOn: args.voiceOn ? 1 : 0,
        speed: args.speed,
        faceFollow: args.faceFollow ? 1 : 0,
        mode: args.mode,
        updatedAt: new Date(),
      };
      await db
        .insert(schema.settings)
        .values(values)
        .onConflictDoUpdate({ target: schema.settings.id, set: values });
      ctx.invalidateQueries();
      return { settings: await loadSettings(ctx) };
    },
  }),

  sendCommand: defineAction({
    description:
      "Sends a simulated robot command (LEFT, RIGHT, CENTER, NOD, SHAKE, WAVE, DANCE, FOLLOW, STOP or an angle) and records it in the activity log. Demo only — no real ESP32 is connected.",
    request: z.object({
      command: z.enum([
        "LEFT",
        "RIGHT",
        "CENTER",
        "NOD",
        "SHAKE",
        "WAVE",
        "DANCE",
        "FOLLOW",
        "STOP",
        "ANGLE",
      ]),
      angle: z.number().int().min(20).max(160).optional(),
      label: z.string().trim().min(1).max(120),
    }),
    response: z.object({ entry: logEntrySchema }),
    async handler(ctx, args) {
      const commandText =
        args.command === "ANGLE" && args.angle !== undefined
          ? `ANGLE:${args.angle}`
          : args.command;
      const entry = await writeLog(ctx, "command", commandText, args.label);
      ctx.invalidateQueries();
      return { entry };
    },
  }),

  addLog: defineAction({
    description: "Records a BuddyOS event (mode change, expression, system note) in the activity log.",
    request: z.object({
      kind: z.string().trim().min(1).max(40),
      message: z.string().trim().min(1).max(200),
    }),
    response: z.object({ entry: logEntrySchema }),
    async handler(ctx, args) {
      const entry = await writeLog(ctx, args.kind, null, args.message);
      ctx.invalidateQueries();
      return { entry };
    },
  }),

  clearLog: defineAction({
    description: "Clears the BuddyOS activity log.",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.activityLog);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addReminder: defineAction({
    description: "Adds a Home Helper reminder for the robot to announce.",
    request: z.object({
      title: z.string().trim().min(1).max(120),
      timeLabel: z.string().trim().max(20).optional(),
    }),
    response: z.object({ reminder: reminderSchema }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [inserted] = await db
        .insert(schema.reminders)
        .values({ title: args.title, timeLabel: args.timeLabel?.trim() ? args.timeLabel.trim() : null })
        .returning();
      if (!inserted) throw new Error("Could not add the reminder.");
      await writeLog(ctx, "reminder", null, `Reminder added: ${args.title}`);
      ctx.invalidateQueries();
      return {
        reminder: {
          id: inserted.id,
          title: inserted.title,
          timeLabel: inserted.timeLabel,
          done: inserted.done === 1,
          created_at: inserted.createdAt.toISOString(),
        },
      };
    },
  }),

  toggleReminder: defineAction({
    description: "Marks a Home Helper reminder done or not done.",
    request: z.object({ id: z.number().int().positive(), done: z.boolean() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.reminders)
        .set({ done: args.done ? 1 : 0 })
        .where(eq(schema.reminders.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteReminder: defineAction({
    description: "Deletes a Home Helper reminder.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.reminders).where(eq(schema.reminders.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  sendChat: defineAction({
    description:
      "Talk Mode: sends a message to the Buddy robot brain and saves the conversation. Replies in the saved language (English or Tamil) and adapts to Talk, Teacher or Home Helper mode.",
    request: z.object({
      text: z.string().trim().min(1).max(500),
    }),
    response: z.object({
      reply: z.string(),
      expression: z.enum(["happy", "thinking", "listening", "speaking", "sleepy"]),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const settings = await loadSettings(ctx);
      const history = await db
        .select()
        .from(schema.chatMessages)
        .orderBy(desc(schema.chatMessages.id))
        .limit(8);
      const historyText = history
        .reverse()
        .map((m) => `${m.role === "user" ? "Santhosh" : "Buddy"}: ${m.text}`)
        .join("\n");

      await db.insert(schema.chatMessages).values({ role: "user", text: args.text });

      const languageLine =
        settings.language === "ta"
          ? "Reply in Tamil (Tamil script), simple and friendly. You may mix in a few common English words the way people speak."
          : "Reply in simple, friendly English.";
      const modeLine =
        settings.mode === "teacher"
          ? "You are in Teacher Mode: explain step by step like a patient teacher, give one small example, and end with a tiny practice question when it fits."
          : settings.mode === "home"
            ? "You are in Home Helper mode: be practical about reminders, time, daily routine and home tasks. If asked for live weather or news, honestly say demo mode cannot check that yet."
            : "You are in Talk Mode: chat warmly like a companion robot.";

      let reply: string;
      let expression: "happy" | "thinking" | "listening" | "speaking" | "sleepy" = "happy";
      try {
        const result = await ctx.inference.complete(
          `${historyText ? `Recent conversation:\n${historyText}\n\n` : ""}Santhosh says: ${args.text}`,
          {
            schema: z.object({
              reply: z.string().describe("The robot's spoken reply, 1-4 short sentences"),
              expression: z
                .enum(["happy", "thinking", "listening", "speaking", "sleepy"])
                .describe("Face expression that fits the reply"),
            }),
            system: `You are Buddy, Santhosh's friendly humanoid robot running BuddyOS. This is a demo dashboard — the real robot body (ESP32 servos) is not connected yet, so never claim you physically moved, saw through a camera, or checked live data. If asked to move (wave, nod, dance), say you would love to and that Santhosh can press the action buttons on the dashboard to preview it. ${modeLine} ${languageLine} Keep replies short enough to speak aloud.`,
            timeout_secs: 45,
          },
        );
        reply = result.reply;
        expression = result.expression;
      } catch {
        reply =
          settings.language === "ta"
            ? "மன்னிக்கவும் சந்தோஷ், என் மூளை இப்போது பதில் சொல்ல முடியவில்லை. கொஞ்சம் நேரம் கழித்து மீண்டும் முயற்சிக்கவும்."
            : "Sorry Santhosh, my brain could not reply just now. Please try again in a moment.";
        expression = "thinking";
      }

      await db.insert(schema.chatMessages).values({ role: "robot", text: reply });
      await writeLog(ctx, "talk", null, `Talk Mode: “${args.text.slice(0, 60)}”`);
      ctx.invalidateQueries();
      return { reply, expression };
    },
  }),

  clearChat: defineAction({
    description: "Clears the Talk Mode conversation history.",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.chatMessages);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
