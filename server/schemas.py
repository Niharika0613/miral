# server-fastapi/schemas.py
from pydantic import BaseModel, EmailStr, Field, ConfigDict
from typing import Optional, List, Dict, Any
from datetime import datetime

# User schemas
class UserSignup(BaseModel):
    email: EmailStr
    password: str
    name: Optional[str] = None

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class GoogleAuthRequest(BaseModel):
    email: EmailStr
    name: Optional[str] = None
    googleId: Optional[str] = None
    credential: Optional[str] = None

class PhoneOtpRequest(BaseModel):
    phone: str

class PhoneVerifyRequest(BaseModel):
    phone: str
    otp: str
    name: Optional[str] = None

class UserResponse(BaseModel):
    id: str
    email: str
    name: Optional[str]
    plan: Optional[str] = 'free'
    pro_until: Optional[datetime] = None

    class Config:
        from_attributes = True

# Password Reset schemas
class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class ResetPasswordRequest(BaseModel):
    token: str
    newPassword: str

# Feedback schemas
class FeedbackCreate(BaseModel):
    sessionId: Optional[str] = None
    rating: int = Field(5, ge=1, le=5)
    hadIssue: bool = False
    comment: Optional[str] = None

class FeedbackResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)
    
    id: str
    userId: Optional[str] = Field(None, alias='user_id')
    sessionId: Optional[str] = Field(None, alias='session_id')
    rating: int
    hadIssue: bool = Field(False, alias='had_issue')
    comment: Optional[str] = None
    createdAt: datetime = Field(alias='created_at')

# Session schemas
class SessionCreate(BaseModel):
    id: Optional[str] = None
    topic: Optional[str] = 'Practice Session'
    userId: Optional[str] = None

class SessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)
    
    id: str
    userId: Optional[str] = Field(None, alias='user_id')
    topic: Optional[str] = None
    mode: str = 'practice'
    duration: int = 0
    createdAt: datetime = Field(alias='created_at')
    eyeContactPercentage: float = Field(0.0, alias='eye_contact_percentage')
    confidenceScore: float = Field(0.0, alias='confidence_score')
    wordsPerMinute: float = Field(0.0, alias='words_per_minute')
    fillerWordsCount: int = Field(0, alias='filler_words_count')
    postureScore: float = Field(0.0, alias='posture_score')
    postureData: List[Dict[str, Any]] = Field(default_factory=list, alias='posture_data')
    transcript: Optional[str] = None
    strengths: List[str] = Field(default_factory=list)
    improvements: List[str] = Field(default_factory=list)
    eyeContactData: List[Dict[str, Any]] = Field(default_factory=list, alias='eye_contact_data')
    isPublic: bool = Field(False, alias='is_public')

class SessionCompleteResponse(BaseModel):
    session: SessionResponse
    transcriptionError: Optional[str] = None
    aiSummary: Optional[str] = None
    progressInsights: Optional[Dict[str, Any]] = None

class LiveFeedbackRequest(BaseModel):
    eyeContactPercentage: float
    postureScore: float
    wordsPerMinute: float = 0
    fillerWordsCount: int = 0
    duration: int
    topic: Optional[str] = "general"
    transcript: Optional[str] = None
    facePosition: Optional[str] = None
    headTilt: Optional[str] = None
    isInFrame: Optional[bool] = True
    language: Optional[str] = "en-IN"
    userId: Optional[str] = None
    targetRole: Optional[str] = None
    accountTrack: Optional[str] = None

class LiveFeedbackResponse(BaseModel):
    summary: str
    strengths: List[str]
    improvements: List[str]
    confidence_score: int
    role_specific_tips: List[str]


class SpeechPolishRequest(BaseModel):
    transcript: str
    topic: Optional[str] = "General Practice Session"
    userName: Optional[str] = None
    language: Optional[str] = "en-IN"
    targetRole: Optional[str] = None
    accountTrack: Optional[str] = None


class UserProfileUpdate(BaseModel):
    name: Optional[str] = None
    accountTrack: Optional[str] = None
    college: Optional[str] = None
    collegeContact: Optional[str] = None
    branch: Optional[str] = None
    rollNumber: Optional[str] = None
    batchYear: Optional[str] = None
    section: Optional[str] = None
    phone: Optional[str] = None
    targetRole: Optional[str] = None
    skillLevel: Optional[str] = None
    preferredLanguage: Optional[str] = None
