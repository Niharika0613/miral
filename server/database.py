# server-fastapi/database.py
import os
import socket
import ssl as ssl_lib
from urllib.parse import urlparse, parse_qs, urlencode, urlunparse
from typing import AsyncGenerator
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import declarative_base
from config import settings

Base = declarative_base()

# 1. Prepare SQLite Local Fallback Engine (Anchored to Project Root)
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SQLITE_DB_PATH = os.path.join(BASE_DIR, "vanidarpan.db").replace("\\", "/")
SQLITE_URL = f"sqlite+aiosqlite:///{SQLITE_DB_PATH}"
sqlite_engine = create_async_engine(
    SQLITE_URL,
    echo=False,
    future=True,
    connect_args={"check_same_thread": False}
)
SqliteSessionLocal = async_sessionmaker(
    sqlite_engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False
)

# 2. Prepare Primary Engine (PostgreSQL / Supabase or SQLite)
raw_db_url = settings.database_url or SQLITE_URL
primary_engine = None
PrimarySessionLocal = None

if raw_db_url.startswith("sqlite"):
    if not raw_db_url.startswith("sqlite+aiosqlite"):
        raw_db_url = raw_db_url.replace("sqlite://", "sqlite+aiosqlite://", 1)
    primary_engine = create_async_engine(raw_db_url, echo=False, future=True)
    PrimarySessionLocal = async_sessionmaker(
        primary_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autocommit=False,
        autoflush=False
    )
else:
    try:
        parsed = urlparse(raw_db_url)
        query_params = parse_qs(parsed.query)

        sslmode = query_params.pop('sslmode', [None])[0]
        incompatible_params = ['channel_binding', 'sslcert', 'sslkey', 'sslrootcert']
        for param in incompatible_params:
            query_params.pop(param, None)

        new_query = urlencode(query_params, doseq=True) if query_params else ''
        parsed = parsed._replace(query=new_query)

        connect_args = {
            "timeout": 15,
            "command_timeout": 15,
            "statement_cache_size": 0,
            "prepared_statement_cache_size": 0
        }

        if sslmode == 'disable':
            connect_args['ssl'] = False
        else:
            connect_args['ssl'] = True

        if parsed.scheme in ["postgres", "postgresql"]:
            parsed = parsed._replace(scheme="postgresql+asyncpg")

        pg_url = urlunparse(parsed)

        primary_engine = create_async_engine(
            pg_url,
            echo=False,
            future=True,
            pool_pre_ping=True,
            pool_size=5,
            max_overflow=10,
            pool_timeout=15,
            pool_recycle=1800,
            connect_args=connect_args
        )
        PrimarySessionLocal = async_sessionmaker(
            primary_engine,
            class_=AsyncSession,
            expire_on_commit=False,
            autocommit=False,
            autoflush=False
        )
    except Exception as e:
        print(f"[DATABASE] Error configuring PostgreSQL engine: {e}. Falling back to SQLite.")
        primary_engine = sqlite_engine
        PrimarySessionLocal = SqliteSessionLocal

# Export active engine for startup metadata initialization
engine = primary_engine or sqlite_engine
AsyncSessionLocal = PrimarySessionLocal or SqliteSessionLocal

async def _ensure_optional_columns(conn, is_sqlite: bool):
    """Safely add new nullable User columns on existing databases without data loss."""
    from sqlalchemy import text
    new_cols = [
        ("college", "TEXT" if is_sqlite else "VARCHAR"),
        ("branch", "TEXT" if is_sqlite else "VARCHAR"),
        ("roll_number", "TEXT" if is_sqlite else "VARCHAR"),
        ("batch_year", "TEXT" if is_sqlite else "VARCHAR"),
        ("section", "TEXT" if is_sqlite else "VARCHAR"),
        ("account_track", "TEXT" if is_sqlite else "VARCHAR"),
        ("phone", "TEXT" if is_sqlite else "VARCHAR"),
        ("target_role", "TEXT" if is_sqlite else "VARCHAR"),
        ("college_contact", "TEXT" if is_sqlite else "VARCHAR"),
        ("skill_level", "TEXT" if is_sqlite else "VARCHAR"),
        ("preferred_language", "TEXT" if is_sqlite else "VARCHAR"),
    ]
    try:
        if is_sqlite:
            res = await conn.execute(text("PRAGMA table_info(users)"))
            existing = {row[1] for row in res.fetchall()}
            for col_name, col_type in new_cols:
                if col_name not in existing:
                    await conn.execute(text(f"ALTER TABLE users ADD COLUMN {col_name} {col_type}"))
        else:
            for col_name, col_type in new_cols:
                await conn.execute(text(f"ALTER TABLE users ADD COLUMN IF NOT EXISTS {col_name} {col_type}"))
    except Exception as col_err:
        print(f"[DATABASE] Optional column sync notice: {col_err}")


async def init_db_tables():
    """Initializes tables on both primary and fallback engines safely"""
    # Import all models to ensure metadata is populated
    from models import User, Session, PasswordResetToken, Feedback
    try:
        async with sqlite_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            await _ensure_optional_columns(conn, True)
        print("[DATABASE] SQLite fallback tables ready.")
    except Exception as e:
        print(f"[DATABASE] SQLite init error: {e}")

    if primary_engine and primary_engine != sqlite_engine:
        is_primary_sqlite = raw_db_url.startswith("sqlite")
        try:
            async with primary_engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
                await _ensure_optional_columns(conn, is_primary_sqlite)
            print("[DATABASE] Primary database tables initialized successfully.")
        except Exception as e:
            print(f"[DATABASE] Primary DB table init skipped/failed ({e}). Using SQLite fallback.")

async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency that yields a working database session with automatic failover"""
    session_factory = AsyncSessionLocal
    
    try:
        async with session_factory() as session:
            # Test connectivity with a lightweight check
            try:
                yield session
            except Exception as conn_err:
                await session.rollback()
                raise conn_err
    except Exception as outer_err:
        err_str = str(outer_err).lower()
        if "network is unreachable" in err_str or "name or service not known" in err_str or "connection" in err_str:
            print(f"[DATABASE] Primary connection error ({outer_err}). Switching request to SQLite fallback session.")
            # Ensure SQLite tables exist
            async with sqlite_engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            async with SqliteSessionLocal() as fallback_session:
                try:
                    yield fallback_session
                except Exception as fb_err:
                    await fallback_session.rollback()
                    raise fb_err
        else:
            raise outer_err
