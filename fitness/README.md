# Fitness Tracker

A personal, mobile-first PWA for **calisthenics** (at the park, or at home), **waking up at 6 am** and **sleep**, with an **AI coach**. It's the sister app of [Fuel Log](https://gamechanger1725.github.io/fuel-log/): it reads your food from Fuel Log, uses the same AI key and passcode, and syncs through a private GitHub Gist. No account, no server, and the data stays on your devices.

**Live app:** https://gamechanger1725.github.io/Fitness-Tracker/ (after the one-time setup below)

## Tabs

- **Today:** an **I'm up** button (on time = within 15 min of 6:00, with a streak), a **readiness score** (sleep last night + yesterday's food from Fuel Log + recent training) that says Go hard, Normal or Take it easy, the coach's morning briefing, today's workout with **Start**, what's left to eat, and the week at a glance.
- **Train:**
  - **Plan:** an upper/lower split on Mon, Tue, Thu and Fri, about an hour each with the warm-up. Change the days, sets, rep ranges, rest (and backpack weight at home), add or swap exercises, and undo the last change.
  - **History** of every workout, **Exercises** (about 55 moves with form cues and your best set; the main ones have an animated 3D form demo), and **Badges**.
  - **Workout player:** a warm-up note, guided sets, reps (or seconds) and backpack kg at home, how hard each set felt, a rest timer that buzzes, swap an exercise (or ask the coach for a swap, e.g. "my wrist hurts"), **Watch the form** (the 3D demo), and a summary with new bests.
- **Sleep:** **Going to sleep** and **I'm up** buttons, editable nights, a 1–5 rating, Samsung Health import (stages and sleep score from your Galaxy Watch), the last 7 nights against your goal, insights (sleep debt, bedtime consistency, weekend drift, late meals from Fuel Log vs sleep quality, sleep after workouts) and **Tonight's plan** from the coach.
- **Fuel:** today's calories, protein, carbs and fat from Fuel Log, protein per kg, your weight trend, training days vs rest days, and the last 7 days, with a button to open Fuel Log.
- **Coach:** the weekly check-in, today's briefing and **Ask your coach**.

Profile (top-right button) has your stats, where you train (Park or Home; the plan moves with you and keeps your progress, undo in Train), equipment (forearm trainer, backpack max kg at home), wake, sleep and workout times, AI keys, sync, reminders, theme, backup and log out.

## Built for the calisthenics park (and home)

**At the park** (the default), built for the local park's gear: high pull-up bars, monkey bars, parallel dip bars, plyo boxes, sloped sit-up benches and a step-up station. Pull-ups and chin-ups are earned step by step: scap pull-ups and negatives (jump up, lower for 3–5 seconds) until you can do clean reps. Dips start on the bench, then negatives on the bars, then full dips to 90° at the elbow. There's no hip-height bar, so rows are done lying under a dip bar (heels down, then feet up on a plyo box). Monkey bars come after the dead hang for grip. There's no backpack at the park, so progress comes from harder variations and more reps.

**At home** (Profile → Where you train → Home): bodyweight, a chair and a loaded backpack (books or water bottles: 1 L = 1 kg) for rows, squats, Romanian deadlifts, hip thrusts, curls and push-ups.

Switching places rebuilds the plan from that place's template but keeps your schedule and the variations you've already earned on moves that work in both places. A save from before the park version moves to the park once, by itself; **Undo** in Train puts the home plan back.

**Progression is automatic.** When every set reaches the top of the rep range without grinding, the next session steps up:

1. at home, backpack exercises add 2 kg (up to the max you set);
2. bodyweight exercises move to the next harder variation that works where you train (scap pull-up → negative pull-up → pull-up; bench dip → negative dip → bar dip; push-up → decline → archer at the park, with the backpack push-up in between at home);
3. if neither is possible, the rep range moves up.

Two sessions in a row under the range step back. Every fifth week of steady training, a lighter week is suggested.

## Form demos

24 of the main exercises have a short 3D demo (and their variations share it), including pull-up, chin-up, dead hang, hanging knee raise, dip-bar row and parallel bar dip: a mannequin doing the move at the right speed (2 seconds down, 1 up), split into phases (Start, Lower, Bottom, Press…) with one cue each. Tap a phase to stop on it. They're in **Train → Exercises** and behind **Watch the form** in the workout player.

The mannequin and the gear (pull-up bar, dip bars, step, mat, chair, bed, stair, backpack) are drawn in code with three.js, nothing downloaded, and only load when you open a demo, so the rest of the app stays as fast as before. On a phone that can't run 3D smoothly, or that's set to reduce motion, the demo shows the same poses as flat pictures you step through. **Profile → Look → Form demos** switches between Auto, 3D and 2D.

## The AI coach

It uses the **same key as Fuel Log** (Claude first, with DeepSeek through TokenHarbor and Gemini as backups). On a phone where Fuel Log has a key, there's nothing to set up. Everything it suggests goes through limits in code (`src/lib/progress.ts`, `src/lib/sleep.ts`):

- **Weekly check-in** (by itself, once a week): reads two weeks of workouts, sleep and Fuel Log, then updates your program (swaps, sets, reps, backpack weight, a lighter week) and your **bedtime**, with 3 training and food focus points and 3 sleep habits.
  - The limits: only exercises from the library that work where you train, 1–5 sets, at most 20 hard sets a week per area, weekly volume up 20% at most, and bedtime moving at most 30 min a week within the 8–10 h window before 6:00.
  - You can undo a check-in, or turn off auto-apply.
- **Morning briefing:** how you slept, what to do today and how hard, and a food tip.
- **Tonight's plan:** when to put the screens away, what to eat last (from what's left in Fuel Log) and lights-out.
- **After a workout:** what went well and what to eat next.
- **Swap an exercise** for a reason, and **Ask your coach** anything about training, sleep or food.

The coach is for a 15-year-old: no training to failure as a habit, no calorie cutting, no supplements beyond food, and "stop and see a doctor or physio" if something hurts.

## Link with Fuel Log

Both apps live on `gamechanger1725.github.io`, so on the same phone this app reads Fuel Log's saved data directly (food log, targets, weigh-ins, AI keys, GitHub token). On another device it reads Fuel Log's sync gist with the same GitHub token. It never writes to Fuel Log.

## Sync between devices

**Profile → Sync.** On a phone where Fuel Log already syncs, Fitness Tracker uses its token by itself. Otherwise paste a GitHub token with only the **gist** permission ([make one](https://github.com/settings/tokens/new?scopes=gist&description=Fitness%20Tracker%20sync)). Workouts, nights, your plan and settings sync through their own secret gist, `fitness-tracker-sync.json`. Merging works per item, so nothing logged on two devices is lost, and deletions stay deleted. AI keys, theme and a workout in progress stay on each device.

## Samsung Health (Galaxy Watch)

Samsung Health has no web API, so the import uses its data export:

1. In Samsung Health, open the menu, then **Settings → Download personal data → Download**.
2. In the app, open **Sleep → Samsung Health → Choose CSV files**.
3. Pick `com.samsung.shealth.sleep.*.csv`, plus `com.samsung.health.sleep_stage.*.csv` for stages.

Nights you typed in yourself are kept, and so are your ratings.

## Reminders

Turn them on in **Profile → Reminders**:

- wind down 40 min before lights-out;
- your workout on planned days;
- a nudge if "I'm up" isn't logged 15 minutes after the wake target.

Like Fuel Log, they only fire while the app is open or alive in the background (there's no push server).

## One-time setup

The code lives in the fuel-log repo, in this folder. The Fitness-Tracker repo only publishes it (see **Deploy** in the [main README](../README.md)).

1. In the Fitness-Tracker repo, turn on Pages: **Settings → Pages → Source: GitHub Actions**. It has to be public.
2. Open the live link on your phone, add it to the home screen, and enter your Fuel Log passcode.

## Run it locally

From this folder (`npm install` covers both apps):

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # logic tests
npm run build && npm run preview   # http://localhost:4173/Fitness-Tracker/
node scripts/perf-3d.mjs http://localhost:5173   # 3D speed check at phone size (needs Playwright + Chromium)
```

## Design

The design comes from a Claude Design canvas shared with Fuel Log: one family (Bricolage Grotesque and Manrope, rounded cards, pill buttons, a floating nav) with two identities. Fuel Log is warm cocoa and ember. Fitness Tracker is deep slate and mint, indigo for sleep, and Fuel Log's ember wherever your food shows up.
