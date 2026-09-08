# Finish your first 60-second film

Use the seeded **The last garden on Mars** project. It contains ten six-second scenes, original practice stills, and a narration script. A film made from moving still images is a complete first exercise; replace the visuals with your own material as you learn.

1. **Set the brief.** Confirm 60 seconds, 16:9, and 24 fps in the project details. Read the narration aloud and shorten anything that does not fit naturally. In Production, write a one-sentence opening hook and move the stage to Script.
2. **Choose the shots.** In Storyboard, check each scene's purpose, duration, narration, visual, and camera note. Select a specific visual take to keep it stable when you add replacements. Save the project.
3. **Practice one skill.** Open Learn and start with your first sequence. Assemble three shots in Resolve using the lesson. Mark the skill practiced only after doing it; lesson progress and production status are separate.
4. **Record your voice.** Record in a quiet room with the equipment you have. Import each scene's WAV or MP3 as narration and select it in that scene. You can also keep one complete recording and align it manually in Resolve. Record source and permission notes for anything you import.
5. **Create a checkpoint.** Open Resolve handoff and download the ZIP. Extract the whole kit to a permanent folder and read `START-HERE.md`. Keep `assets/` beside `project.json` and `timeline.fcpxml`; moving these files can break Resolve's media links.
6. **Import the rough cut.** Create a 24 fps, 1920 x 1080 Resolve project. Import `timeline.fcpxml` through its timeline import controls and locate the extracted assets folder if prompted. This handoff is intended for Free or Studio; live import has not been verified here. Check all ten shots, their order, media links, and voice placement. The CSV provides a manual assembly reference: six seconds at 24 fps is 144 frames.
7. **Add purposeful movement.** Apply the keyframes lesson to a gentle Zoom or Position change on the discovery and seedling shots. Leave some shots still. Refine the pacing by watching the sequence.
8. **Finish sound, color, and captions.** Put any permitted music on a separate track and lower it during speech. Listen for clipped or missing words. Make exposure and color consistent. Import `captions.srt` if useful and correct it against the actual recording: these are planned captions, not a transcript of your voice.
9. **Render in Resolve.** Use an available MP4/H.264 delivery preset at your project resolution and frame rate. Save a separate Resolve project backup. The app does not render the timeline or publish the result.
10. **Review the real export.** Import the MP4 into the app as video. In Production, select it as the final render and save. Watch it completely, add timestamped notes, and fix problems in Resolve. Import each new render as a separate asset, select it, and repeat the viewing pass. A new selection resets the final viewing checks.
11. **Prepare the release.** Fill in the YouTube title, description, thumbnail, and other upload details in Production. Complete the viewing and permission checks after reviewing them. Readiness reports the saved plan and available metadata; it cannot judge the quality of the edit.
12. **Publish and back up.** Download an updated ZIP, copy the information from `youtube.md` into YouTube Studio, and upload manually. Check the processed video there. Record the published URL and date in the app, save, and download a fresh backup to another drive. Keep the Resolve project backup too.

## Ask for useful help

In AI copilot, try: "Help me make the reveal clearer in scenes 6 and 7. Keep the total runtime at 60 seconds and explain one editing technique I should practice."

Choose a connected subscribed CLI, or copy the prepared prompt into your existing Claude or Codex app. The prompt includes the saved brief, scene plan, selected media metadata, and production notes. It does not contain the images or recordings, so describe what you actually saw or heard when requesting critique.

For a replacement scene plan, paste the JSON, inspect the preview, and apply only the changes you want. Existing scene IDs keep assignments connected. Save a ZIP checkpoint before a major rewrite; the app also retains up to 50 saved revisions.

## Recover a checkpoint

Use Production's project history to restore an earlier saved plan as a new revision. Original media stays on disk, including media belonging to later revisions. Restore is refused if required originals are missing or no longer match.

To recover on another machine, import the complete ZIP. This creates a new project with the included media and leaves existing projects intact. JSON alone contains only the plan. ZIPs contain the current project and currently listed assets; copy the entire stopped app's data directory to preserve old revision and AI task history as well.

## When to use more automation

The FCPXML rough cut is the usual handoff. Once you understand manual assembly, inspect the optional `build_timeline.py` included in the kit. Python 3 is needed only for that helper. Run `python build_timeline.py --help`, then `python build_timeline.py` for a dry-run plan before considering its `--apply` option.

The Python helper has separate Studio and installed scripting-module requirements. Offline tests do not prove compatibility with your installed Resolve version. Keep working timelines separate, inspect any imported result, and finish motion, mixing, grading, captions, and delivery in Resolve.

Continue with [the five-minute production workflow](PRODUCTION-WORKFLOW.md) for a larger original project. Enter your installed Resolve version and edition in the workspace and consult the installed manual or [Blackmagic's training materials](https://www.blackmagicdesign.com/products/davinciresolve/training) when a control differs.
