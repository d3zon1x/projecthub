from app.api.responses import content_disposition


def test_content_disposition_has_ascii_fallback_and_utf8_name() -> None:
    header = content_disposition("attachment", 'Звіт "Q1".md')

    assert header == "attachment; filename=\"____ _Q1_.md\"; filename*=UTF-8''%D0%97%D0%B2%D1%96%D1%82%20%22Q1%22.md"
