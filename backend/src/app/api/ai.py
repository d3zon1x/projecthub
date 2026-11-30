"""The AI writing assistant, streamed to the browser as server-sent events.

Events: ``delta`` (``{"text"}``, a piece to show while writing), then ``done`` (``{"text"}``, the
complete answer to apply), or ``error`` (``{"detail"}``) if it fails after the stream started. Failures
before the first piece (no access, limits, provider down) are ordinary JSON errors.
"""

import json
from collections.abc import AsyncGenerator, AsyncIterator
from contextlib import aclosing
from dataclasses import dataclass
from typing import Annotated

from fastapi import APIRouter, Body, Depends, Request, status
from fastapi.responses import StreamingResponse

from app.api.pages import PageServiceDep
from app.core.dependencies import CurrentUser, SettingsDep
from app.core.exceptions import DomainError, ExternalServiceError
from app.core.openapi import error_responses
from app.core.rate_limit import RateLimiter
from app.core.types import IdPath
from app.llm.base import LLMClient
from app.schemas.ai import AiRequest
from app.services.ai import AiAssistant, AiEvent, AiResult, DatabaseAiUsageRecorder, validate_task
from app.services.ai_prompts import AiTask

router = APIRouter(tags=["ai"])


def get_llm_client(request: Request) -> LLMClient:
    client: LLMClient | None = request.app.state.llm_client
    if client is None:
        raise ExternalServiceError("AI is not configured on this server")
    return client


@dataclass(frozen=True, slots=True)
class AiJob:
    task: AiTask
    user_id: int
    page_id: int


def prepare_ai_job(
    page_id: IdPath,
    payload: Annotated[AiRequest, Body()],
    current_user: CurrentUser,
    pages: PageServiceDep,
    settings: SettingsDep,
    request: Request,
    _: Annotated[LLMClient, Depends(get_llm_client)],
) -> AiJob:
    """Everything checked before the model is called: access to the page, the input, the user's rate limit."""
    pages.get(page_id=page_id, user_id=current_user.id)
    task = payload.to_task()
    validate_task(task, max_input_chars=settings.ai_max_input_chars)
    limiter: RateLimiter = request.app.state.ai_rate_limiter
    limiter.hit(f"user:{current_user.id}")
    return AiJob(task=task, user_id=current_user.id, page_id=page_id)


def get_ai_assistant(
    request: Request,
    settings: SettingsDep,
    llm: Annotated[LLMClient, Depends(get_llm_client)],
) -> AiAssistant:
    return AiAssistant(
        llm=llm,
        recorder=DatabaseAiUsageRecorder(request.app.state.db_manager.session_factory),
        timeout_seconds=settings.ai_timeout_seconds,
    )


def _event(name: str, data: dict[str, str]) -> str:
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _to_sse(event: AiEvent) -> str:
    return _event("done" if isinstance(event, AiResult) else "delta", {"text": event.text})


async def _event_stream(first: AiEvent, events: AsyncGenerator[AiEvent, None]) -> AsyncIterator[str]:
    async with aclosing(events):
        try:
            yield _to_sse(first)
            async for event in events:
                yield _to_sse(event)
        except DomainError as error:
            yield _event("error", {"detail": error.detail})


@router.post(
    "/pages/{page_id}/ai",
    response_class=StreamingResponse,
    responses={
        status.HTTP_200_OK: {
            "content": {"text/event-stream": {}},
            "description": "Server-sent events: delta*, then done or error",
        },
        **error_responses(
            status.HTTP_400_BAD_REQUEST,
            status.HTTP_401_UNAUTHORIZED,
            status.HTTP_403_FORBIDDEN,
            status.HTTP_404_NOT_FOUND,
            status.HTTP_413_CONTENT_TOO_LARGE,
            status.HTTP_429_TOO_MANY_REQUESTS,
            status.HTTP_503_SERVICE_UNAVAILABLE,
        ),
    },
)
async def run_ai_action(
    job: Annotated[AiJob, Depends(prepare_ai_job)],
    assistant: Annotated[AiAssistant, Depends(get_ai_assistant)],
) -> StreamingResponse:
    """Run an AI action on the selected text. The client only picks the action; prompts live on the server."""
    events = assistant.run(job.task, user_id=job.user_id, page_id=job.page_id)
    # The first piece is awaited here, so a failure before any output is an ordinary error response.
    first = await anext(events)
    return StreamingResponse(
        _event_stream(first, events),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
