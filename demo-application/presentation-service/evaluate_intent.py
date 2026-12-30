"""
Accuracy of the intent classifier on labelled questions.

    python evaluate_intent.py                    rules only, no provider calls
    python evaluate_intent.py --llm              full classifier (uses provider quota)
    python evaluate_intent.py --llm --set dev    one HR split
    python evaluate_intent.py --spider           also the Spider benchmark (rules only)
"""
import argparse
import json
import sys
import time
from pathlib import Path
from unittest.mock import patch

import intent_hr_testset
import llm
from intent_classification import classifier

PROTOTYPE = Path(__file__).resolve().parents[2] / "Vonara" / "Presentation and Prediction Layer prototype"


def spider(split):
    data = json.loads((PROTOTYPE / "benchmark_data" / "spider_dev_intent.json").read_text(encoding="utf-8"))
    return [(c["question"], c["intent"], False) for c in data["cases"] if c["split"] == split and c.get("intent")]


def prototype():
    data = json.loads((PROTOTYPE / "intent_testset.json").read_text(encoding="utf-8"))
    return [(c["query"], (c["intent"],), c["prediction_required"]) for c in data["cases"]]


def evaluate(name, cases, pause=0.0):
    intent_ok = prediction_ok = confident_wrong = asked = 0
    failures, misses = [], []
    for question, accepted, prediction in cases:
        response, details = classifier.classify_intent_detailed(question)
        rule = details.rule_decisions["intent"]
        good = response["intent"] in accepted
        same = response["prediction_needed"] == prediction
        intent_ok += good
        prediction_ok += same
        asked += details.llm_status not in ("not-needed", "unavailable")
        if details.llm_status.startswith("failed"):
            failures.append(question)
        confident_wrong += not good and rule.confidence >= classifier.RULE_TRUST_THRESHOLD
        if not (good and same):
            misses.append(f"  {question}\n      got {response['intent']} prediction={response['prediction_needed']}"
                          f" | expected {'/'.join(accepted)} prediction={prediction}"
                          f" | rules {rule.confidence:.2f}, llm {details.llm_status[:60]}")
        if pause and details.llm_status != "not-needed":
            time.sleep(pause)
    n = len(cases)
    print(f"{name}: intent {intent_ok}/{n} ({intent_ok / n:.1%}), prediction {prediction_ok}/{n} ({prediction_ok / n:.1%}), "
          f"wrong with confident rules {confident_wrong}, AI asked {asked}, AI failed {len(failures)}")
    return misses


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--llm", action="store_true")
    parser.add_argument("--set", choices=("dev", "holdout", "all"), default="all")
    parser.add_argument("--spider", action="store_true")
    parser.add_argument("--pause", type=float, default=0.0, help="seconds between AI calls (rate limits)")
    parser.add_argument("--misses", action="store_true", help="list the misclassified questions")
    args = parser.parse_args()
    sets = []
    if args.set in ("dev", "all"):
        sets.append(("HR dev", intent_hr_testset.DEV))
    if args.set in ("holdout", "all"):
        sets.append(("HR holdout", intent_hr_testset.HOLDOUT))
    if args.set == "all" and not args.llm and PROTOTYPE.exists():
        sets.append(("Prototype test set", prototype()))
        if args.spider:
            sets += [("Spider DEV", spider("DEV")), ("Spider TEST", spider("TEST"))]
    with patch.object(classifier, "log_step", lambda *a, **k: None):
        for name, cases in sets:
            if args.llm:
                misses = evaluate(name, cases, args.pause)
            else:
                with patch.object(llm, "is_available", return_value=False):
                    misses = evaluate(name, cases)
            if args.misses:
                print("\n".join(misses))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
