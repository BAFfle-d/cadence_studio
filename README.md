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
- Drag clips to move them. Use the dotted rectangle to select a time range. **Export** lets you pick individual tracks for an MP3, WAV or MIDI file.
- Open the key menu, choose a new key and press **Apply now**. Notes, playback and exports follow the new key. The BPM control changes speed separately.
- Import MIDI or write notes in **Score**. Select parts to see multiple staves, then use **Lyrics** to attach words to notes. Try **Visualizer** during playback for four full-screen views.

## Export a finished mix

1. Choose **Export**. Change **File name** to name this download. Cadence adds the extension. Your project name stays the same.
2. Choose **MP3** for sharing, **WAV** for editing or **MIDI** for notes and lyrics. For music, try stereo MP3 at 192 kbps and 44,100 Hz. For spoken voice, try mono at 96 kbps. For video, choose 48,000 Hz if your editor expects it. The source audio is prepared at 44,100 Hz, so a higher output rate cannot restore missing detail.
3. Pick the tracks and time range. **Normalize volume** optionally raises or lowers the whole audio export so its highest sample before encoding reaches −1 dB. It keeps the balance between tracks and leaves the project unchanged. Check the estimated size beside the download button.
4. Choose **Edit metadata** to add a title, artist, album, composer, genre, year, track number, copyright and comment. Save to return to the export settings. You can also edit credits from the project menu. Credits stay in the project copy. Uncheck **Include metadata** to omit them from one download.
5. Download the file. MP3 uses ID3v2.3 tags and WAV uses RIFF INFO tags. Some players show fewer WAV fields or ignore MP3 timing information. Use WAV for precise edits.

Everything runs locally, including the bundled LAME MP3 encoder. For WAV, 16-bit is suitable for listening and 24-bit keeps finer volume differences for later editing.

## Crossfade from one track to another

1. Select the dotted rectangle and drag across the outgoing track where you want the transition. Choose **Crossfade**. You can also open it from **Fades** in the track controls.
2. Pick the two tracks. The outgoing track starts at its usual level and ends silent. The incoming track starts silent and takes over. If the clips don’t overlap, **Move … to start here** moves all clips on the incoming track together.
3. Enter the duration in milliseconds. **Smooth blend** sounds fuller through the middle. **Straight blend** can work well for two similar sounds.
4. Compare **Before** and **After**, then choose **Apply crossfade**. Click the blend in the timeline to edit or remove it. **Undo** also reverses any move made when applying the blend.

A crossfade controls the two whole tracks. To bring the first one back, add a later crossfade in the opposite direction. Transitions on the same track cannot overlap. Use Auto duck for a temporary dip under speech. Export WAV or MP3 to hear these changes.

## Edit a fade down to the millisecond

Click the magnifier beside **Fade in** or **Fade out**. Drag the white square on the waveform or type a duration in milliseconds. The + and − buttons change it by 1 ms, or 100 ms with Shift held. A second is 1,000 ms.

The zoom slider follows your selection or playhead. At maximum zoom the visible window spans 10 ms, even in a long recording. Beat snapping switches to 1 ms when the view reaches two seconds or less. Choose **Snap off** for free movement. Use the bottom bar to pan or **Fit project** to go back.

Use **Undo** and **Redo** in the top bar or press Ctrl/Command + Z and Ctrl/Command + Shift + Z. Ctrl + Y also redoes a change.

## Make space for each intro

1. Pick the **dotted rectangle** and drag across the part of the music you want to lower.
2. Click **Duck selection**. Choose the voice track that should trigger the change. **Reduce by** sets how far the music dips. **Return time** sets how fast it comes back during a pause.
3. Compare **Before** and **After**, then choose **Apply auto duck**. Repeat for the next intro, using the same voice or a different one.
4. Click the dark green strip below the waveform to edit its times or remove it. Each section stays in its timeline position when clips move.

Sections on a track cannot overlap. The music returns to its usual level outside them. Applying the first section replaces whole-track ducking for that track. A voice still triggers the effect when you export just the music to WAV or MP3.

## Give each side of a cut its own fades

1. Place the playhead inside a clip and click the scissors. If the playhead is outside the clip, click the scissors and then click the cut point. Cadence returns to the arrow tool and selects the right side.
2. Click the left piece and adjust **Clip fades → Fade out**. Click the right piece and set **Fade in**. Each clip has its own volume and two round fade handles. This works on earlier splits too.
3. Drag a piece into an empty gap on a matching line. Green means it fits. Red means the space is occupied or the track type differs. Drag straight up or down to keep the timing, or sideways to change it. Use **Add track → Empty mono** or **Empty stereo** to make room.

Each piece retains its source audio, edits and channel count. Stereo stays together as a pair. Select the track name for shared mixer settings, effects, track fades, crossfades and ducking. Moving a clip changes which track supplies those settings.

## Organize dialogue

Drag a track name up or down, or use **… → Move up / Move down**. To move just one spoken line, select its clip with the arrow tool and click **Move clip**. Pick a destination and keep its start time or place it at the end.

To put several recordings on one line, open **… → Combine tracks** on the line you want to keep. Check the tracks to bring in.

- **Keep timing** preserves the original start times and gaps. Use it for lines that take turns.
- **Place one after another** appends each selected track in track order, keeping gaps inside it. Use it when several recordings start at zero.

Each clip keeps its original label and can still be moved independently. They share the destination track’s settings, and any music that followed those voices for ducking now follows the combined line. Undo separates them again. Combine mono recordings with mono, stereo with stereo, and MIDI parts with MIDI parts. Combined MIDI parts use the destination instrument.

## Keep a copy of your work

The latest session saves in browser storage when available. Browser storage is specific to the browser and address and may be cleared. Use **Project title → Save project copy** to download a portable `.cadence` file containing your recordings and edits. Back it up before switching devices or replacing a project. The GitHub repository contains the app and synthesized demo. Your audio and projects stay on your device.

## How sound and notation work

- The demo uses synthesized instruments, including a wordless lead. Lyrics are text linked to notes.
- MIDI instruments can switch between parallel major and natural minor. Cadence adjusts the third, sixth and seventh scale degrees. Check the starting key in the key menu. Drums keep their pitch.
- Audio recordings can shift in pitch as a whole. Changing the individual chords of a finished recording requires separate notes. Large pitch or speed changes can produce audible artifacts.
- The score is a simplified 4/4 reading view rounded to sixteenth notes. MIDI export carries notes and lyrics. Use MP3 or WAV for recorded audio and effects.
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

The test suite checks transposition, mode changes, drum pitch, clip timing, exported keys and MIDI lyric round trips, section ducking, track order, crossfades, millisecond zoom, independent clip fades, channel matching, single-clip moves, project backups, file naming, MP3 timing, WAV sample formats and embedded credits. See [third-party notices](THIRD_PARTY.txt) for dependency licenses.
