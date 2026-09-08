"""Optional Resolve Studio rough-cut handoff; Python 3, standard library only.

Extract the complete export ZIP first. Run `python build_timeline.py` to inspect
the plan, then `python build_timeline.py --apply` with Resolve Studio open.
This helper never renders, deletes media, or modifies an existing timeline.
API integration has offline contract tests, not a live Resolve certification.
"""

import argparse
import hashlib
import importlib
import json
import math
import os
from pathlib import Path
import re
import sys


class HandoffError(RuntimeError):
    """A condition that needs the user's attention before continuing."""


def _number(value, label):
    if isinstance(value, bool):
        raise HandoffError(f"{label} must be a number, not a boolean.")
    try:
        result = float(value)
    except (ValueError, TypeError):
        raise HandoffError(f"{label} must be a number.") from None
    if not math.isfinite(result):
        raise HandoffError(f"{label} must be finite.")
    return result


def make_plan(manifest, base_dir):
    """Validate the export and resolve assets before any Resolve mutation."""
    if not isinstance(manifest, dict):
        raise HandoffError("project.json must contain a project object.")
    if type(manifest.get("schemaVersion")) is not int or manifest["schemaVersion"] not in (1, 2):
        raise HandoffError("Only schemaVersion 1 or 2 is supported.")
    fps = _number(manifest.get("fps"), "Project fps")
    if fps not in (24, 25, 30, 50, 60):
        raise HandoffError("Use 24, 25, 30, 50 or 60 fps; fractional rates need the manual guide.")
    fps = int(fps)
    scenes = manifest.get("scenes")
    if not isinstance(scenes, list) or not scenes:
        raise HandoffError("The project needs at least one scene.")
    assets = manifest.get("assets", [])
    if not isinstance(assets, list):
        raise HandoffError("Assets must be a list.")
    asset_ids = set()
    for asset in assets:
        if not isinstance(asset, dict):
            raise HandoffError("Each asset must be an object; export the project again.")
        asset_id = asset.get("id")
        if not isinstance(asset_id, str) or not asset_id or asset_id in asset_ids:
            raise HandoffError("Every asset must have a unique nonempty id.")
        asset_ids.add(asset_id)
        if asset.get("kind") not in ("image", "video", "narration", "music", "sfx"):
            raise HandoffError(f"Unsupported kind for asset {asset_id}; export the project again.")
    base = Path(base_dir).resolve()
    entries, seen, cursor = [], set(), 0
    for index, scene in enumerate(scenes, 1):
        if not isinstance(scene, dict):
            raise HandoffError(f"Scene {index} must be an object; export the project again.")
        scene_id = scene.get("id")
        if not isinstance(scene_id, str) or not scene_id or scene_id in seen:
            raise HandoffError("Every scene must have a unique nonempty id.")
        seen.add(scene_id)
        duration = _number(scene.get("duration"), f"Scene {index} duration")
        if duration <= 0:
            raise HandoffError(f"Scene {index} duration must be positive.")
        # Match server/handoff.mjs: quantize each shot, then add frame counts.
        # The displayed timing sheet, SRT and Studio timeline must agree.
        frames = math.floor(duration * fps + 0.5)
        if frames < 1:
            raise HandoffError(f"Scene {index} is shorter than one frame.")
        candidates = [a for a in assets if a.get("sceneId") == scene_id]
        visuals = [a for a in candidates if a.get("kind") in ("image", "video")]
        if not visuals and not scene.get("visualAssetId"):
            raise HandoffError(f"Scene {index} ({scene.get('title', scene_id)}) needs an image or video.")
        # Explicit takes are stable across later imports; blank means newest.
        visual_id = scene.get("visualAssetId")
        visual = next((a for a in assets if a["id"] == visual_id and a["kind"] in ("image", "video")), None) if visual_id else visuals[-1]
        if visual is None:
            raise HandoffError(f"Scene {index} has an invalid selected visual asset.")
        selected = [visual]
        narration = [a for a in candidates if a.get("kind") == "narration"]
        narration_id = scene.get("narrationAssetId")
        if narration_id:
            voice = next((a for a in assets if a["id"] == narration_id and a["kind"] == "narration"), None)
            if voice is None:
                raise HandoffError(f"Scene {index} has an invalid selected narration asset.")
            selected.append(voice)
        elif narration:
            selected.append(narration[-1])
        for asset in selected:
            trim = _number(scene.get("narrationIn" if asset["kind"] == "narration" else "sourceIn", 0), "Source in")
            if trim < 0:
                raise HandoffError("Source in must not be negative.")
            trim_frames = 0 if asset["kind"] == "image" else math.floor(trim * fps + 0.5)
            source_duration = (asset.get("metadata") or {}).get("duration")
            if source_duration is not None and asset["kind"] != "image":
                source_total = math.floor(_number(source_duration, "Media duration") * fps + 0.000001)
                if trim_frames >= source_total:
                    raise HandoffError(f"Source in exceeds the duration of {asset['id']}.")
                if asset["kind"] == "video" and source_total - trim_frames < frames:
                    raise HandoffError(f"Selected video {asset['id']} is shorter than its scene after source in.")
            relative = asset.get("relativePath")
            if not isinstance(relative, str) or not relative:
                raise HandoffError("Asset relativePath is missing; export the project again.")
            if "\\" in relative:
                raise HandoffError("Asset paths must use forward slashes.")
            portable = relative
            if portable.startswith("/") or re.match(r"^[A-Za-z]:", portable):
                raise HandoffError("Asset paths must be relative to the extracted export.")
            if not portable.startswith("assets/") or any(part in ("", ".", "..") for part in portable.split("/")):
                raise HandoffError("Exported asset paths must begin with assets/.")
            path = (base / portable).resolve()
            try:
                path.relative_to(base / "assets")
            except ValueError:
                raise HandoffError("An asset path escapes the extracted export folder.") from None
            if not path.is_file():
                raise HandoffError(f"Missing asset: {relative}. Extract the complete ZIP first.")
            entries.append({"sceneId": scene_id, "sceneTitle": scene.get("title", f"Scene {index}"),
                            "assetId": asset.get("id"), "kind": asset["kind"], "path": str(path),
                            "relativePath": portable, "recordOffset": cursor, "sourceInFrames": trim_frames,
                            "frames": frames})
        cursor += frames
    identity = [{k: v for k, v in entry.items() if k != "path"} for entry in entries]
    digest = hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()[:10]
    title = str(manifest.get("title") or "Untitled")[:55]
    project_id = re.sub(r"[^A-Za-z0-9_-]", "", str(manifest.get("id", "project")))[:12]
    return {"timelineName": f"{title} - Astra {project_id} {digest}", "fps": fps,
            "totalFrames": cursor, "entries": entries,
            "notes": ["Explicit selected takes are used; blank selections use the latest assigned imports.",
                      "Video source audio, music, SFX, transitions, movement and subtitles are added manually.",
                      "Narration starts at its scene boundary and is limited to that scene."]}


def connect_resolve():
    """Use Blackmagic's installed module; do not install third-party bridges."""
    try:
        module = importlib.import_module("DaVinciResolveScript")
    except ImportError:
        support = Path(os.environ.get("PROGRAMDATA", r"C:\ProgramData")) / "Blackmagic Design/DaVinci Resolve/Support/Developer/Scripting/Modules"
        if support.is_dir():
            sys.path.insert(0, str(support))
        try:
            module = importlib.import_module("DaVinciResolveScript")
        except ImportError:
            raise HandoffError("Blackmagic's scripting module was not found. Install Resolve Studio, then follow Help > Developer Documentation. The manual handoff works without Python scripting.") from None
    resolve = module.scriptapp("Resolve")
    if not resolve:
        raise HandoffError("Cannot connect. Open Resolve Studio and an existing project, enable Preferences > System > General > External scripting using: Local, then retry. Free users should use the manual guide.")
    return resolve


def _positive_integer_property(item, property_name, required=False):
    value = item.GetClipProperty(property_name)
    try:
        number = float(value)
        if math.isfinite(number) and number > 0 and number.is_integer():
            return int(number)
    except (TypeError, ValueError):
        pass
    if required:
        raise HandoffError(f"Resolve did not report a usable {property_name} for this clip; place it manually.")
    return None


def _verify_item(item, start, frames, label):
    actual_start = _number(item.GetStart(), f"{label} start")
    actual_duration = _number(item.GetDuration(), f"{label} duration")
    if actual_start != start or actual_duration != frames:
        raise HandoffError(f"Resolve placed {label} at {actual_start} for {actual_duration} frames; expected {start} for {frames}. The partial new timeline is preserved for inspection. Check source frame rates and still-image duration, or finish with the manual guide. No automatic retry occurred.")


def build_timeline(resolve, plan, end_frame_mode="exclusive"):
    """Apply to a fresh reserved bin/timeline, checking actual placement results.

    The injectable Resolve object permits offline failure-path testing. Runtime
    readback remains necessary: source-range behavior differs across media/builds.
    """
    if end_frame_mode not in ("exclusive", "inclusive"):
        raise HandoffError("Unknown source end-frame mode.")
    if "Studio" not in str(resolve.GetProductName()):
        raise HandoffError("Automatic handoff is offered for Resolve Studio only. Use the manual guide with Free.")
    manager = resolve.GetProjectManager()
    project = manager.GetCurrentProject() if manager else None
    if not project:
        raise HandoffError("Open a project in Resolve Studio first.")
    if _number(project.GetSetting("timelineFrameRate"), "Resolve project frame rate") != plan["fps"]:
        raise HandoffError(f"Use a Resolve project configured to {plan['fps']} fps before importing. Existing project settings were not changed.")
    name = plan["timelineName"]
    for index in range(1, int(project.GetTimelineCount()) + 1):
        existing = project.GetTimelineByIndex(index)
        if existing and existing.GetName() == name:
            raise HandoffError(f"Timeline already exists: {name}. It may contain manual edits. Reuse it, or make a new project export after changing the plan; this helper never appends to it.")
    pool = project.GetMediaPool()
    root = pool.GetRootFolder()
    for folder in root.GetSubFolderList() or []:
        if folder.GetName() == name:
            raise HandoffError(f"A prior import reserved bin {name}. Inspect its partial result in Resolve; no duplicate import will be created.")
    # Recheck files immediately before the first mutation.
    for entry in plan["entries"]:
        if not Path(entry["path"]).is_file():
            raise HandoffError(f"Asset disappeared: {entry['relativePath']}")
    original_folder, original_timeline = pool.GetCurrentFolder(), project.GetCurrentTimeline()
    folder = pool.AddSubFolder(root, name)
    if not folder or not pool.SetCurrentFolder(folder):
        raise HandoffError("Could not create/select the import bin. Check the Media Pool before retrying.")
    timeline = None
    expected = []
    try:
        imported = {}
        for entry in plan["entries"]:
            if entry["path"] not in imported:
                items = pool.ImportMedia([entry["path"]])
                if not items or len(items) != 1:
                    raise HandoffError(f"Resolve could not import {entry['relativePath']} as one clip. Check its codec and Media Storage access; inspect the reserved bin before retrying.")
                imported[entry["path"]] = items[0]
        timeline = pool.CreateEmptyTimeline(name)
        if not timeline or not project.SetCurrentTimeline(timeline):
            raise HandoffError("Could not create/select the new timeline. Inspect the reserved bin before retrying.")
        if _number(timeline.GetSetting("timelineFrameRate"), "New timeline frame rate") != plan["fps"]:
            raise HandoffError(f"The new timeline did not inherit {plan['fps']} fps. Inspect it and use the manual guide.")
        for kind in ("video", "audio"):
            if int(timeline.GetTrackCount(kind)) < 1 and not timeline.AddTrack(kind):
                raise HandoffError(f"Could not create the {kind} track.")
        origin = int(timeline.GetStartFrame())
        for entry in plan["entries"]:
            item = imported[entry["path"]]
            if entry["kind"] == "video":
                source_fps = _number(item.GetClipProperty("FPS"), "Video source FPS")
                if source_fps != plan["fps"]:
                    raise HandoffError(f"{entry['relativePath']} is {source_fps} fps. This helper requires {plan['fps']} fps video to avoid ambiguous trims; use the FCPXML or manual guide for mixed rates.")
            frames = entry["frames"]
            trim_frames = entry.get("sourceInFrames", 0)
            if entry["kind"] != "image":
                source_frames = _positive_integer_property(item, "Frames", required=True)
                if trim_frames >= source_frames:
                    raise HandoffError(f"{entry['relativePath']} source in is beyond the available media.")
                if entry["kind"] == "video" and source_frames - trim_frames < frames:
                    raise HandoffError(f"{entry['relativePath']} is shorter than its scene. Trim the scene in the app or select a longer clip.")
                frames = min(frames, source_frames - trim_frames)
            start_value = item.GetClipProperty("Start")
            source_start = _number(start_value, "Source start frame") if start_value not in (None, "") else 0
            if source_start < 0 or int(source_start) != source_start:
                raise HandoffError("Resolve reported an invalid source start frame; place this clip manually.")
            source_start = int(source_start) + trim_frames
            record = origin + entry["recordOffset"]
            info = {"mediaPoolItem": item, "startFrame": source_start,
                    "endFrame": source_start + frames - (1 if end_frame_mode == "inclusive" else 0),
                    "recordFrame": record, "trackIndex": 1,
                    "mediaType": 2 if entry["kind"] == "narration" else 1}
            appended = pool.AppendToTimeline([info])
            if not appended or len(appended) != 1 or not appended[0]:
                raise HandoffError(f"Resolve failed to place {entry['relativePath']}. Inspect the partial new timeline; do not rerun blindly.")
            _verify_item(appended[0], record, frames, entry["relativePath"])
            expected.append((info["mediaType"], record, frames))
        if not manager.SaveProject():
            raise HandoffError("Resolve did not confirm project save. Save and inspect the new timeline manually.")
        # Read the saved track contents, rather than trusting append return values.
        actual = []
        for media_type, track_kind in ((1, "video"), (2, "audio")):
            for item in timeline.GetItemListInTrack(track_kind, 1) or []:
                actual.append((media_type, int(_number(item.GetStart(), "Saved clip start")),
                               int(_number(item.GetDuration(), "Saved clip duration"))))
        if sorted(actual) != sorted(expected):
            raise HandoffError("Saved timeline contents differ from the plan. Inspect the new timeline manually; automatic retries are disabled.")
        return {"timelineName": name, "placedClips": len(expected), "totalFrames": plan["totalFrames"],
                "message": "Rough cut saved and timing read back. Watch it in Resolve before adding movement, mixing, and rendering."}
    finally:
        # Restore navigation even on failure; the new bin/timeline remains visible.
        if original_folder:
            pool.SetCurrentFolder(original_folder)
        if original_timeline:
            project.SetCurrentTimeline(original_timeline)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", type=Path, default=Path(__file__).with_name("project.json"))
    parser.add_argument("--apply", action="store_true", help="Create the reviewed rough cut in an open Resolve Studio project")
    parser.add_argument("--end-frame-mode", choices=("exclusive", "inclusive"), default="exclusive",
                        help="Source-range convention for your Resolve build; every actual duration is verified")
    args = parser.parse_args(argv)
    try:
        with args.project.open(encoding="utf-8-sig") as stream:
            plan = make_plan(json.load(stream), args.project.parent)
        if args.apply:
            result = build_timeline(connect_resolve(), plan, args.end_frame_mode)
        else:
            result = {"dryRun": True, **plan}
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return 0
    except (HandoffError, OSError, ValueError, AttributeError, TypeError) as exc:
        print(f"Handoff stopped: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
