"""Paid Qwen evaluation. Run from this folder with a new output path."""
import contextlib
import json
import os
from pathlib import Path
import sys


def run(destination):
    os.environ.update(LLM_PROVIDER="openrouter", OPENROUTER_MODEL="qwen/qwen-2.5-coder-32b-instruct")
    import api

    settings = json.loads(Path("../engine-defaults.json").read_text())
    settings.update(tools=False, pruning=True)
    cases = Path("../docs/forecast-history/baseline-history.jsonl").read_text().splitlines()
    with destination.open("x") as output, open(os.devnull, "w") as quiet:
        for case in cases:
            index, question, *_ = json.loads(case)
            request = api.TranslateRequest(user_query=question, engine_settings=settings,
                                           forecast_history=index < 5)
            with contextlib.redirect_stdout(quiet):
                response = api.translate_query(request)
            row = [index, question, response.predicted_sql, response.metadata.get("total_tokens"),
                   response.metadata.get("is_valid")]
            print(json.dumps(row), file=output, flush=True)
            print(index, "compiler", row[-1], flush=True)


if __name__ == "__main__":
    run(Path(sys.argv[1]))
