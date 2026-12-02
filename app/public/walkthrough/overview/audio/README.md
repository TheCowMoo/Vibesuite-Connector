# Platform overview recordings

The short admin overview (Help → Platform overview, owners and admins only) plays from here.

**One file for the whole overview** (paste `docs/voiceover/overview/elevenlabs/by-chapter/ov-platform-overview.txt`
into ElevenLabs): save it as `chapters/ov-platform-overview.mp3`. The lines are found automatically
from the pauses between them.

**Or one file per line** (from `docs/voiceover/overview/elevenlabs/by-cue/`): save it here as
`<line id>.mp3`, e.g. `ov-09-calls.mp3`. A per-line file wins over the whole-overview file.

Then run, from the project folder:

```
node docs/voiceover/align-audio.mjs overview
```

Commit the audio and `manifest.json`, then deploy. Lines with no recording yet show as captions.
