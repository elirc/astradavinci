# A repeatable workflow for a five-minute YouTube video

Use AstraDaVinci to organize production decisions and recovery checkpoints, and use DaVinci Resolve to make the finished edit. This walkthrough works for an explanation, short documentary, or story built from your own footage, illustrations, screen recordings, or externally generated assets.

## 1. Set up the production and source files

Create a project with a specific viewer, one clear idea, a target duration of 300 seconds, and 16:9 for this exercise. Choose 24, 25, 30, 50, or 60 fps before editing, then match the Resolve timeline. Use the source frame rate and intended motion to make that choice; this app currently supports those integer timeline rates.

Keep camera originals in a separately backed-up folder. Prepare manageable editing copies when files exceed the app's 2 GiB per-file limit, and keep the full portable kit below its 4 GiB expanded limit. Include room for the final render. An editing copy is a separate file; the app does not generate proxies or automatically relink them to camera originals in Resolve.

Optionally run `npm.cmd run setup:media` on Windows x64 and restart the app. It installs an FFprobe executable after checking the publisher's archive checksum. Select an existing installation with `ASTRA_FFPROBE_BIN` instead if preferred. New imports can then report duration, dimensions, codecs, and frame rate. Reimport an existing asset as a new take if it needs fresh metadata; retain the old original.

## 2. Build a hook and a script you can record

In Production, write the hook, viewer promise, and call to action. Add any deadline and concrete blockers. Plan an opening that quickly establishes what the viewer will get, a sequence of useful developments, and a satisfying ending.

Draft narration in scenes, then read it aloud with a timer. Adjust the words and durations until the five-minute target is credible. Each scene should state its purpose, what viewers see, what they hear, and any movement or sound cue. A scene can contain a longer explanation with several shots you will refine in Resolve; plan at the level that helps you edit.

Ask Claude or Codex a specific question through AI copilot, such as: "Find the weakest transition in this five-minute script and propose two simpler versions." Both adapters use the same saved context. Switch providers or copy the prompt into your subscribed app. Preview a proposed scene plan before applying it; AI text does not silently rewrite the project.

## 3. Gather assets with useful records

Import footage, stills, narration, music, and sound effects in the Asset library. Give each a scene assignment where helpful. Record the source, permission or license, and generation prompt. Correct those notes when you learn more. Keep recurring character and visual-style references in the project brief.

Generated material comes from tools you choose separately; this app's Claude and Codex adapters provide text assistance. Those subscriptions do not make arbitrary image, video, or voice services available inside this app. Use your own recordings or existing licensed material when that gets the video finished sooner.

Keep alternate takes as separate assets. Resolve unknown metadata by inspecting the source in Resolve, using FFprobe, or replacing the file. Format checks do not establish that footage tells the story or that you have permission to use it.

## 4. Choose takes and make the first handoff

Choose a specific visual and any narration take for each scene. Enter the source in-point where the desired excerpt begins. Check that the visual has enough remaining footage for the scene duration. The default "latest assigned" selection helps while gathering material; explicit selections keep later imports from changing the intended cut.

Save and inspect Production's readiness checks. Fix missing media and impossible source trims before generating a cut. Open a lesson when its technique solves the next editing problem: trimming, a still-image push-in, audio levels, color continuity, or captions.

Download the handoff ZIP as a checkpoint and extract it to a permanent folder. Keep its structure intact. It contains `project.json`, `assets/`, `timeline.fcpxml`, timing CSV, script, draft captions, and instructions, plus the production and publishing worksheets.

## 5. Edit the rough cut in Resolve

Open a Resolve project at the chosen frame rate and resolution. Import `timeline.fcpxml` through its timeline import controls and point media relinking at the extracted assets folder if needed. Check every cut, the source offsets, total duration, and narration alignment.

The FCPXML handoff is intended for Free or Studio and has not been tested with a live Resolve installation here. The guide and CSV provide a manual assembly path. Treat the imported timeline as a starting point; codecs, version differences, and mixed source frame rates may need adjustments in Resolve.

Back up your working Resolve project separately. If you change the app's plan and export another kit, inspect its rough cut in a separate timeline. Re-exporting the plan does not synchronize changes into your existing Resolve edit or preserve effects you applied there.

Refine around what the viewer needs. Remove repetition, check transitions between ideas, and add supporting shots where an explanation is hard to follow. Keep important scene decisions and blockers current in the app without documenting every mouse movement.

## 6. Finish audio, picture, and captions

Align dialogue and narration to the finished cut. Clean distracting edits, set music and effects under the voice, and listen on headphones and ordinary speakers. Match exposure and color across shots, then apply any creative look consistently. Add titles and motion where they improve understanding.

Use the exported SRT as a draft only. Its timestamps come from planned scene durations, not speech recognition or your final timeline. Correct the wording, retime it against the actual recording, and check readability at phone size.

Render a review MP4 from Resolve at the project frame rate and intended resolution, using an available codec. Export a Resolve project backup too. The app does not render media or manage Resolve's project library.

## 7. Review the rendered file, then repeat

Import the render into the app as video. Select it as the final render in Production and save. Watch it completely. The player can add a note at the current playback time; include a concrete fix and a scene association when useful.

If the browser cannot decode the file, review it in Resolve or a local player and enter timestamps manually. Fix issues in Resolve, resolve the relevant notes, render again, and import the next render as a separate asset. Select the new file and repeat the viewing pass. Changing the final render clears its recorded checks; changing the thumbnail clears its review check.

Stage labels describe where you think the work is. Readiness checks describe saved facts, file availability, and your recorded confirmations. A green check does not mean the app watched, heard, or approved the creative result. Save changes before relying on the readiness report.

## 8. Prepare the upload and publish manually

Choose the actual release render and thumbnail. Write the YouTube title and description, add tags if useful, and enter chapters using the final render's timestamps. Complete the permission, audio, captions, thumbnail, and full-export viewing checks after doing the review. Download the updated ZIP and open `youtube.md` for the upload worksheet.

Upload the final file yourself in YouTube Studio. Copy the prepared metadata, choose the audience and relevant disclosures, review YouTube's processing and checks, and set the visibility there. Watch the processed upload, including captions, audio, and the ending. The app's visibility field is a plan; it does not publish or change your account.

Record the published URL and date, move the stage to Published, and save. Write one lesson from this video that you will apply to the next one.

## 9. Keep recovery practical

Download a fresh ZIP after saving the release details and keep a copy on another drive. Importing it restores the current plan and included assets as a new project with the original asset IDs; existing projects remain intact. The importer checks declared paths, sizes, media types, and checksums before committing.

The app retains the current revision and up to 49 earlier snapshots. Restoration creates a new revision and verifies that required originals remain available. Removing an asset keeps its original on disk for recovery but excludes it from future ZIPs. To retain all old originals, revisions, and AI tasks, stop the app and back up its complete data directory separately.

Keep camera originals and Resolve project backups alongside that recovery plan. A portable kit contains the app's current plan and media; it does not back up the completed Resolve timeline. Read the [limits and setup notes](../README.md) before scaling to larger projects.
