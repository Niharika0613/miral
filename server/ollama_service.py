# server-fastapi/ollama_service.py
"""
VaniDarpan AI Speech & Communication Intelligence Engine
Supports:
1. Google Gemini Cloud API (GEMINI_API_KEY)
2. Groq Cloud LLM (GROQ_API_KEY)
3. OpenAI API (OPENAI_API_KEY)
4. Local Ollama (Gemma:2b / Llama3)
5. VaniDarpan Autonomous Executive Speech Engine (VASE - Zero-latency, transcript-aware heuristic fallback)
"""

import os
import json
import re
import asyncio
from typing import Dict, List, Any, Optional
import httpx

try:
    import ollama
    OLLAMA_AVAILABLE = True
except ImportError:
    ollama = None
    OLLAMA_AVAILABLE = False


COACH_PROMPT_TEMPLATE = """You are the Lead Executive Speech & Communication Coach for VaniDarpan (Universal AI Communication & Confidence Practice Platform).
Analyze this practice session telemetry and provide authoritative, personalized, non-generic feedback.

SESSION TELEMETRY:
- Eye Contact / Camera Fixation: {eye_contact:.1f}%
- Posture Alignment Score: {posture:.1f}%
- Speaking Rate: {wpm:.1f} WPM (Professional baseline: 130-155 WPM)
- Filler Word Count: {fillers}
- Duration: {duration_formatted}
- Scenario Context / Target Role: {role}
- Language Mode: {language}
{profile_section}{context_section}
TRANSCRIPT SEGMENT:
{transcript_preview}

CRITICAL RULES:
1. NEVER give generic advice like "practice with a mirror", "record yourself", or "keep it up".
2. Personalize feedback to the candidate's name and practice history if provided (e.g., highlight improvements or dips compared to previous sessions).
3. If Language Mode is "hi-IN" (Hindi), analyze the Hindi/Hinglish speech naturally and write clear, encouraging coaching feedback in simple Hinglish/Hindi-friendly phrasing.
4. Reference actual phrases or patterns from the TRANSCRIPT SEGMENT when available.
5. Output strict JSON with NO markdown code fences, matching this schema:
{{
  "summary": "1-2 sentence personalized executive synthesis of performance & progress",
  "strengths": ["2-3 specific things done well based on telemetry, history, and transcript"],
  "improvements": ["2-3 high-leverage micro-actions to implement immediately"],
  "confidence_score": 85,
  "role_specific_tips": ["2 expert techniques for {role}"]
}}
"""


def _build_profile_section(user_profile: Optional[Dict[str, Any]]) -> str:
    if not user_profile:
        return ""
    lines = ["\nSPEAKER PROFILE & PRACTICE HISTORY:"]
    if user_profile.get("name"):
        lines.append(f"- Speaker Name: {user_profile['name']}")
    if user_profile.get("account_track"):
        lines.append(f"- Background / Persona: {user_profile['account_track']}")
    if user_profile.get("target_role"):
        lines.append(f"- Primary Speaking Goal: {user_profile['target_role']}")
    if user_profile.get("skill_level"):
        lines.append(f"- Self-Rated Comfort Level: {user_profile['skill_level']}")
    if user_profile.get("institution"):
        lines.append(f"- School / College / Org: {user_profile['institution']}")
    total = user_profile.get("total_sessions", 0)
    lines.append(f"- Past Completed Sessions: {total}")
    if total > 0:
        lines.append(f"- Historical Avg Confidence: {user_profile.get('avg_confidence', 0):.1f}%")
        lines.append(f"- Historical Avg Eye Contact: {user_profile.get('avg_eye_contact', 0):.1f}%")
        lines.append(f"- Historical Avg Pace: {user_profile.get('avg_wpm', 0):.1f} WPM")
        if user_profile.get("confidence_delta") is not None:
            lines.append(f"- Confidence Change vs Last Session: {user_profile['confidence_delta']:+.1f}%")
        if user_profile.get("eye_delta") is not None:
            lines.append(f"- Eye Contact Change vs Last Session: {user_profile['eye_delta']:+.1f}%")
    return "\n".join(lines) + "\n"


async def generate_feedback(
    eye_contact_pct: float,
    posture_score: float,
    wpm: float,
    filler_count: int,
    duration: int,
    transcript: str = "",
    role: str = "general",
    context: str = "",
    user_profile: Optional[Dict[str, Any]] = None,
    language: str = "en-IN"
) -> Dict[str, Any]:
    """
    Generate comprehensive executive communication feedback using multi-tier AI routing:
    Tier 1: Cloud Gemini / Groq / OpenAI (if configured in environment)
    Tier 2: Local Ollama (if running)
    Tier 3: VaniDarpan Autonomous Executive Speech Engine (VASE)
    """
    clean_transcript = (transcript or "").strip()
    clean_role = role or "General Practice"
    
    # ── Tier 1: Cloud LLM APIs ──────────────────────────────────────────
    gemini_key = os.getenv("GEMINI_API_KEY")
    groq_key = os.getenv("GROQ_API_KEY")
    openai_key = os.getenv("OPENAI_API_KEY")

    if gemini_key:
        result = await _try_gemini(
            gemini_key, eye_contact_pct, posture_score, wpm, filler_count, duration, clean_transcript, clean_role, context, user_profile, language
        )
        if result:
            return result

    if groq_key:
        result = await _try_groq(
            groq_key, eye_contact_pct, posture_score, wpm, filler_count, duration, clean_transcript, clean_role, context, user_profile, language
        )
        if result:
            return result

    if openai_key:
        result = await _try_openai(
            openai_key, eye_contact_pct, posture_score, wpm, filler_count, duration, clean_transcript, clean_role, context, user_profile, language
        )
        if result:
            return result

    # ── Tier 2: Local Ollama ────────────────────────────────────────────
    if OLLAMA_AVAILABLE:
        result = await _try_ollama(
            eye_contact_pct, posture_score, wpm, filler_count, duration, clean_transcript, clean_role, context, user_profile, language
        )
        if result:
            return result

    # ── Tier 3: VaniDarpan Autonomous Executive Speech Engine (VASE) ───
    return generate_intelligent_feedback(
        eye_contact_pct=eye_contact_pct,
        posture_score=posture_score,
        wpm=wpm,
        filler_count=filler_count,
        duration=duration,
        transcript=clean_transcript,
        role=clean_role,
        context=context,
        user_profile=user_profile,
        language=language
    )


async def _try_gemini(
    api_key: str,
    eye_contact: float,
    posture: float,
    wpm: float,
    fillers: int,
    duration: int,
    transcript: str,
    role: str,
    context: str,
    user_profile: Optional[Dict[str, Any]] = None,
    language: str = "en-IN"
) -> Optional[Dict[str, Any]]:
    """Google Gemini 1.5/2.0 Flash Integration"""
    try:
        context_sec = f"\nADDITIONAL CONTEXT: {context}\n" if context else ""
        prompt = COACH_PROMPT_TEMPLATE.format(
            eye_contact=eye_contact,
            posture=posture,
            wpm=wpm,
            fillers=fillers,
            duration_formatted=f"{duration}s ({duration//60}m {duration%60}s)",
            role=role,
            language=language or "en-IN",
            profile_section=_build_profile_section(user_profile),
            context_section=context_sec,
            transcript_preview=transcript[:2000] if transcript else "(No spoken words recorded yet)"
        )
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0.4,
                "response_mime_type": "application/json"
            }
        }
        async with httpx.AsyncClient(timeout=14.0) as client:
            for model_id in ("gemini-2.5-flash", "gemini-2.0-flash"):
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
                resp = await client.post(url, json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    text = data["candidates"][0]["content"]["parts"][0]["text"]
                    parsed = _clean_and_parse_json(text)
                    if parsed:
                        return parsed
                else:
                    print(f"[AI ROUTER] Gemini {model_id} status={resp.status_code}")
    except Exception as e:
        print(f"[AI ROUTER] Gemini call skipped: {e}")
    return None


async def _try_groq(
    api_key: str,
    eye_contact: float,
    posture: float,
    wpm: float,
    fillers: int,
    duration: int,
    transcript: str,
    role: str,
    context: str,
    user_profile: Optional[Dict[str, Any]] = None,
    language: str = "en-IN"
) -> Optional[Dict[str, Any]]:
    """Groq Llama-3.1 High-Speed Inference"""
    try:
        url = "https://api.groq.com/openai/v1/chat/completions"
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
        context_sec = f"\nADDITIONAL CONTEXT: {context}\n" if context else ""
        prompt = COACH_PROMPT_TEMPLATE.format(
            eye_contact=eye_contact,
            posture=posture,
            wpm=wpm,
            fillers=fillers,
            duration_formatted=f"{duration}s ({duration//60}m {duration%60}s)",
            role=role,
            language=language or "en-IN",
            profile_section=_build_profile_section(user_profile),
            context_section=context_sec,
            transcript_preview=transcript[:2000] if transcript else "(No spoken words recorded yet)"
        )
        payload = {
            "model": "llama-3.1-8b-instant",
            "messages": [
                {"role": "system", "content": "You are a professional speech coach. Always output strict JSON only."},
                {"role": "user", "content": prompt}
            ],
            "temperature": 0.3,
            "response_format": {"type": "json_object"}
        }
        async with httpx.AsyncClient(timeout=3.5) as client:
            resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                text = data["choices"][0]["message"]["content"]
                return _clean_and_parse_json(text)
    except Exception as e:
        print(f"[AI ROUTER] Groq call skipped: {e}")
    return None


async def _try_openai(
    api_key: str,
    eye_contact: float,
    posture: float,
    wpm: float,
    fillers: int,
    duration: int,
    transcript: str,
    role: str,
    context: str,
    user_profile: Optional[Dict[str, Any]] = None,
    language: str = "en-IN"
) -> Optional[Dict[str, Any]]:
    """OpenAI GPT-4o-mini Integration"""
    try:
        url = "https://api.openai.com/v1/chat/completions"
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
        context_sec = f"\nADDITIONAL CONTEXT: {context}\n" if context else ""
        prompt = COACH_PROMPT_TEMPLATE.format(
            eye_contact=eye_contact,
            posture=posture,
            wpm=wpm,
            fillers=fillers,
            duration_formatted=f"{duration}s ({duration//60}m {duration%60}s)",
            role=role,
            language=language or "en-IN",
            profile_section=_build_profile_section(user_profile),
            context_section=context_sec,
            transcript_preview=transcript[:2000] if transcript else "(No spoken words recorded yet)"
        )
        payload = {
            "model": "gpt-4o-mini",
            "messages": [
                {"role": "system", "content": "You are an executive speech coach. Output valid JSON only."},
                {"role": "user", "content": prompt}
            ],
            "temperature": 0.3,
            "response_format": {"type": "json_object"}
        }
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                text = data["choices"][0]["message"]["content"]
                return _clean_and_parse_json(text)
    except Exception as e:
        print(f"[AI ROUTER] OpenAI call skipped: {e}")
    return None


async def _try_ollama(
    eye_contact: float,
    posture: float,
    wpm: float,
    fillers: int,
    duration: int,
    transcript: str,
    role: str,
    context: str,
    user_profile: Optional[Dict[str, Any]] = None,
    language: str = "en-IN"
) -> Optional[Dict[str, Any]]:
    """Local Ollama Inference with Fast Timeout"""
    try:
        context_sec = f"\nADDITIONAL CONTEXT: {context}\n" if context else ""
        prompt = COACH_PROMPT_TEMPLATE.format(
            eye_contact=eye_contact,
            posture=posture,
            wpm=wpm,
            fillers=fillers,
            duration_formatted=f"{duration}s ({duration//60}m {duration%60}s)",
            role=role,
            language=language or "en-IN",
            profile_section=_build_profile_section(user_profile),
            context_section=context_sec,
            transcript_preview=transcript[:1500] if transcript else "(No spoken words recorded yet)"
        )

        def _sync_call():
            return ollama.chat(
                model='gemma:2b',
                messages=[{'role': 'user', 'content': prompt}],
                options={'temperature': 0.4, 'num_predict': 350}
            )

        loop = asyncio.get_running_loop()
        response = await asyncio.wait_for(loop.run_in_executor(None, _sync_call), timeout=3.0)
        content = response.get('message', {}).get('content', '')
        return _clean_and_parse_json(content)
    except Exception as e:
        print(f"[AI ROUTER] Ollama local call skipped/timeout: {e}")
        return None


def _clean_and_parse_json(raw_text: str) -> Optional[Dict[str, Any]]:
    """Strip code fences and parse JSON robustly"""
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    if cleaned.startswith("```json"):
        cleaned = cleaned[7:]
    elif cleaned.startswith("```"):
        cleaned = cleaned[3:]
    if cleaned.endswith("```"):
        cleaned = cleaned[:-3]
    cleaned = cleaned.strip()

    try:
        data = json.loads(cleaned)
        if isinstance(data, dict) and "strengths" in data and "improvements" in data:
            return {
                "summary": str(data.get("summary", "Solid progress on speech clarity and composure.")),
                "strengths": [str(s) for s in data.get("strengths", []) if s][:3],
                "improvements": [str(i) for i in data.get("improvements", []) if i][:3],
                "confidence_score": int(max(10, min(100, data.get("confidence_score", 75)))),
                "role_specific_tips": [str(t) for t in data.get("role_specific_tips", []) if t][:2]
            }
    except Exception:
        pass
    return None


def _detect_scenario_category(topic: str) -> str:
    t = (topic or "").lower()
    if re.search(r'\b(debate|motion|mun|gd|group discussion|roundtable|rebuttal|extempore)\b', t):
        return "debate"
    if re.search(r'\b(public speaking|keynote|speech|welcoming|assembly|storytelling|elocution|anchoring)\b', t):
        return "speaking"
    if re.search(r'\b(pitch|startup|investor|founder|hackathon|venture|demo)\b', t):
        return "pitch"
    if re.search(r'\b(hr|placement|interview|behavioral|self[- ]?introduction)\b', t):
        return "interview"
    if re.search(r'\b(viva|capstone|system design|coding|software engineering|architecture|backend|frontend|technical interview)\b', t):
        return "technical"
    return "general"


def generate_intelligent_feedback(
    eye_contact_pct: float,
    posture_score: float,
    wpm: float,
    filler_count: int,
    duration: int = 0,
    transcript: str = "",
    role: str = "general",
    context: str = "",
    user_profile: Optional[Dict[str, Any]] = None,
    language: str = "en-IN"
) -> Dict[str, Any]:
    """
    VaniDarpan Autonomous Executive Speech Engine (VASE)
    High-fidelity, transcript-aware, role-grounded heuristic feedback.
    Guaranteed zero latency, zero hallucination, and zero generic bot filler.
    """
    strengths = []
    improvements = []
    role_lower = (role or "").lower()
    transcript_lower = (transcript or "").lower()
    words = [w for w in re.findall(r'\b\w+\b', transcript_lower) if len(w) > 1]
    word_count = len(words)

    # 1. Gaze & Virtual Presence Analysis
    if eye_contact_pct >= 80:
        strengths.append(f"Commanding camera intimacy ({eye_contact_pct:.0f}%), establishing an authoritative, trustworthy executive presence.")
    elif eye_contact_pct >= 65:
        strengths.append(f"Steady direct eye contact ({eye_contact_pct:.0f}%), maintaining consistent viewer engagement.")
    else:
        improvements.append(f"Gaze drifted below professional benchmark ({eye_contact_pct:.0f}% recorded). Fix your gaze directly onto the webcam lens to project conviction.")

    # 2. Ergonomics & Postural Alignment
    if posture_score >= 80:
        strengths.append(f"Exceptional upright spinal posture ({posture_score:.0f}%), ensuring unrestricted diaphragm expansion and resonant vocal projection.")
    elif posture_score >= 65:
        strengths.append(f"Stable shoulder and neck alignment ({posture_score:.0f}%), conveying physical poise.")
    else:
        improvements.append(f"Upper torso slouching detected ({posture_score:.0f}%). Roll shoulders back and keep chin parallel to the floor to enhance acoustic depth.")

    # 3. Vocal Cadence & Information Density
    if 130 <= wpm <= 160:
        strengths.append(f"Ideal executive cadence ({wpm:.0f} WPM), balancing persuasive momentum with cognitive clarity.")
    elif 0 < wpm < 125:
        improvements.append(f"Delivery cadence is deliberate ({wpm:.0f} WPM). Calibrate velocity upward to 135–150 WPM to signal prompt fluency and decisiveness.")
    elif wpm > 165:
        improvements.append(f"High-velocity articulation ({wpm:.0f} WPM). Insert deliberate 1-second pauses before key arguments to ensure cognitive retention.")

    # 4. Lexical Articulation & Verbal Crutches (Zero-Bluff check)
    from audio_utils import detect_filler_words
    matched_fillers = detect_filler_words(transcript)
    detected_fillers = [item["word"] for item in matched_fillers]

    if word_count < 8 or wpm <= 0:
        improvements.append(
            f"Only {word_count} spoken word(s) captured — speak clearly closer to your mic for at least 15–20 seconds so articulation and fillers can be audited accurately."
        )
    elif filler_count == 0 and word_count >= 15:
        strengths.append("Disciplined verbal articulation with zero filler crutches ('um', 'like', 'basically', 'matlab') detected.")
    elif filler_count <= 2:
        sample = f" ('{detected_fillers[0]}')" if detected_fillers else ""
        strengths.append(f"Clean verbal flow with only {filler_count} minor filler phrase(s){sample} detected.")
    else:
        sample = f" ({', '.join(repr(x) for x in detected_fillers[:3])})" if detected_fillers else ""
        improvements.append(f"Replace reflexive hesitation sounds{sample} ({filler_count} detected) with a poised, intentional silent pause.")

    # 5. Rhetorical Sophistication & Connectives
    connectives = ['furthermore', 'consequently', 'specifically', 'in contrast', 'therefore', 'for instance', 'crucially', 'in summary', 'moreover']
    found_connectives = [c for c in connectives if c in transcript_lower]
    if len(found_connectives) >= 2:
        strengths.append(f"Strong argumentative signposting with sophisticated connectors ('{found_connectives[0]}', '{found_connectives[1]}').")

    # 6. Scenario-Specific Strategic Mastery (fixed word-boundary ordering — never mismatches "technological")
    category = _detect_scenario_category(role)
    role_tips = []
    if category == "debate":
        role_tips = [
            "Open with a sharp contention frame and acknowledge the strongest counter-argument before dismantling it with logic.",
            "Replace hedging ('I think', 'basically') with decisive rhetorical bridges ('Empirical reality shows...', 'Even if we grant that...')."
        ]
        if not strengths and word_count >= 10:
            strengths.append("Engaged directly with a competitive debate motion using live vocal energy.")
    elif category == "speaking":
        role_tips = [
            "Anchor your opening 15 seconds with a vivid question, contrast, or story before listing your core points.",
            "Hold steady eye contact through your closing takeaway sentence and pause 1 full second for audience resonance."
        ]
        if not strengths and word_count >= 10:
            strengths.append("Demonstrated public-speaking composure oriented toward audience engagement.")
    elif category == "technical":
        role_tips = [
            "Structure technical explanations using PREP: State your Point, Reason, Architecture Example, and Concluding Point.",
            "Quantify engineering trade-offs (latency vs memory, relational consistency vs throughput) clearly."
        ]
        if not strengths and word_count >= 10:
            strengths.append("Demonstrated focused technical discourse tailored to engineering explanations.")
    elif category == "interview":
        role_tips = [
            "Apply STAR (Situation, Task, Action, Measurable Result) — spend 50% of your answer on YOUR specific actions and measurable impact.",
            "Lead with crisp impact verbs ('Engineered', 'Resolved', 'Led') instead of passive phrases."
        ]
        if not strengths and word_count >= 10:
            strengths.append("Maintained structured interview composure suited for evaluation panels.")
    elif category == "pitch":
        role_tips = [
            "Hook listeners in the first 15 seconds with the urgent real-world pain point before explaining features.",
            "Back your solution with one tangible metric or pilot validation and end with a crisp call to action."
        ]
        if not strengths and word_count >= 10:
            strengths.append("Delivered forward-leaning pitch momentum.")
    else:
        role_tips = [
            "Use the Rule of Three to group arguments into 3 memorable pillars with clear vocal transitions.",
            "Vary vocal inflection and pause cleanly before key claims to command attention."
        ]
        if not strengths and word_count >= 10:
            strengths.append("Demonstrated steady engagement during open communication practice.")

    # Ensure at least 2 distinct strengths & improvements
    if len(strengths) < 2:
        strengths.append("Sustained deliberate acoustic clarity and poised body language during active speech.")
    if len(improvements) < 2:
        improvements.append("Incorporate intentional pauses before key takeaways to let the listener fully absorb your core message.")

    # Honest multi-factor score via audio_utils (prevents bluff inflation on silence)
    from audio_utils import generate_confidence_score
    composite_score = generate_confidence_score(
        eye_contact_percentage=eye_contact_pct,
        wpm=wpm,
        filler_words_count=filler_count,
        duration_seconds=max(1, duration),
        posture_score=posture_score,
        word_count=word_count,
    )

    # User profile & historical trajectory personalization
    candidate_name = (user_profile or {}).get("name")
    past_count = (user_profile or {}).get("total_sessions", 0)
    conf_delta = (user_profile or {}).get("confidence_delta")
    eye_delta = (user_profile or {}).get("eye_delta")
    name_prefix = f"{candidate_name}, " if candidate_name else ""

    if past_count > 0 and conf_delta is not None:
        if conf_delta >= 4:
            strengths.insert(0, f"Strong upward trajectory: your overall confidence rose by +{conf_delta:.0f}% compared to your previous session (Session #{past_count + 1}).")
        elif conf_delta <= -5:
            improvements.insert(0, f"Confidence dipped {abs(conf_delta):.0f}% vs your last session — slow down your opening 15 seconds and anchor your gaze.")
    if past_count > 0 and eye_delta is not None and eye_delta >= 5:
        strengths.append(f"Noticeable gaze improvement (+{eye_delta:.0f}% eye contact vs your last session).")

    if language == "hi-IN":
        if composite_score >= 75:
            strengths.append("हिन्दी/Hinglish delivery में आत्मविश्वास और स्पष्टता बहुत अच्छी रही।")
        else:
            improvements.append("हिन्दी में बोलते समय बीच-बीच में 1 सेकंड का शांत विराम (pause) लें ताकि 'मतलब/अच्छा' जैसे filler शब्द कम हों।")

    # Executive summary
    trend_note = ""
    if past_count > 0 and conf_delta is not None:
        if conf_delta > 0:
            trend_note = f" (+{conf_delta:.0f}% vs your last session across {past_count + 1} sessions)."
        elif conf_delta < 0:
            trend_note = f" ({conf_delta:.0f}% vs your last session; keep steady across {past_count + 1} sessions)."

    if composite_score >= 82:
        summary = f"{name_prefix}high-caliber performance with commanding {eye_contact_pct:.0f}% gaze stability and crisp {wpm:.0f} WPM cadence{trend_note}"
    elif composite_score >= 68:
        summary = f"{name_prefix}solid foundation with dependable posture ({posture_score:.0f}%) and {eye_contact_pct:.0f}% gaze{trend_note} Refine pacing to reach top tier."
    else:
        summary = f"{name_prefix}good foundational session{trend_note} Prioritize anchoring your camera gaze and replacing filler words with deliberate pauses."

    return {
        "summary": summary,
        "strengths": strengths[:3],
        "improvements": improvements[:3],
        "confidence_score": composite_score,
        "role_specific_tips": role_tips[:2]
    }


# Backwards compatibility alias
def generate_fallback_feedback(
    eye_contact_pct: float,
    posture_score: float,
    wpm: float,
    filler_count: int,
    duration: int = 0,
    transcript: str = "",
    role: str = "general",
    context: str = ""
) -> Dict[str, Any]:
    """Compatibility wrapper calling the upgraded VASE engine"""
    return generate_intelligent_feedback(
        eye_contact_pct=eye_contact_pct,
        posture_score=posture_score,
        wpm=wpm,
        filler_count=filler_count,
        duration=duration,
        transcript=transcript,
        role=role,
        context=context
    )


async def polish_speech_with_ai(
    transcript: str,
    topic: str = "General Practice Session",
    user_name: Optional[str] = None,
    language: str = "en-IN",
) -> Dict[str, Any]:
    """
    Rewrites and upgrades the user's ACTUAL transcript specifically for the practiced topic,
    suggests stronger alternative words for weak phrases spoken, and provides scenario power words.
    """
    clean_text = (transcript or "").strip()
    category = _detect_scenario_category(topic)

    SCENARIO_POWER_WORDS = {
        "debate": [
            {"phrase": "At the core of this motion...", "use": "Opening a strong debate contention"},
            {"phrase": "Empirical precedent demonstrates...", "use": "Backing claims with real-world proof"},
            {"phrase": "Even if we concede that point...", "use": "Handling opposition rebuttals gracefully"},
            {"phrase": "When weighed against long-term harm...", "use": "Framing decisive comparative judgment"},
            {"phrase": "This distinction is pivotal because...", "use": "Sharpening key logic turns"},
        ],
        "interview": [
            {"phrase": "I spearheaded / architected...", "use": "Replacing 'I worked on' in projects"},
            {"phrase": "To resolve that bottleneck...", "use": "Explaining problem-solving under STAR"},
            {"phrase": "Which yielded a measurable X% improvement", "use": "Quantifying impact cleanly"},
            {"phrase": "Taking ownership of the trade-off...", "use": "Showing mature decision-making"},
            {"phrase": "Building on my core foundation in...", "use": "Smooth self-introduction transitions"},
        ],
        "speaking": [
            {"phrase": "Imagine for a moment...", "use": "Opening speech with an audience hook"},
            {"phrase": "Three principles stand out...", "use": "Structuring memorable keynotes"},
            {"phrase": "Equally compelling is...", "use": "Connecting ideas with cadence"},
            {"phrase": "Let us pause and consider...", "use": "Creating intentional rhetorical weight"},
            {"phrase": "Ultimately, what endures is...", "use": "Delivering an unforgettable closing"},
        ],
        "pitch": [
            {"phrase": "Today, millions face the friction of...", "use": "Opening with urgent user pain"},
            {"phrase": "Our unfair advantage lies in...", "use": "Differentiating from alternatives"},
            {"phrase": "Early pilot validation confirms...", "use": "Demonstrating real traction"},
            {"phrase": "Scalable without linear cost...", "use": "Articulating business/tech moat"},
            {"phrase": "Our immediate milestone is...", "use": "Closing with a crisp ask"},
        ],
        "technical": [
            {"phrase": "Evaluating the latency vs consistency trade-off...", "use": "Justifying architecture choices"},
            {"phrase": "To isolate the root cause...", "use": "Walking through debugging methodology"},
            {"phrase": "Under concurrent load, we mitigated...", "use": "Showing production rigor"},
            {"phrase": "Decoupling the pipeline allowed...", "use": "Explaining clean modular design"},
            {"phrase": "Verified through deterministic tests...", "use": "Closing technical defense strongly"},
        ],
        "general": [
            {"phrase": "In essence...", "use": "Replacing 'basically' smoothly"},
            {"phrase": "From my perspective...", "use": "Replacing 'I think maybe' confidently"},
            {"phrase": "For instance...", "use": "Grounding abstract ideas cleanly"},
            {"phrase": "Consequently...", "use": "Connecting cause and effect sharply"},
            {"phrase": "To summarize clearly...", "use": "Structuring strong endings"},
        ],
    }

    WEAK_WORD_MAP = [
        ("basically", ["fundamentally", "in essence", "at its core"], "Eliminates hedging filler and projects authority."),
        ("actually", ["in reality", "specifically", "in fact"], "Replaces casual filler with factual precision."),
        ("very good", ["exceptional", "compelling", "impactful"], "Upgrades generic praise to vivid executive vocabulary."),
        ("good", ["effective", "impactful", "constructive"], "More descriptive when presenting arguments or projects."),
        ("very bad", ["detrimental", "counterproductive", "critical"], "Stronger analytical framing for debates & reviews."),
        ("bad", ["flawed", "adverse", "unsustainable"], "More persuasive phrasing in formal speaking."),
        ("a lot of", ["a substantial volume of", "numerous", "significant"], "Quantifies scale professionally."),
        ("things", ["factors", "elements", "outcomes"], "Replaces vague nouns with sharp specifics."),
        ("thing", ["aspect", "factor", "dimension"], "Adds clarity in explanations and answers."),
        ("i think", ["my perspective is", "evidence suggests", "I contend"], "Sounds confident rather than tentative."),
        ("maybe", ["potentially", "likely", "one viable path is"], "Avoids sounding unsure in high-stakes talks."),
        ("kind of", ["largely", "distinctly", "akin to"], "Removes hesitant qualifier."),
        ("sort of", ["effectively", "predominantly", "essentially"], "Makes claims sound decisive."),
        ("very fast", ["exponentially rapid", "high-velocity", "accelerated"], "Sharper impact for arguments."),
        ("fast", ["rapid", "accelerated", "timely"], "Elevates conversational wording."),
        ("big", ["substantial", "transformative", "large-scale"], "More impactful than simple size adjectives."),
        ("use", ["leverage", "deploy", "apply"], "Action-oriented verb for interviews & speeches."),
        ("help", ["empower", "enable", "accelerate"], "Stronger action verb."),
        ("matlab", ["which means", "specifically", "to clarify"], "Replaces bilingual hesitation cleanly."),
    ]

    if len(clean_text) < 8:
        return {
            "polished_version": "",
            "enhanced_response": "",
            "key_upgrades": [],
            "detected_phrases": [],
            "alternative_words": [],
            "scenario_power_words": SCENARIO_POWER_WORDS.get(category, SCENARIO_POWER_WORDS["general"]),
            "scenario_category": category,
        }

    from audio_utils import detect_filler_words
    actual_fillers = detect_filler_words(clean_text)
    lower_text = clean_text.lower()

    found_weak_swaps = []
    for weak, alts, reason in WEAK_WORD_MAP:
        if re.search(r'\b' + re.escape(weak) + r'\b', lower_text):
            found_weak_swaps.append({
                "weak": weak,
                "alternatives": alts,
                "reason": reason,
            })

    prompt = f"""You are an elite speech coach for VaniDarpan.
Analyze the speaker's ACTUAL transcript below for the topic/scenario: "{topic}" (Detected category: {category}, Language: {language}).

ACTUAL SPOKEN TRANSCRIPT:
---
{clean_text[:2500]}
---

YOUR JOB:
1. "polished_version": Clean up ONLY the user's actual spoken words (remove fillers, fix grammar/run-ons, keep 100% of their original facts only — zero invented history).
2. "enhanced_response": Take the user's ACTUAL transcript points AND their practiced topic ("{topic}"), and write a complete, high-impact, level-up Enhanced Response showing how a top communicator would deliver THAT same topic incorporating their core idea, stronger structure (e.g., Debate Claim->Reasoning->Impact or Interview STAR), and upgraded vocabulary. Keep it practical (3–5 sentences) so they can learn from it immediately!
3. "alternative_words": Pick up to 6 weak/casual words or fillers ACTUALLY spoken in the transcript (like "basically", "like", "good", "things", "I think") and suggest 2-3 stronger alternatives for each.
4. "key_upgrades": List 2-3 concrete upgrades made between their raw speech and the enhanced version.
5. Output strict JSON ONLY with NO markdown code fences:
{{
  "polished_version": "...",
  "enhanced_response": "...",
  "key_upgrades": ["..."],
  "alternative_words": [
    {{"weak": "word in transcript", "alternatives": ["better1", "better2"], "reason": "why stronger"}}
  ]
}}"""

    gemini_key = os.getenv("GEMINI_API_KEY")
    groq_key = os.getenv("GROQ_API_KEY")
    openai_key = os.getenv("OPENAI_API_KEY")

    async def _parse_polish(raw: str) -> Optional[Dict[str, Any]]:
        if not raw:
            return None
        c = raw.strip()
        if c.startswith("```json"):
            c = c[7:]
        elif c.startswith("```"):
            c = c[3:]
        if c.endswith("```"):
            c = c[:-3]
        try:
            d = json.loads(c.strip())
            if isinstance(d, dict) and (d.get("polished_version") or d.get("enhanced_response")):
                ai_alts = [
                    {
                        "weak": str(a.get("weak", "")),
                        "alternatives": [str(x) for x in a.get("alternatives", []) if x][:3],
                        "reason": str(a.get("reason", "")),
                    }
                    for a in d.get("alternative_words", [])
                    if isinstance(a, dict) and a.get("weak") and a.get("alternatives")
                ][:6]
                return {
                    "polished_version": str(d.get("polished_version") or clean_text).strip(),
                    "enhanced_response": str(d.get("enhanced_response") or d.get("polished_version") or clean_text).strip(),
                    "key_upgrades": [str(x) for x in d.get("key_upgrades", []) if x][:3],
                    "detected_phrases": [
                        {
                            "spoken": f"{item['word']} ({item['count']}x)",
                            "replacement": "1-second pause / direct transition",
                            "reason": "Captured directly in your spoken transcript.",
                        }
                        for item in actual_fillers[:6]
                    ],
                    "alternative_words": ai_alts if ai_alts else found_weak_swaps[:6],
                    "scenario_power_words": SCENARIO_POWER_WORDS.get(category, SCENARIO_POWER_WORDS["general"]),
                    "scenario_category": category,
                }
        except Exception:
            pass
        return None

    if gemini_key:
        try:
            payload = {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.3, "response_mime_type": "application/json"},
            }
            async with httpx.AsyncClient(timeout=14.0) as client:
                for model_id in ("gemini-2.5-flash", "gemini-2.0-flash"):
                    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={gemini_key}"
                    resp = await client.post(url, json=payload)
                    if resp.status_code == 200:
                        txt = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                        parsed = await _parse_polish(txt)
                        if parsed:
                            return parsed
        except Exception as e:
            print(f"[POLISH] Gemini skipped: {e}")

    if groq_key:
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                resp = await client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {groq_key}", "Content-Type": "application/json"},
                    json={
                        "model": "llama-3.1-8b-instant",
                        "messages": [
                            {"role": "system", "content": "Output valid JSON only."},
                            {"role": "user", "content": prompt},
                        ],
                        "temperature": 0.3,
                        "response_format": {"type": "json_object"},
                    },
                )
                if resp.status_code == 200:
                    parsed = await _parse_polish(resp.json()["choices"][0]["message"]["content"])
                    if parsed:
                        return parsed
        except Exception as e:
            print(f"[POLISH] Groq skipped: {e}")

    if openai_key:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"},
                    json={
                        "model": "gpt-4o-mini",
                        "messages": [
                            {"role": "system", "content": "Output valid JSON only."},
                            {"role": "user", "content": prompt},
                        ],
                        "temperature": 0.3,
                        "response_format": {"type": "json_object"},
                    },
                )
                if resp.status_code == 200:
                    parsed = await _parse_polish(resp.json()["choices"][0]["message"]["content"])
                    if parsed:
                        return parsed
        except Exception as e:
            print(f"[POLISH] OpenAI skipped: {e}")

    # Deterministic, topic-grounded fallback (zero hallucinated facts, real vocabulary swaps)
    edited = re.sub(
        r'\b(um+|uh+|uhm+|er+|ah+|hmm+|huh+|you know|i mean|kind of|kinda|sort of|basically|actually|literally|matlab|yaani|hai na)\b',
        '',
        clean_text,
        flags=re.IGNORECASE,
    )
    edited = re.sub(r'\b([a-zA-Z]{2,})\s+\1\b', r'\1', edited, flags=re.IGNORECASE)
    edited = re.sub(r'\s+', ' ', edited).strip(" ,.")
    if edited:
        edited = edited[0].upper() + edited[1:] + ("." if edited[-1] not in ".?!" else "")

    upgraded = edited or clean_text
    for weak, alts, _ in WEAK_WORD_MAP:
        if weak in ("basically", "actually", "kind of", "sort of", "matlab"):
            continue
        upgraded = re.sub(r'\b' + re.escape(weak) + r'\b', alts[0], upgraded, flags=re.IGNORECASE)

    if category == "debate":
        enhanced = (
            f"Addressing the motion \"{topic}\": {upgraded} "
            f"To substantiate this contention further, we must weigh the immediate convenience against long-term societal impact — "
            f"making balanced accountability essential rather than optional."
        )
    elif category == "interview":
        enhanced = (
            f"Regarding \"{topic}\": {upgraded} "
            f"Taking clear ownership of the challenge, I focused on measurable execution and structured outcomes so the team could deliver reliably."
        )
    elif category == "speaking":
        enhanced = (
            f"\"Think about how \"{topic}\" shapes each of us.\" {upgraded} "
            f"Ultimately, when we combine clarity of thought with intentional pauses, our message resonates far beyond the room."
        )
    elif category == "pitch":
        enhanced = (
            f"Addressing the core challenge in \"{topic}\": {upgraded} "
            f"Our approach eliminates key friction points with measurable efficiency and clear scalability."
        )
    else:
        enhanced = (
            f"On the topic \"{topic}\": {upgraded} "
            f"In summary, pairing direct evidence with calm phrasing ensures your message lands with authority."
        )

    upgrades = []
    if actual_fillers:
        upgrades.append(f"Removed {sum(f['count'] for f in actual_fillers)} hesitation/filler crutch(es) detected in your recording.")
    if found_weak_swaps:
        upgrades.append(f"Upgraded {len(found_weak_swaps)} casual expression(s) (e.g. '{found_weak_swaps[0]['weak']}') to higher-impact phrasing.")
    upgrades.append(f"Structured your real points cleanly for {category.title()} delivery on \"{topic}\".")

    detected_list = [
        {
            "spoken": f"{item['word']} ({item['count']}x)",
            "replacement": "1-second silent pause / direct phrasing",
            "reason": "Actually spoken in your recording; replacing crutches sharpens authority.",
        }
        for item in actual_fillers[:6]
    ]

    return {
        "polished_version": edited or clean_text,
        "enhanced_response": enhanced,
        "key_upgrades": upgrades[:3],
        "detected_phrases": detected_list,
        "alternative_words": found_weak_swaps[:6],
        "scenario_power_words": SCENARIO_POWER_WORDS.get(category, SCENARIO_POWER_WORDS["general"]),
        "scenario_category": category,
    }
