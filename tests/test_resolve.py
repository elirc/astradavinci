"""Offline contract tests. These do not certify a live Resolve installation."""

import copy
import csv
import importlib.util
import io
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


MODULE_PATH = Path(__file__).resolve().parents[1] / "resolve" / "build_timeline.py"
SPEC = importlib.util.spec_from_file_location("build_timeline", MODULE_PATH)
handoff = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(handoff)


class Folder:
    def __init__(self, name):
        self.name = name
        self.children = []

    def GetName(self): return self.name
    def GetSubFolderList(self): return self.children


class Media:
    def __init__(self, path, fps=24, frames=240, start=0):
        self.path = path
        self.properties = {"FPS": str(fps), "Frames": str(frames), "Start": str(start)}

    def GetClipProperty(self, name): return self.properties.get(name)


class Clip:
    def __init__(self, start, duration):
        self.start, self.duration = start, duration

    def GetStart(self): return self.start
    def GetDuration(self): return self.duration


class Timeline:
    def __init__(self, name):
        self.name = name
        self.tracks = {"video": [], "audio": []}

    def GetName(self): return self.name
    def GetSetting(self, name): return "24"
    def GetTrackCount(self, kind): return 1
    def GetStartFrame(self): return 86400
    def GetItemListInTrack(self, kind, index): return self.tracks[kind]


class Pool:
    def __init__(self, project):
        self.project = project
        self.root = Folder("Master")
        self.current = self.root
        self.media = {}
        self.append_calls = 0
        self.duration_delta = 0
        self.fail_import = False

    def GetRootFolder(self): return self.root
    def GetCurrentFolder(self): return self.current

    def SetCurrentFolder(self, folder):
        self.current = folder
        return True

    def AddSubFolder(self, root, name):
        folder = Folder(name)
        root.children.append(folder)
        return folder

    def ImportMedia(self, paths):
        if self.fail_import:
            return []
        return [self.media.setdefault(path, Media(path)) for path in paths]

    def CreateEmptyTimeline(self, name):
        result = Timeline(name)
        self.project.timelines.append(result)
        return result

    def AppendToTimeline(self, infos):
        self.append_calls += 1
        info = infos[0]
        clip = Clip(info["recordFrame"], info["endFrame"] - info["startFrame"] + self.duration_delta)
        kind = "audio" if info["mediaType"] == 2 else "video"
        self.project.current.tracks[kind].append(clip)
        return [clip]


class Project:
    def __init__(self):
        self.current = Timeline("My manual edit")
        self.current.tracks["video"] = [Clip(86400, 100)]
        self.timelines = [self.current]
        self.pool = Pool(self)
        self.fps = "24"

    def GetSetting(self, name): return self.fps
    def GetTimelineCount(self): return len(self.timelines)
    def GetTimelineByIndex(self, index): return self.timelines[index - 1]
    def GetMediaPool(self): return self.pool
    def GetCurrentTimeline(self): return self.current

    def SetCurrentTimeline(self, timeline):
        self.current = timeline
        return True


class Manager:
    def __init__(self, project):
        self.project = project
        self.drop_on_save = False

    def GetCurrentProject(self): return self.project

    def SaveProject(self):
        if self.drop_on_save:
            self.project.current.tracks["video"].pop()
        return True


class Resolve:
    def __init__(self):
        self.project = Project()
        self.manager = Manager(self.project)
        self.product = "DaVinci Resolve Studio"

    def GetProductName(self): return self.product
    def GetProjectManager(self): return self.manager


class ResolveHandoffTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        (self.base / "assets").mkdir()
        for filename in ("one.png", "two.png", "voice.wav", "new.png"):
            (self.base / "assets" / filename).write_bytes(b"offline fixture")
        self.manifest = {"schemaVersion": 1, "id": "project1", "title": "The Lantern", "fps": 24,
                         "scenes": [{"id": "s1", "title": "Beginning", "duration": 6},
                                    {"id": "s2", "title": "End", "duration": 4}],
                         "assets": [{"id": "a1", "sceneId": "s1", "kind": "image", "relativePath": "assets/one.png"},
                                    {"id": "a2", "sceneId": "s2", "kind": "image", "relativePath": "assets/two.png"},
                                    {"id": "a3", "sceneId": "s1", "kind": "narration", "relativePath": "assets/voice.wav"}]}
        self.resolve = Resolve()

    def plan(self): return handoff.make_plan(self.manifest, self.base)

    def test_places_images_and_short_narration_at_timeline_absolute_frames(self):
        voice = str((self.base / "assets/voice.wav").resolve())
        self.resolve.project.pool.media[voice] = Media(voice, frames=72)
        original = self.resolve.project.current
        result = handoff.build_timeline(self.resolve, self.plan())
        created = self.resolve.project.timelines[-1]
        self.assertEqual([(c.start, c.duration) for c in created.tracks["video"]], [(86400, 144), (86544, 96)])
        self.assertEqual([(c.start, c.duration) for c in created.tracks["audio"]], [(86400, 72)])
        self.assertEqual(result["totalFrames"], 240)
        self.assertIs(self.resolve.project.current, original)
        self.assertEqual([(c.start, c.duration) for c in original.tracks["video"]], [(86400, 100)])

    def test_repeat_never_appends_to_existing_timeline(self):
        plan = self.plan()
        handoff.build_timeline(self.resolve, plan)
        count = self.resolve.project.pool.append_calls
        with self.assertRaisesRegex(handoff.HandoffError, "already exists"):
            handoff.build_timeline(self.resolve, plan)
        self.assertEqual(self.resolve.project.pool.append_calls, count)
        self.assertEqual(len(self.resolve.project.timelines), 2)

    def test_wrong_timing_stops_immediately_and_preserves_partial_import(self):
        original = self.resolve.project.current
        self.resolve.project.pool.duration_delta = -1
        with self.assertRaisesRegex(handoff.HandoffError, "expected"):
            handoff.build_timeline(self.resolve, self.plan())
        self.assertEqual(self.resolve.project.pool.append_calls, 1)
        self.assertEqual(len(self.resolve.project.timelines), 2)
        self.assertIs(self.resolve.project.current, original)
        with self.assertRaisesRegex(handoff.HandoffError, "already exists"):
            handoff.build_timeline(self.resolve, self.plan())

    def test_failed_import_reserves_bin_to_block_duplicate_retry(self):
        self.resolve.project.pool.fail_import = True
        with self.assertRaisesRegex(handoff.HandoffError, "could not import"):
            handoff.build_timeline(self.resolve, self.plan())
        with self.assertRaisesRegex(handoff.HandoffError, "prior import reserved"):
            handoff.build_timeline(self.resolve, self.plan())
        self.assertEqual(self.resolve.project.pool.append_calls, 0)

    def test_saved_timeline_is_verified_after_save(self):
        self.resolve.manager.drop_on_save = True
        with self.assertRaisesRegex(handoff.HandoffError, "Saved timeline contents differ"):
            handoff.build_timeline(self.resolve, self.plan())

    def test_free_and_wrong_project_rate_are_rejected_before_mutation(self):
        self.resolve.product = "DaVinci Resolve"
        with self.assertRaisesRegex(handoff.HandoffError, "Studio only"):
            handoff.build_timeline(self.resolve, self.plan())
        self.resolve.product += " Studio"
        self.resolve.project.fps = "30"
        with self.assertRaisesRegex(handoff.HandoffError, "24 fps"):
            handoff.build_timeline(self.resolve, self.plan())
        self.assertEqual(self.resolve.project.pool.root.children, [])

    def test_mixed_rate_and_short_video_fail_without_placing_wrong_cut(self):
        self.manifest["assets"][0]["kind"] = "video"
        path = str((self.base / "assets/one.png").resolve())
        for fps, frames, expected_error in ((30, 240, "requires 24 fps video"), (24, 48, "shorter than its scene")):
            with self.subTest(fps=fps, frames=frames):
                resolve = Resolve()
                resolve.project.pool.media[path] = Media(path, fps=fps, frames=frames)
                with self.assertRaisesRegex(handoff.HandoffError, expected_error):
                    handoff.build_timeline(resolve, self.plan())
                self.assertEqual(resolve.project.pool.append_calls, 0)

    def test_path_escape_and_missing_asset_are_rejected(self):
        for bad_path in ("../outside.png", "C:/outside.png", "/outside.png", "assets/missing.png"):
            with self.subTest(path=bad_path):
                self.manifest["assets"][0]["relativePath"] = bad_path
                with self.assertRaises(handoff.HandoffError):
                    self.plan()

    def test_fractional_scene_durations_match_csv_and_srt_per_shot_rounding(self):
        self.manifest["scenes"][0]["duration"] = 1.02
        self.manifest["scenes"][1]["duration"] = 1.02
        plan = self.plan()
        visuals = [e for e in plan["entries"] if e["kind"] == "image"]
        self.assertEqual([e["frames"] for e in visuals], [24, 24])
        self.assertEqual([e["recordOffset"] for e in visuals], [0, 24])
        self.assertEqual(plan["totalFrames"], 48)

    @unittest.skipUnless(shutil.which("node") and (MODULE_PATH.parents[1] / "node_modules/zod").is_dir(),
                         "Install Node and npm dependencies for the cross-language export check")
    def test_javascript_csv_and_srt_match_python_timeline_for_fractional_shots(self):
        for scene in self.manifest["scenes"]:
            scene.update(duration=1.02, narration="Practice narration.")
        for asset in self.manifest["assets"]:
            asset["filename"] = Path(asset["relativePath"]).name
        script = """
import { timelineRows, timelineCsv, captionsSrt } from './server/handoff.mjs';
let input = '';
for await (const chunk of process.stdin) input += chunk;
const project = JSON.parse(input);
console.log(JSON.stringify({ rows: timelineRows(project), csv: timelineCsv(project), srt: captionsSrt(project) }));
"""
        result = subprocess.run([shutil.which("node"), "--input-type=module", "-e", script],
                                input=json.dumps(self.manifest), text=True, capture_output=True,
                                cwd=MODULE_PATH.parents[1], timeout=30, check=True)
        exported = json.loads(result.stdout)
        visuals = [e for e in self.plan()["entries"] if e["kind"] == "image"]
        self.assertEqual([(e["recordOffset"], e["frames"]) for e in visuals],
                         [(row["startFrame"], row["frames"]) for row in exported["rows"]])
        rows = list(csv.reader(io.StringIO(exported["csv"])))
        self.assertEqual([(int(row[2]), int(row[3]), int(row[4])) for row in rows[1:]],
                         [(0, 24, 24), (24, 48, 24)])
        self.assertIn("00:00:00,000 --> 00:00:01,000", exported["srt"])
        self.assertIn("00:00:01,000 --> 00:00:02,000", exported["srt"])

    def test_new_variant_changes_revision_and_latest_asset_is_selected(self):
        before = self.plan()
        self.manifest["assets"].append({"id": "new", "sceneId": "s1", "kind": "image", "relativePath": "assets/new.png"})
        after = self.plan()
        self.assertEqual(after["entries"][0]["assetId"], "new")
        self.assertNotEqual(before["timelineName"], after["timelineName"])

    def test_missing_visual_and_nonfinite_duration_fail_before_connection(self):
        original = copy.deepcopy(self.manifest)
        self.manifest["assets"] = []
        with self.assertRaisesRegex(handoff.HandoffError, "needs an image or video"):
            self.plan()
        self.manifest = original
        self.manifest["scenes"][0]["duration"] = float("nan")
        with self.assertRaisesRegex(handoff.HandoffError, "finite"):
            self.plan()

    def test_malformed_export_has_actionable_validation_errors(self):
        original = copy.deepcopy(self.manifest)
        cases = [("schemaVersion", True, "schemaVersion 1"),
                 ("scenes", ["not an object"], "Scene 1 must be an object"),
                 ("assets", ["not an object"], "Each asset must be an object")]
        for key, value, message in cases:
            with self.subTest(key=key):
                self.manifest = {**original, key: value}
                with self.assertRaisesRegex(handoff.HandoffError, message):
                    self.plan()
        self.manifest = copy.deepcopy(original)
        self.manifest["assets"][0]["kind"] = "executable"
        with self.assertRaisesRegex(handoff.HandoffError, "Unsupported kind"):
            self.plan()


if __name__ == "__main__":
    unittest.main()
