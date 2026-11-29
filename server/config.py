# server-fastapi/config.py
from pydantic_settings import BaseSettings
from typing import Optional
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BASE_DIR / ".env"

try:
    from dotenv import load_dotenv
    if ENV_FILE.exists():
        load_dotenv(dotenv_path=ENV_FILE, override=False)
except Exception:
    pass


class Settings(BaseSettings):
    # Database
    database_url: str = os.environ.get('DATABASE_URL', 'sqlite+aiosqlite:///./vanidarpan.db')

    # LLM & Speech API Keys
    openai_api_key: Optional[str] = os.environ.get('OPENAI_API_KEY', None)
    gemini_api_key: Optional[str] = os.environ.get('GEMINI_API_KEY', None)
    google_api_key: Optional[str] = os.environ.get('GOOGLE_API_KEY', None)
    groq_api_key: Optional[str] = os.environ.get('GROQ_API_KEY', None)

    # Local speech-to-text (Vosk)
    vosk_model_path: Optional[str] = None

    # Server
    port: int = int(os.environ.get('PORT', 8000))
    host: str = "0.0.0.0"

    # Security
    session_secret: str = os.environ.get('SECRET_KEY', 'vanidarpan-secret-key')

    # CORS
    cors_origins: str = os.environ.get('CORS_ORIGINS', '*')

    model_config = {
        "env_file": str(ENV_FILE),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
        "case_sensitive": False
    }

    def get_cors_list(self) -> list:
        """Convert CORS_ORIGINS string to list"""
        return [origin.strip() for origin in self.cors_origins.split(",")]


settings = Settings()

# Propagate loaded .env keys into os.environ for service helpers
for _env_name, _attr_val in (
    ("OPENAI_API_KEY", settings.openai_api_key),
    ("GEMINI_API_KEY", settings.gemini_api_key),
    ("GOOGLE_API_KEY", settings.google_api_key),
    ("GROQ_API_KEY", settings.groq_api_key),
):
    if _attr_val and not os.environ.get(_env_name):
        os.environ[_env_name] = _attr_val

print(f"[OK] Config loaded from: {ENV_FILE}")
print(f"[OK] Database URL: Found")
print(f"[OK] CORS Origins: {settings.get_cors_list()}")
