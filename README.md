# Cadence Studio

A beginner-friendly digital audio workstation (DAW) for multitrack audio and MIDI. Cadence runs in your browser, with local sound processing and no AI service or account required.

## Open the studio

1. Open [Cadence.html](./Cadence.html) in this repository and click **Download raw file** in the file toolbar. You can also use **Code → Download ZIP** on the repository home page and extract it.
2. Open the downloaded `Cadence.html` in a recent desktop browser. If your browser restricts local HTML, use the local server instructions below.
3. Press **Space** to play the *Morning Light* demo. Click the project title to start a blank project, open an existing one, or save a copy.

![Cadence timeline with five tracks and track controls](studio.png)

## Try these edits

- Click a track name for volume, stereo position, fades and effects. **M** silences a track and **S** plays it alone. Hover or tap an information icon for a plain-language explanation.
- Choose **Try effects** and compare **Before** with **After** on the same passage. Close to discard, or apply to keep it. Use Ctrl/Command + Z to undo.
- For a quieter backing track under a voice, click Acoustic Guitar, enable **Auto duck** and choose Lead Vocal. Adjust how much it dips and how quickly it comes back.
- Drag clips to move them. Use the dotted rectangle to select a time range. **Export** lets you pick individual tracks for a stereo WAV or MIDI file.
- Open the key menu, choose a new key and press **Apply now**. Notes, playback and exports follow the new key. The BPM control changes speed separately.
- Import MIDI or write notes in **Score**. Select parts to see multiple staves, then use **Lyrics** to attach words to notes. Try **Visualizer** during playback for four full-screen views.

## Keep a copy of your work

The latest session saves in browser storage when available. Browser storage is specific to the browser and address and may be cleared. Use **Project title → Save project copy** to download a portable `.cadence` file containing your recordings and edits. Back it up before switching devices or replacing a project. The GitHub repository contains the app and synthesized demo. Your audio and projects stay on your device.

## How sound and notation work

- The demo uses synthesized instruments, including a wordless lead. Lyrics are text linked to notes.
- MIDI instruments can switch between parallel major and natural minor. Cadence adjusts the third, sixth and seventh scale degrees. Check the starting key in the key menu. Drums keep their pitch.
- Audio recordings can shift in pitch as a whole. Changing the individual chords of a finished recording requires separate notes. Large pitch or speed changes can produce audible artifacts.
- The score is a simplified 4/4 reading view rounded to sixteenth notes. MIDI export carries notes and lyrics. Use WAV for recorded audio and effects.
- Recording requires microphone permission and a supported browser. Use localhost or HTTPS for reliable microphone and audio worklet access.

## Run from source

Use Node.js 24 and npm. From the project directory, run

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. To test, build the web app in `dist/` and regenerate the self-contained file, run

```sh
npm test
npm run build
npm run standalone
```

The test suite checks transposition, mode changes, drum pitch, clip timing, exported keys and MIDI lyric round trips. See [third-party notices](THIRD_PARTY.txt) for dependency licenses.
