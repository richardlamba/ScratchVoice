# ScratchVoice

**Don't type it. Say it.** लिखो नहीं, बोलो।

A voice scratchpad that understands speech in Hindi, Hinglish, Bengali or English and turns it into something usable.

| Mode | What it does |
|---|---|
| **Split** | Who paid what, who owes whom with the fewest payments, per-item shares, read aloud ("Who owes what?") |
| **Doctor** | Symptoms, advice, a medicine table and follow-up. Unclear medicine names can be compared with a locally maintained clinic list and must be reviewed. Optional clinic price list |
| **Notes** | Clean notes and checkable to-dos, with names attached to tasks |

Also: Background Voice recording, a custom keyboard shortcut, shake to record, an installable home-screen app with a Quick Record shortcut, online-first browser speech recognition with an optional on-device Whisper fallback, saved items, and light/dark mode.

## Run it
```
docker compose up --build
```
Open http://localhost:3000. No keys and no `.env` file are needed.

The first start installs packages, so it can take a few minutes.

Without Docker: `bun install` (or `npm install`), then `npm run dev`.

## Keys
None are required. AI parsing is optional and needs a server-side key (see `.env.example`). Without it, the app switches to its built-in offline parser and everything still works.

## Tests
```
npm test
```
Covers the split maths and settle-up, name merging, "Which Rahul?", item-only joins, Hinglish parity, the doctor note and medicine confirmation, notes tasks, and the shortcut matching.

## Repo layout
```
src/routes/index.tsx      home, listening and result screens
src/components/           Split, Doctor, Notes results, Saved items, Quick record dialog
src/hooks/                speech and quick-capture (shortcut, shake) hooks
src/lib/                  parsers, split maths, medicine matcher, storage, offline speech
public/                   icons, manifest, offline speech runtime
docs/PROJECT_REPORT.md    full project report
docs/                     idea, impact and builder prompt
```

## Local medicine vocabulary

Doctor mode reuses the medicine names already present in the app: the built-in medicine list, names in the existing local Clinic Price List, and previously confirmed medicine names in saved Doctor notes. Clear, high-confidence spelling/transcription matches are normalized automatically (for example, a close pronunciation of Paracetamol); uncertain or lookalike names remain flagged for review. The original spoken wording is preserved for comparison. No additional API key or cloud medicine database is required. This is text matching, not medical verification: a qualified professional must still check the medicine, strength and dose. The app does not automatically import names from uploaded bills.

## Honest status
This is a prototype. Speech quality for Hinglish, accents and noisy places varies, and the transcript is always editable. Doctor mode is a prototype and is **not for real patient data**. Sign-in, cloud storage and a native app for true background use are planned for the finale.

## Built with AI assistance
This project was built during the hackathon with AI-assisted tools, directed and edited by the author.

## Speech recognition
ScratchVoice defaults to online-first browser speech recognition when the browser provides the Web Speech API. Browser support and recognition quality vary, and some browser implementations send audio to an online recognition service. If the browser recognition service is unavailable or reports a network/service error, ScratchVoice shows a clear error and keeps online mode selected; it does not silently switch. Choose offline mode manually to use on-device Whisper Base. Choose **English** for Indian English speech; choose Hindi, Bengali, or Hinglish only when you are actually speaking those languages. The offline model must be downloaded once while connected, and speed depends on the device.

If offline voice cannot start, open the app in a standalone Chrome or Safari tab, allow microphone access, connect once to download the model, and use **Download voice files** before going offline. Docker prepares the ONNX runtime file during the build; the speech model itself is cached by the browser after its first download.

## Microphone troubleshooting
- Use Chrome on Android or desktop, on `localhost` or HTTPS.
- Allow the microphone for the site (lock icon > Site settings).
- Online browser speech recognition needs browser support and an available recognition service. A service/network error is shown instead of silently switching modes. Switch to offline mode to transcribe on the device; download the model first.
- It won't work inside an embedded preview. Open it in its own tab.
