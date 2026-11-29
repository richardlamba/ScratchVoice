# ScratchVoice: Project Report

Scalar x Wispr Flow competition · Prepared 29 November 2026

## 1. Summary
ScratchVoice is a voice scratchpad. You tap once and talk in Hindi, Hinglish, Bengali or English. It does not only write your words down. It understands them and puts them in order: a split bill, a doctor's note, a checklist.

**Tagline:** Don't type it. Say it. लिखो नहीं, बोलो।

## 2. The problem and the theme
We say important things out loud, and then they disappear. Writing them down means stopping, typing, and often typing in a language that doesn't feel like ours, so most people skip it.

- **Friend groups** spend small amounts all day (cafes, cabs, turf bookings) and never track it. The real competitor is doing nothing.
- **Small-clinic doctors** have no time to write down every symptom, medicine and dose.

The theme is **organizing, not transcribing**: dictation turns speech into text, ScratchVoice turns speech into structure (names, amounts, medicines, tasks), and language is not a barrier.

## 3. Users
- **Friend groups (main users):** Gen Z in India, fast Hinglish, noisy places, one hand free.
- **Small-clinic doctors:** English medicine names inside Hindi, Bengali or English sentences.
- **Patients:** receive a clear, readable note.
- **Everyone else:** lists and plans.

## 4. What the app does
Three modes, chosen on the home screen, and four languages (Hinglish, Hindi, Bengali, English).

**Split.** Extracts person, item and amount. Merges repeat names ("Rahul paid two hundred for snacks" adds to the same Rahul). Asks "Which Rahul?" when a first name matches several people. Shows the expense table, group total, equal share, and the minimum set of payments to settle up. Handles item-only joiners ("Add Meera, she joins for the cab only"). Reads "Who owes what?" aloud.

**Doctor.** Builds a note with Symptoms, Advice, a Medicines table (name, dose, frequency, timing, duration) and Follow-up. Records only what was spoken. Medicine names are matched against a built-in sample list of about 20 medicines. Unclear or confusable names (for example Metformin and Metronidazole) are flagged and saving is blocked until the doctor confirms. An optional clinic price list gives an estimated medicine total. A banner states: Prototype only. Not for real patient data.

**Notes.** Free speech becomes a note with a title and body. Lists become checkable to-dos, and a person mentioned with a task stays attached to it.

**Other features.** Saved items (stored on the device), light and dark mode, editable transcript before and after organizing, example sentences in each language.

## 5. How a session works
1. Pick a mode and a language, then tap the mic.
2. Speak. Words appear live. The transcript is editable.
3. Tap Done, then organize. The text is turned into the structure for the mode.
4. Review the result. Every field can be edited, and anything unclear is highlighted.
5. Confirm and Save. Nothing is stored before this.

## 6. Start without opening the app
- **Background Voice:** records in a floating bar while you stay on the home screen or browse saved items.
- **Keyboard shortcut:** default Alt + V, customizable and saved.
- **Shake to record:** uses the phone's motion sensor, with an iOS permission step.
- **Installable app:** a web manifest with a Quick Record shortcut that opens `/?quickRecord=1`.
- **Limit:** browsers cannot record, detect shaking or use shortcuts when closed or locked. True background use needs a native app.

## 7. Technology
- **Front end:** React 19, TanStack Start and Router, Tailwind CSS, shadcn/ui components, TypeScript.
- **Voice in:** the browser Web Speech API (hi-IN, bn-IN, en-IN), plus an optional on-device offline transcription model that runs in a worker and is cached after download.
- **Voice out:** browser speech synthesis for "Who owes what?".
- **Parsing:** a server function can call an AI model with strict JSON output. If it is unavailable or has no key, the app switches to a built-in offline rule-based parser, so every mode still works.
- **Maths:** all arithmetic (totals, shares, settle-up) runs in code, never in a model.
- **Storage:** localStorage on the device. No login.
- **Offline:** a service worker caches the app shell for offline reopening.
- **Run:** Docker on port 3000, no keys needed.

## 8. Safety rules for Doctor mode
- Only record what the doctor said. Never suggest, invent or change a medicine, dose, frequency, timing or duration.
- Unclear or confusable medicines are highlighted, with candidate buttons.
- Saving is blocked until every highlighted medicine is confirmed.
- The doctor reviews and confirms everything before it is saved.

## 9. Tests
The repo includes automated tests for: the Rahul, Priya and Rohit split (total 1500, share 500, minimum settle-up); merging repeat names; "Which Rahul?"; Meera joining the cab only; the doctor paracetamol example without invented details; the Metformin and Metronidazole confirmation; Hinglish parity with English; notes to-dos with names attached; shortcut matching; offline audio and the offline app shell.

(I read the tests but have not run them. Run `npm test` to confirm.)

## 10. Status
**Working in the prototype:** the three modes, four languages, editable transcripts, split maths and settle-up, doctor confirm-before-save, saved items, background voice, shortcut, shake, installable app, offline transcription, tests, Docker setup.

**Planned for the finale:** sign-in and cloud storage, a stronger AI parser with accuracy testing in Hinglish and Bengali, testing with real doctors, a patient-data privacy design, and a native app for true background use.

## 11. Limits and risks
- **Trust.** One wrong bill makes friends stop using it. One wrong medicine in a note is far worse. The confirm step and highlights reduce this but don't remove it.
- **Speech recognition** for Hinglish, accents and noisy places is the weakest link.
- **AI parsing without a key.** Without a key the app uses the offline parser, which understands clear sentences best. The screen label should say clearly which parser is active.
- **Doctor feedback so far** came from people who receive notes, not doctors who write them.
- **Patient data** needs proper privacy protection before any real use.
- **Hosting.** The production build targets a serverless host. The Docker setup runs the development server so it starts with one command.

## 12. Impact and early signal
I asked 10 people. Six said they need it and four were neutral. The doctor feature got the strongest reaction, because people often can't understand what a doctor says or writes. This is a small informal check, not proof.

Targets to measure later: at least 60% of started sessions end in Confirm and Save, a median under 30 seconds from mic to saved entry, fewer than one correction per three entries, and at least 40% of groups returning within 30 days.

## 13. Launch plan
Start with college and friend groups, where one person's Split demo spreads in the group chat. Then offer Doctor mode to a few small clinics for testing. Grow through the shareable bill and recap, and through voice-note habits.
