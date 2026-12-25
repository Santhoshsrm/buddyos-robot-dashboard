import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Settings = State["settings"];
type Expression = "happy" | "thinking" | "listening" | "speaking" | "sleepy";
type Anim = "none" | "nod" | "shake" | "dance" | "wave";
type Command =
  | "LEFT" | "RIGHT" | "CENTER" | "NOD" | "SHAKE"
  | "WAVE" | "DANCE" | "FOLLOW" | "STOP" | "ANGLE";

const EXPRESSIONS: { id: Expression; label: string; emoji: string }[] = [
  { id: "happy", label: "Happy", emoji: "😊" },
  { id: "thinking", label: "Thinking", emoji: "🤔" },
  { id: "listening", label: "Listening", emoji: "👂" },
  { id: "speaking", label: "Speaking", emoji: "🗣️" },
  { id: "sleepy", label: "Sleepy", emoji: "😴" },
];

const MODES: { id: Settings["mode"]; label: string; emoji: string; blurb: string }[] = [
  { id: "talk", label: "Talk Mode", emoji: "🎙️", blurb: "Chat with Buddy like a friend" },
  { id: "teacher", label: "Teacher Mode", emoji: "🎓", blurb: "Step-by-step lessons & practice" },
  { id: "home", label: "Home Helper", emoji: "🏠", blurb: "Reminders and daily routine" },
];

const TEACHER_PROMPTS = [
  "Explain what AI is, simply",
  "Teach me 5 English words for today",
  "Give me a small maths practice question",
  "Teach me one Tamil sentence with meaning",
];

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function App() {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["buddyos-state"], queryFn: () => api.getState({}) });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["buddyos-state"] });

  const [settingsOverride, setSettingsOverride] = useState<Settings | null>(null);
  const settings: Settings =
    settingsOverride ??
    state.data?.settings ?? {
      language: "en",
      voice: "friendly",
      voiceOn: true,
      speed: 100,
      faceFollow: false,
      mode: "talk",
    };

  const [expression, setExpression] = useState<Expression>("happy");
  const [anim, setAnim] = useState<Anim>("none");
  const [angle, setAngle] = useState(90);
  const [lookX, setLookX] = useState(0);
  const [notice, setNotice] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [reminderTitle, setReminderTitle] = useState("");
  const [reminderTime, setReminderTime] = useState("");
  const [reminderError, setReminderError] = useState("");
  const [battery, setBattery] = useState(86);
  const [temp, setTemp] = useState(36.8);
  const [clock, setClock] = useState(() => new Date());
  const animTimer = useRef<number | undefined>(undefined);
  const exprTimer = useRef<number | undefined>(undefined);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  /* Simulated telemetry (demo values only) */
  useEffect(() => {
    const t = window.setInterval(() => {
      setBattery((b) => Math.max(5, Math.round((b - 0.2) * 10) / 10));
      setTemp((v) => Math.round((36.4 + Math.random() * 1.1) * 10) / 10);
      setClock(new Date());
    }, 5000);
    return () => window.clearInterval(t);
  }, []);

  /* Face Follow: eyes track a slowly moving point (simulated) */
  useEffect(() => {
    if (!settings.faceFollow) {
      setLookX(0);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      setLookX(Math.sin((now - start) / 1400) * 14);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [settings.faceFollow]);

  const prevMessageCount = useRef<number | null>(null);
  useEffect(() => {
    const count = state.data?.messages.length;
    if (count === undefined) return;
    if (prevMessageCount.current !== null && count > prevMessageCount.current) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    prevMessageCount.current = count;
  }, [state.data?.messages.length]);

  const saveSettings = useMutation({
    mutationFn: (next: Settings) => api.saveSettings(next),
    onSuccess: () => {
      setSettingsOverride(null);
      invalidate();
    },
    onError: (e) => setNotice(`Settings not saved: ${e instanceof Error ? e.message : "try again"}`),
  });

  function updateSettings(patch: Partial<Settings>) {
    const next = { ...settings, ...patch };
    setSettingsOverride(next);
    saveSettings.mutate(next);
  }

  const commandMutation = useMutation({
    mutationFn: (args: { command: Command; angle?: number; label: string }) =>
      api.sendCommand(args),
    onSuccess: (_data, args) => {
      setNotice(`📡 Sent ${args.command === "ANGLE" ? `ANGLE:${args.angle}` : args.command} (demo)`);
      invalidate();
    },
    onError: (e) => setNotice(`Command failed: ${e instanceof Error ? e.message : "try again"}`),
  });

  const logMutation = useMutation({
    mutationFn: (args: { kind: string; message: string }) => api.addLog(args),
    onSuccess: invalidate,
    onError: () => {},
  });

  function runAnim(next: Anim, ms: number) {
    window.clearTimeout(animTimer.current);
    setAnim(next);
    animTimer.current = window.setTimeout(() => setAnim("none"), ms);
  }

  function setExpressionFor(next: Expression, ms: number, then: Expression = "happy") {
    window.clearTimeout(exprTimer.current);
    setExpression(next);
    exprTimer.current = window.setTimeout(() => setExpression(then), ms);
  }

  function sendCommand(command: Command, label: string, angleValue?: number) {
    commandMutation.mutate({ command, label, ...(angleValue !== undefined ? { angle: angleValue } : {}) });
  }

  function headTo(nextAngle: number, command: Command, label: string) {
    setAngle(nextAngle);
    sendCommand(command, label);
  }

  function doAction(action: "wave" | "nod" | "shake" | "dance" | "follow" | "stop") {
    if (action === "wave") {
      runAnim("wave", 1900);
      setExpressionFor("happy", 1900);
      sendCommand("WAVE", "Wave 👋 — right arm waves hello");
    } else if (action === "nod") {
      runAnim("nod", 1900);
      sendCommand("NOD", "Nod — head says yes");
    } else if (action === "shake") {
      runAnim("shake", 1700);
      sendCommand("SHAKE", "Shake — head says no");
    } else if (action === "dance") {
      runAnim("dance", 2900);
      setExpressionFor("happy", 2900);
      sendCommand("DANCE", "Dance 💃 — celebration routine");
    } else if (action === "follow") {
      const next = !settings.faceFollow;
      updateSettings({ faceFollow: next });
      setExpressionFor(next ? "listening" : "happy", 1600);
      sendCommand("FOLLOW", next ? "Follow Me 🚶 — Face Follow on" : "Follow Me off — standing by");
    } else {
      runAnim("none", 0);
      setAngle(90);
      setExpression("sleepy");
      if (settings.faceFollow) updateSettings({ faceFollow: false });
      try {
        window.speechSynthesis?.cancel();
      } catch {
        /* voice not available */
      }
      sendCommand("STOP", "⛔ EMERGENCY STOP — all movement halted");
    }
  }

  function speak(text: string) {
    if (!settings.voiceOn) return;
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = settings.language === "ta" ? "ta-IN" : "en-IN";
      utter.rate = settings.speed / 100;
      utter.pitch = settings.voice === "robot" ? 0.6 : settings.voice === "calm" ? 0.9 : 1.15;
      synth.speak(utter);
    } catch {
      /* voice not available in this browser */
    }
  }

  const chatMutation = useMutation({
    mutationFn: (text: string) => api.sendChat({ text }),
    onSuccess: (data) => {
      setExpressionFor("speaking", 2600, data.expression === "speaking" ? "happy" : data.expression);
      speak(data.reply);
      invalidate();
    },
    onError: (e) => {
      setExpression("thinking");
      setNotice(`Buddy could not reply: ${e instanceof Error ? e.message : "try again"}`);
      invalidate();
    },
  });

  function sendChat(text: string) {
    const trimmed = text.trim();
    if (!trimmed || chatMutation.isPending) return;
    setChatInput("");
    setExpression("thinking");
    chatMutation.mutate(trimmed);
  }

  function onChatSubmit(event: FormEvent) {
    event.preventDefault();
    sendChat(chatInput);
  }

  function startListening() {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
        onend: (() => void) | null;
        onerror: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
        onend: (() => void) | null;
        onerror: (() => void) | null;
        start: () => void;
      };
    };
    const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Recognition) {
      setNotice("🎤 Voice input is not supported in this browser — type to Buddy instead.");
      return;
    }
    try {
      const rec = new Recognition();
      rec.lang = settings.language === "ta" ? "ta-IN" : "en-IN";
      setExpression("listening");
      setNotice("🎤 Listening… speak now");
      rec.onresult = (e) => {
        const transcript = e.results[0]?.[0]?.transcript ?? "";
        if (transcript) sendChat(transcript);
      };
      rec.onend = () => setExpression("happy");
      rec.onerror = () => {
        setExpression("happy");
        setNotice("🎤 Could not hear that — please type instead.");
      };
      rec.start();
    } catch {
      setNotice("🎤 Voice input could not start — please type instead.");
    }
  }

  const reminderMutation = useMutation({
    mutationFn: (args: { title: string; timeLabel?: string }) => api.addReminder(args),
    onSuccess: () => {
      setReminderTitle("");
      setReminderTime("");
      setReminderError("");
      invalidate();
    },
    onError: (e) => setReminderError(e instanceof Error ? e.message : "Could not add reminder."),
  });

  const toggleReminder = useMutation({
    mutationFn: (args: { id: number; done: boolean }) => api.toggleReminder(args),
    onSuccess: invalidate,
    onError: (e) => setNotice(e instanceof Error ? e.message : "Could not update reminder."),
  });

  const deleteReminder = useMutation({
    mutationFn: (id: number) => api.deleteReminder({ id }),
    onSuccess: invalidate,
    onError: (e) => setNotice(e instanceof Error ? e.message : "Could not delete reminder."),
  });

  const clearLog = useMutation({
    mutationFn: () => api.clearLog({}),
    onSuccess: invalidate,
    onError: (e) => setNotice(e instanceof Error ? e.message : "Could not clear the log."),
  });

  const clearChat = useMutation({
    mutationFn: () => api.clearChat({}),
    onSuccess: invalidate,
    onError: (e) => setNotice(e instanceof Error ? e.message : "Could not clear the chat."),
  });

  function onReminderSubmit(event: FormEvent) {
    event.preventDefault();
    if (!reminderTitle.trim()) {
      setReminderError("Write what Buddy should remind you about.");
      return;
    }
    reminderMutation.mutate({
      title: reminderTitle.trim(),
      ...(reminderTime ? { timeLabel: reminderTime } : {}),
    });
  }

  const data = state.data;
  const headTilt = ((angle - 90) / 70) * 16;
  const modeLabel = MODES.find((m) => m.id === settings.mode)?.label ?? "Talk Mode";

  return (
    <div className="min-h-screen text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />

      {/* OS status bar */}
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[#050b14]/90 pt-safe backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2.5">
          <span className="font-display text-sm font-bold tracking-widest text-[var(--accent)]">
            BUDDY<span className="text-white">OS</span>
          </span>
          <span className="rounded-full border border-[var(--warn)]/60 bg-[var(--warn)]/10 px-2 py-0.5 text-xs font-bold text-[var(--warn)]">
            🧪 DEMO MODE
          </span>
          <span className="ml-auto text-sm font-semibold text-[var(--dim)]">
            {clock.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          </span>
          <span className="text-sm" aria-label={`Battery ${Math.round(battery)} percent (simulated)`}>
            🔋 {Math.round(battery)}%
          </span>
        </div>
        <nav aria-label="BuddyOS sections" className="mx-auto flex max-w-5xl flex-wrap gap-1 px-4 pb-2">
          {[
            ["#robot", "🤖 Robot"],
            ["#move", "🕹️ Move"],
            ["#talk", "🎙️ Talk"],
            ["#modes", "🎓 Modes"],
            ["#log", "📜 Log"],
            ["#settings", "⚙️ Settings"],
          ].map(([href, label]) => (
            <a
              key={href}
              href={href}
              className="flex min-h-9 shrink-0 items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-semibold"
            >
              {label}
            </a>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-32">
        <p className="mt-3 rounded-xl border border-[var(--warn)]/40 bg-[var(--warn)]/10 px-3 py-2 text-sm font-semibold text-amber-200">
          Demo Mode — not connected to the real robot yet. Commands are simulated and logged here;
          they will drive the ESP32 servos once Buddy is wired up.
        </p>
        {notice && (
          <p role="status" className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold">
            {notice}
          </p>
        )}
        {state.isPending && <p className="py-10 text-center text-[var(--dim)]">Booting BuddyOS… 🤖</p>}
        {state.error && (
          <p className="py-10 text-center text-red-300">
            BuddyOS could not load. Pull to retry or reopen the dashboard.
          </p>
        )}

        {data && (
          <>
            {/* ---------- Robot face + status ---------- */}
            <section id="robot" aria-label="Robot face and status" className="mt-4 scroll-mt-28">
              <div className="grid gap-4 md:grid-cols-[1.15fr_1fr]">
                <div className="relative overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <div className="pointer-events-none absolute inset-0 opacity-25 [background:radial-gradient(circle_at_50%_35%,rgba(34,211,238,0.35),transparent_65%)]" />
                  <div className="relative flex flex-col items-center">
                    <RobotFace
                      expression={expression}
                      anim={anim}
                      headTilt={headTilt}
                      lookX={lookX + headTilt * 0.7}
                    />
                    <p className="font-display mt-3 text-lg font-bold tracking-wide">
                      BUDDY <span className="text-[var(--accent)]">· {modeLabel}</span>
                    </p>
                    <p className="text-sm font-semibold text-[var(--dim)]">
                      Feeling {expression} · Head at {angle}°
                      {settings.faceFollow ? " · 👀 Face Follow on" : ""}
                    </p>
                    <div className="mt-3 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Face expressions">
                      {EXPRESSIONS.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          aria-pressed={expression === e.id}
                          onClick={() => {
                            setExpression(e.id);
                            logMutation.mutate({ kind: "expression", message: `Expression: ${e.label} ${e.emoji}` });
                          }}
                          className={`rounded-full border px-3 py-1.5 text-sm font-bold ${
                            expression === e.id
                              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
                              : "border-[var(--border)] bg-[var(--surface2)]"
                          }`}
                        >
                          {e.emoji} {e.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-2 gap-2.5" aria-label="Robot status (simulated)">
                    <StatusCard emoji="🔋" label="Battery" value={`${Math.round(battery)}%`} sub="Simulated" ok={battery > 20} />
                    <StatusCard emoji="📶" label="Wi-Fi" value="−52 dBm" sub="Simulated signal" ok />
                    <StatusCard emoji="🧩" label="ESP32" value="Not connected" sub="Demo — no real robot" warn />
                    <StatusCard emoji="📷" label="Camera" value="Standby" sub="Preview below" warn />
                    <StatusCard emoji="🌡️" label="Temperature" value={`${temp.toFixed(1)}°C`} sub="Simulated" ok />
                    <StatusCard emoji="🎛️" label="Mode" value={modeLabel} sub={settings.language === "ta" ? "தமிழ்" : "English"} ok />
                  </div>

                  {/* Camera placeholder */}
                  <div className="relative overflow-hidden rounded-3xl border border-[var(--border)] bg-black/60 p-4">
                    <div className="absolute inset-0 opacity-30 [background:linear-gradient(160deg,#0e2a3f,#050b14_60%)]" />
                    {settings.faceFollow && (
                      <div className="scan-line absolute left-3 right-3 h-0.5 rounded bg-[var(--accent)] shadow-[0_0_12px_var(--accent)]" />
                    )}
                    <div className="relative flex min-h-28 flex-col items-center justify-center text-center">
                      <span className="text-4xl" aria-hidden="true">📷</span>
                      <p className="mt-1 font-bold">Camera view</p>
                      <p className="max-w-xs text-sm text-[var(--dim)]">
                        {settings.faceFollow
                          ? "Face Follow is scanning (simulated) — Buddy's eyes track the moving point."
                          : "Preview appears here when the ESP32-CAM or laptop camera is linked."}
                      </p>
                      <button
                        type="button"
                        aria-pressed={settings.faceFollow}
                        onClick={() => doAction("follow")}
                        className={`mt-3 rounded-full px-4 py-2 text-sm font-bold ${
                          settings.faceFollow
                            ? "bg-[var(--ok)] text-emerald-950"
                            : "border border-[var(--accent)] text-[var(--accent)]"
                        }`}
                      >
                        👀 Face Follow: {settings.faceFollow ? "ON" : "OFF"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick actions */}
              <div className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-6" aria-label="Robot actions">
                <ActionButton emoji="👋" label="Wave" onClick={() => doAction("wave")} />
                <ActionButton emoji="🙂" label="Nod" onClick={() => doAction("nod")} />
                <ActionButton emoji="🙃" label="Shake" onClick={() => doAction("shake")} />
                <ActionButton emoji="💃" label="Dance" onClick={() => doAction("dance")} />
                <ActionButton emoji="🚶" label="Follow Me" active={settings.faceFollow} onClick={() => doAction("follow")} />
                <button
                  type="button"
                  onClick={() => doAction("stop")}
                  className="flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-2xl bg-[var(--danger)] font-bold text-white shadow-[0_0_18px_rgba(239,68,68,0.45)]"
                >
                  <span className="text-2xl" aria-hidden="true">⛔</span>
                  Stop
                </button>
              </div>
            </section>

            {/* ---------- Movement ---------- */}
            <section id="move" aria-label="Movement controls" className="mt-8 scroll-mt-28">
              <h2 className="font-display text-lg font-bold tracking-wide">🕹️ MOVEMENT <span className="text-sm text-[var(--dim)]">· Stage 1 head commands</span></h2>
              <div className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <MoveButton label="⬅️ LEFT" onClick={() => headTo(45, "LEFT", "LEFT — head turns left (45°)" )} />
                  <MoveButton label="🎯 CENTER" onClick={() => headTo(90, "CENTER", "CENTER — head faces forward (90°)")} />
                  <MoveButton label="RIGHT ➡️" onClick={() => headTo(135, "RIGHT", "RIGHT — head turns right (135°)")} />
                  <MoveButton label="🙂 NOD" onClick={() => doAction("nod")} />
                  <MoveButton label="🙃 SHAKE" onClick={() => doAction("shake")} />
                  <MoveButton label="⛔ STOP" danger onClick={() => doAction("stop")} />
                </div>

                <label htmlFor="head-angle" className="mt-5 block font-bold">
                  Head angle: <span className="text-[var(--accent)]">{angle}°</span>
                  <span className="ml-2 text-sm font-semibold text-[var(--dim)]">(servo range 20°–160°)</span>
                </label>
                <input
                  id="head-angle"
                  type="range"
                  min={20}
                  max={160}
                  step={1}
                  value={angle}
                  aria-label="Head angle in degrees"
                  onChange={(e) => setAngle(Number(e.target.value))}
                  onPointerUp={() => sendCommand("ANGLE", `Head angle set to ${angle}°`, angle)}
                  onKeyUp={() => sendCommand("ANGLE", `Head angle set to ${angle}°`, angle)}
                  className="mt-2 w-full accent-cyan-400"
                />
                <div className="flex justify-between text-xs font-bold text-[var(--dim)]">
                  <span>20° far left</span>
                  <span>90° center</span>
                  <span>160° far right</span>
                </div>
                <p className="mt-3 text-sm text-[var(--dim)]">
                  These match your Stage 1 ESP32 code commands (LEFT / RIGHT / CENTER / NOD / SHAKE).
                  In demo mode they animate Buddy's face and write to the activity log.
                </p>
              </div>
            </section>

            {/* ---------- Talk ---------- */}
            <section id="talk" aria-label="Talk Mode" className="mt-8 scroll-mt-28">
              <h2 className="font-display text-lg font-bold tracking-wide">🎙️ TALK MODE</h2>
              <div className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="flex max-h-80 flex-col gap-2 overflow-y-auto pr-1" aria-live="polite">
                  <ChatBubble role="robot" text={
                    settings.language === "ta"
                      ? "வணக்கம் சந்தோஷ்! நான் பட்டி, உங்கள் ரோபோ. என்னிடம் பேசுங்கள்! 🤖"
                      : "Hello Santhosh! I'm Buddy, your robot. Talk to me! 🤖"
                  } />
                  {data.messages.map((m) => (
                    <ChatBubble key={m.id} role={m.role} text={m.text} time={formatTime(m.created_at)} />
                  ))}
                  {chatMutation.isPending && (
                    <div className="flex items-end gap-2">
                      <span aria-hidden="true">🤖</span>
                      <div className="flex h-8 items-end gap-1 rounded-2xl rounded-bl-md bg-[var(--surface2)] px-3 py-2" aria-label="Buddy is thinking">
                        {[0, 1, 2].map((i) => (
                          <span key={i} className="eq-bar h-4 w-1.5 rounded bg-[var(--accent)]" style={{ animationDelay: `${i * 0.15}s` }} />
                        ))}
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {settings.mode === "teacher" && (
                  <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Teacher lesson starters">
                    {TEACHER_PROMPTS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => sendChat(p)}
                        className="rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3 py-1.5 text-sm font-semibold"
                      >
                        🎓 {p}
                      </button>
                    ))}
                  </div>
                )}

                <form onSubmit={onChatSubmit} className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={startListening}
                    aria-label="Speak to Buddy with the microphone"
                    className="flex w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--accent)] text-xl text-[var(--accent)]"
                  >
                    🎤
                  </button>
                  <input
                    {...FIELDS.sendChat.text}
                    aria-label="Message to Buddy"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onFocus={() => setExpression("listening")}
                    placeholder={settings.language === "ta" ? "பட்டியிடம் பேசுங்கள்…" : "Say something to Buddy…"}
                    className="min-w-0 flex-1 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-4 py-3 font-semibold outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="submit"
                    disabled={chatMutation.isPending || !chatInput.trim()}
                    className="shrink-0 rounded-2xl bg-[var(--accent)] px-5 font-bold text-[var(--on-accent)] disabled:opacity-40"
                  >
                    Send
                  </button>
                </form>
                <div className="mt-2 flex items-center justify-between text-sm text-[var(--dim)]">
                  <span>
                    Language: <strong className="text-[var(--text)]">{settings.language === "ta" ? "தமிழ் (Tamil)" : "English"}</strong>
                    {" · "}Voice {settings.voiceOn ? "on 🔊" : "off 🔇"}
                  </span>
                  {data.messages.length > 0 && (
                    <button type="button" onClick={() => clearChat.mutate()} className="px-2 font-bold text-[var(--dim)] underline">
                      Clear chat
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* ---------- Modes + Home Helper ---------- */}
            <section id="modes" aria-label="BuddyOS modes and Home Helper" className="mt-8 scroll-mt-28">
              <h2 className="font-display text-lg font-bold tracking-wide">🎛️ MODES</h2>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={settings.mode === m.id}
                    onClick={() => {
                      updateSettings({ mode: m.id });
                      setExpressionFor(m.id === "teacher" ? "thinking" : "happy", 1500);
                      logMutation.mutate({ kind: "mode", message: `Mode changed to ${m.label} ${m.emoji}` });
                      setNotice(`${m.emoji} ${m.label} active`);
                    }}
                    className={`rounded-3xl border p-4 text-left ${
                      settings.mode === m.id
                        ? "border-[var(--accent)] bg-[var(--accent)]/10 shadow-[0_0_16px_rgba(34,211,238,0.25)]"
                        : "border-[var(--border)] bg-[var(--surface)]"
                    }`}
                  >
                    <span className="text-3xl" aria-hidden="true">{m.emoji}</span>
                    <span className="mt-1 block text-lg font-bold">{m.label}</span>
                    <span className="block text-sm font-semibold text-[var(--dim)]">{m.blurb}</span>
                    {settings.mode === m.id && <span className="mt-1 block text-sm font-bold text-[var(--accent)]">● Active</span>}
                  </button>
                ))}
              </div>

              <div className="mt-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h3 className="text-lg font-bold">🏠 Home Helper reminders</h3>
                <p className="text-sm font-semibold text-[var(--dim)]">
                  Buddy will announce these at home. Saved on this dashboard.
                </p>
                <form onSubmit={onReminderSubmit} className="mt-3 flex flex-wrap gap-2">
                  <input
                    {...FIELDS.addReminder.title}
                    aria-label="Reminder text"
                    value={reminderTitle}
                    onChange={(e) => setReminderTitle(e.target.value)}
                    placeholder="e.g. Drink water 💧"
                    className="min-w-44 flex-1 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-4 py-2.5 font-semibold outline-none focus:border-[var(--accent)]"
                  />
                  <input
                    aria-label="Reminder time (optional)"
                    type="time"
                    value={reminderTime}
                    onChange={(e) => setReminderTime(e.target.value)}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 font-semibold outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="submit"
                    disabled={reminderMutation.isPending}
                    className="rounded-2xl bg-[var(--accent)] px-5 font-bold text-[var(--on-accent)] disabled:opacity-40"
                  >
                    Add reminder
                  </button>
                </form>
                {reminderError && <p role="alert" className="mt-2 text-sm font-bold text-red-300">{reminderError}</p>}
                {data.reminders.length === 0 ? (
                  <p className="mt-3 text-sm font-semibold text-[var(--dim)]">
                    No reminders yet — add your first one above. ⏰
                  </p>
                ) : (
                  <ul className="mt-3 flex flex-col gap-2">
                    {data.reminders.map((r) => (
                      <li key={r.id} className="flex items-center gap-3 rounded-2xl bg-[var(--surface2)] px-3 py-2">
                        <label className="flex min-h-9 flex-1 cursor-pointer items-center gap-3">
                          <input
                            type="checkbox"
                            checked={r.done}
                            aria-label={`Mark reminder done: ${r.title}`}
                            onChange={(e) => toggleReminder.mutate({ id: r.id, done: e.target.checked })}
                            className="h-5 w-5 accent-emerald-400"
                          />
                          <span className={`font-bold ${r.done ? "text-[var(--dim)] line-through" : ""}`}>
                            {r.timeLabel ? `⏰ ${r.timeLabel} · ` : ""}{r.title}
                          </span>
                        </label>
                        <button
                          type="button"
                          aria-label={`Delete reminder: ${r.title}`}
                          onClick={() => deleteReminder.mutate(r.id)}
                          className="px-2 text-lg"
                        >
                          🗑️
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* ---------- Activity log ---------- */}
            <section id="log" aria-label="Activity log" className="mt-8 scroll-mt-28">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold tracking-wide">📜 ACTIVITY LOG</h2>
                {data.log.length > 0 && (
                  <button type="button" onClick={() => clearLog.mutate()} className="px-2 text-sm font-bold text-[var(--dim)] underline">
                    Clear log
                  </button>
                )}
              </div>
              <div className="mt-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
                {data.log.length === 0 ? (
                  <p className="text-sm font-semibold text-[var(--dim)]">
                    Nothing yet — press Wave 👋 or a movement button and the command will appear here.
                  </p>
                ) : (
                  <ul className="flex flex-col divide-y divide-[var(--border)]/60">
                    {data.log.map((entry) => (
                      <li key={entry.id} className="flex items-center gap-2 py-2">
                        {entry.command ? (
                          <span className="shrink-0 rounded-md bg-[var(--accent)]/15 px-2 py-0.5 font-mono text-xs font-bold text-[var(--accent)]">
                            {entry.command}
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-md bg-white/5 px-2 py-0.5 text-xs font-bold text-[var(--dim)]">
                            {entry.kind}
                          </span>
                        )}
                        <span className="min-w-0 flex-1 font-semibold break-words">{entry.message}</span>
                        <span className="shrink-0 text-xs font-bold text-[var(--dim)]">{formatTime(entry.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-3 text-xs font-semibold text-[var(--dim)]">
                  Simulated commands — in the real build these go to the ESP32 over Wi-Fi/serial.
                </p>
              </div>
            </section>

            {/* ---------- Settings ---------- */}
            <section id="settings" aria-label="Settings" className="mt-8 scroll-mt-28">
              <h2 className="font-display text-lg font-bold tracking-wide">⚙️ SETTINGS</h2>
              <div className="mt-3 flex flex-col gap-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div>
                  <p className="font-bold" id="language-label">🌐 Language</p>
                  <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-labelledby="language-label">
                    {(
                      [
                        ["en", "English"],
                        ["ta", "தமிழ் Tamil"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={settings.language === id}
                        onClick={() => updateSettings({ language: id })}
                        className={`rounded-2xl border py-2.5 font-bold ${
                          settings.language === id
                            ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
                            : "border-[var(--border)] bg-[var(--surface2)]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="voice-style" className="font-bold">🗣️ Voice style</label>
                    <select
                      id="voice-style"
                      value={settings.voice}
                      onChange={(e) => updateSettings({ voice: e.target.value as Settings["voice"] })}
                      className="mt-2 w-full rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 font-bold outline-none"
                    >
                      <option value="friendly">😊 Friendly</option>
                      <option value="robot">🤖 Robot</option>
                      <option value="calm">😌 Calm</option>
                    </select>
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <span className="font-bold" id="voice-on-label">🔊 Speak replies aloud</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.voiceOn}
                      aria-labelledby="voice-on-label"
                      onClick={() => updateSettings({ voiceOn: !settings.voiceOn })}
                      className={`relative h-9 w-16 shrink-0 rounded-full transition-colors ${
                        settings.voiceOn ? "bg-[var(--ok)]" : "bg-[var(--border)]"
                      }`}
                    >
                      <span
                        className={`absolute top-1 h-7 w-7 rounded-full bg-white transition-all ${
                          settings.voiceOn ? "left-8" : "left-1"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="speed" className="font-bold">
                    🐢 Movement & voice speed: <span className="text-[var(--accent)]">{settings.speed}%</span> 🐇
                  </label>
                  <input
                    id="speed"
                    type="range"
                    min={50}
                    max={150}
                    step={5}
                    value={settings.speed}
                    aria-label="Movement and voice speed percent"
                    onChange={(e) =>
                      setSettingsOverride({ ...settings, speed: Number(e.target.value) })
                    }
                    onPointerUp={() => saveSettings.mutate(settings)}
                    onKeyUp={() => saveSettings.mutate(settings)}
                    className="mt-2 w-full accent-cyan-400"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold" id="face-follow-label">👀 Face Follow (head tracks your face)</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.faceFollow}
                    aria-labelledby="face-follow-label"
                    onClick={() => doAction("follow")}
                    className={`relative h-9 w-16 shrink-0 rounded-full transition-colors ${
                      settings.faceFollow ? "bg-[var(--ok)]" : "bg-[var(--border)]"
                    }`}
                  >
                    <span
                      className={`absolute top-1 h-7 w-7 rounded-full bg-white transition-all ${
                        settings.faceFollow ? "left-8" : "left-1"
                      }`}
                    />
                  </button>
                </div>

                <p className="text-sm font-semibold text-[var(--dim)]">
                  Settings save automatically. BuddyOS v0.1 demo — AI Brain 🧠 + ESP32 control ⚙️ + this dashboard 📱.
                </p>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Emergency stop bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[#050b14]/92 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5 pb-safe">
          <span className="hidden items-center gap-2 text-sm font-bold text-[var(--dim)] sm:flex">
            <span className="pulse-dot h-2.5 w-2.5 rounded-full bg-[var(--warn)]" />
            Demo · ESP32 not connected
          </span>
          <button
            type="button"
            onClick={() => doAction("stop")}
            aria-label="Emergency stop"
            className="flex-1 rounded-2xl bg-[var(--danger)] py-3 text-lg font-black tracking-wide text-white shadow-[0_0_20px_rgba(239,68,68,0.5)]"
          >
            ⛔ EMERGENCY STOP
          </button>
        </div>
      </div>
    </div>
  );
}

function StatusCard({
  emoji,
  label,
  value,
  sub,
  ok,
  warn,
}: {
  emoji: string;
  label: string;
  value: string;
  sub: string;
  ok?: boolean;
  warn?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
      <p className="text-sm font-bold text-[var(--dim)]">
        <span aria-hidden="true">{emoji}</span> {label}
      </p>
      <p className={`mt-0.5 truncate text-lg font-black ${warn ? "text-[var(--warn)]" : ok ? "text-[var(--ok)]" : ""}`}>
        {value}
      </p>
      <p className="truncate text-xs font-semibold text-[var(--dim)]">{sub}</p>
    </div>
  );
}

function ActionButton({
  emoji,
  label,
  onClick,
  active,
}: {
  emoji: string;
  label: string;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-2xl border font-bold ${
        active
          ? "border-[var(--ok)] bg-[var(--ok)]/15 text-[var(--ok)]"
          : "border-[var(--border)] bg-[var(--surface)]"
      }`}
    >
      <span className="text-2xl" aria-hidden="true">{emoji}</span>
      {label}
    </button>
  );
}

function MoveButton({
  label,
  onClick,
  danger,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-14 rounded-2xl border px-2 font-black tracking-wide ${
        danger
          ? "border-[var(--danger)]/60 bg-[var(--danger)]/10 text-red-300"
          : "border-[var(--border)] bg-[var(--surface2)]"
      }`}
    >
      {label}
    </button>
  );
}

function ChatBubble({
  role,
  text,
  time,
}: {
  role: "user" | "robot";
  text: string;
  time?: string;
}) {
  if (role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[var(--accent)] px-3.5 py-2 font-semibold text-[var(--on-accent)]">
          {text}
          {time && <span className="mt-0.5 block text-right text-xs opacity-70">{time}</span>}
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-end gap-2">
      <span aria-hidden="true" className="text-xl">🤖</span>
      <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-[var(--surface2)] px-3.5 py-2 font-semibold">
        {text}
        {time && <span className="mt-0.5 block text-xs text-[var(--dim)]">{time}</span>}
      </div>
    </div>
  );
}

function RobotFace({
  expression,
  anim,
  headTilt,
  lookX,
}: {
  expression: Expression;
  anim: Anim;
  headTilt: number;
  lookX: number;
}) {
  const animClass =
    anim === "nod" ? "anim-nod" : anim === "shake" ? "anim-shake" : anim === "dance" ? "anim-dance" : "";
  const eyeColor = expression === "sleepy" ? "#64748b" : "#22d3ee";

  const eye = (side: "left" | "right") => {
    const base =
      "flex items-center justify-center rounded-full bg-[#04121f] shadow-[inset_0_0_18px_rgba(34,211,238,0.35)]";
    if (expression === "sleepy") {
      return (
        <div className={`${base} h-14 w-14 sm:h-16 sm:w-16`} aria-hidden="true">
          <div className="h-1.5 w-8 rounded-full" style={{ background: eyeColor }} />
        </div>
      );
    }
    if (expression === "happy" || anim === "dance") {
      return (
        <div className={`${base} h-14 w-14 sm:h-16 sm:w-16`} aria-hidden="true">
          <div
            className="h-6 w-9 rounded-t-full border-t-[6px]"
            style={{ borderColor: eyeColor, filter: "drop-shadow(0 0 6px rgba(34,211,238,0.8))" }}
          />
        </div>
      );
    }
    const pupilSize = expression === "listening" ? "h-7 w-7" : expression === "thinking" ? "h-5 w-5" : "h-6 w-6";
    const pupilY = expression === "thinking" ? -8 : 0;
    return (
      <div className={`${base} eye-blink h-14 w-14 sm:h-16 sm:w-16`} aria-hidden="true">
        <div
          className={`${pupilSize} rounded-full transition-transform duration-150`}
          style={{
            background: eyeColor,
            boxShadow: "0 0 16px rgba(34,211,238,0.9)",
            transform: `translate(${lookX + (side === "left" ? -1 : 1)}px, ${pupilY}px)`,
          }}
        />
      </div>
    );
  };

  const mouth = () => {
    if (expression === "speaking") {
      return <div className="mouth-talk h-5 w-14 rounded-full bg-cyan-300 shadow-[0_0_14px_rgba(34,211,238,0.8)]" aria-hidden="true" />;
    }
    if (expression === "thinking") {
      return <div className="h-1.5 w-10 -rotate-6 rounded-full bg-cyan-300/80" aria-hidden="true" />;
    }
    if (expression === "sleepy") {
      return <div className="flex items-center gap-2" aria-hidden="true">
        <div className="h-4 w-4 rounded-full border-2 border-slate-400" />
        <span className="font-display text-sm font-bold text-slate-400">z z</span>
      </div>;
    }
    if (expression === "listening") {
      return <div className="h-4 w-4 rounded-full border-[3px] border-cyan-300" aria-hidden="true" />;
    }
    return (
      <div
        className="h-7 w-16 rounded-b-full border-b-[6px] border-cyan-300"
        style={{ filter: "drop-shadow(0 0 6px rgba(34,211,238,0.8))" }}
        aria-hidden="true"
      />
    );
  };

  return (
    <div className="relative flex items-end" role="img" aria-label={`Buddy robot face, ${expression} expression`}>
      {/* Waving arm */}
      <div
        aria-hidden="true"
        className={`absolute -right-9 bottom-10 text-4xl ${anim === "wave" ? "anim-wave" : "opacity-70"}`}
      >
        👋
      </div>
      <div
        className={`${anim === "none" ? "anim-float" : ""} ${animClass} transition-transform duration-500`}
        style={anim === "none" ? { transform: `rotate(${headTilt * 0.35}deg)` } : undefined}
      >
        {/* Antenna */}
        <div className="mx-auto flex w-fit flex-col items-center" aria-hidden="true">
          <div className={`h-4 w-4 rounded-full ${expression === "sleepy" ? "bg-slate-500" : "bg-cyan-300 shadow-[0_0_14px_rgba(34,211,238,1)]"}`} />
          <div className="h-5 w-1.5 bg-slate-500" />
        </div>
        {/* Head */}
        <div className="relative flex items-center">
          <div className="h-14 w-3 rounded-l-xl bg-slate-600" aria-hidden="true" />
          <div className="w-56 rounded-[2.2rem] border-2 border-cyan-400/40 bg-gradient-to-b from-[#12283f] to-[#081627] px-5 py-6 shadow-[0_0_36px_rgba(34,211,238,0.25)] sm:w-64">
            <div className="flex items-center justify-center gap-6">
              {eye("left")}
              {eye("right")}
            </div>
            {/* Cheeks */}
            <div className="mt-1 flex justify-between px-2" aria-hidden="true">
              <div className={`h-3 w-6 rounded-full ${expression === "happy" ? "bg-pink-400/50" : "bg-pink-400/15"}`} />
              <div className={`h-3 w-6 rounded-full ${expression === "happy" ? "bg-pink-400/50" : "bg-pink-400/15"}`} />
            </div>
            <div className="mt-2 flex h-8 items-center justify-center">{mouth()}</div>
          </div>
          <div className="h-14 w-3 rounded-r-xl bg-slate-600" aria-hidden="true" />
        </div>
        {/* Neck + body hint */}
        <div className="mx-auto mt-1 h-3 w-10 rounded bg-slate-600" aria-hidden="true" />
        <div className="mx-auto flex h-10 w-36 items-center justify-center rounded-t-3xl border border-[var(--border)] bg-[var(--surface2)]" aria-hidden="true">
          <span className={`h-3 w-3 rounded-full ${expression === "sleepy" ? "bg-slate-500" : "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]"}`} />
        </div>
      </div>
    </div>
  );
}
