#!/usr/bin/env python
"""Export all Pydantic models as JSON Schema for external consumers (TypeScript, etc.)."""

import json
import sys
from pathlib import Path

# Add src to path
sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from vstudio.models import (
    Timeline,
    Track,
    Clip,
    MediaRef,
    Transcript,
    Word,
    Speaker,
    CaptionStyle,
    CaptionLine,
    CaptionSet,
    Script,
    Beat,
    Narration,
    Scene,
    ClipCandidate,
    CompletenessReport,
    HookRating,
    HookSubScore,
    HookFeatures,
    HookRewrite,
    ReframePlan,
    Transform2D,
    KeyframeTrack,
    Keyframe,
    SpeedKey,
    Rect,
    AspectRatio,
    TrackType,
    MediaType,
    TextCase,
    CaptionAnim,
    BeatIntent,
    TransitionKind,
    Transition,
    HookCriterion,
)

OUTPUT_DIR = Path(__file__).parent.parent / "schemas"
OUTPUT_DIR.mkdir(exist_ok=True)

MODELS = [
    # Core timeline
    ("Timeline", Timeline),
    ("Track", Track),
    ("Clip", Clip),
    ("MediaRef", MediaRef),
    # Transcript/captions
    ("Transcript", Transcript),
    ("Word", Word),
    ("Speaker", Speaker),
    ("CaptionStyle", CaptionStyle),
    ("CaptionLine", CaptionLine),
    ("CaptionSet", CaptionSet),
    # Narrator
    ("Script", Script),
    ("Beat", Beat),
    ("Narration", Narration),
    ("Scene", Scene),
    # Clipper
    ("ClipCandidate", ClipCandidate),
    ("CompletenessReport", CompletenessReport),
    ("ReframePlan", ReframePlan),
    # Hooks
    ("HookRating", HookRating),
    ("HookSubScore", HookSubScore),
    ("HookFeatures", HookFeatures),
    ("HookRewrite", HookRewrite),
    # Geometry/keyframes
    ("Transform2D", Transform2D),
    ("KeyframeTrack", KeyframeTrack),
    ("Keyframe", Keyframe),
    ("SpeedKey", SpeedKey),
    ("Rect", Rect),
    # Enums (exported as string schemas)
    ("AspectRatio", AspectRatio),
    ("TrackType", TrackType),
    ("MediaType", MediaType),
    ("TextCase", TextCase),
    ("CaptionAnim", CaptionAnim),
    ("BeatIntent", BeatIntent),
    ("TransitionKind", TransitionKind),
    ("Transition", Transition),
    ("HookCriterion", HookCriterion),
]


def export_schemas():
    all_schemas = {}

    for name, model in MODELS:
        schema = model.model_json_schema()
        # Remove $defs to keep flat (each model is standalone)
        schema.pop("$defs", None)
        all_schemas[name] = schema

        # Write individual file
        out_file = OUTPUT_DIR / f"{name}.json"
        out_file.write_text(json.dumps(schema, indent=2))
        print(f"  ✓ {name}.json")

    # Write combined
    combined_file = OUTPUT_DIR / "all_schemas.json"
    combined_file.write_text(json.dumps(all_schemas, indent=2))
    print(f"\n✓ Combined: {combined_file}")

    # Generate TypeScript types (basic)
    ts_file = OUTPUT_DIR / "types.ts"
    ts_lines = [
        "// Auto-generated from Pydantic models — DO NOT EDIT",
        "// Run: python scripts/export_schemas.py",
        "",
    ]

    for name, schema in all_schemas.items():
        ts_lines.append(f"export interface {name} {{")
        props = schema.get("properties", {})
        required = set(schema.get("required", []))
        for prop_name, prop_schema in props.items():
            ts_type = json_schema_to_ts(prop_schema)
            optional = "" if prop_name in required else "?"
            ts_lines.append(f"  {prop_name}{optional}: {ts_type};")
        ts_lines.append("}")
        ts_lines.append("")

    ts_file.write_text("\n".join(ts_lines))
    print(f"✓ TypeScript: {ts_file}")


def json_schema_to_ts(schema: dict) -> str:
    """Convert JSON Schema property to TypeScript type (simplified)."""
    if "anyOf" in schema:
        # Handle unions (e.g., optional)
        types = [json_schema_to_ts(s) for s in schema["anyOf"]]
        return " | ".join(t for t in types if t != "null")

    if "type" not in schema:
        return "any"

    t = schema["type"]

    if t == "string":
        if schema.get("format") == "uuid":
            return "string"
        if "enum" in schema:
            vals = " | ".join(f'"{v}"' for v in schema["enum"])
            return vals
        return "string"
    if t == "integer":
        return "number"
    if t == "number":
        return "number"
    if t == "boolean":
        return "boolean"
    if t == "array":
        items = schema.get("items", {})
        return f"{json_schema_to_ts(items)}[]"
    if t == "object":
        if "properties" in schema:
            # Inline object (rare in our models)
            return "{ ... }"
        return "Record<string, any>"
    if t == "null":
        return "null"

    return "any"


if __name__ == "__main__":
    export_schemas()
    print("\n✅ Schema export complete!")
    print(f"Output directory: {OUTPUT_DIR}")