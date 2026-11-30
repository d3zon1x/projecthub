"""The AI writing assistant: runs one task against the language model and logs its usage."""

import asyncio
import logging
import time
from collections.abc import AsyncGenerator, Callable
from contextlib import aclosing
from dataclasses import dataclass
from typing import Protocol

import anyio
from sqlalchemy.orm import Session

from app.core.exceptions import DomainError, ExternalServiceError, PayloadTooLargeError, ValidationError
from app.llm.base import ChatMessage, LLMClient, LLMError, LLMErrorKind, LLMOptions, TokenUsage
from app.models.ai_request import AiRequest, AiRequestStatus
from app.repositories.ai_request import AiRequestRepository
from app.services.ai_prompts import AiAction, AiTask, FormatMode, Markers, build_messages, options_for
from app.services.ai_text import clean_output, same_wording, split_sections

logger = logging.getLogger(__name__)

PROVIDER_MESSAGES = {
    LLMErrorKind.RATE_LIMITED: "The AI service is over its usage limit right now. Try again in a minute.",
    LLMErrorKind.MISCONFIGURED: (
        "The AI assistant is not set up correctly. Ask the administrator to check its settings."
    ),
    LLMErrorKind.REJECTED: "The AI service could not process this text.",
    LLMErrorKind.UNAVAILABLE: "The AI service is not responding. Try again later.",
}
TIMEOUT_MESSAGE = "The AI service took too long to answer. Try again or use a shorter text."
WORDING_CHANGED_MESSAGE = (
    "The AI changed the wording while formatting, so the result was not used. "
    "Try again, choose “Allow edits”, or format a smaller part."
)


@dataclass(frozen=True, slots=True)
class AiDelta:
    """A piece of the answer to show while it is being written."""

    text: str


@dataclass(frozen=True, slots=True)
class AiResult:
    """The complete, cleaned answer; this is what the client applies."""

    text: str


AiEvent = AiDelta | AiResult


@dataclass(frozen=True, slots=True)
class AiUsage:
    user_id: int
    page_id: int
    action: AiAction
    status: AiRequestStatus
    input_chars: int
    output_chars: int
    prompt_tokens: int | None
    completion_tokens: int | None
    duration_ms: int


class AiUsageRecorder(Protocol):
    def record(self, usage: AiUsage) -> None: ...


class DatabaseAiUsageRecorder:
    """Writes the usage log in its own short transaction, independent of the request's session."""

    def __init__(self, session_factory: Callable[[], Session]) -> None:
        self._session_factory = session_factory

    def record(self, usage: AiUsage) -> None:
        with self._session_factory() as session:
            AiRequestRepository(session).add(
                AiRequest(
                    user_id=usage.user_id,
                    page_id=usage.page_id,
                    action=usage.action.value,
                    status=usage.status.value,
                    input_chars=usage.input_chars,
                    output_chars=usage.output_chars,
                    prompt_tokens=usage.prompt_tokens,
                    completion_tokens=usage.completion_tokens,
                    duration_ms=usage.duration_ms,
                ),
            )
            session.commit()


def validate_task(task: AiTask, *, max_input_chars: int) -> None:
    """Checks that need the settings; the request schema has already checked the shape."""
    if len(task.text) > max_input_chars:
        raise PayloadTooLargeError(
            f"The text is too long for the AI assistant (more than {max_input_chars} characters)",
        )
    writes_new_text = task.action is AiAction.GENERATE_PAGE or (task.action is AiAction.CUSTOM and task.insert)
    if not writes_new_text and not task.text.strip():
        raise ValidationError("Select some text first")


class _TokenCounter:
    def __init__(self) -> None:
        self.prompt: int | None = None
        self.completion: int | None = None

    def add(self, usage: TokenUsage) -> None:
        self.prompt = (self.prompt or 0) + usage.prompt_tokens
        self.completion = (self.completion or 0) + usage.completion_tokens


class AiAssistant:
    """Runs a task and yields ``AiDelta`` pieces followed by one ``AiResult``.

    - Formatting goes section by section; with ``keep_wording`` each section is checked and, if the
      wording changed, asked again once with a stricter prompt before the request fails.
    - ``timeout_seconds`` limits the whole task, however many model calls it needs.
    - Every run is logged when it ends: completed, failed, rejected, or cancelled when the client
      stops reading (the generator is closed or its task cancelled).
    """

    def __init__(
        self,
        *,
        llm: LLMClient,
        recorder: AiUsageRecorder,
        timeout_seconds: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._llm = llm
        self._recorder = recorder
        self._timeout_seconds = timeout_seconds
        self._clock = clock

    async def run(self, task: AiTask, *, user_id: int, page_id: int) -> AsyncGenerator[AiEvent, None]:
        started = self._clock()
        deadline = asyncio.get_running_loop().time() + self._timeout_seconds
        tokens = _TokenCounter()
        output_chars = 0
        status = AiRequestStatus.CANCELLED
        try:
            async for event in self._generate(task, deadline=deadline, tokens=tokens):
                if isinstance(event, AiResult):
                    output_chars = len(event.text)
                    status = AiRequestStatus.COMPLETED
                yield event
        except ValidationError:
            status = AiRequestStatus.REJECTED
            raise
        except DomainError:
            status = AiRequestStatus.FAILED
            raise
        finally:
            usage = AiUsage(
                user_id=user_id,
                page_id=page_id,
                action=task.action,
                status=status,
                input_chars=len(task.text),
                output_chars=output_chars,
                prompt_tokens=tokens.prompt,
                completion_tokens=tokens.completion,
                duration_ms=round((self._clock() - started) * 1000),
            )
            # Shielded: when the client disconnects, the task is cancelled, and the log must still be written.
            with anyio.CancelScope(shield=True):
                await self._record(usage)

    async def _record(self, usage: AiUsage) -> None:
        try:
            await anyio.to_thread.run_sync(self._recorder.record, usage)
        except Exception:
            logger.warning("Could not record AI usage", exc_info=True)

    async def _generate(self, task: AiTask, *, deadline: float, tokens: _TokenCounter) -> AsyncGenerator[AiEvent, None]:
        if task.action is AiAction.FORMAT:
            parts: list[str] = []
            for section in split_sections(task.text):
                formatted = await self._format_section(task, section, deadline=deadline, tokens=tokens)
                yield AiDelta(f"\n\n{formatted}" if parts else formatted)
                parts.append(formatted)
            yield AiResult("\n\n".join(parts))
            return

        markers = Markers()
        pieces: list[str] = []
        stream = self._stream(build_messages(task, text=task.text, markers=markers), task, tokens=tokens)
        async with aclosing(stream):
            while (piece := await self._next(stream, deadline)) is not None:
                pieces.append(piece)
                yield AiDelta(piece)
        yield AiResult(clean_output("".join(pieces), source=task.text, markers=markers.lines()))

    async def _format_section(self, task: AiTask, section: str, *, deadline: float, tokens: _TokenCounter) -> str:
        if task.format is None:
            raise ValueError("A format task needs format settings")
        for strict in (False, True):
            markers = Markers()
            messages = build_messages(task, text=section, markers=markers, strict=strict)
            pieces: list[str] = []
            async with aclosing(self._stream(messages, task, tokens=tokens)) as stream:
                while (piece := await self._next(stream, deadline)) is not None:
                    pieces.append(piece)
            formatted = clean_output("".join(pieces), source=section, markers=markers.lines())
            if task.format.mode is FormatMode.ALLOW_EDITS or same_wording(section, formatted):
                return formatted
            logger.info("Formatted text changed the wording (strict retry: %s)", strict)
        raise ValidationError(WORDING_CHANGED_MESSAGE)

    def _stream(self, messages: list[ChatMessage], task: AiTask, *, tokens: _TokenCounter) -> AsyncGenerator[str, None]:
        options = options_for(task)
        return self._llm.stream(
            messages,
            LLMOptions(
                temperature=options.temperature,
                max_output_tokens=options.max_output_tokens,
                on_usage=tokens.add,
            ),
        )

    @staticmethod
    async def _next(stream: AsyncGenerator[str, None], deadline: float) -> str | None:
        """The next piece of the answer, or ``None`` at its end; provider failures become domain errors."""
        try:
            async with asyncio.timeout_at(deadline):
                return await anext(stream)
        except StopAsyncIteration:
            return None
        except TimeoutError as error:
            raise ExternalServiceError(TIMEOUT_MESSAGE) from error
        except LLMError as error:
            logger.warning("AI provider error (%s): %s", error.kind, error)
            raise ExternalServiceError(PROVIDER_MESSAGES[error.kind]) from error
