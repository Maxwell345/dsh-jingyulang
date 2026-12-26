#!/usr/bin/env python3
"""Validate 鲸鱼郎 layered art and build non-destructive previews / rigs.

The script never edits source PNGs. It needs Pillow only; no network access.
Run from the plugin root:
  python tools/assets/build_assets.py validate --allow-incomplete
  python tools/assets/build_assets.py build
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import sys
from pathlib import Path
from typing import Any

try:
    from PIL import Image
except Exception as exc:  # pragma: no cover - dependency error is reported to user
    print(f"需要 Pillow 才能运行素材管线：{exc}", file=sys.stderr)
    raise SystemExit(2)

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MANIFEST = ROOT / "assets" / "manifest.json"
DEFAULT_OUT = ROOT / "assets" / "build"
EXPECTED_COSTUMES = ["prince", "suit", "whiteshirt", "bartender", "shota", "maleservant"]
EXPECTED_BODIES = {"chibi": 3.0}
EXPECTED_STATES = [
    "idle_breathe", "blink", "glance", "surprised", "shy", "lie_down",
    "tail_wrap", "stretch", "pet_head", "pet_ear", "pet_hand", "pet_tail",
]
FORBIDDEN_STATES = {"climb", "climb-left", "climb-right", "spin", "turnaround_12", "back_view", "3d"}
SAFE_PATH = re.compile(r"^[A-Za-z0-9_./-]+$")
REQUIRED_LAYERS = [
    "back_hair", "body_base", "costume_base", "neck", "head_base", "ear_l", "ear_r",
    "eye_white_l", "eye_white_r", "iris_l", "iris_r", "pupil_l", "pupil_r",
    "highlight_l", "highlight_r", "eyelid_upper_l", "eyelid_upper_r",
    "eyelid_lower_l", "eyelid_lower_r", "brow_l", "brow_r", "mouth", "front_hair",
    "side_hair_l", "side_hair_r", "costume_overlay", "arm_l", "arm_r", "hand_l", "hand_r",
    "tail", "accessory",
]


def substitute(template: str, body: str, costume: str = "") -> str:
    return str(template).replace("{body}", body).replace("{costume}", costume)


def safe_relative(rel: Any) -> bool:
    if not isinstance(rel, str) or not rel or not SAFE_PATH.match(rel):
        return False
    if rel.startswith("/") or ".." in rel.split("/"):
        return False
    return True


def resolve(asset_root: Path, rel: str) -> Path | None:
    if not safe_relative(rel):
        return None
    target = (asset_root / rel).resolve()
    root = asset_root.resolve()
    if target != root and root not in target.parents:
        return None
    return target


def static_validate(manifest: dict[str, Any]) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    def bad(message: str) -> None:
        errors.append(message)

    if not isinstance(manifest, dict):
        return ["manifest 不是对象"], warnings
    if manifest.get("version") != 1:
        bad("version 必须为 1")
    if manifest.get("character") != "jingyulang":
        bad("character 必须为 jingyulang")
    if manifest.get("canvas") != {"width": 2048, "height": 3072}:
        bad("画布必须为 2048×3072")
    if manifest.get("anchor") != {"x": 1024, "y": 3072}:
        bad("锚点必须为底部中心 (1024, 3072)")

    states = manifest.get("states")
    if not isinstance(states, list) or any(state not in states for state in EXPECTED_STATES):
        bad("states 缺少约定状态")
    if isinstance(states, list) and any(state in FORBIDDEN_STATES for state in states):
        bad("states 不得包含爬墙/转圈/背面/3D")

    bodies = manifest.get("bodies") if isinstance(manifest.get("bodies"), dict) else {}
    if set(bodies) != {"chibi"}:
        bad("只能注册 chibi 骨架")
    for body_id, units in EXPECTED_BODIES.items():
        body = bodies.get(body_id)
        if not isinstance(body, dict):
            bad(f"缺少体型 {body_id}")
            continue
        if body.get("headUnits") != units:
            bad(f"{body_id}.headUnits 必须为 {units}")
        if body.get("anchorsCalibrated") is not True:
            warnings.append(f"{body_id} 的头部/眼位锚点尚未由美术标记为已校准")
        layers = body.get("layers")
        if not isinstance(layers, list) or len(layers) < 30:
            bad(f"{body_id}.layers 缺少标准图层")
            layers = []
        for key in ("base", "head"):
            if not safe_relative(body.get(key, "")):
                bad(f"{body_id}.{key} 路径缺失或不安全")
        if not isinstance(body.get("face"), dict):
            bad(f"{body_id}.face 锚点缺失")
        for key in ("headCenter", "pivot", "nose", "cheekL", "cheekR", "earL", "earR", "eyeL", "eyeR", "mouth", "tailRoot", "wrapRoot", "armL", "armR"):
            point = (body.get("face") or {}).get(key)
            if not (isinstance(point, list) and len(point) == 2 and all(isinstance(v, (int, float)) for v in point)):
                bad(f"{body_id}.face.{key} 必须是 [x, y]")
        for key in ("eyeBoxL", "eyeBoxR"):
            box = (body.get("face") or {}).get(key)
            if not (isinstance(box, list) and len(box) == 4 and all(isinstance(v, (int, float)) for v in box) and box[2] > 0 and box[3] > 0):
                bad(f"{body_id}.face.{key} 必须是 [x, y, w, h]")
        ids = [layer.get("id") for layer in layers if isinstance(layer, dict)]
        if len(ids) != len(set(ids)):
            bad(f"{body_id}.layers 存在重复 id")
        for layer_id in REQUIRED_LAYERS:
            if layer_id not in ids:
                bad(f"{body_id}.layers 缺少 {layer_id}")
        for layer in layers:
            if not isinstance(layer, dict) or not layer.get("id") or not safe_relative(substitute(layer.get("src", ""), body_id, "prince")):
                bad(f"{body_id}.layers 存在无效图层定义")
                continue
            prefix = "costume/{costume}/" if layer["id"] in ("arm_l","arm_r","costume_base","costume_overlay","accessory") else "character/{body}/"
            if not layer["src"].startswith(prefix):
                bad(f"{layer['id']} 绑定路径错误")
            if layer.get("attach") not in ("head", "body"):
                bad(f"{body_id}.{layer.get('id')} attach 必须是 head/body")
            depth = layer.get("depth")
            if not isinstance(depth, (int, float)) or not 0 <= depth <= 1:
                bad(f"{body_id}.{layer.get('id')} depth 超出 0..1")
        order_checks = [
            ("eye_white_l", "iris_l"), ("iris_l", "pupil_l"), ("pupil_l", "highlight_l"),
            ("eye_white_r", "iris_r"), ("iris_r", "pupil_r"), ("pupil_r", "highlight_r"),
            ("highlight_l", "eyelid_upper_l"), ("highlight_r", "eyelid_upper_r"),
            ("head_base", "front_hair"), ("front_hair", "arm_l"), ("tail", "costume_base"),
        ]
        for before, after in order_checks:
            if before in ids and after in ids and ids.index(before) >= ids.index(after):
                bad(f"{body_id}.layers 顺序错误：{before} 必须在 {after} 之前")
        for name, rel in (body.get("mouths") or {}).items():
            if not safe_relative(rel):
                bad(f"{body_id}.mouths.{name} 路径不安全")

    costumes = manifest.get("costumes") if isinstance(manifest.get("costumes"), list) else []
    if len(costumes) != 6:
        bad("必须正好有 6 套服装")
    ids = [c.get("id") for c in costumes if isinstance(c, dict)]
    if len(ids) != len(set(ids)):
        bad("服装 id 重复")
    if any(cid not in ids for cid in EXPECTED_COSTUMES):
        bad("服装缺少约定 id")
    bases = set()
    for costume in costumes:
        if not isinstance(costume, dict):
            bad("服装条目不是对象")
            continue
        cid, body = costume.get("id"), costume.get("body")
        if body != "chibi":
            bad(f"{cid} 必须绑定 chibi")
        for key in ("base", "overlay", "accessory", "preview"):
            rel = costume.get(key)
            if not safe_relative(rel) or not str(rel).endswith(".png"):
                bad(f"{cid}.{key} 必须为安全的 PNG 路径")
        base = costume.get("base")
        if base in bases:
            bad(f"服装共用 costume_base：{cid}")
        bases.add(base)

    poses = manifest.get("poses") if isinstance(manifest.get("poses"), dict) else {}
    if "lie_down" not in poses:
        bad("poses 缺少 lie_down")
    elif poses["lie_down"].get("mode") != "full":
        bad("lie_down 必须是 full 姿势")
    if "tail_wrap" not in poses:
        bad("poses 缺少 tail_wrap")
    elif poses["tail_wrap"].get("mode") != "overlay":
        bad("tail_wrap 必须是 overlay 姿势")
    wrap = poses.get("tail_wrap", {})
    paths = [l.get("src") for l in wrap.get("layers", [])]
    if paths != ["costume/{costume}/tail_wrap_body.png", "character/{body}/poses/tail_wrap_tail.png", "costume/{costume}/tail_wrap_front.png", "character/{body}/poses/tail_wrap_hand.png"] or not wrap.get("headOffsetY"):
        bad("抱尾巴需要专属坐姿服装、共用前尾和双手、坐姿头部偏移")
    return errors, warnings


def inspect_png(asset_root: Path, rel: str, canvas: dict[str, int]) -> tuple[list[str], dict[str, Any]]:
    """Return (errors, info). A missing file is a hard error for the caller."""
    errors: list[str] = []
    path = resolve(asset_root, rel)
    if path is None or not path.is_file():
        return [f"{rel}（缺失）"], {"exists": False}
    try:
        with Image.open(path) as image:
            if image.format != "PNG":
                errors.append(f"{rel}（不是 PNG）")
            width, height = image.size
            if (width, height) != (canvas["width"], canvas["height"]):
                errors.append(f"{rel}（尺寸 {width}×{height}，应为 {canvas['width']}×{canvas['height']}）")
            has_alpha = image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info
            if not has_alpha:
                errors.append(f"{rel}（没有 alpha 通道）")
            else:
                rgba = image.convert("RGBA")
                lo, hi = rgba.getchannel("A").getextrema()
                if hi == 0:
                    errors.append(f"{rel}（全透明）")
                elif lo == 255:
                    warnings = [f"{rel}（没有透明像素，请确认没有背景）"]
                    return errors + warnings, {"exists": True, "width": width, "height": height, "alpha": True, "rgba": rgba.mode == "RGBA"}
                if image.mode != "RGBA":
                    errors.append(f"{rel}（必须导出为 RGBA/PNG-32）")
            bounds = rgba.getchannel("A").point(lambda v: 255 if v >= 128 else 0).getbbox() if has_alpha else None
            return errors, {"exists": True, "width": width, "height": height, "alpha": has_alpha, "bounds": bounds}
    except Exception as exc:
        return [f"{rel}（无法读取：{exc}）"], {"exists": True}


def audit(asset_root: Path, manifest: dict[str, Any]) -> dict[str, Any]:
    static_errors, static_warnings = static_validate(manifest)
    canvas = manifest.get("canvas") if isinstance(manifest.get("canvas"), dict) else {"width": 0, "height": 0}
    bodies = manifest.get("bodies") if isinstance(manifest.get("bodies"), dict) else {}
    costumes = manifest.get("costumes") if isinstance(manifest.get("costumes"), list) else []
    entries: list[dict[str, Any]] = []
    all_complete = len(costumes) == 6 and not static_errors and not static_warnings

    for costume in costumes:
        if not isinstance(costume, dict):
            continue
        cid, body_id = costume.get("id", "?"), costume.get("body", "")
        body = bodies.get(body_id) or {}
        layers = []
        core_errors: list[str] = []
        warnings: list[str] = []
        for source in body.get("layers", []):
            if not isinstance(source, dict):
                continue
            rel = substitute(source.get("src", ""), body_id, cid)
            errs, info = inspect_png(asset_root, rel, canvas)
            for err in errs:
                if "没有透明像素" in err:
                    warnings.append(err)
                else:
                    core_errors.append(err)
            binding = {"attach": "head", "depth": 0.84} if source.get("id") == "accessory" and costume.get("accessoryAttach") == "head" else {}
            layers.append({**source, **binding, "src": rel, "info": info})

        missing_parts: list[dict[str, str]] = []
        mouths: dict[str, str] = {}
        for name, template in (body.get("mouths") or {}).items():
            rel = substitute(template, body_id, cid)
            errs, _ = inspect_png(asset_root, rel, canvas)
            if errs:
                missing_parts.append({"kind": "mouth", "name": name, "rel": rel})
            else:
                mouths[name] = rel

        poses: dict[str, Any] = {}
        for pose_id, spec in (manifest.get("poses") or {}).items():
            if spec.get("mode") == "full":
                rel = substitute((spec.get("sources") or {}).get(body_id, ""), body_id, cid)
                errs, _ = inspect_png(asset_root, rel, canvas)
                poses[pose_id] = {"id": pose_id, "label": spec.get("label", pose_id), "mode": "full", "available": not errs, "src": rel}
                if errs:
                    missing_parts.append({"kind": "pose", "name": pose_id, "rel": rel})
            elif spec.get("mode") == "overlay":
                overlay = []
                overlay_errs: list[str] = []
                for source in spec.get("layers", []):
                    rel = substitute(source.get("src", ""), body_id, cid)
                    errs, _ = inspect_png(asset_root, rel, canvas)
                    overlay_errs.extend(errs)
                    overlay.append({**source, "src": rel, "available": not errs})
                    if errs:
                        missing_parts.append({"kind": "pose", "name": pose_id, "rel": rel})
                poses[pose_id] = {
                    "id": pose_id, "label": spec.get("label", pose_id), "mode": "overlay",
                    "headOffsetY": spec.get("headOffsetY", 0), "available": not overlay_errs, "hide": spec.get("hide", []), "layers": overlay,
                }

        preview_rel = costume.get("preview", "")
        preview_errs, preview_info = inspect_png(asset_root, preview_rel, canvas)
        preview_ready = not preview_errs and preview_info.get("alpha", False)
        if not preview_ready:
            missing_parts.append({"kind": "preview", "name": "preview", "rel": preview_rel})

        bounds = {l["id"]: l["info"].get("bounds") for l in layers}
        measured = None
        if not core_errors and all(bounds.get(k) for k in ("front_hair","head_base","costume_base")):
            crown, chin, sole = bounds["front_hair"][1], bounds["head_base"][3], bounds["costume_base"][3]
            measured = {"crown": crown, "chin": chin, "sole": sole}
            if chin <= crown or sole - crown != 3 * (chin - crown) or measured != manifest.get("proportion"):
                core_errors.append(f"{cid} 实测比例不符 {measured}")
            if preview_ready and (preview_info["bounds"][1],preview_info["bounds"][3]) != (crown,sole):
                core_errors.append(f"{cid} 合成站姿边界不符")
        elif not core_errors:
            core_errors.append("无法测量主发冠、下巴或鞋底")
        core_ready = not core_errors
        pose_ready = bool(poses) and all(pose.get("available") for pose in poses.values())
        complete = core_ready and not static_errors and not missing_parts and not warnings and not static_warnings
        all_complete = all_complete and complete and not core_errors
        entries.append({
            "id": cid, "name": costume.get("name", cid), "body": body_id,
            "measured": measured, "headUnits": body.get("headUnits"), "coreReady": core_ready, "poseReady": pose_ready,
            "complete": complete, "coreErrors": core_errors, "warnings": warnings,
            "missingParts": missing_parts, "layers": layers, "mouths": mouths, "poses": poses,
            "preview": preview_rel, "previewReady": preview_ready,
        })

    return {
        "manifest": {"character": manifest.get("character"), "displayName": manifest.get("displayName"), "version": manifest.get("version")},
        "errors": static_errors,
        "warnings": static_warnings,
        "coreReady": len(entries) == 6 and all(e["coreReady"] for e in entries) and not static_errors,
        "complete": bool(all_complete),
        "costumes": entries,
    }


def _layer_rgba(asset_root: Path, rel: str) -> Image.Image:
    with Image.open(resolve(asset_root, rel)) as image:
        return image.convert("RGBA")


def _write_rig(out: Path, entry: dict[str, Any], manifest: dict[str, Any]) -> None:
    rig_dir = out / "rigs"
    rig_dir.mkdir(parents=True, exist_ok=True)
    body_id = entry["body"]
    body = manifest["bodies"][body_id]
    layers = [
        {"id": l["id"], "src": l["src"], "attach": l["attach"], "motion": l["motion"], "depth": l["depth"], "z": i}
        for i, l in enumerate(entry["layers"])
    ]
    poses: dict[str, Any] = {}
    for pose in entry["poses"].values():
        if pose["mode"] == "overlay":
            poses[pose["id"]] = {key: value for key, value in pose.items() if key != "layers"} | {"layers": pose["layers"]}
        else:
            poses[pose["id"]] = pose
    rig = {
        "version": manifest["version"], "character": manifest["character"],
        "id": f"{body_id}/{entry['id']}", "outfit": entry["id"], "outfitName": entry["name"],
        "body": body_id, "headUnits": body["headUnits"], "canvas": manifest["canvas"],
        "anchor": manifest["anchor"], "face": body["face"], "layers": layers,
        "mouths": entry["mouths"], "poses": poses,
        "states": manifest["states"], "eyeTracking": manifest.get("eyeTracking"),
        "depthScale": manifest.get("depthScale"),
    }
    (rig_dir / f"{body_id}--{entry['id']}.json").write_text(json.dumps(rig, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def _preview_html(entries: list[dict[str, Any]]) -> str:
    buttons = "\n".join(
        f'    <button type="button" data-id="{e["id"]}">{e["name"]} · 三头身 Q 版</button>'
        for e in entries if e.get("coreReady")
    )
    options = "\n".join(
        f'    <option value="{e["id"]}">{e["name"]}</option>' for e in entries if e.get("coreReady")
    )
    first = next((e["id"] for e in entries if e.get("coreReady")), "")
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>鲸鱼郎 · 分层素材预览</title>
<style>
body{{margin:0;background:#101b31;color:#e9f3ff;font-family:"Microsoft YaHei UI",system-ui,sans-serif}}
main{{max-width:920px;margin:0 auto;padding:28px 18px 44px}}h1{{font-size:20px;font-weight:600}}
p{{color:#a9bedb;line-height:1.7;font-size:13px}}select{{font:inherit;padding:8px 10px;border-radius:8px;border:1px solid #496992;background:#182b49;color:#e9f3ff}}
.stage{{margin-top:18px;padding:20px;border:1px solid #324d76;border-radius:18px;background:radial-gradient(ellipse at 50% 28%,#203b64,transparent 70%),#142239;min-height:360px;display:flex;justify-content:center;align-items:flex-end}}
img{{max-width:100%;max-height:72vh;display:block}}
</style>
</head>
<body><main>
<h1>鲸鱼郎 · 分层素材合成预览</h1>
<p>这是素材管线生成的静态预览，只用于验收分层、透明边缘和换装。运行时动画请在桌宠窗口查看。</p>
<label>服装 <select id="outfit">
{options}
</select></label>
<div class="stage"><img id="preview" src="previews/{first}.png" alt="服装预览"></div>
<p>同一体型共享同一组脸、头发、耳鳍与尾巴层；换装只替换 costume_* 与 accessory 层。</p>
</main>
<script>
const sel=document.getElementById('outfit'), img=document.getElementById('preview');
sel.addEventListener('change',()=>{{img.src='previews/'+sel.value+'.png'}});
</script>
</body></html>
"""


def build(asset_root: Path, manifest: dict[str, Any], out: Path, report: dict[str, Any]) -> list[str]:
    errors = list(report.get("errors", []))
    out.mkdir(parents=True, exist_ok=True)
    for entry in report["costumes"]:
        if entry["body"] != "chibi" or not entry["coreReady"]:
            continue
        canvas = manifest["canvas"]
        composite = Image.new("RGBA", (canvas["width"], canvas["height"]), (0, 0, 0, 0))
        for layer in entry["layers"]:
            composite = Image.alpha_composite(composite, _layer_rgba(asset_root, layer["src"]))
        preview_dir = out / "previews"
        preview_dir.mkdir(parents=True, exist_ok=True)
        thumb = composite.copy()
        thumb.thumbnail((512, 768), Image.Resampling.LANCZOS)
        page = Image.new("RGBA", (512, 768), (0, 0, 0, 0))
        page.alpha_composite(thumb, ((512 - thumb.width) // 2, (768 - thumb.height) // 2))
        page.save(preview_dir / f"{entry['id']}.png", format="PNG", optimize=True)
        _write_rig(out, entry, manifest)
    if any(e["coreReady"] for e in report["costumes"]):
        (out / "preview.html").write_text(_preview_html(report["costumes"]), encoding="utf-8")
    (out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="鲸鱼郎素材校验与预览构建")
    parser.add_argument("command", choices=("validate", "build"), nargs="?", default="validate")
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--allow-incomplete", action="store_true", help="即使美术未齐也以 0 退出，仍输出报告")
    parser.add_argument("--json", action="store_true", help="只在标准输出打印 JSON 报告")
    args = parser.parse_args(argv)

    manifest_path = args.manifest.resolve()
    asset_root = manifest_path.parent
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"无法读取 manifest：{exc}", file=sys.stderr)
        return 2
    report = audit(asset_root, manifest)
    if args.command == "build":
        build(asset_root, manifest, args.out.resolve(), report)
    else:
        args.out.mkdir(parents=True, exist_ok=True)
        (args.out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")

    complete = bool(report["complete"])
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(f"鲸鱼郎素材校验 · 核心 {sum(1 for e in report['costumes'] if e['coreReady'])}/6 · 完全齐备 {sum(1 for e in report['costumes'] if e['complete'])}/6")
        if report["errors"]:
            print(f"manifest 错误 {len(report['errors'])} 项：")
            for error in report["errors"][:12]:
                print(f"  ✗ {error}")
        for entry in report["costumes"]:
            state = "✓ 完整" if entry["complete"] else ("△ 核心可渲染" if entry["coreReady"] else "✗ 待入库")
            print(f"  {entry['id']:<12} {state:<10} 核心缺失 {len(entry['coreErrors']):>2} · 附件缺失 {len(entry['missingParts']):>2}")
            for error in entry["coreErrors"][:2]:
                print(f"      · {error}")
        for warning in report["warnings"][:6]:
            print(f"  ! {warning}")
        if args.command == "build":
            print(f"预览与 rig 输出：{args.out}")
            if not report["coreReady"]:
                print("至少一套服装的核心层齐备后才能生成预览。")
        if not complete:
            print("提示：补齐 2048×3072 透明分层 PNG 后再运行 build。")
    if complete:
        return 0
    return 0 if args.allow_incomplete else 1


if __name__ == "__main__":
    raise SystemExit(main())
