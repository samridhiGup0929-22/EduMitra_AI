import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch

from app.core.config import Settings
from app.core.errors import AIServiceError
from app.services import live_voice


class LiveVoiceTests(unittest.IsolatedAsyncioTestCase):
    async def test_token_is_single_use_and_constrained_to_model_and_teacher_setup(self) -> None:
        settings = Settings(
            ai_service_api_key="x" * 40,
            llm_api_key="test-key",
            gemini_live_model="gemini-4-live",
        )
        token_expiry = datetime.now(timezone.utc)
        class FakeAuthTokens:
            config = None

            def create(self, *, config):
                self.config = config
                return SimpleNamespace(name="ephemeral-test-token", expire_time=token_expiry)

        auth_tokens = FakeAuthTokens()
        client = SimpleNamespace(auth_tokens=auth_tokens)

        with patch.object(live_voice.genai, "Client", return_value=client) as client_factory:
            response = await live_voice.create_live_token(settings=settings, language="hinglish")

        client_factory.assert_called_once_with(
            api_key="test-key",
            http_options={"api_version": "v1beta"},
        )
        self.assertEqual(response.access_token, "ephemeral-test-token")
        self.assertEqual(response.model, "gemini-4-live")
        self.assertEqual(response.setup["model"], "models/gemini-4-live")
        self.assertEqual(response.setup["generationConfig"]["responseModalities"], ["AUDIO"])
        self.assertIn("Hinglish", response.setup["systemInstruction"]["parts"][0]["text"])
        self.assertEqual(response.setup["speechConfig"]["languageCode"], "hi")
        constraints = auth_tokens.config["live_connect_constraints"]
        self.assertEqual(constraints["model"], "gemini-4-live")
        self.assertEqual(constraints["config"]["response_modalities"], ["AUDIO"])
        self.assertEqual(constraints["config"]["speech_config"]["language_code"], "hi")
        self.assertEqual(auth_tokens.config["uses"], 1)
        self.assertEqual(auth_tokens.config["new_session_expire_time"].tzinfo, timezone.utc)

    async def test_missing_provider_credentials_are_reported_without_requesting_a_token(self) -> None:
        settings = Settings(ai_service_api_key="x" * 40, llm_api_key="replace-with-a-key")

        with patch.object(live_voice.genai, "Client") as client_factory:
            with self.assertRaises(AIServiceError) as raised:
                await live_voice.create_live_token(settings=settings, language="en")

        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(raised.exception.code, "live_provider_not_configured")
        client_factory.assert_not_called()

    async def test_quota_errors_are_mapped_to_a_bounded_retryable_response(self) -> None:
        settings = Settings(
            ai_service_api_key="x" * 40,
            llm_api_key="test-key",
            gemini_live_model="gemini-4-live",
        )

        class QuotaError(Exception):
            code = 429

        auth_tokens = SimpleNamespace(create=lambda *, config: (_ for _ in ()).throw(QuotaError()))
        with patch.object(
            live_voice.genai,
            "Client",
            return_value=SimpleNamespace(auth_tokens=auth_tokens),
        ):
            with self.assertRaises(AIServiceError) as raised:
                await live_voice.create_live_token(settings=settings, language="hi")

        self.assertEqual(raised.exception.status_code, 429)
        self.assertEqual(raised.exception.code, "live_provider_quota")

    async def test_provider_failure_logs_status_and_redacted_message(self) -> None:
        settings = Settings(
            ai_service_api_key="x" * 40,
            llm_api_key="test-key",
            gemini_live_model="gemini-4-live",
        )

        class ProviderError(Exception):
            status_code = 403
            code = "PERMISSION_DENIED"
            message = (
                'Provider rejected request; API key="secret value" '
                "access_token=hidden-value"
            )

        auth_tokens = SimpleNamespace(
            create=lambda *, config: (_ for _ in ()).throw(ProviderError())
        )
        with patch.object(
            live_voice.genai,
            "Client",
            return_value=SimpleNamespace(auth_tokens=auth_tokens),
        ):
            with self.assertLogs(live_voice.logger, level="WARNING") as captured:
                with self.assertRaises(AIServiceError):
                    await live_voice.create_live_token(settings=settings, language="en")

        logged = "\n".join(captured.output)
        self.assertIn("status=403", logged)
        self.assertIn("code=PERMISSION_DENIED", logged)
        self.assertIn("API key=[redacted]", logged)
        self.assertIn("access_token=[redacted]", logged)
        self.assertNotIn("secret-value", logged)
        self.assertNotIn("secret value", logged)
        self.assertNotIn("hidden-value", logged)

    def test_resume_handle_is_added_to_the_session_setup(self) -> None:
        setup = live_voice.build_live_setup("hi", "gemini-4-live", "resume-handle")

        self.assertEqual(setup["sessionResumption"], {"handle": "resume-handle"})
        self.assertIn("सरल हिंदी", setup["systemInstruction"]["parts"][0]["text"])


if __name__ == "__main__":
    unittest.main()
