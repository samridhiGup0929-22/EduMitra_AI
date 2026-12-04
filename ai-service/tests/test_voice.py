import unittest

from app.core.config import Settings
from app.core.errors import AIServiceError
from app.schemas.voice import VoiceReply
from app.services.speech import SarvamSpeechProvider
from app.services.voice import generate_voice_turn


class FakeLLMProvider:
    def __init__(self) -> None:
        self.user_prompt = ""

    async def generate_structured(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        response_model: type[VoiceReply],
        temperature: float = 0.3,
    ) -> VoiceReply:
        self.user_prompt = user_prompt
        return response_model(reply="Inheritance lets one Java class reuse another class's behavior.")


class FakeSpeechProvider:
    def __init__(self) -> None:
        self.transcription_language = ""
        self.synthesis_language = ""

    async def transcribe(self, *, audio: bytes, file_name: str, content_type: str, language: str) -> str:
        self.transcription_language = language
        return "Explain inheritance in Java."

    async def synthesize(self, *, text: str, language: str) -> bytes:
        self.synthesis_language = language
        return b"RIFF" + (120).to_bytes(4, "little") + b"WAVE" + bytes(120)


class VoiceTurnTests(unittest.IsolatedAsyncioTestCase):
    def test_payment_required_provider_response_is_reported_as_billing_configuration(self) -> None:
        with self.assertRaises(AIServiceError) as raised:
            SarvamSpeechProvider._raise_provider_status(402)

        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(raised.exception.code, "speech_provider_billing_required")

    async def test_hinglish_turn_keeps_context_and_language_for_speech(self) -> None:
        settings = Settings(
            ai_service_api_key="x" * 40,
            llm_api_key="test-key",
            llm_model="test-model",
        )
        llm = FakeLLMProvider()
        speech = FakeSpeechProvider()

        result = await generate_voice_turn(
            audio=b"sample audio bytes",
            file_name="question.webm",
            content_type="audio/webm",
            language="hinglish",
            context="Student: What is a class?\nTutor: A class defines an object.",
            settings=settings,
            llm_provider=llm,
            speech_provider=speech,
        )

        self.assertIn("What is a class?", llm.user_prompt)
        self.assertEqual(speech.transcription_language, "hinglish")
        self.assertEqual(speech.synthesis_language, "hinglish")
        self.assertEqual(result.language, "hinglish")
        self.assertEqual(result.transcript, "Explain inheritance in Java.")
        self.assertEqual(result.audio_content_type, "audio/wav")

    async def test_unsupported_audio_is_rejected_before_provider_calls(self) -> None:
        settings = Settings(
            ai_service_api_key="x" * 40,
            llm_api_key="test-key",
            llm_model="test-model",
        )
        llm = FakeLLMProvider()
        speech = FakeSpeechProvider()

        with self.assertRaises(AIServiceError) as raised:
            await generate_voice_turn(
                audio=b"sample audio bytes",
                file_name="question.exe",
                content_type="application/octet-stream",
                language="en",
                context="",
                settings=settings,
                llm_provider=llm,
                speech_provider=speech,
            )

        self.assertEqual(raised.exception.code, "unsupported_audio")
        self.assertEqual(llm.user_prompt, "")
        self.assertEqual(speech.transcription_language, "")


if __name__ == "__main__":
    unittest.main()
