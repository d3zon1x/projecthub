import pytest

from app.core.config import Settings


def clear_settings_variables(monkeypatch: pytest.MonkeyPatch) -> None:
    """Remove exported variables that ``Settings`` would read, so tests only see the values they pass."""
    for field_name in Settings.model_fields:
        monkeypatch.delenv(field_name.upper(), raising=False)
