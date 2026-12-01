# Demo video script (target 2:45, hard limit < 3:00)

Record the real app in a desktop browser at 1920 × 1080 (or 1440 × 900), at https://gratefultogod.github.io/tapeshift/. Capture system audio so the tones are heard: the tones are the soundtrack. Do not
add music, third-party logos or trademarks.

Before recording:

- Clear the Downloads folder, close other tabs and set the browser zoom to 100%.
- Use full screen (F11), so no bookmarks, extension icons or other logos show, and turn on Do not disturb.
- Turn off "reduce motion" in the operating system for this recording, so the reels and lamps move.
- Keep a private (incognito) window or a second browser ready for the "fresh window" shot.
- Check that no file dialog or folder path shows your full name; if one does, cut it in editing.
- If talking while clicking is hard, record the screen with system sound first and add the voice-over in editing.

The category is **Resurrection**. The voice-over tells the story: 1970s cassette data storage, brought back with
modern error correction. The picture shows the haunted deck: the first ten seconds hold on it, and every later shot
ties a spooky element to what it measures.

| Time | Shot | Action on screen | Voice-over (suggested) |
| --- | --- | --- | --- |
| 0:00–0:12 | The deck | Hold on the home screen: the piano keys, the blank cassette, the warm lamp glow | "Midnight. In 1976 a home computer loaded its programs from a cassette: no files, just sound. This is TapeShift, a data recorder that does it again for modern files." |
| 0:12–0:28 | REC | Click **field-notes.txt**. Point at the checksum and the exact durations on the profile keys. Press the red **Store to tape** key | "Pick a small file. TapeShift shows its checksum and exactly how long the recording will be. Recording happens in the browser; nothing is uploaded." |
| 0:28–0:48 | The recording | Press **Play** for about 5 s. Point at the turning reels, the VU needle, the green scope, then the frame lanes and the two tones in the spectrogram | "That is the file. The needle is the real output level, the scope is the real signal. A leader tone, then frames: data in green, parity in pale white. Two tones, 1200 and 2400 hertz, the same as the 1970s formats." |
| 0:48–0:58 | Download | Click **Download WAV**. Show the encoding report typed on the J-card | "It's an ordinary WAV, nothing hidden: a format chunk and audio samples." |
| 0:58–1:18 | PLAY, in a fresh window | Open the app in a private (incognito) window or a second browser, press **Recover from Tape**, load the WAV with **Choose file**. Decoding takes a fraction of a second; point at the four green transport lamps | "A fresh browser window, with no shared memory or storage. The decoder only gets the audio. A lamp turns green only when its stage really finished." |
| 1:18–1:38 | Verified | The **VERIFIED** stamp, the text preview, the SHA-256 **Match** stamp, the frame map of ticks and the SNR needle. Scroll to **See the bits** | "Every frame decoded, and the stamp only lands after the SHA-256 matches. The needle is the decoder's estimate of the noise. Here are the real samples around a sync word, with each bit it chose." |
| 1:38–2:08 | TEST: the dead rise | **Signal Lab** → **Generate from sample note** → **Two tape dropouts** → **Damage and decode**. Point at the red dropout bands and the ghost in the frame map. Then press **Clean copy** (it clears the dropouts), tick white noise, set **−2 dB** with the arrow keys, run again: the frame map fills with stitches | "Real tape is not clean. A dropout kills a whole frame, and the parity frames raise it again: that's the ghost. Now heavy hiss: every frame is damaged, and Reed-Solomon stitches each one back together. Every run is seeded and reproducible." |
| 2:08–2:22 | Beyond the limit | Preset **Beyond the limit: 10 dropouts**, run it. Show the **UNVERIFIED** stamp and "No file is offered" | "Past its limits, TapeShift says so. It never hands you a file it cannot verify." |
| 2:22–2:35 | Password (optional, cut if over time) | A pre-made encrypted WAV: the lock lamp waits; wrong password → "Could not unlock"; right one → the image | "Optional password protection: Argon2id and AES-GCM, with the filename encrypted too." |
| 2:35–2:52 | NOTES, then Kiro | **How it works**: the "costume is the instrument" card. Then the repo's `.kiro/` folder in the editor | "Every spooky part is an instrument. Built with Kiro: specs with correctness properties, a bugfix spec, steering, hooks and reviewer agents. Designed to be recordable to cassette; real decks are next." |

## Measured for this script

On the sample note (Reliable profile, seed 7), measured on 2026-12-01:

- **Two tape dropouts:** recovered, 1 frame rebuilt from parity.
- **White noise at −2 dB:** recovered, all 7 frames corrected, 15 bytes repaired by Reed-Solomon.
- **Beyond the limit: 10 dropouts:** not recovered (`NO_FRAMES`).

## Notes for honesty on camera

- Say "designed to be recordable to cassette". Do not say it works with cassettes until that has been tested.
- Mention that the damage in Signal Lab is simulated.
- The numbers on screen are measured in that session. Read them off the screen rather than quoting other runs.

## Backup plan

If the live site is unreachable while recording, use `npm run build && npm run preview` at `http://localhost:4173`.
It behaves the same.
