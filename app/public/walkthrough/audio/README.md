# Walkthrough recordings

The player in the panel (Help → Watch the walkthrough) reads `manifest.json` here to know what to
play for each line of the script. Two ways to supply audio — mix them freely:

**One file per chapter** (what ElevenLabs gives you from `docs/voiceover/elevenlabs/by-chapter/`):
save it in `chapters/`, named with the chapter number first, e.g. `chapters/09-campaign-contacts.mp3`.
The line boundaries are found automatically from the pauses and the length of each line's text.

**One file per line** (from `docs/voiceover/elevenlabs/by-cue/`): save it here as `<line id>.mp3`,
e.g. `05-15-summary.mp3`. A per-line file always wins over its chapter, so this is also how to
replace a single line without re-recording the chapter.

Then run, from the project folder:

```
node docs/voiceover/align-audio.mjs
```

It prints each line's start and end time and a length check (`×1.00` = exactly as long as its text
suggests). Anything marked "← length unexpected" is worth a listen. It needs Chrome or Edge on this
computer (set `CHROME_PATH` if it can't find it). Commit the audio and `manifest.json`, then deploy.

Lines with no recording yet are shown as captions for their reading time.
