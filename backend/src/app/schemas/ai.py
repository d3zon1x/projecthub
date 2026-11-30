from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.types import DbText
from app.services.ai_prompts import AiAction, AiTask, FormatElement, FormatMode, FormatSettings, Tone

MAX_AI_TEXT_LENGTH = 200_000
"""Upper bound of the schema; the configured ``AI_MAX_INPUT_CHARS`` is checked by the service."""

AiText = Annotated[DbText, Field(max_length=MAX_AI_TEXT_LENGTH, description="The selected Markdown")]


class _Strict(BaseModel):
    """Unknown fields are rejected, so a client cannot smuggle in a system prompt or extra messages."""

    model_config = ConfigDict(extra="forbid")


class RewriteRequest(_Strict):
    action: Literal[AiAction.IMPROVE, AiAction.SHORTEN, AiAction.EXPAND, AiAction.FIX_GRAMMAR, AiAction.CONTINUE]
    text: AiText

    def to_task(self) -> AiTask:
        return AiTask(action=self.action, text=self.text)


class ToneOptions(_Strict):
    tone: Tone


class ChangeToneRequest(_Strict):
    action: Literal[AiAction.CHANGE_TONE]
    text: AiText
    options: ToneOptions

    def to_task(self) -> AiTask:
        return AiTask(action=self.action, text=self.text, tone=self.options.tone)


class TranslateOptions(_Strict):
    language: str = Field(min_length=2, max_length=40, description="Target language, e.g. “German”")

    @field_validator("language")
    @classmethod
    def letters_only(cls, value: str) -> str:
        """A language name, not a place to write instructions."""
        if not all(char.isalpha() or char in " -'()" for char in value):
            raise ValueError("Use the name of a language")
        return value.strip()


class TranslateRequest(_Strict):
    action: Literal[AiAction.TRANSLATE]
    text: AiText
    options: TranslateOptions

    def to_task(self) -> AiTask:
        return AiTask(action=self.action, text=self.text, language=self.options.language)


class CustomOptions(_Strict):
    instruction: DbText = Field(min_length=1, max_length=500, description="What to do with the text")
    placement: Literal["replace", "insert"] = Field(
        default="replace",
        description="replace: rewrite the text; insert: write new text after it (the text is context)",
    )


class CustomRequest(_Strict):
    action: Literal[AiAction.CUSTOM]
    text: AiText
    options: CustomOptions

    def to_task(self) -> AiTask:
        return AiTask(
            action=self.action,
            text=self.text,
            instruction=self.options.instruction.strip(),
            insert=self.options.placement == "insert",
        )


class FormatOptions(_Strict):
    mode: FormatMode
    elements: list[FormatElement] = Field(min_length=1, description="Markdown elements the result may use")
    top_heading_level: int = Field(default=2, ge=1, le=6)


class FormatRequest(_Strict):
    action: Literal[AiAction.FORMAT]
    text: AiText
    options: FormatOptions

    def to_task(self) -> AiTask:
        settings = FormatSettings(
            mode=self.options.mode,
            elements=frozenset(self.options.elements),
            top_heading_level=self.options.top_heading_level,
        )
        return AiTask(action=self.action, text=self.text, format=settings)


AiRequest = Annotated[
    RewriteRequest | ChangeToneRequest | TranslateRequest | CustomRequest | FormatRequest,
    Field(discriminator="action"),
]


class FeaturesResponse(BaseModel):
    ai: bool = Field(description="The AI writing assistant is configured")
