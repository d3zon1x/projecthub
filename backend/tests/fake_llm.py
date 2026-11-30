import asyncio
from collections.abc import AsyncGenerator, Sequence

from app.llm.base import ChatMessage, LLMError, LLMOptions, TokenUsage


class FakeLLMClient:
    """A language model with scripted replies, used instead of a provider in tests.

    Each call takes the next reply (the last one repeats). A reply is sent in pieces of ``piece_size``
    characters, or raised when it is an ``LLMError``. ``delay`` waits before each piece. Every call's
    messages are kept, and ``closed`` counts streams that have finished or were closed early.
    """

    def __init__(
        self,
        *replies: str | LLMError,
        piece_size: int = 5,
        usage: TokenUsage | None = None,
        delay: float = 0,
    ) -> None:
        self._replies = list(replies) or [""]
        self._piece_size = piece_size
        self._usage = usage
        self._delay = delay
        self.calls: list[list[ChatMessage]] = []
        self.closed = 0

    async def stream(self, messages: Sequence[ChatMessage], options: LLMOptions) -> AsyncGenerator[str, None]:
        self.calls.append(list(messages))
        reply = self._replies.pop(0) if len(self._replies) > 1 else self._replies[0]
        try:
            if isinstance(reply, LLMError):
                raise reply
            if self._usage is not None and options.on_usage is not None:
                options.on_usage(self._usage)
            for start in range(0, len(reply), self._piece_size):
                if self._delay:
                    await asyncio.sleep(self._delay)
                yield reply[start : start + self._piece_size]
        finally:
            self.closed += 1
