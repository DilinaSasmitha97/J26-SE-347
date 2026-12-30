"""
Sentence patterns that decide an intent the keyword scores get wrong.

The stage-8 lexicon adds up single keywords, so it cannot tell "the probability
of turnover next month" (one figure) from a trend, or "average salary by job
level" (a comparison) from one average. These patterns read the shape of the
question instead. They are local to this demo, not copied from stage 8.

pattern_intent() returns None when no pattern applies; the scores then decide.
"""

import re
from typing import Optional, Tuple

_PERIOD = r"(?:day|week|month|quarter|year)s?"
_DIMENSION = (
    r"(?:(?:job|employment|age|pay|cost|work|leave|contract|skill|salary)\s+)?"
    r"(?:department|team|branch|region|location|office|level|grade|role|position|title|gender|"
    r"manager|project|type|category|shift|country|city|status|nationality|cent(?:er|re)|group|band)s?"
)

# One figure expressing how likely something is.
PROBABILITY = re.compile(
    r"\b(?:probability|likelihood|odds)\b|\bchances?\s+(?:of|that|to|for|we|is|are)\b"
    r"|\bwhat(?:'s| is| are| will be)?\s+(?:the|our)\s+(?:\w+\s+)?risk\s+(?:of|that)\b"
    r"|\bhow\s+(?:likely|probable)\b"
)

GROUPED = re.compile(
    r"\b(?:by|per|across)\s+" + _DIMENSION + r"\b|\b(?:for|in|of|by)\s+(?:each|every)\b"
)
OVER_PERIODS = re.compile(
    r"\b(?:per|by|each|every)\s+" + _PERIOD + r"\b|\b(?:daily|weekly|monthly|quarterly|yearly|annually)\b"
    r"|\bover\s+(?:the\s+)?(?:next|coming|following|last|past)\b|\bover time\b|\btrends?\b"
)
_AVERAGE = re.compile(r"\b(?:average|mean|typical)\b")
_AGGREGATE = re.compile(
    r"\b(?:average|mean|total|sum|number of|count|how many|how much|headcount|turnover|attrition|"
    r"absenteeism|rates?|costs?|spend(?:ing)?|taken|paid|median|maximum|minimum)\b"
)
_SELECTS_ONE = re.compile(r"^(?:which|who)\b")

# "What is our turnover rate?", "What will headcount be next month?"
_METRIC = (
    r"(?:headcount|turnover|attrition|absenteeism|retention|workforce size|payroll|"
    r"\w+\s+(?:rate|cost|percentage))"
)
METRIC_FIGURE = re.compile(
    r"^what(?:'s| is| was| will)\s+(?:be\s+)?(?:(?:the|our|my)\s+)?"
    r"(?:(?:current|overall|expected|projected|estimated|total|employee|staff|voluntary|annual)\s+)*"
    + _METRIC + r"\b"
)
EXTREME_FIGURE = re.compile(r"^what(?:'s| is| was)\s+the\s+(?:maximum|minimum|median)\b(?!.*\b(?:each|per|by)\b)")

COMPARES_TWO = re.compile(
    r"^(?:is|are|was|were|do|does|did)\b.{2,80}\b(?:higher|lower|more|less|fewer|better|worse|greater|longer|shorter)\b"
    r".{0,60}\b(?:or|than)\b"
    r"|^which\b.{2,60}\b(?:higher|lower|more|fewer|better|worse|greater)\b.{2,60}\bor\b"
    r"|\b(?:stack|measure)s? up against\b|\bhow\b.{2,60}\bcompare\b"
)
DIRECTION = re.compile(
    r"\b(?:going|trending|heading|gone|went)\s+(?:up|down)\b"
    r"|^(?:is|are|was|were|has|have|will)\b.{2,60}\b(?:increas|decreas|ris|fall|grow|shrink|improv|declin|worsen)(?:e|es|ed|ing|en)?\b"
    r"|\bhow\s+(?:has|have|had|did|does|do|is|are|will)\b.{2,60}\b(?:chang|evolv|develop|progress|grow|grew|vary|trend)"
)
RELATES = re.compile(
    r"\b(?:is|are|was|were)\b.{2,60}\b(?:related|linked|tied|connected)\s+to\b"
    r"|\b(?:link|connection|association)\s+between\b|\brelates? to\b"
    r"|^do(?:es)?\b.{2,60}\b(?:higher|lower|more|less|longer|shorter|better)\b.{2,60}\b(?:show|have|get|mean|bring|see)\s+(?:higher|lower|more|less|fewer|better)\b"
    r"|\bdo(?:es)?\b.{2,60}\b(?:affect|influence|improve|reduce|increase|decrease|impact|drive|lead to)\s+\w+"
)
SHARE = re.compile(
    r"\b(?:split|mix|balance)\s+(?:between|of|by)\b|\b(?:as a|what)\s+share\b|\bmake-?\s?up of\b|\bshare of\b|\bproportion of\b"
    r"|\bfraction of\b|\bratio of\b.{2,60}\bto\b|\bhow much of\s+(?:the|our)\s+(?:total|overall|whole)\b"
)
SPREAD = re.compile(
    r"\bhow\s+(?:is|are|was|were)\b.{2,60}\b(?:spread|distributed)\b"
    r"|\b(?:age|salary|tenure|pay|experience|income)\s+(?:distribution|spread)\b"
    r"|\bdistribution of\b.{0,40}\b(?:age|ages|salary|salaries|tenure|pay|income|hours|scores)\b"
)
ANOMALY = re.compile(r"\b(?:anomal\w*|outliers?|unusual\w*|abnormal\w*|suspicious\w*|irregular\w*|unexpected\w*|spikes?)\b")
# "the department with the most employees": an ordered pick, even with "how many".
WITH_EXTREME = re.compile(r"\b(?:with|by|has|have|had) the (?:most|least|fewest|highest|lowest|largest|smallest|greatest)\b")
# "employees with their total overtime": one aggregate per listed row.
WITH_AGGREGATE = re.compile(r"\bwith (?:their|its) (?:total|average|number of|count of)\b")
# "the email and phone of each employee": stored attributes, nothing aggregated.
_ATTRIBUTES_OF_EACH = re.compile(r"^(?:what are|list|show|give me|display)\b.*\b(?:of|for) each\b")
_COMPUTED = re.compile(
    r"\b(?:average|mean|total|sum|numbers? of|count|counts|how many|how much|median|maximum|minimum|"
    r"most|least|highest|lowest|largest|smallest|headcount|rates?|percent\w*|share|month|quarter|year)\b"
)
TOP_N = re.compile(r"\b(?:top|bottom)\s+\d+\b")

# Future wording that needs a model, not a stored date.
_FUTURE_PERIOD = re.compile(
    r"\b(?:next|coming|following|upcoming)\s+(?:(?:\d+|few|two|three|four|five|six|twelve)\s+)?" + _PERIOD + r"\b|\btomorrow\b"
)
_ESTIMATE = re.compile(r"\b(?:will|going to|likely|expect\w*|estimat\w*|predict\w*|forecast\w*|project(?:ed|ion)\w*|risk|outlook)\b")
# Stored future dates: contracts, holidays, approved leave, planned interviews.
_SCHEDULED = re.compile(
    r"\b(?:expir\w+|scheduled|approved|booked|planned|due|holidays?|interviews?|"
    r"start(?:s|ing)?|end(?:s|ing)?|renewals?|deadlines?)\b"
)


def pattern_intent(text: str) -> Optional[Tuple[str, float, str]]:
    """(intent, confidence, reason) for normalized question text, or None."""
    grouped = GROUPED.search(text)
    periods = OVER_PERIODS.search(text)

    if ANOMALY.search(text):
        return None  # the lexicon already gives anomalies precedence
    if RELATES.search(text):
        return "CORRELATION", 0.85, "asks whether one measure relates to another"
    if PROBABILITY.search(text) and not _SELECTS_ONE.search(text):
        if periods:
            return "TREND_ANALYSIS", 0.80, "a likelihood over several periods"
        if grouped:
            return "COMPARISON", 0.80, "a likelihood for each group"
        return "KPI_SINGLE_VALUE", 0.90, "one likelihood figure"
    if TOP_N.search(text):
        return None
    if COMPARES_TWO.search(text):
        return "COMPARISON", 0.85, "asks which of two sides is higher"
    if DIRECTION.search(text):
        return "TREND_ANALYSIS", 0.85, "asks how a value moves"
    if WITH_EXTREME.search(text):
        return "RANKING", 0.80, "picks the highest or lowest"
    if WITH_AGGREGATE.search(text):
        return "COMPARISON", 0.75, "an aggregate for each listed row"
    if _ATTRIBUTES_OF_EACH.search(text) and not _COMPUTED.search(text):
        return "DETAIL_LOOKUP", 0.80, "stored attributes of each record"
    if SHARE.search(text) and not re.search(r"\b(?:maximum|minimum|average)\b", text):
        return "PROPORTION", 0.85, "asks for parts of a whole"
    if SPREAD.search(text) and not grouped:
        return "DISTRIBUTION", 0.85, "asks how one numeric value is spread"
    if _SELECTS_ONE.search(text):
        return None
    if periods and _AGGREGATE.search(text) and not _AVERAGE.search(text) and not grouped:
        return "TREND_ANALYSIS", 0.80, "an aggregate for each period"
    if grouped and _AGGREGATE.search(text) and not periods:
        return "COMPARISON", 0.80, "an aggregate for each group"
    if not grouped and not periods and (METRIC_FIGURE.search(text) or EXTREME_FIGURE.search(text)):
        return "KPI_SINGLE_VALUE", 0.80, "one metric figure"
    return None


def future_reading(text: str) -> Optional[str]:
    """
    ESTIMATE   a future likelihood, or a change over future periods: needs a forecast
    SCHEDULED  records with a stored future date: a lookup, not a forecast
    SOFT       a future period that does not settle it
    None       no future period
    """
    if not _FUTURE_PERIOD.search(text) and not re.search(r"\bupcoming\b", text):
        return None
    if PROBABILITY.search(text) or re.match(r"(?:please )?estimate\b", text) or (DIRECTION.search(text) and _ESTIMATE.search(text)):
        return "ESTIMATE"
    if _SCHEDULED.search(text) and not _ESTIMATE.search(text):
        return "SCHEDULED"
    return "SOFT"
