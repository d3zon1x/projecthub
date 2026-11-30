import asyncio
from collections.abc import AsyncGenerator

import pytest

from app.core.exceptions import ExternalServiceError, PayloadTooLargeError, ValidationError
from app.llm.base import LLMError, LLMErrorKind, TokenUsage
from app.models.ai_request import AiRequestStatus
from app.services.ai import (
    TIMEOUT_MESSAGE,
    WORDING_CHANGED_MESSAGE,
    AiAssistant,
    AiDelta,
    AiEvent,
    AiResult,
    AiUsage,
    validate_task,
)
from app.services.ai_prompts import AiAction, AiTask, FormatElement, FormatMode, FormatSettings
from app.services.ai_text import FORMAT_SECTION_CHARS
from tests.fake_llm import FakeLLMClient

pytestmark = pytest.mark.anyio


class RecordingUsage:
    def __init__(self) -> None:
        self.entries: list[AiUsage] = []

    def record(self, usage: AiUsage) -> None:
        self.entries.append(usage)


def _assistant(llm: FakeLLMClient, recorder: RecordingUsage, timeout: float = 5) -> AiAssistant:
    return AiAssistant(llm=llm, recorder=recorder, timeout_seconds=timeout)


def _format_task(text: str, mode: FormatMode = FormatMode.KEEP_WORDING) -> AiTask:
    settings = FormatSettings(mode=mode, elements=frozenset({FormatElement.LISTS}), top_heading_level=2)
    return AiTask(action=AiAction.FORMAT, text=text, format=settings)


async def _collect(events: AsyncGenerator[AiEvent, None]) -> list[AiEvent]:
    return [event async for event in events]


async def test_streams_pieces_then_the_cleaned_result_and_records_usage() -> None:
    llm = FakeLLMClient("```markdown\nBetter text.\n```", usage=TokenUsage(prompt_tokens=40, completion_tokens=6))
    recorder = RecordingUsage()

    events = await _collect(_assistant(llm, recorder).run(AiTask(AiAction.IMPROVE, "Good text"), user_id=1, page_id=2))

    deltas = [event.text for event in events if isinstance(event, AiDelta)]
    assert "".join(deltas) == "```markdown\nBetter text.\n```"
    assert events[-1] == AiResult("Better text.")
    [usage] = recorder.entries
    assert (usage.status, usage.action, usage.user_id, usage.page_id) == (
        AiRequestStatus.COMPLETED,
        AiAction.IMPROVE,
        1,
        2,
    )
    assert (usage.input_chars, usage.output_chars) == (9, 12)
    assert (usage.prompt_tokens, usage.completion_tokens) == (40, 6)


async def test_keep_wording_retries_once_with_a_stricter_prompt() -> None:
    llm = FakeLLMClient("## Steps\n\n- install\n- run", "- install\n- run")
    recorder = RecordingUsage()

    events = await _collect(_assistant(llm, recorder).run(_format_task("install run"), user_id=1, page_id=2))

    assert events[-1] == AiResult("- install\n- run")
    assert len(llm.calls) == 2
    assert "previous answer changed the wording" in llm.calls[1][0].content
    assert recorder.entries[0].status is AiRequestStatus.COMPLETED


async def test_keep_wording_fails_after_the_second_changed_answer() -> None:
    llm = FakeLLMClient("## Steps\n\n- install\n- run")
    recorder = RecordingUsage()

    with pytest.raises(ValidationError, match="changed the wording"):
        await _collect(_assistant(llm, recorder).run(_format_task("install run"), user_id=1, page_id=2))

    assert len(llm.calls) == 2
    assert recorder.entries[0].status is AiRequestStatus.REJECTED
    assert WORDING_CHANGED_MESSAGE.startswith("The AI changed the wording")


async def test_allow_edits_accepts_new_words() -> None:
    llm = FakeLLMClient("## Steps\n\n- install\n- run")

    events = await _collect(
        _assistant(llm, RecordingUsage()).run(
            _format_task("install run", FormatMode.ALLOW_EDITS),
            user_id=1,
            page_id=2,
        ),
    )

    assert events[-1] == AiResult("## Steps\n\n- install\n- run")
    assert len(llm.calls) == 1


async def test_long_text_is_formatted_section_by_section() -> None:
    first, second = "alpha " * (FORMAT_SECTION_CHARS // 8), "beta " * (FORMAT_SECTION_CHARS // 8)
    llm = FakeLLMClient(first.strip(), second.strip())

    events = await _collect(
        _assistant(llm, RecordingUsage()).run(_format_task(f"{first}\n\n{second}"), user_id=1, page_id=2),
    )

    assert len(llm.calls) == 2
    assert [event.text[:7] for event in events if isinstance(event, AiDelta)] == ["alpha a", "\n\nbeta "]
    assert events[-1] == AiResult(f"{first.strip()}\n\n{second.strip()}")


@pytest.mark.parametrize(
    ("kind", "message"),
    [
        (LLMErrorKind.RATE_LIMITED, "over its usage limit"),
        (LLMErrorKind.MISCONFIGURED, "not set up correctly"),
        (LLMErrorKind.REJECTED, "could not process this text"),
        (LLMErrorKind.UNAVAILABLE, "not responding"),
    ],
)
async def test_provider_errors_become_clear_messages(kind: LLMErrorKind, message: str) -> None:
    recorder = RecordingUsage()
    llm = FakeLLMClient(LLMError(kind, "provider detail"))

    with pytest.raises(ExternalServiceError, match=message):
        await _collect(_assistant(llm, recorder).run(AiTask(AiAction.IMPROVE, "text"), user_id=1, page_id=2))

    assert recorder.entries[0].status is AiRequestStatus.FAILED


async def test_a_slow_provider_times_out() -> None:
    recorder = RecordingUsage()
    llm = FakeLLMClient("slow answer", delay=1)

    with pytest.raises(ExternalServiceError) as raised:
        await _collect(_assistant(llm, recorder, timeout=0.05).run(AiTask(AiAction.IMPROVE, "x"), user_id=1, page_id=2))

    assert raised.value.detail == TIMEOUT_MESSAGE
    assert recorder.entries[0].status is AiRequestStatus.FAILED
    assert llm.closed == 1


async def test_closing_the_stream_early_cancels_and_is_recorded() -> None:
    recorder = RecordingUsage()
    llm = FakeLLMClient("a long answer that is never read to the end", piece_size=3)
    events = _assistant(llm, recorder).run(AiTask(AiAction.EXPAND, "x"), user_id=1, page_id=2)

    assert isinstance(await anext(events), AiDelta)
    await events.aclose()

    assert llm.closed == 1
    assert recorder.entries[0].status is AiRequestStatus.CANCELLED


async def test_cancelling_the_task_is_recorded() -> None:
    recorder = RecordingUsage()
    llm = FakeLLMClient("an answer that takes a while", piece_size=2, delay=0.01)
    started = asyncio.Event()

    async def consume() -> None:
        async for _ in _assistant(llm, recorder).run(AiTask(AiAction.EXPAND, "x"), user_id=1, page_id=2):
            started.set()

    task = asyncio.create_task(consume())
    await started.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert llm.closed == 1
    assert [entry.status for entry in recorder.entries] == [AiRequestStatus.CANCELLED]


async def test_a_failing_usage_log_does_not_break_the_answer() -> None:
    class BrokenRecorder:
        def record(self, usage: AiUsage) -> None:
            raise RuntimeError("database is down")

    assistant = AiAssistant(llm=FakeLLMClient("ok"), recorder=BrokenRecorder(), timeout_seconds=5)

    events = await _collect(assistant.run(AiTask(AiAction.IMPROVE, "x"), user_id=1, page_id=2))

    assert events[-1] == AiResult("ok")


def test_validate_task_checks_length_and_empty_text() -> None:
    validate_task(AiTask(AiAction.CUSTOM, "", instruction="Write an intro", insert=True), max_input_chars=10)
    validate_task(AiTask(AiAction.GENERATE_PAGE, "", instruction="A glossary"), max_input_chars=10)

    with pytest.raises(PayloadTooLargeError):
        validate_task(AiTask(AiAction.IMPROVE, "x" * 11), max_input_chars=10)
    with pytest.raises(ValidationError, match="Select some text"):
        validate_task(AiTask(AiAction.IMPROVE, "  \n"), max_input_chars=10)
    with pytest.raises(ValidationError, match="Select some text"):
        validate_task(AiTask(AiAction.SUMMARIZE, ""), max_input_chars=10)
