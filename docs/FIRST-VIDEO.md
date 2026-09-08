# Finish your first 60-second film

Use the seeded **The last garden on Mars** project. It contains ten six-second stills and a short narration. Your first output can be a film made from moving still images; generated video is optional.

1. **Read the story.** In the project workspace, read the idea and character notes. Read the narration aloud. Shorten anything that does not fit naturally in its six-second shot.
2. **Inspect the storyboard.** Select each scene and check its purpose, visual, duration, and camera note. The practice images share one simple landscape style; replace them with your own images whenever useful.
3. **Practice one skill.** Open Learn and start with “Your first sequence.” Follow the steps in Resolve for three shots. Mark the skill practiced only after you do it. Marking a lesson does not claim that the film is edited.
4. **Record narration.** Record your own voice with the recorder you have, in a quiet room. Import a WAV or MP3 into the app as narration, assigned to the corresponding scene, or keep a complete narration recording unassigned for manual editing. No paid voice service is required.
5. **Download the editing kit.** Open the Resolve view and export the ZIP. Extract the entire folder somewhere permanent. Read START-HERE.md. The CSV is a timing reference, not an automatic timeline import.
6. **Build the rough cut.** Create a new 24 fps Resolve project, set 1920 × 1080 resolution, import the assets, and arrange visuals in the CSV order. Use the listed frame counts; six seconds at 24 fps is 144 frames. Align narration by listening.
7. **Give a few stills movement.** Use the keyframes lesson to create a gentle Zoom change on the discovery and seedling scenes. Keep some shots static so the movement has a purpose.
8. **Make the voice clear.** Put music on a separate track if you have suitable licensed music. Lower it during narration. Listen for abrupt edits, clipped audio, and words that are hard to hear. Import the SRT if you want captions and retime it to the actual spoken words.
9. **Export in Resolve.** In Deliver, choose an available MP4/H.264 preset at 1080p and 24 fps. Render locally. The app does not automatically render, upload, or publish.
10. **Watch and reflect.** Play the complete MP4 outside Resolve. Write one thing that worked and one improvement in project notes. Mark the scenes edited and the delivery checklist complete after verifying the result.

## Ask for help without losing context

In Copilot, choose a task such as “Help me pace the reveal” and run it with a connected subscribed CLI. Only the project text and asset metadata are sent by this version. It cannot hear the narration or see the video; describe specific problems or paste observations.

If neither CLI is ready, copy the prepared prompt into Claude or Codex yourself. Paste a JSON scene plan back only when you intend to replace the current shot plan. Review the result and keep your exported kit as a checkpoint. Switching assistants retains the same project context.

## When to use automation

Once you can assemble three shots manually, inspect the optional exported `build_timeline.py` helper. Python 3 is required only for this helper. Run it without arguments for a dry-run plan. Its `--apply` option needs Studio, the official installed scripting module, and an open 24 fps project. It creates a fresh timeline and refuses duplicate imports, preserving existing edits.

Finish motion, music, titles, caption timing, and the render manually. The helper's offline tests do not establish compatibility with your installed Resolve build; inspect its output before continuing.

Menus and controls can change between releases. Enter your actual version/edition in the project and consult the official [Blackmagic training materials](https://www.blackmagicdesign.com/products/davinciresolve/training) or your installed manual when a control differs.
