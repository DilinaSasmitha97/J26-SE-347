"""Validated per-request controls for read generation only."""
import json
from pathlib import Path
from pydantic import ConfigDict, Field, StrictBool, create_model

DEFAULTS = json.loads((Path(__file__).resolve().parents[1] / "engine-defaults.json").read_text())
EngineSettings = create_model(
    "EngineSettings", __config__=ConfigDict(extra="forbid"),
    **{k: (StrictBool, v) for k, v in DEFAULTS.items() if k != "maxRetries"},
    maxRetries=(int, Field(default=DEFAULTS["maxRetries"], strict=True, ge=1, le=5)),
)


def effective(settings):
    opts = settings.model_dump()
    if not opts["ranking"]:
        opts["reorder"] = opts["pruning"] = False
    if not opts["validation"]:
        opts["refinement"] = False
    if not opts["refinement"]:
        opts["inspection"] = False
    return opts
