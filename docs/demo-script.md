# Demo video script (target 2:45, hard limit < 3:00)

Record the real app in a desktop browser (1440 × 900 or 1920 × 1080) at the deployed URL, or at `npm run preview`
if the deployment is not ready yet. Use system audio capture so the tones are heard. Do not use copyrighted music
or third-party logos; the tones themselves are the soundtrack.

Before recording: clear the Downloads folder, close other tabs, set the browser zoom to 100%, and keep a second
browser (or a private window) ready for the "different browser" shot.

| Time | Shot | Action on screen | Voice-over (suggested) |
| --- | --- | --- | --- |
| 0:00–0:12 | Home | Slow scroll over the hero | "In 1976 a home computer loaded its programs from a cassette. No files, just sound: a low tone for zero, a high tone for one. TapeShift brings that back for modern files." |
| 0:12–0:30 | Store to Tape | Click **field-notes.txt**. Point at name, size and SHA-256. Show the Reliable/Fast cards with exact durations. Click **Store to tape** | "Pick a small file. TapeShift shows its checksum and exactly how long the recording will be, then encodes it in the browser. Nothing is uploaded." |
| 0:30–0:50 | Recording | Press **Play** for 4–5 s (leader tone, then the warble). Point at the live scope, the frame lanes and the two tones in the spectrogram | "This is the file. A one-second leader tone, then frames: data in teal, parity in violet. The spectrogram shows the two tones, 1200 and 2400 hertz, the same as 1970s tape formats." |
| 0:50–1:00 | Download | Click **Download WAV**. Show the encoding report (duration, baud, overhead) | "It's an ordinary WAV, nothing hidden: just a format chunk and audio samples." |
| 1:00–1:25 | Fresh browser | Open the app in the **second browser**, go to **Recover from Tape**, drop the downloaded WAV | "Now a different browser, with no shared memory or storage. The decoder only gets the audio." |
| 1:25–1:45 | Verified | Show the green banner, the text preview, both SHA-256 lines with **Match**, and the frame map. Scroll to **See the bits** | "Every frame decoded and the SHA-256 matches. Here are the real samples around a sync word, with each bit the decoder chose." |
| 1:45–2:15 | Signal Lab | Click **Generate from sample note**, preset **Two tape dropouts**, **Damage and decode**. Point at the red gaps, the blue rebuilt frame and "verified". Then preset **Heavy hiss (3 dB SNR)** and run it | "Real tape is not clean. Two dropouts wipe out whole frames, and parity frames rebuild them. Heavy hiss creates bit errors, and Reed-Solomon corrects them. Every run is seeded and reproducible." |
| 2:15–2:30 | Honest failure | Preset **Beyond the limit: −6 dB SNR**, run it. Show "Not recovered" and "No file is offered" | "Past its limits, TapeShift says so. It never hands you a file it cannot verify." |
| 2:30–2:40 | Password (optional, cut if over time) | Show a pre-made encrypted WAV asking for a password; wrong password → "Could not unlock"; right one → image preview | "Optional password protection uses Argon2id and AES-GCM. The filename is encrypted too." |
| 2:40–2:55 | Close | **How it works** page, then the repo's `.kiro/` folder in the editor | "Built with Kiro: specs with correctness properties, steering that turns honesty rules into tests, hooks, and reviewer agents. Designed to be recordable to cassette. Real decks are next." |

## Notes for honesty on camera

- Say "designed to be recordable to cassette". Do not say it works with cassettes until that has been tested.
- Mention that the damage in Signal Lab is simulated.
- Numbers on screen are measured in that session. Read them off the screen rather than quoting other runs.

## Backup plan

If the deployment is not live, record against `npm run build && npm run preview` at `http://localhost:4173`, and
state the deployment URL in the description once it exists.
