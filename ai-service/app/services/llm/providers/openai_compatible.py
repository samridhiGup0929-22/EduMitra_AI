import logging

import httpx
from pydantic import ValidationError

from app.core.errors import AIServiceError
from app.services.llm.base import LLMProvider, ResponseModel

logger = logging.getLogger(__name__)


class OpenAICompatibleProvider(LLMProvider):
    def __init__(self, *, api_key: str, base_url: str, model: str, timeout: float) -> None:
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._model = model
        self._timeout = timeout

    async def generate_structured(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        response_model: type[ResponseModel],
        temperature: float = 0.3,
    ) -> ResponseModel:
        schema = response_model.model_json_schema()
        system_content = (
            f"{system_prompt}\n"
            "Return only a JSON object matching this schema. Do not include markdown fences.\n"
            f"JSON schema: {schema}"
        )
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                response = await client.post(
                    f"{self._base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {self._api_key}"},
                    json={
                        "model": self._model,
                        "temperature": temperature,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": system_content},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                response.raise_for_status()
                payload = response.json()
        except httpx.TimeoutException as error:
            logger.warning("LLM provider request timed out.")
            raise AIServiceError(
                "The AI provider timed out. Please try again.",
                status_code=504,
                code="provider_timeout",
            ) from error
        except httpx.HTTPStatusError as error:
            logger.warning("LLM provider returned HTTP %s.", error.response.status_code)
            raise AIServiceError(
                "The AI provider could not complete the request.",
                status_code=502,
                code="provider_error",
            ) from error
        except (httpx.HTTPError, ValueError) as error:
            logger.warning("LLM provider request failed: %s", type(error).__name__)
            raise AIServiceError(
                "The AI provider is currently unavailable.",
                status_code=502,
                code="provider_unavailable",
            ) from error

        try:
            content = payload["choices"][0]["message"]["content"]
            return response_model.model_validate_json(content)
        except (KeyError, IndexError, TypeError, ValidationError) as error:
            logger.warning("LLM provider returned an invalid structured response.")
            raise AIServiceError(
                "The AI provider returned an invalid response. Please try again.",
                status_code=502,
                code="invalid_provider_response",
            ) from error
