"""Built-in safe tools for Shifts Assistant (math, datetime, web search, webpage fetch)."""
import ast
import ipaddress
import json
import logging
import math
import os
import re
import socket
from datetime import datetime, timedelta, timezone as dt_timezone
from html.parser import HTMLParser
from typing import Any, Dict, List
from urllib.parse import urlparse
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx

logger = logging.getLogger(__name__)

MAX_TOOL_OUTPUT_CHARS = 4000
HTTP_TIMEOUT_SECONDS = 8.0
MAX_FETCH_BYTES = 262144  # 256 KB

TOOL_DEFINITIONS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "web_search",
            "description": (
                "Search the web for up-to-date information, news, documentation, or facts. "
                "Use this when the user asks about recent events, live data, or facts you are unsure about."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Search query keywords.",
                    },
                    "max_results": {
                        "type": "integer",
                        "description": "Maximum number of results to return (1-8). Defaults to 5.",
                        "default": 5,
                    },
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "fetch_webpage",
            "description": (
                "Fetch and extract readable text from a public http/https webpage URL. "
                "Use this when the user provides a URL or wants details from a search result."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {
                        "type": "string",
                        "description": "Public http or https URL to fetch.",
                    },
                },
                "required": ["url"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "calculate",
            "description": (
                "Evaluate a mathematical expression accurately (arithmetic, powers, percentages, "
                "sqrt, sin, cos, tan, log, factorial, pi, e)."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "expression": {
                        "type": "string",
                        "description": "Math expression to evaluate, e.g. 'sqrt(144) + 15 * 0.18'.",
                    },
                },
                "required": ["expression"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_current_datetime",
            "description": "Get the current date, time, and day of the week in a given IANA timezone.",
            "parameters": {
                "type": "object",
                "properties": {
                    "timezone": {
                        "type": "string",
                        "description": "IANA timezone name, e.g. 'UTC', 'Asia/Kolkata', 'America/New_York'.",
                        "default": "UTC",
                    },
                },
                "required": [],
            },
        },
    },
]

_SAFE_MATH_NAMES = {
    "pi": math.pi,
    "e": math.e,
    "tau": math.tau,
}

_SAFE_MATH_FUNCS = {
    "abs": abs,
    "round": round,
    "min": min,
    "max": max,
    "sqrt": math.sqrt,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "asin": math.asin,
    "acos": math.acos,
    "atan": math.atan,
    "log": math.log,
    "log10": math.log10,
    "log2": math.log2,
    "exp": math.exp,
    "floor": math.floor,
    "ceil": math.ceil,
    "factorial": lambda n: math.factorial(int(n)) if 0 <= int(n) <= 170 else (_ for _ in ()).throw(ValueError("Factorial argument out of range (0-170).")),
}

_BINARY_OPS = {
    ast.Add: lambda a, b: a + b,
    ast.Sub: lambda a, b: a - b,
    ast.Mult: lambda a, b: a * b,
    ast.Div: lambda a, b: a / b,
    ast.FloorDiv: lambda a, b: a // b,
    ast.Mod: lambda a, b: a % b,
    ast.Pow: lambda a, b: a ** b if abs(b) <= 1000 else (_ for _ in ()).throw(ValueError("Exponent too large.")),
}

_UNARY_OPS = {
    ast.UAdd: lambda a: +a,
    ast.USub: lambda a: -a,
}


def _eval_math_node(node: ast.AST) -> float | int:
    if isinstance(node, ast.Expression):
        return _eval_math_node(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
        return node.value
    if isinstance(node, ast.Name) and node.id in _SAFE_MATH_NAMES:
        return _SAFE_MATH_NAMES[node.id]
    if isinstance(node, ast.BinOp) and type(node.op) in _BINARY_OPS:
        return _BINARY_OPS[type(node.op)](_eval_math_node(node.left), _eval_math_node(node.right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
        return _UNARY_OPS[type(node.op)](_eval_math_node(node.operand))
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in _SAFE_MATH_FUNCS and not node.keywords:
        args = [_eval_math_node(arg) for arg in node.args]
        return _SAFE_MATH_FUNCS[node.func.id](*args)
    raise ValueError("Unsupported operation in math expression.")


def calculate(expression: str) -> str:
    expr = (expression or "").strip()
    if not expr or len(expr) > 300:
        return json.dumps({"error": "Expression must be 1-300 characters."})
    try:
        tree = ast.parse(expr, mode="eval")
        result = _eval_math_node(tree)
        return json.dumps({"expression": expr, "result": result})
    except Exception as exc:
        return json.dumps({"expression": expr, "error": str(exc)})


_FALLBACK_OFFSETS = {
    "UTC": dt_timezone.utc,
    "GMT": dt_timezone.utc,
    "Asia/Kolkata": dt_timezone(timedelta(hours=5, minutes=30)),
    "Asia/Calcutta": dt_timezone(timedelta(hours=5, minutes=30)),
    "America/New_York": dt_timezone(timedelta(hours=-5)),
    "America/Los_Angeles": dt_timezone(timedelta(hours=-8)),
    "Europe/London": dt_timezone.utc,
    "Asia/Tokyo": dt_timezone(timedelta(hours=9)),
}


def get_current_datetime(timezone: str = "UTC") -> str:
    tz_name = (timezone or "UTC").strip() or "UTC"
    try:
        tz = ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        tz = _FALLBACK_OFFSETS.get(tz_name)
        if tz is None:
            return json.dumps({"error": f"Unknown timezone: {tz_name}"})
    now = datetime.now(tz)
    return json.dumps({
        "timezone": tz_name,
        "iso": now.isoformat(),
        "date": now.strftime("%Y-%m-%d"),
        "time": now.strftime("%H:%M:%S"),
        "day_of_week": now.strftime("%A"),
    })


def _is_public_url(url: str) -> bool:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return False
    try:
        infos = socket.getaddrinfo(parsed.hostname, None)
    except socket.gaierror:
        return False
    for info in infos:
        ip_str = info[4][0]
        try:
            ip = ipaddress.ip_address(ip_str)
        except ValueError:
            return False
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_unspecified
        ):
            return False
    return True


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._skip_depth = 0
        self._chunks: List[str] = []

    def handle_starttag(self, tag: str, attrs) -> None:
        if tag.lower() in {"script", "style", "noscript", "svg"}:
            self._skip_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in {"script", "style", "noscript", "svg"} and self._skip_depth > 0:
            self._skip_depth -= 1

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0:
            text = data.strip()
            if text:
                self._chunks.append(text)

    def get_text(self) -> str:
        return re.sub(r"\s+", " ", " ".join(self._chunks)).strip()


def fetch_webpage(url: str) -> str:
    clean_url = (url or "").strip()
    if not _is_public_url(clean_url):
        return json.dumps({"error": "Only public http/https URLs are allowed."})
    try:
        with httpx.Client(timeout=HTTP_TIMEOUT_SECONDS, follow_redirects=False) as client:
            resp = client.get(clean_url, headers={"User-Agent": "ShiftsAssistant/1.0"})
            if resp.is_redirect and resp.headers.get("location"):
                target = resp.headers["location"]
                if not _is_public_url(target):
                    return json.dumps({"error": "Redirect target is not a public URL."})
                resp = client.get(target, headers={"User-Agent": "ShiftsAssistant/1.0"})
            resp.raise_for_status()
            raw = resp.text[:MAX_FETCH_BYTES]
            content_type = resp.headers.get("content-type", "")
            if "html" in content_type.lower() or "<html" in raw[:500].lower():
                parser = _TextExtractor()
                parser.feed(raw)
                text = parser.get_text()
            else:
                text = re.sub(r"\s+", " ", raw).strip()
            return json.dumps({
                "url": clean_url,
                "content": text[:MAX_TOOL_OUTPUT_CHARS],
                "truncated": len(text) > MAX_TOOL_OUTPUT_CHARS,
            }, ensure_ascii=False)
    except Exception as exc:
        return json.dumps({"url": clean_url, "error": f"Failed to fetch URL: {exc}"})


class _DuckDuckGoParser(HTMLParser):
    def __init__(self, limit: int) -> None:
        super().__init__()
        self.limit = limit
        self.results: List[Dict[str, str]] = []
        self._in_title = False
        self._in_snippet = False
        self._current: Dict[str, str] = {}

    def handle_starttag(self, tag: str, attrs) -> None:
        attr_map = dict(attrs)
        cls = attr_map.get("class", "")
        if tag == "a" and "result__a" in cls and len(self.results) < self.limit:
            self._in_title = True
            self._current = {"title": "", "url": attr_map.get("href", ""), "snippet": ""}
        elif "result__snippet" in cls and self._current:
            self._in_snippet = True

    def handle_endtag(self, tag: str) -> None:
        if tag == "a" and self._in_title:
            self._in_title = False
        elif self._in_snippet:
            self._in_snippet = False
            if self._current.get("title") or self._current.get("snippet"):
                self.results.append(self._current)
            self._current = {}

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self._current["title"] += data
        elif self._in_snippet:
            self._current["snippet"] += data


def web_search(query: str, max_results: int = 5) -> str:
    clean_query = (query or "").strip()
    if not clean_query:
        return json.dumps({"error": "Search query cannot be empty."})
    limit = max(1, min(int(max_results or 5), 8))

    tavily_key = os.getenv("TAVILY_API_KEY", "").strip()
    if tavily_key:
        try:
            resp = httpx.post(
                "https://api.tavily.com/search",
                json={"api_key": tavily_key, "query": clean_query, "max_results": limit},
                timeout=HTTP_TIMEOUT_SECONDS,
            )
            resp.raise_for_status()
            items = [
                {
                    "title": item.get("title", ""),
                    "url": item.get("url", ""),
                    "snippet": (item.get("content") or "")[:500],
                }
                for item in resp.json().get("results", [])[:limit]
            ]
            return json.dumps({"query": clean_query, "results": items}, ensure_ascii=False)
        except Exception as exc:
            logger.warning("Tavily search failed, falling back: %s", exc)

    try:
        resp = httpx.post(
            "https://html.duckduckgo.com/html/",
            data={"q": clean_query},
            headers={"User-Agent": "Mozilla/5.0 (compatible; ShiftsAssistant/1.0)"},
            timeout=HTTP_TIMEOUT_SECONDS,
        )
        resp.raise_for_status()
        parser = _DuckDuckGoParser(limit)
        parser.feed(resp.text)
        if parser.results:
            cleaned = [
                {
                    "title": item["title"].strip(),
                    "url": item["url"].strip(),
                    "snippet": item["snippet"].strip()[:400],
                }
                for item in parser.results[:limit]
            ]
            return json.dumps({"query": clean_query, "results": cleaned}, ensure_ascii=False)
    except Exception as exc:
        logger.warning("DuckDuckGo search failed, trying Wikipedia fallback: %s", exc)

    try:
        resp = httpx.get(
            "https://en.wikipedia.org/w/api.php",
            params={"action": "opensearch", "search": clean_query, "limit": limit, "format": "json"},
            headers={"User-Agent": "ShiftsAssistant/1.0"},
            timeout=HTTP_TIMEOUT_SECONDS,
        )
        resp.raise_for_status()
        data = resp.json()
        titles, descs, urls = data[1], data[2], data[3]
        results = [
            {"title": t, "url": u, "snippet": d}
            for t, d, u in zip(titles, descs, urls)
        ]
        return json.dumps({"query": clean_query, "results": results}, ensure_ascii=False)
    except Exception as exc:
        return json.dumps({"query": clean_query, "error": f"Search failed: {exc}"})


_TOOL_DISPATCH = {
    "web_search": web_search,
    "fetch_webpage": fetch_webpage,
    "calculate": calculate,
    "get_current_datetime": get_current_datetime,
}


def execute_tool(name: str, arguments: Any) -> str:
    fn = _TOOL_DISPATCH.get(name)
    if fn is None:
        return json.dumps({"error": f"Unknown tool: {name}"})
    if isinstance(arguments, str):
        try:
            parsed = json.loads(arguments) if arguments.strip() else {}
        except json.JSONDecodeError:
            return json.dumps({"error": f"Invalid JSON arguments for {name}."})
    elif isinstance(arguments, dict):
        parsed = arguments
    else:
        parsed = {}
    try:
        return fn(**parsed)
    except TypeError as exc:
        return json.dumps({"error": f"Invalid arguments for {name}: {exc}"})
    except Exception as exc:
        return json.dumps({"error": f"Tool {name} failed: {exc}"})
