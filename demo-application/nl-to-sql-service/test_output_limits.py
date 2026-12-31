import os
import unittest
from types import SimpleNamespace as Obj
from unittest.mock import MagicMock, patch

import llm
from schema_discovery import Discovery


def reply(reason, text="SELECT partial", tools=None):
    message = Obj(content=text, tool_calls=tools)
    return Obj(choices=[Obj(finish_reason=reason, message=message)], usage=Obj(total_tokens=10))


@patch.dict(os.environ, LLM_PROVIDER="openrouter", NL_CONTEXT_TOKENS="32768")
class OutputTests(unittest.TestCase):
    def test_cutoff_does_not_parse_partial_tool_or_repeat_context(self):
        client = MagicMock()
        complete = client.with_options.return_value.chat.completions.create
        complete.side_effect = [reply("length", tools=[object()]), reply("stop", "SELECT 1")]
        discovery = Discovery(None, [], "", True)
        messages = [{"role":"user","content":"question"}]
        sql, stats = discovery.complete(client, "model", messages)
        self.assertEqual(sql, "SELECT 1")
        self.assertEqual(len(messages), 1)
        self.assertEqual(stats["total_tokens"], 20)
        self.assertEqual([c.kwargs["max_tokens"] for c in complete.call_args_list], [10240,12288])

    @patch("llm.get_client")
    def test_plain_review_recovers_even_with_one_attempt(self, get):
        complete = get.return_value.chat.completions.create
        complete.side_effect = [reply("length"),reply("stop",'{"verdict":"pass"}')]
        text, stats = llm.call_llm("question", retries=1, system="review")
        self.assertEqual(text, '{"verdict":"pass"}')
        self.assertEqual(stats["total_tokens"],20)

    @patch("llm.get_client")
    def test_second_cutoff_blocks_both_paths(self,get):
        client = get.return_value
        client.with_options.return_value = client
        complete = client.chat.completions.create
        complete.return_value = reply("length")
        for discovery in [None,Discovery(None, [], "", True)]:
            complete.reset_mock()
            with self.assertRaises(llm.IncompleteOutput):
                llm.call_llm("question",discovery=discovery)
            self.assertEqual(complete.call_count,2)

    def test_small_context_and_other_stops(self):
        self.assertEqual(llm.output_limit("MAX_TOKENS",10240,11000),11000)
        for reason in ("content_filter",None,"length"):
            with self.assertRaises(llm.IncompleteOutput):
                llm.output_limit(reason,11000,11000)
