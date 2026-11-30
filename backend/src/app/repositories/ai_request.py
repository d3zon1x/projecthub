from sqlalchemy.orm import Session

from app.models.ai_request import AiRequest


class AiRequestRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, request: AiRequest) -> AiRequest:
        self._session.add(request)
        self._session.flush()
        return request
