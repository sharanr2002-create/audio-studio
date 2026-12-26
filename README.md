# Audio Studio

A free, static, installable PWA for local audio recording and editing.

## Features
- Microphone recording with pause/resume and live level meter.
- IndexedDB local library and audio import.
- Trim audio while preserving the original.
- Offline steady-noise reduction using high-pass filtering and adaptive gating.
- Merge selected clips and export WAV.
- PWA caching for offline app shell.

## Limitations
- Browser recording formats vary by device and browser.
- WAV export is included; MP3 export is not.
- Noise reduction is conventional filtering/gating, not AI denoising or source separation. It works best on steady low-level noise; keep the original recording.
- Imported formats depend on browser audio decoder support.

## Install
Open the HTTPS GitHub Pages URL. On iPhone use Safari → Share → Add to Home Screen. On Android use the browser menu → Install app.