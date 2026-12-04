from datetime import datetime
from typing import Literal

from pydantic import Field

from app.schemas.common import RequestModel


class LiveTokenRequest(RequestModel):
    language: Literal["en", "hi", "hinglish"] = "en"
    resume_handle: str | None = Field(default=None, max_length=4096)


class LiveTokenResponse(RequestModel):
    access_token: str = Field(min_length=1, max_length=4096)
    model: str = Field(min_length=1, max_length=100)
    setup: dict[str, object]
    expires_at: datetime
