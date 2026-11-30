import json

import httpx
import pytest

from app.llm.base import ChatMessage, LLMError, LLMErrorKind, LLMOptions, TokenUsage
from app.llm.openai_compatible import OpenAICompatibleClient

pytestmark = pytest.mark.anyio

BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
MESSAGES = [ChatMessage(role="system", content="Rules"), ChatMessage(role="user", content="Text")]


def _client(handler: httpx.MockTransport) -> OpenAICompatibleClient:
    http = httpx.AsyncClient(base_url=BASE_URL, headers={"Authorization": "Bearer key"}, transport=handler)
    return OpenAICompatibleClient(http=http, model="test-model")


def _sse(*chunks: dict[str, object]) -> bytes:
    lines = [f"data: {json.dumps(chunk)}\n\n" for chunk in chunks]
    return ("".join(lines) + ": keep-alive\n\ndata: [DONE]\n\n").encode()


async def test_streams_deltas_and_reports_usage() -> None:
    requests: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        body = _sse(
            {"choices": [{"delta": {"role": "assistant"}}]},
            {"choices": [{"delta": {"content": "Hel"}}]},
            {"choices": [{"delta": {"content": "lo"}}]},
            {"choices": [], "usage": {"prompt_tokens": 12, "completion_tokens": 2}},
        )
        return httpx.Response(200, content=body, headers={"Content-Type": "text/event-stream"})

    usage: list[TokenUsage] = []
    options = LLMOptions(temperature=0.5, max_output_tokens=100, on_usage=usage.append)

    pieces = [piece async for piece in _client(httpx.MockTransport(handle)).stream(MESSAGES, options)]

    assert pieces == ["Hel", "lo"]
    assert usage == [TokenUsage(prompt_tokens=12, completion_tokens=2)]
    [request] = requests
    assert str(request.url) == f"{BASE_URL}chat/completions"
    assert request.headers["authorization"] == "Bearer key"
    assert json.loads(request.content) == {
        "model": "test-model",
        "messages": [{"role": "system", "content": "Rules"}, {"role": "user", "content": "Text"}],
        "temperature": 0.5,
        "max_tokens": 100,
        "stream": True,
        "stream_options": {"include_usage": True},
    }


@pytest.mark.parametrize(
    ("status_code", "kind"),
    [
        (429, LLMErrorKind.RATE_LIMITED),
        (401, LLMErrorKind.MISCONFIGURED),
        (404, LLMErrorKind.MISCONFIGURED),
        (400, LLMErrorKind.REJECTED),
        (503, LLMErrorKind.UNAVAILABLE),
    ],
)
async def test_error_statuses_are_classified(status_code: int, kind: LLMErrorKind) -> None:
    client = _client(httpx.MockTransport(lambda _: httpx.Response(status_code, json={"error": {"message": "no"}})))

    with pytest.raises(LLMError) as raised:
        _ = [piece async for piece in client.stream(MESSAGES, LLMOptions(temperature=0, max_output_tokens=1))]

    assert raised.value.kind is kind


async def test_network_failure_means_unavailable() -> None:
    def fail(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    client = _client(httpx.MockTransport(fail))

    with pytest.raises(LLMError) as raised:
        _ = [piece async for piece in client.stream(MESSAGES, LLMOptions(temperature=0, max_output_tokens=1))]

    assert raised.value.kind is LLMErrorKind.UNAVAILABLE


async def test_create_keeps_the_base_path_without_a_trailing_slash() -> None:
    client = OpenAICompatibleClient.create(base_url=BASE_URL.rstrip("/"), api_key="key", model="m")

    assert str(client._http.base_url) == BASE_URL
    await client.close()
