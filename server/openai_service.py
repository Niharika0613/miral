"""
Audio Transcription Engine for VaniDarpan.
Supports:
1. Groq Whisper Large-v3-Turbo (GROQ_API_KEY) - fast, verbatim Hindi/English/Hinglish preserving um/uh fillers
2. Google Gemini Flash Audio (GEMINI_API_KEY / GOOGLE_API_KEY) - multimodal verbatim transcription preserving fillers
3. Local Vosk fallback (only when ffmpeg + vosk model exist)
Returns empty string ("") on unavailability — NEVER injects fake/mock transcripts.
"""

import asyncio
import base64
import json
import os
import subprocess
import tempfile
import wave
from typing import Optional
import httpx

try:
    from vosk import Model, KaldiRecognizer
    VOSK_AVAILABLE = True
except ImportError:
    Model = None
    KaldiRecognizer = None
    VOSK_AVAILABLE = False

from config import settings

_vosk_model: Optional[object] = None


def _clean_key(val: Optional[str]) -> Optional[str]:
    if not val:
        return None
    v = val.strip().strip('"').strip("'")
    low = v.lower()
    if not v or "your_" in low or "placeholder" in low or low in ("none", "null", "changeme"):
        return None
    return v


def _detect_audio_mime(file_path: str) -> str:
    ext = os.path.splitext(file_path)[1].lower()
    if ext in (".mp4", ".m4a"):
        return "audio/mp4"
    if ext == ".ogg":
        return "audio/ogg"
    if ext == ".wav":
        return "audio/wav"
    if ext == ".mp3":
        return "audio/mp3"
    return "audio/webm"


def _get_vosk_model():
    global _vosk_model
    if not VOSK_AVAILABLE:
        raise RuntimeError("Vosk package is not installed.")
    if _vosk_model is None:
        model_path = settings.vosk_model_path
        if not model_path or not os.path.isdir(model_path):
            raise RuntimeError("VOSK_MODEL_PATH not configured or missing.")
        _vosk_model = Model(model_path)
    return _vosk_model


async def _transcribe_with_groq(audio_file_path: str, language: str = "en-IN") -> str:
    api_key = _clean_key(os.getenv("GROQ_API_KEY"))
    if not api_key or not os.path.exists(audio_file_path):
        return ""
    file_size = os.path.getsize(audio_file_path)
    if file_size < 400 or file_size > 24 * 1024 * 1024:
        return ""

    lang_code = "hi" if language and language.lower().startswith("hi") else "en"
    mime_type = _detect_audio_mime(audio_file_path)
    prompt_hint = (
        "Verbatim speech transcript in Indian English / Hinglish / Hindi. "
        "Keep every spoken word, repetition, and hesitation sound such as um, uh, er, ah, hmm, like, basically, actually, matlab, yaani. "
        "Domain terms may include VaniDarpan, PostgreSQL, Supabase, MediaPipe, FaceMesh, Groq, Ollama, Gemini, interview, debate, keynote."
    )
    try:
        async with httpx.AsyncClient(timeout=22.0) as client:
            with open(audio_file_path, "rb") as af:
                files = {"file": (os.path.basename(audio_file_path), af, mime_type)}
                data = {
                    "model": "whisper-large-v3-turbo",
                    "prompt": prompt_hint,
                    "response_format": "json",
                    "language": lang_code,
                    "temperature": "0",
                }
                resp = await client.post(
                    "https://api.groq.com/openai/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {api_key}"},
                    data=data,
                    files=files,
                )
                if resp.status_code == 200:
                    txt = (resp.json().get("text") or "").strip()
                    return txt
                print(f"[AUDIO TRANSCRIBE] Groq status={resp.status_code}: {resp.text[:180]}")
    except Exception as e:
        print(f"[AUDIO TRANSCRIBE] Groq Whisper skipped: {e}")
    return ""


async def _transcribe_with_gemini(audio_file_path: str, language: str = "en-IN") -> str:
    api_key = _clean_key(os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY"))
    if not api_key or not os.path.exists(audio_file_path):
        return ""
    file_size = os.path.getsize(audio_file_path)
    if file_size < 400 or file_size > 12 * 1024 * 1024:
        return ""

    try:
        with open(audio_file_path, "rb") as af:
            audio_b64 = base64.b64encode(af.read()).decode("utf-8")

        mime_type = _detect_audio_mime(audio_file_path)
        prompt = (
            f"Transcribe this audio strictly VERBATIM (primary spoken language: {language}). "
            "Do NOT omit repeated words or hesitation fillers like um, uh, er, ah, hmm, like, basically, actually, matlab, yaani. "
            "Interpret technical/proper terms accurately from sound (e.g., VaniDarpan, PostgreSQL, Supabase, FaceMesh, MediaPipe, Groq, Ollama). "
            "If there is only silence or background noise, return an empty string. Return ONLY the transcript text."
        )
        async with httpx.AsyncClient(timeout=22.0) as client:
            for model_id in ("gemini-2.0-flash", "gemini-2.5-flash"):
                try:
                    gen_cfg = {"temperature": 0.0}
                    if "2.5" in model_id:
                        gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}
                    payload = {
                        "contents": [{
                            "parts": [
                                {"text": prompt},
                                {"inline_data": {"mime_type": mime_type, "data": audio_b64}}
                            ]
                        }],
                        "generationConfig": gen_cfg,
                    }
                    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
                    resp = await client.post(url, json=payload)
                    if resp.status_code == 200:
                        data = resp.json()
                        parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                        out_txt = "".join(
                            p.get("text", "")
                            for p in parts
                            if isinstance(p, dict) and not p.get("thought")
                        ).strip()
                        if out_txt.lower() in {"(silence)", "silence", "none", "no speech", "[silence]", ""}:
                            return ""
                        return out_txt
                    else:
                        print(f"[AUDIO TRANSCRIBE] Gemini {model_id} status={resp.status_code}: {resp.text[:160]}")
                except Exception as model_err:
                    print(f"[AUDIO TRANSCRIBE] Gemini {model_id} skipped: {model_err}")
    except Exception as e:
        print(f"[AUDIO TRANSCRIBE] Gemini Audio skipped: {e}")
    return ""


async def transcribe_audio(audio_file_path: str, language: str = "en-IN") -> str:
    """
    Transcribe audio file verbatim using Groq Whisper -> Gemini Flash Audio -> Local Vosk.
    Returns "" if no real transcription succeeds (zero fake mock text).
    """
    txt = await _transcribe_with_groq(audio_file_path, language)
    if txt:
        return txt

    txt = await _transcribe_with_gemini(audio_file_path, language)
    if txt:
        return txt

    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, _transcribe_vosk_sync, audio_file_path)


def _transcribe_vosk_sync(audio_file_path: str) -> str:
    tmp_wav = None
    try:
        fd, tmp_wav = tempfile.mkstemp(suffix=".wav")
        os.close(fd)

        ffmpeg_cmd = [
            "ffmpeg", "-y", "-i", audio_file_path,
            "-ar", "16000", "-ac", "1", "-f", "wav", tmp_wav,
        ]
        subprocess.run(
            ffmpeg_cmd,
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        model = _get_vosk_model()
        wf = wave.open(tmp_wav, "rb")
        if wf.getnchannels() != 1 or wf.getsampwidth() != 2:
            return ""

        rec = KaldiRecognizer(model, wf.getframerate())
        rec.SetWords(True)
        texts = []
        while True:
            data = wf.readframes(4000)
            if not data:
                break
            if rec.AcceptWaveform(data):
                res = json.loads(rec.Result())
                if "text" in res:
                    texts.append(res["text"])
        final_res = json.loads(rec.FinalResult())
        if "text" in final_res:
            texts.append(final_res["text"])
        return " ".join(t.strip() for t in texts if t.strip())
    except Exception as e:
        print(f"[AUDIO TRANSCRIBE] Local Vosk unavailable: {e}")
        return ""
    finally:
        if tmp_wav and os.path.exists(tmp_wav):
            try:
                os.remove(tmp_wav)
            except OSError:
                pass
