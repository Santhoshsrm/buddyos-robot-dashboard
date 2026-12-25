# BuddyOS — Humanoid Robot Dashboard

The control dashboard for a staged humanoid robot build: animated face, live status, movement controls and AI modes — designed as the robot's "operating system" face.

Built by [Santhosh S](https://github.com/Santhoshsrm) · [LinkedIn](https://www.linkedin.com/in/santhosh-s-b23a40298)

## What it is

BuddyOS is a three-layer robot OS concept:

1. **AI brain** (laptop/Raspberry Pi) — voice, vision, memory, AI chat
2. **Robot control** (ESP32) — movement, sensors, safety
3. **Dashboard** (this app, phone/browser) — face, status, action buttons, settings

This repo is layer 3: a working dashboard demo. It is clearly labelled **Demo Mode** — not yet connected to the real ESP32/robot hardware (Stage 1 head-control code lives in the `humanoid-robot-stage1` project).

## Features

- **Animated robot face** — happy, thinking, listening, speaking and sleepy expressions
- **Status cards** — battery, Wi-Fi, ESP32, camera, temperature, current mode
- **Movement actions** — Wave, Nod, Shake, Dance, Follow Me, with a prominent **emergency stop**
- **Stage 1 head controls** — LEFT / RIGHT / CENTER / NOD / SHAKE buttons and a 20–160° head-angle slider (matching the ESP32 servo limits)
- **Talk Mode** — chat with simulated Buddy replies, optional spoken voice and microphone input
- **Teacher Mode** — lesson starters for learning sessions
- **Home Helper** — reminders
- **Face Follow** — toggle with camera placeholder for the upcoming vision stage
- **Settings** — English/Tamil language, saved preferences, activity log
- Futuristic dark UI, mobile-friendly

## Tech stack

TypeScript · React (client) · Bun runtime · Drizzle ORM (server/database)

## How to run

```bash
bun install
bun run dev
```

Then open the local URL shown in the terminal. Try the face expressions, head controls and Talk Mode — everything runs in Demo Mode with no hardware needed.

> Note: this is the clean source export of the app. Database files, dependencies and secrets are intentionally not included.

## Roadmap

- Connect the dashboard to the real ESP32 head (Stage 1 talking head)
- Voice + face tracking
- Arms, torso and walking stages

## Author

Santhosh S — B.Tech Artificial Intelligence, SRM '25, building AI apps and products.
GitHub: https://github.com/Santhoshsrm · LinkedIn: https://www.linkedin.com/in/santhosh-s-b23a40298
