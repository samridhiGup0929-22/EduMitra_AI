from typing import Literal

from pydantic import BaseModel, ConfigDict

Language = Literal["en", "hi", "hinglish"]


class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

