import json
import logging
from collections.abc import AsyncGenerator, Sequence
from typing import Any

import httpx

from app.llm.base import ChatMessage, LLMError, LLMErrorKind, LLMOptions, TokenUsage

logger = logging.getLogger(__name__)

MISCONFIGURED_STATUSES = frozenset({401, 403, 404})


def _error_for_status(status_code: int) -> LLMError:
    if status_code == 429:
        return LLMError(LLMErrorKind.RATE_LIMITED, "The provider's rate limit or quota is used up")
    if status_code in MISCONFIGURED_STATUSES:
        return LLMError(LLMErrorKind.MISCONFIGURED, f"The provider rejected the API key or model ({status_code})")
    if status_code < 500:
        return LLMError(LLMErrorKind.REJECTED, f"The provider refused the request ({status_code})")
    return LLMError(LLMErrorKind.UNAVAILABLE, f"The provider failed ({status_code})")


class OpenAICompatibleClient:
    """Streams chat completions from any OpenAI-compatible API, such as Gemini's ``/v1beta/openai/``.

    ``http`` must have ``base_url`` set to the API root (ending with ``/``) and the bearer token in its
    headers; requests use relative paths so the root's own path is kept.
    """

    def __init__(self, *, http: httpx.AsyncClient, model: str) -> None:
        self._http = http
        self._model = model

    @classmethod
    def create(cls, *, base_url: str, api_key: str, model: str) -> "OpenAICompatibleClient":
        http = httpx.AsyncClient(
            base_url=base_url if base_url.endswith("/") else f"{base_url}/",
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=httpx.Timeout(30.0, connect=10.0),
        )
        return cls(http=http, model=model)

    async def close(self) -> None:
        await self._http.aclose()

    async def stream(self, messages: Sequence[ChatMessage], options: LLMOptions) -> AsyncGenerator[str, None]:
        body = {
            "model": self._model,
            "messages": [{"role": message.role, "content": message.content} for message in messages],
            "temperature": options.temperature,
            "max_tokens": options.max_output_tokens,
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        try:
            async with self._http.stream("POST", "chat/completions", json=body) as response:
                if response.status_code != httpx.codes.OK:
                    await response.aread()
                    logger.warning("LLM request failed with %s: %s", response.status_code, response.text[:500])
                    raise _error_for_status(response.status_code)
                async for line in response.aiter_lines():
                    chunk = _parse_event(line)
                    if chunk is None:
                        continue
                    if options.on_usage is not None and (usage := _usage(chunk)) is not None:
                        options.on_usage(usage)
                    if text := _delta_text(chunk):
                        yield text
        except httpx.HTTPError as error:
            raise LLMError(LLMErrorKind.UNAVAILABLE, f"The provider could not be reached: {error}") from error


def _parse_event(line: str) -> dict[str, Any] | None:
    """One ``data: {...}`` line of the event stream; ``None`` for blank lines, comments and ``[DONE]``."""
    if not line.startswith("data:"):
        return None
    data = line.removeprefix("data:").strip()
    if data == "[DONE]":
        return None
    try:
        parsed = json.loads(data)
    except json.JSONDecodeError as error:
        raise LLMError(LLMErrorKind.UNAVAILABLE, "The provider sent a malformed response") from error
    return parsed if isinstance(parsed, dict) else None


def _delta_text(chunk: dict[str, Any]) -> str:
    choices = chunk.get("choices") or []
    if not choices or not isinstance(choices[0], dict):
        return ""
    content = (choices[0].get("delta") or {}).get("content")
    return content if isinstance(content, str) else ""


def _usage(chunk: dict[str, Any]) -> TokenUsage | None:
    usage = chunk.get("usage")
    if not isinstance(usage, dict):
        return None
    prompt, completion = usage.get("prompt_tokens"), usage.get("completion_tokens")
    if not isinstance(prompt, int) or not isinstance(completion, int):
        return None
    return TokenUsage(prompt_tokens=prompt, completion_tokens=completion)
