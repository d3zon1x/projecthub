"""The interface between the AI assistant and a language model provider."""

from collections.abc import AsyncGenerator, Callable, Sequence
from dataclasses import dataclass
from enum import StrEnum
from typing import Literal, Protocol


@dataclass(frozen=True, slots=True)
class ChatMessage:
    role: Literal["system", "user", "assistant"]
    content: str


@dataclass(frozen=True, slots=True)
class TokenUsage:
    prompt_tokens: int
    completion_tokens: int


@dataclass(frozen=True, slots=True)
class LLMOptions:
    temperature: float
    max_output_tokens: int
    on_usage: Callable[[TokenUsage], None] | None = None
    """Called with the token counts if the provider reports them."""


class LLMErrorKind(StrEnum):
    RATE_LIMITED = "rate_limited"
    """The provider's rate limit or quota is used up (HTTP 429)."""
    MISCONFIGURED = "misconfigured"
    """The API key or model is rejected (HTTP 401, 403, 404)."""
    REJECTED = "rejected"
    """The provider refused the request itself (other 4xx)."""
    UNAVAILABLE = "unavailable"
    """The provider failed or could not be reached (5xx, network errors, timeouts)."""


class LLMError(Exception):
    def __init__(self, kind: LLMErrorKind, message: str) -> None:
        super().__init__(message)
        self.kind = kind


class LLMClient(Protocol):
    """A chat model that streams its answer. Services depend on this, not on a provider's SDK."""

    def stream(self, messages: Sequence[ChatMessage], options: LLMOptions) -> AsyncGenerator[str, None]:
        """Yield the answer in pieces as they arrive; raise ``LLMError`` when the provider fails.

        An async generator, so the caller can close it early and the provider connection is released.
        """
        ...
