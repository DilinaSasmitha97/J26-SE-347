import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "presentation-service"))
import input_adapter
import prediction
from result_profiler import profile_results, coerce_measures
from prediction_layer.analysis import build_analysis
for i, result in enumerate(json.loads(Path(__file__).with_name("synthetic.json").read_text())):
    adapted = input_adapter.adapt_result(result)
    profile = profile_results(adapted.rows, analysis=build_analysis("TREND_ANALYSIS",True))
    report = prediction.assess_readiness(profile, coerce_measures(adapted.rows,profile), profile.measure_columns[0])
    print(i, profile.temporal_column, profile.measure_columns, report.verdict, report.reason)
