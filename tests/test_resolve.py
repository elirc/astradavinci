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
import xml.etree.ElementTree as ET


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
    def __init__(self, name, fps=24):
        self.name = name
        self.fps = fps
        self.tracks = {"video": [], "audio": []}

    def GetName(self): return self.name
    def GetSetting(self, name): return str(self.fps)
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
        self.append_infos = []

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
        result = Timeline(name, self.project.fps)
        self.project.timelines.append(result)
        return result

    def AppendToTimeline(self, infos):
        self.append_calls += 1
        info = infos[0]
        self.append_infos.append(info)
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

    def test_selected_take_remains_stable_after_importing_later_variant(self):
        self.manifest["schemaVersion"] = 2
        self.manifest["scenes"][0]["visualAssetId"] = "a1"
        before = self.plan()
        self.manifest["assets"].append({"id":"new", "sceneId":"s1", "kind":"image", "relativePath":"assets/new.png"})
        self.assertEqual(self.plan()["entries"][0]["assetId"], "a1")
        self.assertEqual(before["timelineName"], self.plan()["timelineName"])
        self.manifest["scenes"][0]["visualAssetId"] = "a2"
        self.assertEqual(self.plan()["entries"][0]["assetId"], "a2")
        self.manifest["scenes"][0]["visualAssetId"] = "a3"
        with self.assertRaisesRegex(handoff.HandoffError, "invalid selected visual"):
            self.plan()

    def test_30fps_source_and_voice_trims_apply_and_read_back(self):
        self.manifest.update(schemaVersion=2, fps=30)
        self.manifest["scenes"][0].update(sourceIn=2.02, narrationIn=1.0)
        self.manifest["assets"][0]["kind"] = "video"
        visual = str((self.base / "assets/one.png").resolve())
        voice = str((self.base / "assets/voice.wav").resolve())
        self.resolve.project.fps = "30"
        self.resolve.project.pool.media[visual] = Media(visual, fps=30, frames=300, start=100)
        self.resolve.project.pool.media[voice] = Media(voice, fps=30, frames=90)
        result = handoff.build_timeline(self.resolve, self.plan())
        self.assertEqual(result["totalFrames"], 300)
        infos = self.resolve.project.pool.append_infos
        self.assertEqual((infos[0]["startFrame"], infos[0]["endFrame"]), (161, 341))
        self.assertEqual((infos[1]["startFrame"], infos[1]["endFrame"]), (30, 90))
        self.assertEqual(infos[2]["recordFrame"], 86580)

    def test_invalid_trims_and_selected_voice_fail_before_mutation(self):
        self.manifest["scenes"][0]["sourceIn"] = -0.1
        with self.assertRaisesRegex(handoff.HandoffError, "must not be negative"):
            self.plan()
        self.manifest["scenes"][0]["sourceIn"] = 2
        self.manifest["assets"][0].update(kind="video",metadata={"duration":7})
        with self.assertRaisesRegex(handoff.HandoffError, "shorter than its scene"):
            self.plan()
        self.manifest["assets"][0]["metadata"]["duration"] = 2
        with self.assertRaisesRegex(handoff.HandoffError, "exceeds"):
            self.plan()
        self.manifest["scenes"][0].update(sourceIn=0,narrationAssetId="a1")
        with self.assertRaisesRegex(handoff.HandoffError, "invalid selected narration"):
            self.plan()

    @unittest.skipUnless(shutil.which("node") and (MODULE_PATH.parents[1] / "node_modules/zod").is_dir(), "Install npm dependencies")
    def test_fcpxml_is_parseable_portable_and_preserves_offsets_selected_takes_and_gaps(self):
        self.manifest.update(schemaVersion=2, fps=30, aspectRatio="9:16", revision=4, title='A & B <film> "one"')
        self.manifest["scenes"][0].update(sourceIn=2, narrationIn=1, visualAssetId="a1")
        self.manifest["assets"][0].update(kind="video",metadata={"duration":5,"fps":30000/1001,"width":1920,"height":1080})
        self.manifest["assets"][2]["metadata"] = {"duration":3}
        self.manifest["assets"] = [a for a in self.manifest["assets"] if a["id"] != "a2"]
        for asset in self.manifest["assets"]:
            asset["filename"] = Path(asset["relativePath"]).name
        script = """
import { makeFcpXml } from './server/handoff.mjs';
let input=''; for await(const chunk of process.stdin) input+=chunk;
console.log(makeFcpXml(JSON.parse(input)));
"""
        result = subprocess.run([shutil.which("node"),"--input-type=module","-e",script],input=json.dumps(self.manifest),text=True,capture_output=True,cwd=MODULE_PATH.parents[1],timeout=30,check=True)
        doc=ET.fromstring(result.stdout)
        self.assertEqual(doc.attrib["version"],"1.10")
        self.assertEqual(doc.find("library/event/project").attrib["name"], 'A & B <film> "one" - rough cut r4')
        sequence=doc.find("library/event/project/sequence")
        self.assertEqual(sequence.attrib["duration"],"300/30s")
        gaps=sequence.findall("spine/gap")
        self.assertEqual([g.attrib["offset"] for g in gaps],["0/30s","180/30s"])
        visual,voice=gaps[0].findall("asset-clip")
        self.assertEqual((visual.attrib["start"],visual.attrib["duration"]),("60/30s","90/30s"))
        self.assertEqual((voice.attrib["start"],voice.attrib["duration"]),("30/30s","60/30s"))
        self.assertEqual(gaps[1].findall("asset-clip"),[])
        self.assertEqual([r.attrib["src"] for r in doc.findall("resources/asset/media-rep")],["./assets/a1.png","./assets/a3.wav"])
        self.assertTrue(any(f.attrib.get("frameDuration")=="1001/30000s" for f in doc.findall("resources/format")))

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
