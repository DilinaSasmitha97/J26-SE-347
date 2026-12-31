"""Bounded, read-only schema discovery. No connection or SQL executor is exposed."""
import itertools
import json
import os
import re
import time

import llm


def tool(name, description, argument):
    return {"type": "function", "function": {
        "name": name, "description": description,
        "parameters": {"type": "object", "additionalProperties": False,
                       "properties": {argument: {"type": "string", "maxLength": 128},
                                      "offset": {"type": "integer", "minimum": 0}},
                       "required": [argument]}}}


TOOLS = [
    tool("search_schema", "Find permitted table and column names. Empty query lists tables.", "query"),
    tool("describe_table", "Get exact column types and foreign keys of a permitted table.", "table"),
    tool("get_relationships", "Get incoming and outgoing composite foreign keys for a table.", "table"),
]
ARGUMENTS = {t["function"]["name"]: t["function"]["parameters"]["required"][0] for t in TOOLS}


def page(items, offset=0, limit=3200):
    lines = []
    size = 0
    for i, item in enumerate(items):
        if i < offset:
            continue
        cost = len(item.encode()) + 1
        if size + cost > limit or len(lines) >= 80:
            if not lines:
                raise ValueError("Schema entry exceeds discovery budget.")
            lines.append(f"More results available at offset {i}.")
            break
        size += cost
        lines.append(item)
    return "\n".join(lines) or "No matching metadata."


class Discovery:
    def __init__(self, catalog, selected, schema, enabled):
        self.catalog = catalog
        self.selected = selected
        self.schema = schema
        self.enabled = enabled
        self.fallback = False
        self.calls = []
        self.rounds = 0
        self.first_count = len(selected)
        self.deadline = time.monotonic() + 100
        self.provider = os.getenv("LLM_PROVIDER", "cerebras").lower().strip()
        default = 1048576 if (self.provider == "openrouter" and
                              llm.OPENROUTER_MODEL == "deepseek/deepseek-v4.1-flash-1214") else 32768
        self.window = int(os.getenv("NL_CONTEXT_TOKENS", str(default)))
        self.output = min(llm.OUTPUT_LIMIT, self.window // 3)

    def lookup(self, name, arguments):
        try:
            args = json.loads(arguments)
            key = ARGUMENTS[name]
            value = args[key]
            offset = args.get("offset", 0)
            if (set(args) - {key, "offset"} or not isinstance(value, str) or len(value) > 128
                    or type(offset) is not int or offset < 0):
                raise ValueError()
        except (ValueError, TypeError, KeyError, AttributeError):
            return "Invalid schema request."
        tables = self.catalog.tables
        if name == "search_schema":
            words = re.findall(r"\w+", value.lower())
            def results():
                if not words:
                    yield from self.selected
                    return
                for table, data in tables.items():
                    hits = [c for c in data["columns"] if any(w in c.lower() for w in words)]
                    if hits or any(w in table.lower() for w in words):
                        yield table
                        for c in hits:
                            yield f"  {table}.{c}"
            return page(results(), offset)
        if value not in tables:
            return "No matching metadata."
        if name == "describe_table":
            lines = (f"{col} {kind}" for col,kind in tables[value]["columns"].items())
            return page(itertools.chain(lines, self.edges(value)), offset)
        return page(self.edges(value), offset)

    def edges(self, value):
        for table, data in self.catalog.tables.items():
            for local, target, remote in data["keys"]:
                if value in (table,target):
                    yield " AND ".join(f"{table}.{a} = {target}.{b}" for a,b in zip(local,remote))

    def generate(self, prompt, retries=2, profiler=None, system=None):
        # Conservative byte bound for byte-level tokenizers. Reserve space for
        # tool schemas, chat framing and completion, even for a repair prompt.
        budget = self.window - self.output - 2048
        oversized = len(prompt.encode()) > budget
        if oversized:
            self.fallback = True
            if self.schema not in prompt:
                raise ValueError("Cannot isolate the schema in this oversized prompt.")
            index = "Use schema tools to verify columns before answering. Permitted tables:\n"
            index += page(self.selected, limit=max(128, budget // 5))
            prompt = prompt.replace(self.schema, index, 1)
            if not self.rounds:
                self.first_count = 0
        if len(prompt.encode()) > budget:
            raise ValueError("Question, rules and schema catalog exceed the model budget.")
        if not (self.enabled or oversized):
            return llm.call_llm(prompt, retries=retries, profiler=profiler, system=system,
                                available=self.window - len(prompt.encode()) - 2048)
        if self.provider not in ("openrouter", "openai", "groq"):
            raise ValueError("This provider does not support demo schema discovery. Choose a tool-capable provider.")
        return llm.call_llm(prompt, retries=1, profiler=profiler, discovery=self, system=system)

    def complete(self, client, model, messages):
        usage = dict(prompt_tokens=0, completion_tokens=0, total_tokens=0)
        inspected = not self.fallback
        limit = self.output
        retried = False
        while True:
            remaining = self.deadline - time.monotonic()
            if self.rounds >= 9 or remaining <= 0:
                raise ValueError("Schema discovery exceeded the request time or round limit.")
            available = self.window - len(json.dumps([messages, TOOLS], ensure_ascii=False).encode()) - 256
            if limit > available:
                raise ValueError("Schema discovery replies exceed the model context budget.")
            self.rounds += 1
            response = client.with_options(timeout=remaining, max_retries=0).chat.completions.create(
                model=model, messages=messages, tools=TOOLS, temperature=0, max_tokens=limit)
            for key in usage:
                usage[key] += getattr(response.usage, key, 0) or 0
            choice = response.choices[0]
            larger = llm.output_limit(choice.finish_reason, limit, limit if retried else available)
            if larger:
                # Discard the whole fragment, including partial tool arguments.
                retried = True
                limit = larger
                continue
            limit = self.output
            message = choice.message
            if not message.tool_calls:
                if choice.finish_reason != "stop" or not (message.content or "").strip():
                    raise ValueError("Model returned an incomplete SQL draft.")
                if not inspected:
                    raise ValueError("The model did not inspect the oversized schema. Try again.")
                return message.content.strip(), usage
            if len(self.calls) + len(message.tool_calls) > 6:
                raise ValueError("Schema discovery reached the six-call limit.")
            messages.append({"role":"assistant", "content":message.content,
                             "tool_calls":[call.model_dump(exclude_none=True) for call in message.tool_calls]})
            for call in message.tool_calls:
                name = call.function.name
                result = self.lookup(name, call.function.arguments)
                if name in ARGUMENTS and result not in ("Invalid schema request.", "No matching metadata."):
                    inspected = True
                self.calls.append(name if name in ARGUMENTS else "unknown")
                messages.append({"role":"tool","tool_call_id":call.id,"content":result})
