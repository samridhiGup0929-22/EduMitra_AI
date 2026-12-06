import asyncio
import logging
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

import httpx
from pydantic import ValidationError

from app.core.errors import AIServiceError
from app.services.llm.base import LLMProvider, ResponseModel

logger = logging.getLogger(__name__)

MAX_ATTEMPTS = 3
BASE_RETRY_DELAY_SECONDS = 0.5
MAX_RETRY_DELAY_SECONDS = 6.0
RETRYABLE_STATUS_CODES = {408, 429, 500, 502, 503, 504}


def _retry_delay(response: httpx.Response | None, attempt: int) -> float:
    if response is not None:
        retry_after = response.headers.get("Retry-After")
        if retry_after:
            try:
                return min(max(float(retry_after), 0.0), MAX_RETRY_DELAY_SECONDS)
            except ValueError:
                try:
                    retry_at = parsedate_to_datetime(retry_after)
                    if retry_at.tzinfo is None:
                        retry_at = retry_at.replace(tzinfo=timezone.utc)
                    delay = (retry_at - datetime.now(timezone.utc)).total_seconds()
                    return min(max(delay, 0.0), MAX_RETRY_DELAY_SECONDS)
                except (TypeError, ValueError, OverflowError):
                    pass
    return min(BASE_RETRY_DELAY_SECONDS * (2**attempt), MAX_RETRY_DELAY_SECONDS)


class OpenAICompatibleProvider(LLMProvider):
    def __init__(self, *, api_key: str, base_url: str, model: str, timeout: float) -> None:
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._model = model
        self._timeout = timeout

    async def _post_with_retries(
        self,
        client: httpx.AsyncClient,
        url: str,
        *,
        headers: dict[str, str],
        json: dict[str, object],
    ) -> httpx.Response:
        for attempt in range(MAX_ATTEMPTS):
            try:
                response = await client.post(url, headers=headers, json=json)
            except (httpx.TimeoutException, httpx.NetworkError, httpx.RemoteProtocolError):
                if attempt + 1 == MAX_ATTEMPTS:
                    raise
                logger.warning(
                    "LLM provider connection failed; retrying attempt %s/%s.",
                    attempt + 2,
                    MAX_ATTEMPTS,
                )
                await asyncio.sleep(_retry_delay(None, attempt))
                continue

            if response.status_code in RETRYABLE_STATUS_CODES and attempt + 1 < MAX_ATTEMPTS:
                delay = _retry_delay(response, attempt)
                logger.warning(
                    "LLM provider returned retryable HTTP %s; retrying attempt %s/%s.",
                    response.status_code,
                    attempt + 2,
                    MAX_ATTEMPTS,
                )
                await response.aclose()
                await asyncio.sleep(delay)
                continue

            response.raise_for_status()
            return response

        raise RuntimeError("LLM provider retry loop ended unexpectedly.")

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
                response = await self._post_with_retries(
                    client,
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
