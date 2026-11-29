# ScratchVoice

**Don't type it. Say it.** लिखो नहीं, बोलो।

A voice scratchpad that understands speech in Hindi, Hinglish, Bengali or English and turns it into something usable.

| Mode | What it does |
|---|---|
| **Split** | Who paid what, who owes whom with the fewest payments, per-item shares, read aloud ("Who owes what?") |
| **Doctor** | Symptoms, advice, a medicine table and follow-up. Records only what is said. Unclear medicines must be confirmed before saving. Optional clinic price list |
| **Notes** | Clean notes and checkable to-dos, with names attached to tasks |

Also: Background Voice recording, a custom keyboard shortcut, shake to record, an installable home-screen app with a Quick Record shortcut, offline (on-device) transcription, saved items, and light/dark mode.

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

## Honest status
This is a prototype. Speech quality for Hinglish, accents and noisy places varies, and the transcript is always editable. Doctor mode is a prototype and is **not for real patient data**. Sign-in, cloud storage and a native app for true background use are planned for the finale.

## Built with AI assistance
This project was built during the hackathon with AI-assisted tools, directed and edited by the author.

## Offline voice note
ScratchVoice uses on-device Whisper Base transcription for microphone input; it does not fall back to browser or cloud speech recognition. The first voice-model download requires an internet connection. After the model and runtime files are cached, transcription runs locally. Choose **English** for Indian English speech; choose Hindi, Bengali, or Hinglish only when you are actually speaking those languages. The first download and model size can take time, and recognition speed depends on the device.

If offline voice cannot start, open the app in a standalone Chrome or Safari tab, allow microphone access, connect once to download the model, and use **Download voice files** before going offline. Docker prepares the ONNX runtime file during the build; the speech model itself is cached by the browser after its first download.

## Microphone troubleshooting
- Use Chrome on Android or desktop, on `localhost` or HTTPS.
- Allow the microphone for the site (lock icon > Site settings).
- Browser speech recognition needs an internet connection. Turn on offline voice to transcribe on the device instead.
- It won't work inside an embedded preview. Open it in its own tab.
