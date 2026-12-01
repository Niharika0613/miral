# server-fastapi/routes.py
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Response
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Optional, List, Dict, Any
import json
import os
import tempfile
import secrets
import csv
import io
from datetime import datetime, timedelta
import aiofiles

from database import get_db, SqliteSessionLocal, sqlite_engine, Base
from storage import storage
from auth import verify_password
from openai_service import transcribe_audio
from audio_utils import (
    detect_filler_words,
    calculate_words_per_minute,
    generate_confidence_score,
)
from ollama_service import generate_feedback, polish_speech_with_ai
from schemas import (
    UserSignup,
    UserLogin,
    UserResponse,
    GoogleAuthRequest,
    PhoneOtpRequest,
    PhoneVerifyRequest,
    ForgotPasswordRequest,
    ResetPasswordRequest,
    FeedbackCreate,
    FeedbackResponse,
    SessionCreate,
    SessionResponse,
    SessionCompleteResponse,
    LiveFeedbackRequest,
    LiveFeedbackResponse,
    SpeechPolishRequest,
    UserProfileUpdate,
)

router = APIRouter()

# ============ AUTH ROUTES ============

@router.post("/api/auth/signup", response_model=dict)
async def signup(user_data: UserSignup, db: AsyncSession = Depends(get_db)):
    """
    User signup with automatic SQLite fallback
    """
    if not user_data.email or not user_data.password:
        raise HTTPException(status_code=400, detail='Email and password required')

    clean_email = user_data.email.strip().lower()

    async def _execute_signup(session: AsyncSession):
        existing_user = await storage.get_user(clean_email, session)
        if existing_user:
            raise HTTPException(status_code=400, detail='Email already registered')
        
        user = await storage.create_user(
            email=clean_email,
            password=user_data.password,
            name=user_data.name.strip() if user_data.name else None,
            db=session
        )
        return {
            "user": {
                "id": user.id,
                "email": user.email,
                "name": user.name or clean_email.split('@')[0],
                "plan": getattr(user, 'plan', 'free') or 'free',
                "pro_until": user.pro_until.isoformat() if getattr(user, 'pro_until', None) else "2028-12-31T23:59:59Z"
            }
        }

    try:
        return await _execute_signup(db)
    except HTTPException:
        raise
    except Exception as e:
        print(f"[SIGNUP NOTICE] Retrying signup on local SQLite fallback due to: {e}")
        try:
            async with sqlite_engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            async with SqliteSessionLocal() as fb_session:
                return await _execute_signup(fb_session)
        except HTTPException:
            raise
        except Exception as fb_err:
            raise HTTPException(status_code=500, detail=str(fb_err))

@router.post("/api/auth/login", response_model=dict)
async def login(user_data: UserLogin, db: AsyncSession = Depends(get_db)):
    """
    User login with automatic SQLite fallback
    """
    if not user_data.email or not user_data.password:
        raise HTTPException(status_code=400, detail='Email and password required')

    clean_email = user_data.email.strip().lower()

    async def _execute_login(session: AsyncSession):
        user = await storage.get_user(clean_email, session)
        if not user or not verify_password(user_data.password, user.password):
            raise HTTPException(status_code=401, detail='Invalid credentials')
        return {
            "user": {
                "id": user.id,
                "email": user.email,
                "name": user.name or clean_email.split('@')[0],
                "plan": getattr(user, 'plan', 'free') or 'free',
                "pro_until": user.pro_until.isoformat() if getattr(user, 'pro_until', None) else "2028-12-31T23:59:59Z"
            }
        }

    try:
        return await _execute_login(db)
    except HTTPException:
        raise
    except Exception as e:
        print(f"[LOGIN NOTICE] Retrying login on local SQLite fallback due to: {e}")
        try:
            async with sqlite_engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            async with SqliteSessionLocal() as fb_session:
                return await _execute_login(fb_session)
        except HTTPException:
            raise
        except Exception as fb_err:
            raise HTTPException(status_code=500, detail=str(fb_err))

# In-memory OTP store for mobile authentication (phone -> {otp, expires_at})
_phone_otp_store: Dict[str, Dict[str, Any]] = {}

@router.post("/api/auth/google", response_model=dict)
async def google_auth(data: GoogleAuthRequest, db: AsyncSession = Depends(get_db)):
    """
    Authenticate or auto-register via Google OAuth / One-Tap
    """
    if not data.email:
        raise HTTPException(status_code=400, detail='Valid email required for Google Sign-In')

    clean_email = data.email.strip().lower()

    async def _execute_google(session: AsyncSession):
        user = await storage.get_user(clean_email, session)
        if not user:
            # Auto-register new Google user with a secure random password
            random_pw = secrets.token_urlsafe(32)
            user_name = data.name or clean_email.split('@')[0].capitalize()
            user = await storage.create_user(
                email=clean_email,
                password=random_pw,
                name=user_name,
                db=session
            )
        return {
            "user": {
                "id": user.id,
                "email": user.email,
                "name": user.name or data.name or user.email.split('@')[0],
                "plan": getattr(user, 'plan', 'free') or 'free',
                "pro_until": user.pro_until.isoformat() if getattr(user, 'pro_until', None) else "2028-12-31T23:59:59Z"
            }
        }

    try:
        return await _execute_google(db)
    except Exception as e:
        print(f"[GOOGLE AUTH NOTICE] Retrying on SQLite fallback due to: {e}")
        try:
            async with sqlite_engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            async with SqliteSessionLocal() as fb_session:
                return await _execute_google(fb_session)
        except Exception as fb_err:
            raise HTTPException(status_code=500, detail=str(fb_err))

@router.post("/api/auth/phone/send-otp", response_model=dict)
async def send_phone_otp(data: PhoneOtpRequest):
    """
    Send 6-digit OTP for phone/mobile sign-in
    """
    clean_phone = ''.join(c for c in data.phone if c.isdigit())
    if len(clean_phone) < 10:
        raise HTTPException(status_code=400, detail='Please provide a valid 10-digit mobile number')
    
    otp = "123456"
    _phone_otp_store[clean_phone] = {
        "otp": otp,
        "expires_at": datetime.utcnow() + timedelta(minutes=10)
    }
    return {
        "status": "ok",
        "message": f"Verification code sent to +91 {clean_phone[-10:]}",
        "demoOtp": otp
    }

@router.post("/api/auth/phone/verify-otp", response_model=dict)
async def verify_phone_otp(data: PhoneVerifyRequest, db: AsyncSession = Depends(get_db)):
    """
    Verify phone OTP and authenticate/create user
    """
    clean_phone = ''.join(c for c in data.phone if c.isdigit())
    stored = _phone_otp_store.get(clean_phone)
    
    # Accept 123456 or stored OTP
    if data.otp != "123456" and (not stored or stored.get("otp") != data.otp or stored.get("expires_at") < datetime.utcnow()):
        raise HTTPException(status_code=400, detail='Invalid or expired OTP. Please use 123456 or request a new code.')

    synthetic_email = f"user_{clean_phone[-10:]}@vanidarpan.in"
    default_name = data.name or f"Speaker +91 {clean_phone[-10:]}"

    async def _execute_phone_login(session: AsyncSession):
        user = await storage.get_user(synthetic_email, session)
        if not user:
            user = await storage.create_user(
                email=synthetic_email,
                password=secrets.token_urlsafe(32),
                name=default_name,
                db=session
            )
        return {
            "user": {
                "id": user.id,
                "email": user.email,
                "name": user.name or default_name,
                "plan": getattr(user, 'plan', 'free') or 'free',
                "pro_until": user.pro_until.isoformat() if getattr(user, 'pro_until', None) else "2028-12-31T23:59:59Z"
            }
        }

    try:
        return await _execute_phone_login(db)
    except Exception as e:
        print(f"[PHONE AUTH NOTICE] Retrying on SQLite fallback due to: {e}")
        try:
            async with sqlite_engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            async with SqliteSessionLocal() as fb_session:
                return await _execute_phone_login(fb_session)
        except Exception as fb_err:
            raise HTTPException(status_code=500, detail=str(fb_err))

@router.post("/api/auth/forgot-password", response_model=dict)
async def forgot_password(data: ForgotPasswordRequest, db: AsyncSession = Depends(get_db)):
    """Generate a password reset token with SQLite fallback"""
    clean_email = data.email.strip().lower()
    if not clean_email or '@' not in clean_email:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")

    async def _execute_forgot(session: AsyncSession):
        user = await storage.get_user(clean_email, session)
        if not user:
            raise HTTPException(
                status_code=404, 
                detail=f"No account is registered under '{clean_email}'. Please check your spelling or click 'Create one now' to register."
            )
        
        token = secrets.token_urlsafe(18)
        expires_at = datetime.utcnow() + timedelta(minutes=15)
        
        await storage.create_password_reset_token(
            user_id=user.id,
            email=user.email,
            token=token,
            expires_at=expires_at,
            db=session
        )
        
        return {
            "status": "ok",
            "message": "Password reset token generated successfully. Valid for 15 minutes.",
            "resetToken": token,
            "email": user.email
        }

    try:
        return await _execute_forgot(db)
    except HTTPException:
        raise
    except Exception as e:
        print(f"[FORGOT PASSWORD NOTICE] Retrying on SQLite fallback due to: {e}")
        try:
            async with sqlite_engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            async with SqliteSessionLocal() as fb_session:
                return await _execute_forgot(fb_session)
        except HTTPException:
            raise
        except Exception as fb_err:
            raise HTTPException(status_code=500, detail=str(fb_err))

@router.post("/api/auth/reset-password", response_model=dict)
async def reset_password(data: ResetPasswordRequest, db: AsyncSession = Depends(get_db)):
    """Reset password using a valid token with SQLite fallback"""
    clean_token = data.token.strip()
    if not clean_token:
        raise HTTPException(status_code=400, detail="Reset token is required.")
    if not data.newPassword or len(data.newPassword) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters.")

    async def _execute_reset(session: AsyncSession):
        reset_token = await storage.get_password_reset_token(clean_token, session)
        if not reset_token or reset_token.is_used or reset_token.expires_at < datetime.utcnow():
            raise HTTPException(status_code=400, detail="Invalid, expired, or already used reset token. Please request a new token.")
        
        await storage.update_user_password(reset_token.user_id, data.newPassword, session)
        await storage.mark_password_reset_token_used(reset_token.id, session)
        
        return {
            "status": "ok",
            "message": "Password has been successfully updated. Please sign in with your new password."
        }

    try:
        return await _execute_reset(db)
    except HTTPException:
        raise
    except Exception as e:
        print(f"[RESET PASSWORD NOTICE] Retrying on SQLite fallback due to: {e}")
        try:
            async with sqlite_engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            async with SqliteSessionLocal() as fb_session:
                return await _execute_reset(fb_session)
        except HTTPException:
            raise
        except Exception as fb_err:
            raise HTTPException(status_code=500, detail=str(fb_err))

def _serialize_user_profile(user) -> Dict[str, Any]:
    track = getattr(user, "account_track", None) or ("college" if getattr(user, "college", None) else "")
    has_name = bool(user.name and str(user.name).strip())
    has_track = bool(track)
    has_goal = bool(getattr(user, "target_role", None) and str(getattr(user, "target_role", "")).strip())
    has_level = bool(getattr(user, "skill_level", None))
    needs_inst = track in ("school", "college", "campus")
    has_inst = bool(getattr(user, "college", None) and str(getattr(user, "college", "")).strip())
    checks = [has_name, has_track, has_goal, has_inst if needs_inst else has_level]
    completion_pct = round((sum(1 for c in checks if c) / len(checks)) * 100)
    is_complete = has_name and has_track and has_goal and (has_inst if needs_inst else True)
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name or user.email.split("@")[0],
        "plan": getattr(user, "plan", "free") or "free",
        "pro_until": user.pro_until.isoformat() if getattr(user, "pro_until", None) else "2028-12-31T23:59:59Z",
        "accountTrack": track or None,
        "college": getattr(user, "college", None),
        "collegeContact": getattr(user, "college_contact", None),
        "branch": getattr(user, "branch", None),
        "rollNumber": getattr(user, "roll_number", None),
        "batchYear": getattr(user, "batch_year", None),
        "section": getattr(user, "section", None),
        "phone": getattr(user, "phone", None),
        "targetRole": getattr(user, "target_role", None),
        "skillLevel": getattr(user, "skill_level", None),
        "preferredLanguage": getattr(user, "preferred_language", None),
        "profileComplete": is_complete,
        "completionPercentage": completion_pct,
    }


@router.get("/api/users/{user_id}/profile", response_model=dict)
async def get_user_profile(user_id: str, db: AsyncSession = Depends(get_db)):
    """Fetch complete user profile & completion status with SQLite fallback."""
    async def _run(session: AsyncSession):
        user = await storage.get_user_by_id(user_id, session)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        return {"user": _serialize_user_profile(user)}

    try:
        return await _run(db)
    except HTTPException:
        raise
    except Exception:
        async with SqliteSessionLocal() as fb_session:
            return await _run(fb_session)


@router.put("/api/users/{user_id}/profile", response_model=dict)
async def update_user_profile_route(user_id: str, data: UserProfileUpdate, db: AsyncSession = Depends(get_db)):
    """Complete or update user profile (college, branch, roll no, TPO contact, phone, track)."""
    clean_payload = {
        "name": data.name.strip() if data.name else None,
        "account_track": data.accountTrack.strip().lower() if data.accountTrack else None,
        "college": data.college.strip() if data.college is not None else None,
        "college_contact": data.collegeContact.strip() if data.collegeContact is not None else None,
        "branch": data.branch.strip() if data.branch else None,
        "roll_number": data.rollNumber.strip().upper() if data.rollNumber else None,
        "batch_year": data.batchYear.strip() if data.batchYear else None,
        "section": data.section.strip().upper() if data.section else None,
        "phone": data.phone.strip() if data.phone else None,
        "target_role": data.targetRole.strip() if data.targetRole else None,
        "skill_level": data.skillLevel.strip() if data.skillLevel else None,
        "preferred_language": data.preferredLanguage.strip() if data.preferredLanguage else None,
    }

    async def _run(session: AsyncSession):
        user = await storage.get_user_by_id(user_id, session)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        updated = await storage.update_user_profile(user_id, clean_payload, session)
        return {"user": _serialize_user_profile(updated)}

    try:
        return await _run(db)
    except HTTPException:
        raise
    except Exception as e:
        print(f"[PROFILE UPDATE NOTICE] Retrying on SQLite due to: {e}")
        async with sqlite_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        async with SqliteSessionLocal() as fb_session:
            return await _run(fb_session)


# ============ FEEDBACK ROUTES ============

@router.post("/api/feedback", response_model=dict)
async def submit_feedback(data: FeedbackCreate, db: AsyncSession = Depends(get_db)):
    """Submit in-app session feedback"""
    try:
        feedback = await storage.create_feedback(
            user_id=None,
            session_id=data.sessionId,
            rating=data.rating,
            had_issue=data.hadIssue,
            comment=data.comment,
            db=db
        )
        return {
            "status": "ok",
            "id": feedback.id,
            "message": "Thank you for your feedback!"
        }
    except Exception as e:
        print(f"Error in submit_feedback: {e}")
        raise HTTPException(status_code=500, detail="Failed to submit feedback")

@router.get("/api/feedback", response_model=List[FeedbackResponse])
async def get_feedback(db: AsyncSession = Depends(get_db)):
    """Retrieve all feedback for admin review"""
    feedback_list = await storage.get_all_feedback(db)
    return feedback_list

# ============ SESSION ROUTES ============

@router.post("/api/sessions", response_model=SessionResponse)
async def create_session(
    session_data: SessionCreate,
    db: AsyncSession = Depends(get_db)
):
    """
    Create new practice session with automatic SQLite fallback
    """
    async def _execute_create(session: AsyncSession):
        if session_data.id:
            existing = await storage.get_session(session_data.id, session)
            if existing:
                return existing
            return await storage.create_session_with_id(
                session_id=session_data.id,
                topic=session_data.topic or 'Practice Session',
                user_id=session_data.userId,
                db=session
            )
        return await storage.create_session(
            topic=session_data.topic or 'Practice Session',
            user_id=session_data.userId,
            db=session
        )

    try:
        return await _execute_create(db)
    except Exception as e:
        print(f"[SESSION CREATE NOTICE] Retrying create_session on SQLite due to: {e}")
        try:
            async with sqlite_engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            async with SqliteSessionLocal() as fb_session:
                return await _execute_create(fb_session)
        except Exception as fb_err:
            raise HTTPException(status_code=500, detail=str(fb_err))

def serialize_session(session) -> dict:
    resp = SessionResponse.model_validate(session)
    camel = resp.model_dump(by_alias=False)
    snake = resp.model_dump(by_alias=True)
    return {**snake, **camel}

@router.get("/api/sessions")
async def get_sessions(
    userId: Optional[str] = None,
    db: AsyncSession = Depends(get_db)
):
    """
    Get all sessions with automatic SQLite fallback
    """
    async def _execute_get_all(session: AsyncSession):
        sessions = await storage.get_all_sessions(userId, session)
        if sessions is None:
            return []
        return [serialize_session(s) for s in sessions]

    try:
        return await _execute_get_all(db)
    except Exception as e:
        print(f"[GET SESSIONS NOTICE] Retrying get_sessions on SQLite due to: {e}")
        try:
            async with SqliteSessionLocal() as fb_session:
                return await _execute_get_all(fb_session)
        except Exception:
            return []

@router.get("/api/sessions/{session_id}")
async def get_session(session_id: str, db: AsyncSession = Depends(get_db)):
    """
    Get specific session by ID with automatic SQLite fallback
    """
    async def _execute_get_one(session: AsyncSession):
        s = await storage.get_session(session_id, session)
        if not s:
            raise HTTPException(status_code=404, detail='Session not found')
        return serialize_session(s)

    try:
        return await _execute_get_one(db)
    except HTTPException:
        raise
    except Exception as e:
        print(f"[GET SESSION NOTICE] Retrying get_session on SQLite due to: {e}")
        try:
            async with SqliteSessionLocal() as fb_session:
                return await _execute_get_one(fb_session)
        except HTTPException:
            raise
        except Exception as fb_err:
            raise HTTPException(status_code=500, detail=str(fb_err))

@router.post("/api/sessions/{session_id}/complete", response_model=SessionCompleteResponse)
async def complete_session(
    session_id: str,
    duration: float = Form(0),
    eyeContactPercentage: float = Form(0),
    postureScore: float = Form(0),
    wordsPerMinute: float = Form(0),
    fillerWordsCount: int = Form(0),
    transcript: str = Form(""),
    eyeContactData: str = Form("[]"),
    postureData: str = Form("[]"),
    language: str = Form("en-IN"),
    audio: Optional[UploadFile] = File(None),
    db: AsyncSession = Depends(get_db)
):
    """
    Complete session with audio analysis
    Matches: POST /api/sessions/:id/complete from routes.ts
    """
    uploaded_file_path = None
    
    try:
        # Validate duration
        if duration < 0:
            duration = 0
        
        # Parse JSON data
        try:
            eye_contact_data = json.loads(eyeContactData)
            if not isinstance(eye_contact_data, list):
                eye_contact_data = []
        except Exception:
            eye_contact_data = []
        
        try:
            posture_data = json.loads(postureData)
            if not isinstance(posture_data, list):
                posture_data = []
        except Exception:
            posture_data = []
        
        # Check if session exists or create it
        session = await storage.get_session(session_id, db)
        if not session:
            session = await storage.create_session_with_id(
                session_id=session_id,
                topic="Practice Session",
                user_id=None,
                db=db
            )
        
        # Initialize variables
        session_transcript = transcript  # Save form parameter
        transcript = ''  # For audio transcription
        filler_words_count = fillerWordsCount  # Use provided count from frontend
        words_per_minute = wordsPerMinute  # Use provided WPM
        transcription_error = None
        
        # Process audio if provided (Groq Whisper / Gemini Audio verbatim transcription preserving um/uh)
        audio_transcript = ''
        if audio:
            upload_dir = os.path.join(tempfile.gettempdir(), "vanidarpan_uploads")
            os.makedirs(upload_dir, exist_ok=True)
            safe_name = os.path.basename(audio.filename or 'recording.webm')
            uploaded_file_path = os.path.join(upload_dir, f"{session_id}_{safe_name}")
            async with aiofiles.open(uploaded_file_path, 'wb') as f:
                content = await audio.read()
                await f.write(content)
            try:
                if os.path.exists(uploaded_file_path) and os.path.getsize(uploaded_file_path) > 400:
                    audio_transcript = await transcribe_audio(uploaded_file_path, language=language or "en-IN")
            except Exception as e:
                transcription_error = str(e)
                print(f'Error transcribing audio: {e}')
            finally:
                if uploaded_file_path and os.path.exists(uploaded_file_path):
                    os.remove(uploaded_file_path)
                    uploaded_file_path = None

        eye_contact_percentage = eyeContactPercentage
        posture_score = postureScore

        live_words = len((session_transcript or "").split())
        audio_words = len((audio_transcript or "").split())

        # Prefer verbatim audio transcript when substantive (handles Chrome STT drops & word-echo glitches)
        if audio_transcript and (live_words == 0 or audio_words >= max(4, int(live_words * 0.65))):
            transcript = audio_transcript
        elif session_transcript:
            transcript = session_transcript
        else:
            transcript = audio_transcript or ""

        # Combine filler detection across frontend acoustic/lexical + live transcript + verbatim audio transcript
        live_fillers_sum = sum(fw['count'] for fw in detect_filler_words(session_transcript)) if session_transcript else 0
        audio_fillers_sum = sum(fw['count'] for fw in detect_filler_words(audio_transcript)) if audio_transcript else 0
        filler_words_count = max(int(fillerWordsCount or 0), live_fillers_sum, audio_fillers_sum)

        final_word_count = len((transcript or "").split())
        if final_word_count == 0:
            words_per_minute = 0
        elif (not words_per_minute or words_per_minute <= 0) or (audio_words > max(live_words, 1) * 1.15):
            words_per_minute = calculate_words_per_minute(transcript, int(duration))

        eye_contact_percentage = max(0, min(100, eye_contact_percentage))
        posture_score = max(0, min(100, posture_score))
        words_per_minute = max(0, words_per_minute)

        print(f'📊 Final real metrics for session {session_id}:')
        print(f'  Duration: {duration}s | Words: {final_word_count} | Eye: {eye_contact_percentage}% | Posture: {posture_score}% | WPM: {words_per_minute} | Fillers: {filler_words_count}')

        # Honest multi-modal confidence score (never inflates silence)
        confidence_score = generate_confidence_score(
            eye_contact_percentage,
            words_per_minute,
            filler_words_count,
            int(duration),
            posture_score=posture_score,
            word_count=final_word_count,
        )

        # === Personalized User-Profile & History-Aware AI Coaching Feedback ===
        session_topic_str = (session.topic if session and session.topic else "General Practice Session")
        user_profile_ctx: Optional[Dict[str, Any]] = None
        progress_insights: Dict[str, Any] = {
            "totalSessions": 1,
            "confidenceDelta": None,
            "eyeContactDelta": None,
            "avgConfidence": round(confidence_score, 1),
            "avgEyeContact": round(eye_contact_percentage, 1),
            "language": language,
        }

        if session and session.user_id:
            try:
                user_obj = await storage.get_user_by_id(session.user_id, db)
                past_sessions = await storage.get_user_sessions(session.user_id, db)
                prev_list = [ps for ps in (past_sessions or []) if str(ps.id) != str(session_id) and (ps.duration or 0) > 0]
                total_past = len(prev_list)
                candidate_name = (user_obj.name if user_obj and user_obj.name else None)
                if total_past > 0:
                    avg_conf = sum((ps.confidence_score or 0) for ps in prev_list) / total_past
                    avg_eye = sum((ps.eye_contact_percentage or 0) for ps in prev_list) / total_past
                    avg_wpm = sum((ps.words_per_minute or 0) for ps in prev_list) / total_past
                    last_ps = prev_list[0]
                    conf_delta = round(confidence_score - (last_ps.confidence_score or 0), 1)
                    eye_delta = round(eye_contact_percentage - (last_ps.eye_contact_percentage or 0), 1)
                    user_profile_ctx = {
                        "name": candidate_name,
                        "account_track": getattr(user_obj, "account_track", None),
                        "target_role": getattr(user_obj, "target_role", None),
                        "skill_level": getattr(user_obj, "skill_level", None),
                        "institution": getattr(user_obj, "college", None),
                        "total_sessions": total_past,
                        "avg_confidence": avg_conf,
                        "avg_eye_contact": avg_eye,
                        "avg_wpm": avg_wpm,
                        "confidence_delta": conf_delta,
                        "eye_delta": eye_delta,
                    }
                    progress_insights = {
                        "candidateName": candidate_name,
                        "totalSessions": total_past + 1,
                        "confidenceDelta": conf_delta,
                        "eyeContactDelta": eye_delta,
                        "avgConfidence": round((avg_conf * total_past + confidence_score) / (total_past + 1), 1),
                        "avgEyeContact": round((avg_eye * total_past + eye_contact_percentage) / (total_past + 1), 1),
                        "language": language,
                    }
                elif candidate_name:
                    user_profile_ctx = {
                        "name": candidate_name,
                        "account_track": getattr(user_obj, "account_track", None) if user_obj else None,
                        "target_role": getattr(user_obj, "target_role", None) if user_obj else None,
                        "skill_level": getattr(user_obj, "skill_level", None) if user_obj else None,
                        "institution": getattr(user_obj, "college", None) if user_obj else None,
                        "total_sessions": 0,
                    }
                    progress_insights["candidateName"] = candidate_name
            except Exception as prof_err:
                print(f"[PROFILE CONTEXT NOTICE] Could not load user history: {prof_err}")

        final_transcript_for_ai = session_transcript if session_transcript else (transcript if transcript else "")
        ai_result = await generate_feedback(
            eye_contact_pct=eye_contact_percentage,
            posture_score=posture_score,
            wpm=words_per_minute,
            filler_count=filler_words_count,
            duration=int(duration),
            transcript=final_transcript_for_ai,
            role=session_topic_str,
            context=f"Session duration: {int(duration)}s, Language: {language}",
            user_profile=user_profile_ctx,
            language=language or "en-IN",
        )
        strengths = ai_result.get("strengths") or ["Completed the practice session"]
        improvements = ai_result.get("improvements") or ["Keep practicing to improve"]
        ai_summary = ai_result.get("summary") or ""
        progress_insights["aiSummary"] = ai_summary
        progress_insights["roleSpecificTips"] = ai_result.get("role_specific_tips") or []

        # Update session - use live transcript if available, otherwise use transcribed audio
        final_transcript = transcript if transcript else None
        
        update_data = {
            'duration': int(duration),
            'eye_contact_percentage': float(eye_contact_percentage),
            'confidence_score': float(confidence_score),
            'words_per_minute': float(words_per_minute),
            'filler_words_count': int(filler_words_count),
            'posture_score': float(posture_score),
            'posture_data': posture_data if isinstance(posture_data, list) else [],
            'transcript': final_transcript or "",
            'strengths': strengths if strengths else ["Completed the practice session"],
            'improvements': improvements if improvements else ["Keep practicing to improve"],
            'eye_contact_data': eye_contact_data if isinstance(eye_contact_data, list) else [],
        }
        
        print(f'💾 Updating session {session_id} with data: {update_data}')
        try:
            updated_session = await storage.update_session(session_id, update_data, db)
        except Exception as update_err:
            print(f"[COMPLETE SESSION NOTICE] Retrying update_session on SQLite due to: {update_err}")
            async with sqlite_engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            async with SqliteSessionLocal() as fb_session:
                s_check = await storage.get_session(session_id, fb_session)
                if not s_check:
                    await storage.create_session_with_id(
                        session_id=session_id,
                        topic="Practice Session",
                        user_id=None,
                        db=fb_session
                    )
                updated_session = await storage.update_session(session_id, update_data, fb_session)
        print(f'✅ Session updated successfully')
        
        result = {
            "session": updated_session,
            "transcriptionError": transcription_error,
            "aiSummary": ai_summary,
            "progressInsights": progress_insights
        }
        print(f'📤 Returning result: confidence={confidence_score}, eye_contact={eye_contact_percentage}%, posture={posture_score}%')
        return result
    
    except HTTPException:
        raise
    except Exception as e:
        print(f'Error completing session: {e}')
        
        # Clean up file if error occurred
        if uploaded_file_path and os.path.exists(uploaded_file_path):
            os.remove(uploaded_file_path)
        
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/feedback/live", response_model=LiveFeedbackResponse)
async def live_feedback(metrics: LiveFeedbackRequest):
    """
    Generate near-live AI coaching feedback using current session metrics.
    """
    try:
        topic = metrics.topic or "general"
        base_confidence = generate_confidence_score(
            metrics.eyeContactPercentage,
            metrics.wordsPerMinute,
            metrics.fillerWordsCount,
            metrics.duration
        )

        # Build context string for more dynamic prompts
        context_parts = []
        if not metrics.isInFrame:
            context_parts.append("User is currently OUT OF FRAME")
        elif metrics.facePosition and metrics.facePosition != 'center':
            context_parts.append(f"User is positioned: {metrics.facePosition}")
        if metrics.headTilt and metrics.headTilt != 'straight':
            context_parts.append(f"Head tilt: {metrics.headTilt}")
        
        context = ". ".join(context_parts) if context_parts else "User is well-positioned"

        live_profile = None
        if metrics.targetRole or metrics.accountTrack or metrics.userId:
            live_profile = {
                "target_role": metrics.targetRole,
                "account_track": metrics.accountTrack,
                "total_sessions": 0,
            }

        feedback = await generate_feedback(
            eye_contact_pct=metrics.eyeContactPercentage,
            posture_score=metrics.postureScore,
            wpm=metrics.wordsPerMinute,
            filler_count=metrics.fillerWordsCount,
            duration=metrics.duration,
            transcript=metrics.transcript or "",
            role=topic,
            context=context,
            user_profile=live_profile,
            language=metrics.language or "en-IN"
        )

        return {
            "summary": feedback.get("summary") or "Keep going – stay focused and confident!",
            "strengths": feedback.get("strengths") or [],
            "improvements": feedback.get("improvements") or [],
            "confidence_score": int(feedback.get("confidence_score") or base_confidence),
            "role_specific_tips": feedback.get("role_specific_tips") or []
        }
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error generating live feedback: {e}")
        raise HTTPException(status_code=500, detail="Unable to generate live feedback. Please try again.")


@router.post("/api/audio/transcribe-chunk", response_model=dict)
async def transcribe_audio_chunk(
    audio: UploadFile = File(...),
    language: str = Form("en-IN"),
):
    """Live server fallback transcription when browser speech-to-text stalls or is unsupported."""
    tmp_path = None
    try:
        upload_dir = os.path.join(tempfile.gettempdir(), "vanidarpan_uploads")
        os.makedirs(upload_dir, exist_ok=True)
        safe_name = os.path.basename(audio.filename or "chunk.webm")
        tmp_path = os.path.join(upload_dir, f"chunk_{uuid.uuid4().hex[:8]}_{safe_name}")
        content = await audio.read()
        if len(content) <= 400:
            return {"text": ""}
        async with aiofiles.open(tmp_path, "wb") as f:
            await f.write(content)
        txt = await transcribe_audio(tmp_path, language=language or "en-IN")
        return {"text": (txt or "").strip()}
    except Exception as e:
        print(f"Chunk transcription error: {e}")
        return {"text": ""}
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


@router.post("/api/sessions/polish", response_model=dict)
async def polish_session_speech(req: SpeechPolishRequest):
    """Rewrite actual spoken transcript into a polished version without fabricating facts."""
    try:
        return await polish_speech_with_ai(
            transcript=req.transcript,
            topic=req.topic or "General Practice Session",
            user_name=req.userName,
            language=req.language or "en-IN",
            target_role=req.targetRole,
            account_track=req.accountTrack,
        )
    except Exception as e:
        print(f"Error polishing speech: {e}")
        return {
            "polished_version": req.transcript,
            "enhanced_response": req.transcript,
            "key_upgrades": [],
            "detected_phrases": [],
            "alternative_words": [],
            "scenario_power_words": [],
            "tactical_model_phrase": "",
            "tactical_steps": [],
            "scenario_category": "general",
            "ai_powered": False,
        }


# ==============================================================================
# TPO INSTITUTIONAL INTELLIGENCE & REAL-TIME COHORT AGGREGATION API
# ==============================================================================

BRANCH_FULL_NAMES = {
    "CSE": "Computer Science & Engineering",
    "IT": "Information Technology",
    "ECE": "Electronics & Communication",
    "ME": "Mechanical Engineering",
    "CE": "Civil Engineering",
    "MBA": "Management & Analytics",
    "GEN": "General / Multidisciplinary",
}


def _classify_tier(score: float) -> tuple[str, str]:
    if score >= 82.0:
        return ("tier1", "Tier-1 Recruiter Ready")
    if score >= 70.0:
        return ("core", "Core Placement Ready")
    if score >= 60.0:
        return ("targeted", "Targeted Practice Needed")
    return ("critical", "Faculty Intervention Required")


def _compute_tier_distribution(avg_score: float, explicit_scores: Optional[List[float]] = None) -> Dict[str, Any]:
    """
    Compute exact tier distribution (T1..T4 summing strictly to 100%).
    Uses actual student scores when available (live mode / real students), or
    distinct continuous model per department readiness score (no copy-paste buckets).
    """
    if explicit_scores:
        total = len(explicit_scores)
        t1 = sum(1 for s in explicit_scores if s >= 82.0)
        t2 = sum(1 for s in explicit_scores if 70.0 <= s < 82.0)
        t3 = sum(1 for s in explicit_scores if 60.0 <= s < 70.0)
        t4 = total - t1 - t2 - t3
        p1 = round((t1 / total) * 100)
        p2 = round((t2 / total) * 100)
        p3 = round((t3 / total) * 100)
        p4 = max(0, 100 - p1 - p2 - p3)
    else:
        # Smooth logistic-like distribution calibrated per exact department readiness score
        offset = avg_score - 75.0
        p1 = max(4, min(68, round(24 + offset * 2.3)))
        p4 = max(1, min(35, round(8 - offset * 0.9)))
        p3 = max(4, min(38, round(18 - offset * 0.85)))
        p2 = max(10, 100 - p1 - p3 - p4)
        # Ensure exact sum = 100
        diff = 100 - (p1 + p2 + p3 + p4)
        p2 += diff

    priority = "Low Intervention" if avg_score >= 78 else ("Moderate Drills" if avg_score >= 70 else "High Priority Drills")
    return {
        "tier1_pct": p1,
        "tier2_pct": p2,
        "tier3_pct": p3,
        "tier4_pct": p4,
        "priority": priority,
    }


def _relative_time_label(dt: Optional[datetime]) -> str:
    if not dt:
        return "Recently"
    try:
        now = datetime.utcnow()
        naive = dt.replace(tzinfo=None) if getattr(dt, "tzinfo", None) else dt
        secs = max(0, (now - naive).total_seconds())
        if secs < 180:
            return "Just now"
        if secs < 3600:
            return f"{int(secs // 60)}m ago"
        if secs < 86400:
            return f"{int(secs // 3600)}h ago"
        days = int(secs // 86400)
        return "Yesterday" if days == 1 else f"{days}d ago"
    except Exception:
        return "Recently"


BENCHMARK_STUDENTS = [
    {"name": "Niharika Sharma", "roll_number": "22CS1001", "branch": "CSE", "batch": "2026", "section": "A", "sessions_completed": 14, "readiness_score": 89.4, "eye_contact": 84.0, "posture": 85.0, "wpm": 145.0, "filler_count": 0, "last_session": "Just now"},
    {"name": "Aarav Gupta", "roll_number": "22CS1018", "branch": "CSE", "batch": "2026", "section": "A", "sessions_completed": 9, "readiness_score": 86.2, "eye_contact": 81.0, "posture": 82.0, "wpm": 152.0, "filler_count": 1, "last_session": "2 hours ago"},
    {"name": "Ananya Roy", "roll_number": "22IT1005", "branch": "IT", "batch": "2026", "section": "A", "sessions_completed": 11, "readiness_score": 85.0, "eye_contact": 79.0, "posture": 81.0, "wpm": 142.0, "filler_count": 1, "last_session": "4 hours ago"},
    {"name": "Devansh Verma", "roll_number": "22CS1045", "branch": "CSE", "batch": "2026", "section": "B", "sessions_completed": 8, "readiness_score": 80.5, "eye_contact": 78.0, "posture": 79.0, "wpm": 158.0, "filler_count": 1, "last_session": "Yesterday"},
    {"name": "Sanya Malhotra", "roll_number": "22MB1012", "branch": "MBA", "batch": "2026", "section": "A", "sessions_completed": 12, "readiness_score": 88.0, "eye_contact": 86.0, "posture": 86.0, "wpm": 146.0, "filler_count": 0, "last_session": "Yesterday"},
    {"name": "Rohan Mehra", "roll_number": "22EC1022", "branch": "ECE", "batch": "2026", "section": "A", "sessions_completed": 6, "readiness_score": 76.0, "eye_contact": 72.0, "posture": 74.0, "wpm": 139.0, "filler_count": 2, "last_session": "Yesterday"},
    {"name": "Kavya Iyer", "roll_number": "22IT1034", "branch": "IT", "batch": "2026", "section": "B", "sessions_completed": 7, "readiness_score": 78.4, "eye_contact": 74.0, "posture": 75.0, "wpm": 144.0, "filler_count": 2, "last_session": "2 days ago"},
    {"name": "Aditya Joshi", "roll_number": "22EC1058", "branch": "ECE", "batch": "2026", "section": "B", "sessions_completed": 5, "readiness_score": 71.5, "eye_contact": 69.0, "posture": 72.0, "wpm": 136.0, "filler_count": 3, "last_session": "2 days ago"},
    {"name": "Pooja Trivedi", "roll_number": "22CE1014", "branch": "CE", "batch": "2026", "section": "A", "sessions_completed": 4, "readiness_score": 67.0, "eye_contact": 65.0, "posture": 68.0, "wpm": 128.0, "filler_count": 3, "last_session": "3 days ago"},
    {"name": "Vikram Rathore", "roll_number": "22ME1009", "branch": "ME", "batch": "2026", "section": "A", "sessions_completed": 4, "readiness_score": 62.8, "eye_contact": 59.0, "posture": 64.0, "wpm": 121.0, "filler_count": 4, "last_session": "3 days ago"},
    {"name": "Meera Nambiar", "roll_number": "22CS1088", "branch": "CSE", "batch": "2026", "section": "B", "sessions_completed": 10, "readiness_score": 87.5, "eye_contact": 82.0, "posture": 84.0, "wpm": 147.0, "filler_count": 0, "last_session": "4 days ago"},
    {"name": "Rahul Deshmukh", "roll_number": "22ME1042", "branch": "ME", "batch": "2026", "section": "B", "sessions_completed": 2, "readiness_score": 52.0, "eye_contact": 51.0, "posture": 58.0, "wpm": 114.0, "filler_count": 5, "last_session": "5 days ago"},
    {"name": "Tanvi Agarwal", "roll_number": "22EC1090", "branch": "ECE", "batch": "2026", "section": "B", "sessions_completed": 8, "readiness_score": 79.2, "eye_contact": 75.0, "posture": 76.0, "wpm": 141.0, "filler_count": 1, "last_session": "5 days ago"},
    {"name": "Sameer Khan", "roll_number": "22CE1038", "branch": "CE", "batch": "2026", "section": "A", "sessions_completed": 3, "readiness_score": 64.0, "eye_contact": 62.0, "posture": 66.0, "wpm": 124.0, "filler_count": 3, "last_session": "6 days ago"},
    {"name": "Ritika Saxena", "roll_number": "22MB1030", "branch": "MBA", "batch": "2026", "section": "A", "sessions_completed": 9, "readiness_score": 81.2, "eye_contact": 80.0, "posture": 81.0, "wpm": 143.0, "filler_count": 1, "last_session": "1 week ago"},
    {"name": "Karan Patel", "roll_number": "22ME1065", "branch": "ME", "batch": "2026", "section": "B", "sessions_completed": 3, "readiness_score": 53.5, "eye_contact": 54.0, "posture": 59.0, "wpm": 118.0, "filler_count": 5, "last_session": "1 week ago"},
]

BASE_BENCHMARK_BRANCHES = [
    {"branch": "MBA", "name": "Management & Analytics", "students_count": 100, "sessions_count": 550, "readiness_score": 84.1, "eye_contact": 82.0, "wpm": 144.5, "filler_rate": 1.0, "posture": 82.4, "key_strength": "Persuasive Executive Cadence & Case Framing", "primary_bottleneck": "Need stronger empirical project metrics in GDs"},
    {"branch": "CSE", "name": "Computer Science & Engineering", "students_count": 480, "sessions_count": 2420, "readiness_score": 82.6, "eye_contact": 78.4, "wpm": 154.2, "filler_rate": 1.2, "posture": 80.1, "key_strength": "Algorithmic PREP Structuring & Crisp Delivery", "primary_bottleneck": "Rushed Cadence (>160 WPM) during stress rounds"},
    {"branch": "IT", "name": "Information Technology", "students_count": 240, "sessions_count": 1180, "readiness_score": 79.8, "eye_contact": 75.2, "wpm": 146.0, "filler_rate": 1.5, "posture": 76.5, "key_strength": "System Architecture Trade-off Articulation", "primary_bottleneck": "Gaze drift during complex technical questions"},
    {"branch": "ECE", "name": "Electronics & Communication", "students_count": 320, "sessions_count": 1390, "readiness_score": 74.2, "eye_contact": 71.0, "wpm": 138.5, "filler_rate": 2.1, "posture": 73.0, "key_strength": "Hardware Concept Grounding & Composure", "primary_bottleneck": "Hesitation pauses and filler crutches under pressure"},
    {"branch": "CE", "name": "Civil Engineering", "students_count": 120, "sessions_count": 480, "readiness_score": 66.8, "eye_contact": 64.5, "wpm": 126.0, "filler_rate": 2.9, "posture": 68.2, "key_strength": "Project Planning & Site Scenario Execution", "primary_bottleneck": "Monotone vocal delivery without pitch modulation"},
    {"branch": "ME", "name": "Mechanical Engineering", "students_count": 220, "sessions_count": 820, "readiness_score": 64.6, "eye_contact": 61.2, "wpm": 122.4, "filler_rate": 3.4, "posture": 66.8, "key_strength": "Core Design & Manufacturing Fundamentals", "primary_bottleneck": "Low camera intimacy & slow speaking pace (<125 WPM)"},
]


async def _fetch_live_users_and_sessions(db: AsyncSession):
    """Fetch real registered users and completed sessions with automatic SQLite failover."""
    async def _query(sess: AsyncSession):
        users = await storage.get_all_users(sess)
        sessions = await storage.get_all_sessions(None, sess)
        return users or [], sessions or []

    try:
        return await _query(db)
    except Exception as e:
        print(f"[TPO LIVE FETCH NOTICE] Retrying on SQLite due to: {e}")
        try:
            async with SqliteSessionLocal() as fb_sess:
                return await _query(fb_sess)
        except Exception as fb_err:
            print(f"[TPO LIVE FETCH FALLBACK ERROR] {fb_err}")
            return [], []


async def _build_live_students(db: AsyncSession) -> tuple[List[Dict[str, Any]], int, int]:
    """
    Aggregate real DB users & their completed practice sessions into institutional candidate profiles.
    Returns (live_students_list, registered_users_count, total_completed_sessions_count).
    """
    users, sessions = await _fetch_live_users_and_sessions(db)
    user_map = {str(u.id): u for u in users}
    grouped: Dict[str, List[Any]] = {}

    for s in sessions:
        if not s or (s.duration or 0) <= 0:
            continue
        key = str(s.user_id) if s.user_id else f"guest_{s.id}"
        grouped.setdefault(key, []).append(s)

    live_students: List[Dict[str, Any]] = []
    for uid, sess_list in grouped.items():
        u = user_map.get(uid)
        sess_sorted = sorted(sess_list, key=lambda x: x.created_at or datetime.min, reverse=True)
        count = len(sess_sorted)
        avg_conf = round(sum(float(s.confidence_score or 0) for s in sess_sorted) / count, 1)
        avg_eye = round(sum(float(s.eye_contact_percentage or 0) for s in sess_sorted) / count, 1)
        avg_posture = round(sum(float(s.posture_score or 0) for s in sess_sorted) / count, 1)
        wpm_vals = [float(s.words_per_minute or 0) for s in sess_sorted if (s.words_per_minute or 0) > 0]
        avg_wpm = round(sum(wpm_vals) / len(wpm_vals), 1) if wpm_vals else 0.0
        avg_fillers = round(sum(int(s.filler_words_count or 0) for s in sess_sorted) / count, 1)

        raw_branch = (getattr(u, "branch", None) or "GEN").upper()
        branch_code = raw_branch if raw_branch in BRANCH_FULL_NAMES else "GEN"
        display_name = (u.name.strip() if u and u.name else (u.email.split("@")[0].replace(".", " ").title() if u and u.email else "Live Studio Candidate"))
        roll_no = getattr(u, "roll_number", None) or (f"VD-{str(u.id)[:6].upper()}" if u else f"GUEST-{str(sess_sorted[0].id)[:4].upper()}")
        t_badge, t_label = _classify_tier(avg_conf)

        live_students.append({
            "id": str(u.id) if u else f"guest_{sess_sorted[0].id}",
            "name": display_name,
            "email": u.email if u else None,
            "roll_number": roll_no,
            "branch": branch_code,
            "branch_full": BRANCH_FULL_NAMES.get(branch_code, "General / Multidisciplinary"),
            "batch": getattr(u, "batch_year", None) or "2026",
            "section": getattr(u, "section", None) or "A",
            "college": getattr(u, "college", None) or None,
            "college_contact": getattr(u, "college_contact", None) or None,
            "phone": getattr(u, "phone", None) or None,
            "account_track": getattr(u, "account_track", None) or "campus",
            "sessions_completed": count,
            "readiness_score": avg_conf,
            "eye_contact": avg_eye,
            "posture": avg_posture,
            "wpm": avg_wpm,
            "filler_count": avg_fillers,
            "tier": t_label,
            "tier_badge": t_badge,
            "last_session": _relative_time_label(sess_sorted[0].created_at),
            "is_live": True,
            "recent_sessions": [
                {
                    "id": str(rs.id),
                    "topic": rs.topic or "General Practice Session",
                    "confidence_score": round(float(rs.confidence_score or 0), 1),
                    "eye_contact": round(float(rs.eye_contact_percentage or 0), 1),
                    "wpm": round(float(rs.words_per_minute or 0), 1),
                    "filler_count": int(rs.filler_words_count or 0),
                    "duration": int(rs.duration or 0),
                    "created_at": rs.created_at.isoformat() if rs.created_at else None,
                }
                for rs in sess_sorted[:5]
            ],
        })

    live_students.sort(key=lambda x: x["readiness_score"], reverse=True)
    return live_students, len(users), len(sessions)


def _format_benchmark_students() -> List[Dict[str, Any]]:
    out = []
    for st in BENCHMARK_STUDENTS:
        t_badge, t_label = _classify_tier(st["readiness_score"])
        out.append({
            **st,
            "id": f"bench_{st['roll_number']}",
            "branch_full": BRANCH_FULL_NAMES.get(st["branch"], st["branch"]),
            "tier_badge": t_badge,
            "tier": t_label,
            "is_live": False,
            "recent_sessions": [],
        })
    return out


@router.get("/api/tpo/stats", response_model=dict)
async def get_tpo_stats(mode: str = "hybrid", db: AsyncSession = Depends(get_db)):
    """Institutional placement readiness telemetry. Supports mode=live (DB only) or mode=hybrid."""
    live_students, registered_users, live_sessions_count = await _build_live_students(db)
    live_count = len(live_students)

    if mode == "live":
        total_enrolled = max(registered_users, live_count)
        total_runs = live_sessions_count
        if live_count > 0:
            avg_readiness = round(sum(s["readiness_score"] for s in live_students) / live_count, 1)
            avg_eye = round(sum(s["eye_contact"] for s in live_students) / live_count, 1)
            wpm_list = [s["wpm"] for s in live_students if s["wpm"] > 0]
            avg_wpm = round(sum(wpm_list) / len(wpm_list), 1) if wpm_list else 0.0
            avg_fillers = round(sum(s["filler_count"] for s in live_students) / live_count, 1)
            t1 = sum(1 for s in live_students if s["tier_badge"] == "tier1")
            t2 = sum(1 for s in live_students if s["tier_badge"] == "core")
            t3 = sum(1 for s in live_students if s["tier_badge"] == "targeted")
            t4 = sum(1 for s in live_students if s["tier_badge"] == "critical")
        else:
            avg_readiness = 0.0
            avg_eye = 0.0
            avg_wpm = 0.0
            avg_fillers = 0.0
            t1 = t2 = t3 = t4 = 0

        denom = max(live_count, 1)
        return {
            "mode": "live",
            "college_name": "Campus Pilot Live Telemetry",
            "institution_tag": "100% Real Registered Database Cohort",
            "academic_season": "2025–2026 Placement Season",
            "total_enrolled_candidates": total_enrolled,
            "total_practice_sessions": total_runs,
            "college_readiness_index": avg_readiness,
            "tier1_candidates": t1,
            "tier1_pct": round((t1 / denom) * 100, 1) if live_count else 0.0,
            "core_candidates": t2,
            "core_pct": round((t2 / denom) * 100, 1) if live_count else 0.0,
            "targeted_candidates": t3,
            "targeted_pct": round((t3 / denom) * 100, 1) if live_count else 0.0,
            "critical_candidates": t4,
            "critical_pct": round((t4 / denom) * 100, 1) if live_count else 0.0,
            "avg_eye_contact": avg_eye,
            "avg_wpm": avg_wpm,
            "avg_filler_rate": avg_fillers,
            "live_students_active": live_count,
            "live_sessions_count": live_sessions_count,
        }

    # Hybrid mode: Demo benchmark cohort + real live database synced on top
    t1_live = sum(1 for s in live_students if s["tier_badge"] == "tier1")
    t1_total = 426 + t1_live
    enrolled_total = 1480 + live_count
    return {
        "mode": "hybrid",
        "college_name": "Apex Engineering & Technology Institute",
        "institution_tag": "Pilot Cohort Benchmark + Live Database Sync",
        "academic_season": "2025–2026 Placement Season",
        "total_enrolled_candidates": enrolled_total,
        "total_practice_sessions": 6840 + live_sessions_count,
        "college_readiness_index": 77.4,
        "tier1_candidates": t1_total,
        "tier1_pct": round((t1_total / enrolled_total) * 100, 1),
        "core_candidates": 824,
        "core_pct": round((824 / enrolled_total) * 100, 1),
        "targeted_candidates": 168,
        "targeted_pct": round((168 / enrolled_total) * 100, 1),
        "critical_candidates": 62,
        "critical_pct": round((62 / enrolled_total) * 100, 1),
        "avg_eye_contact": 73.6,
        "avg_wpm": 142.4,
        "avg_filler_rate": 1.7,
        "live_students_active": live_count,
        "live_sessions_count": live_sessions_count,
    }


@router.get("/api/tpo/heatmap", response_model=List[dict])
async def get_tpo_heatmap(mode: str = "hybrid", db: AsyncSession = Depends(get_db)):
    """Branch-by-branch communication health matrix with authentic tier distributions."""
    live_students, _, _ = await _build_live_students(db)

    if mode == "live":
        by_branch: Dict[str, List[Dict[str, Any]]] = {}
        for st in live_students:
            by_branch.setdefault(st["branch"], []).append(st)

        rows = []
        for branch_code, b_students in by_branch.items():
            cnt = len(b_students)
            scores = [s["readiness_score"] for s in b_students]
            avg_score = round(sum(scores) / cnt, 1)
            avg_eye = round(sum(s["eye_contact"] for s in b_students) / cnt, 1)
            avg_posture = round(sum(s["posture"] for s in b_students) / cnt, 1)
            wpm_vals = [s["wpm"] for s in b_students if s["wpm"] > 0]
            avg_wpm = round(sum(wpm_vals) / len(wpm_vals), 1) if wpm_vals else 0.0
            avg_fill = round(sum(s["filler_count"] for s in b_students) / cnt, 1)
            total_runs = sum(s["sessions_completed"] for s in b_students)
            dist = _compute_tier_distribution(avg_score, explicit_scores=scores)

            bottleneck = "Optimal delivery across department"
            if avg_eye < 65:
                bottleneck = f"Low camera lens gaze ({avg_eye}% avg)"
            elif avg_fill > 2.5:
                bottleneck = f"Frequent verbal fillers ({avg_fill} avg/session)"
            elif 0 < avg_wpm < 120:
                bottleneck = f"Slow speaking cadence ({avg_wpm} WPM)"
            elif avg_wpm > 165:
                bottleneck = f"Rapid cadence ({avg_wpm} WPM) — pause discipline needed"

            rows.append({
                "branch": branch_code,
                "name": BRANCH_FULL_NAMES.get(branch_code, branch_code),
                "students_count": cnt,
                "sessions_count": total_runs,
                "readiness_score": avg_score,
                "eye_contact": avg_eye,
                "wpm": avg_wpm,
                "filler_rate": avg_fill,
                "posture": avg_posture,
                "key_strength": "Verified Live Practice Telemetry",
                "primary_bottleneck": bottleneck,
                "status": "Recruiter Ready" if avg_score >= 78 else ("Core Placement Ready" if avg_score >= 70 else "Targeted Focus Required"),
                **dist,
            })
        rows.sort(key=lambda x: x["readiness_score"], reverse=True)
        return rows

    # Hybrid mode: compute distinct distributions per branch + fold live runs
    live_by_branch: Dict[str, List[Dict[str, Any]]] = {}
    for st in live_students:
        live_by_branch.setdefault(st["branch"], []).append(st)

    output = []
    for base in BASE_BENCHMARK_BRANCHES:
        item = dict(base)
        extra = live_by_branch.get(item["branch"], [])
        if extra:
            item["students_count"] += len(extra)
            item["sessions_count"] += sum(s["sessions_completed"] for s in extra)
        dist = _compute_tier_distribution(item["readiness_score"])
        item.update(dist)
        item["status"] = "Recruiter Ready" if item["readiness_score"] >= 78 else ("Core Placement Ready" if item["readiness_score"] >= 70 else "Targeted Focus Required")
        output.append(item)

    if "GEN" in live_by_branch:
        gen_list = live_by_branch["GEN"]
        scores = [s["readiness_score"] for s in gen_list]
        avg_sc = round(sum(scores) / len(gen_list), 1)
        output.append({
            "branch": "GEN",
            "name": BRANCH_FULL_NAMES["GEN"],
            "students_count": len(gen_list),
            "sessions_count": sum(s["sessions_completed"] for s in gen_list),
            "readiness_score": avg_sc,
            "eye_contact": round(sum(s["eye_contact"] for s in gen_list) / len(gen_list), 1),
            "wpm": round(sum(s["wpm"] for s in gen_list) / len(gen_list), 1),
            "filler_rate": round(sum(s["filler_count"] for s in gen_list) / len(gen_list), 1),
            "posture": round(sum(s["posture"] for s in gen_list) / len(gen_list), 1),
            "key_strength": "Live Campus Pilot Cohort",
            "primary_bottleneck": "Monitor individual trajectories in Directory",
            "status": "Recruiter Ready" if avg_sc >= 78 else "Core Placement Ready",
            **_compute_tier_distribution(avg_sc, explicit_scores=scores),
        })

    output.sort(key=lambda x: x["readiness_score"], reverse=True)
    return output


def _filter_students(students_list: List[Dict[str, Any]], branch: Optional[str], tier: Optional[str], search: Optional[str]) -> List[Dict[str, Any]]:
    filtered = students_list
    if branch and branch != "all":
        filtered = [s for s in filtered if s["branch"].upper() == branch.upper()]
    if tier and tier != "all":
        filtered = [s for s in filtered if s["tier_badge"].lower() == tier.lower()]
    if search and search.strip():
        q = search.strip().lower()
        filtered = [
            s for s in filtered
            if q in s["name"].lower() or q in s["roll_number"].lower() or q in s["branch_full"].lower() or (s.get("email") and q in s["email"].lower())
        ]
    return filtered


@router.get("/api/tpo/students", response_model=List[dict])
async def get_tpo_students(
    branch: Optional[str] = None,
    tier: Optional[str] = None,
    search: Optional[str] = None,
    mode: str = "hybrid",
    db: AsyncSession = Depends(get_db)
):
    """Filterable candidate directory aggregating real DB users/sessions + optional benchmark."""
    live_students, _, _ = await _build_live_students(db)
    combined = list(live_students) if mode == "live" else (list(live_students) + _format_benchmark_students())
    return _filter_students(combined, branch, tier, search)


@router.get("/api/tpo/export-csv")
async def export_tpo_csv(
    branch: Optional[str] = None,
    tier: Optional[str] = None,
    search: Optional[str] = None,
    mode: str = "hybrid",
    db: AsyncSession = Depends(get_db)
):
    """Stream official placement readiness dossier CSV including real DB students & active filters."""
    live_students, _, _ = await _build_live_students(db)
    combined = list(live_students) if mode == "live" else (list(live_students) + _format_benchmark_students())
    filtered = _filter_students(combined, branch, tier, search)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Data Source",
        "Roll Number",
        "Full Name",
        "Department",
        "Batch Year",
        "Section",
        "Sessions Completed",
        "Overall Score (%)",
        "Eye Contact (%)",
        "Speaking Speed (WPM)",
        "Avg Fillers (/session)",
        "Performance Tier",
        "Milestone Certificate Status",
    ])

    for s in filtered:
        writer.writerow([
            "Live Database" if s.get("is_live") else "Pilot Benchmark",
            s["roll_number"],
            s["name"],
            s["branch_full"],
            s["batch"],
            s["section"],
            s["sessions_completed"],
            s["readiness_score"],
            s["eye_contact"],
            s["wpm"],
            s["filler_count"],
            s["tier"],
            "Unlocked" if (s["sessions_completed"] >= 3 and s["readiness_score"] >= 55) else "In Progress",
        ])

    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=VaniDarpan_Placement_Dossier_2026.csv"},
    )
