# Prompt for AI app builders

A short, builder-ready prompt describing the ScratchVoice prototype. It describes the full intended product; see PROJECT_DOCUMENTATION.md for what is built today.

```
Build a mobile-first web app prototype called "ScratchVoice": a voice scratchpad that turns speech into organized output. No login. All data in localStorage.

USERS
- Gen Z friend groups in India splitting money after hangouts. They speak fast Hinglish in noisy places.
- Small-clinic doctors dictating notes, with English medicine names inside Hindi, Bengali or English sentences.
Languages: Auto (default), Hinglish, Hindi, Bengali, English. Mixed-language sentences must work in every setting.

DESIGN
Tagline "Don't type it. Say it." with "लिखो नहीं, बोलो।" below. Rounded cards, large tap targets, teal accent, yellow for anything needing confirmation, light/dark toggle. Fonts: Bricolage Grotesque, DM Sans, Noto Sans Devanagari and Bengali. The mic pulses with a live level meter.

SCREENS
Home (language chips, three mode tabs, big mic, examples, Saved with count) > Listening (editable live transcript, Done, Organize) > Result (editable, Confirm and Save; nothing saves before) > Saved Items.

VOICE FLOW
1. Start: tap the mic, press Alt+V, or shake. App shows "Listening...".
2. Speak. Split: "Rahul ne cab ke aath sau diye, Priya ne snacks ke chaar sau, Rohit ne tickets ke teen sau." Doctor: "Fever for three days, mild cough. Paracetamol 500, twice a day, after food, five days. Come back if fever continues." Words appear live; unsure words turn yellow.
3. Finish: tap Done, or stay silent. The user can edit the text.
4. Organize: the result appears and the app reads it back (default on for Split and Doctor). Split: "Rahul paid 800 for the cab. Priya paid 400. Rohit paid 300. Total 1500 rupees." Doctor: "Paracetamol 500 milligrams, twice a day, after food. Please confirm."
5. Follow-up (Split, voice or text): "Who owes what?" gets "Rohit pays Rahul 200 rupees. Priya pays Rahul 100 rupees." "Rahul paid two hundred for snacks" merges into the same Rahul. "Add Meera, she joins for the cab only" adds her to that item. "Undo" removes the last item.
6. Confirm and Save shows "Saved".

MODES
Split: extract person, item, amount. Merge same names. If "Rahul" matches Rahul S and Rahul K, show a yellow "Which Rahul?" card. Do ALL arithmetic in code, never the LLM: total, equal share, minimum-payment settle-up (largest debtor pays largest creditor), and a bill listing each item, who paid, each share, and Gets back / Owes / Settled.
Doctor: yellow banner "Prototype only. Not for real patient data." Sections: Symptoms, Advice, Medicines (name, dose, frequency, timing, duration), Follow-up. Record only what was spoken; never suggest or invent. Unspoken fields show "Not heard". Match names against about 20 sample medicines (Paracetamol, Metformin, Metronidazole, Azithromycin and similar), chosen from a dropdown, never typed. Unclear names ("Metro") turn the row yellow with candidate buttons; saving is blocked until confirmed. Optional clinic price list: bill = quantity (times per day x days, editable) x price, plus consultation fee.
Notes: title and body. Lists become checkable tasks. A person mentioned with a task appears as a badge.

WHEN THINGS GO WRONG
- Noise: yellow bar "It's noisy here. Move closer or use earphones." Keep recording.
- Silence: at 6 seconds "I didn't hear anything. Tap the mic and try again." Auto-stop at 12 seconds.
- Accents or low confidence (below 0.65): highlight the phrase yellow; tapping shows 3 alternatives.
- Wrong language: "This sounds like Hindi. Switch language?"
- Mixed languages: no error. Understand number words ("aath sau" = 800), verbs ("ne ... diye") and frequencies ("din mein do baar" = twice a day) in Hinglish, Hindi and Bengali.
- Misheard numbers (fifteen/fifty): amount turns yellow, "15 or 50?" with two buttons.
- Misheard names ("Pria"): "Did you mean Priya?" Yes / New person.
- Mic blocked or no speech support: show a note and keep the text box working.
- AI parser fails or no key: "Using offline parser", then a rule-based parser runs.
- Accidental shake: toast "Recording started" with Cancel for 3 seconds.

BACKGROUND AND SHORTCUTS
A Background Voice toggle records in a floating bottom bar (live preview, Stop, Cancel). Shortcut Alt+V, changeable and saved. Shake to record (DeviceMotionEvent, iOS permission on tap, about 22 m/s2, 1.6 second cooldown). Manifest-only PWA with a "Quick Record" shortcut to /?quickRecord=1. Note in settings: browsers can't record or detect shakes when closed or locked.

TECH
Web Speech API with hi-IN, bn-IN, en-IN; speechSynthesis for read-back. A server-side LLM call returns strict JSON per mode, never invents unspoken details, and does no arithmetic. Keys stay on the server; on failure, use the offline parser.

TESTS
1. Rahul 800, Priya 400, Rohit 300: total 1500, share 500, Rohit pays Rahul 200, Priya pays Rahul 100.
2. "Rahul paid two hundred for snacks": Rahul 1000, total 1700.
3. Ambiguous "Rahul" triggers "Which Rahul?".
4. "Metro" blocks saving until confirmed.
5. Hinglish, Hindi and Bengali versions match English results.
```
