from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator

from app.core.types import DbText
from app.services.ai_prompts import AiAction, AiTask, FormatElement, FormatMode, FormatSettings, Tone

MAX_AI_TEXT_LENGTH = 200_000
"""Upper bound of the schema; the configured ``AI_MAX_INPUT_CHARS`` is checked by the service."""

MAX_INSTRUCTION_LENGTH = 500

AiText = Annotated[DbText, Field(max_length=MAX_AI_TEXT_LENGTH, description="The selected Markdown")]


def _strip_instruction(value: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ValueError("Write an instruction")
    return stripped


Instruction = Annotated[
    DbText,
    Field(min_length=1, max_length=MAX_INSTRUCTION_LENGTH, description="What the user asks for, in their words"),
    AfterValidator(_strip_instruction),
]


class _Strict(BaseModel):
    """Unknown fields are rejected, so a client cannot smuggle in a system prompt or extra messages."""

    model_config = ConfigDict(extra="forbid")


class RewriteRequest(_Strict):
    action: Literal[AiAction.IMPROVE, AiAction.SHORTEN, AiAction.EXPAND, AiAction.FIX_GRAMMAR, AiAction.CONTINUE]
    text: AiText

    def to_task(self) -> AiTask:
        return AiTask(action=self.action, text=self.text)


class SummarizeRequest(_Strict):
    """Answers with a summary of the text, which a client adds next to it rather than in its place."""

    action: Literal[AiAction.SUMMARIZE]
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
    placement: Literal["replace", "insert"] = Field(
        default="replace",
        description="replace: rewrite the text; insert: write new text after it (the text is context)",
    )


class CustomRequest(_Strict):
    action: Literal[AiAction.CUSTOM]
    text: AiText
    instruction: Instruction
    options: CustomOptions = Field(default_factory=CustomOptions)

    def to_task(self) -> AiTask:
        return AiTask(
            action=self.action,
            text=self.text,
            instruction=self.instruction,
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


class GeneratePageRequest(_Strict):
    """Answers with the Markdown of a new page (a ``#`` title line, then the content); nothing is created."""

    action: Literal[AiAction.GENERATE_PAGE]
    instruction: Instruction
    text: AiText = Field(default="", description="The page the new one goes under, as context; may be empty")

    def to_task(self) -> AiTask:
        return AiTask(action=self.action, text=self.text, instruction=self.instruction)


AiRequest = Annotated[
    RewriteRequest
    | SummarizeRequest
    | ChangeToneRequest
    | TranslateRequest
    | CustomRequest
    | FormatRequest
    | GeneratePageRequest,
    Field(discriminator="action"),
]
