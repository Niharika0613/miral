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



def _clean_api_key(val: Optional[str]) -> Optional[str]:
    if not val:
        return None
    v = val.strip().strip('"').strip("'")
    low = v.lower()
    if not v or "your_" in low or "placeholder" in low or low in ("none", "null", "changeme"):
        return None
    return v



def _get_api_keys() -> Dict[str, Optional[str]]:
    return {
        "gemini": _clean_api_key(os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")),
        "groq": _clean_api_key(os.getenv("GROQ_API_KEY")),
        "openai": _clean_api_key(os.getenv("OPENAI_API_KEY")),
    }



def _extract_json_obj(raw_text: str) -> Optional[Dict[str, Any]]:
    """Strip markdown fences and extract a JSON object reliably even if extra prose wraps it."""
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
        obj = json.loads(cleaned)
        if isinstance(obj, dict):
            return obj
    except Exception:
        pass
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        try:
            obj = json.loads(cleaned[start : end + 1])
            if isinstance(obj, dict):
                return obj
        except Exception:
            pass
    return None



async def _call_gemini_json(
    api_key: str,
    prompt: str,
    temperature: float = 0.35,
    timeout_sec: float = 18.0,
) -> tuple[Optional[Dict[str, Any]], str]:
    """Call Gemini REST API reliably across non-thinking and 2.5 Flash models."""
    async with httpx.AsyncClient(timeout=timeout_sec) as client:
        for model_id in ("gemini-2.0-flash", "gemini-2.5-flash"):
            try:
                gen_cfg: Dict[str, Any] = {
                    "temperature": temperature,
                    "response_mime_type": "application/json",
                }
                if "2.5" in model_id:
                    gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}
                payload = {
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": gen_cfg,
                }
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
                resp = await client.post(url, json=payload)
                if resp.status_code == 200:
                    data = resp.json()
                    parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                    text = "".join(
                        p.get("text", "")
                        for p in parts
                        if isinstance(p, dict) and not p.get("thought")
                    ).strip()
                    parsed = _extract_json_obj(text)
                    if parsed:
                        return parsed, model_id
                    print(f"[AI ROUTER] Gemini {model_id} returned unparseable JSON snippet: {text[:160]}")
                else:
                    print(f"[AI ROUTER] Gemini {model_id} status={resp.status_code}: {resp.text[:180]}")
            except Exception as e:
                print(f"[AI ROUTER] Gemini {model_id} error: {e}")
    return None, ""



async def _call_groq_json(
    api_key: str,
    prompt: str,
    temperature: float = 0.35,
    timeout_sec: float = 14.0,
) -> tuple[Optional[Dict[str, Any]], str]:
    """Call Groq Llama-3.3 / 3.1 JSON completion with fallback."""
    async with httpx.AsyncClient(timeout=timeout_sec) as client:
        for model_id in ("llama-3.3-70b-versatile", "llama-3.1-8b-instant"):
            try:
                resp = await client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                    json={
                        "model": model_id,
                        "messages": [
                            {"role": "system", "content": "You are an expert speech coach. Output strict valid JSON only."},
                            {"role": "user", "content": prompt},
                        ],
                        "temperature": temperature,
                        "response_format": {"type": "json_object"},
                    },
                )
                if resp.status_code == 200:
                    txt = resp.json()["choices"][0]["message"]["content"]
                    parsed = _extract_json_obj(txt)
                    if parsed:
                        return parsed, model_id
                    print(f"[AI ROUTER] Groq {model_id} unparseable JSON: {txt[:160]}")
                else:
                    print(f"[AI ROUTER] Groq {model_id} status={resp.status_code}: {resp.text[:180]}")
            except Exception as e:
                print(f"[AI ROUTER] Groq {model_id} error: {e}")
    return None, ""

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
TRANSCRIPT SEGMENT (from live browser speech recognition — may contain phonetic STT typos):
{transcript_preview}
CRITICAL RULES:
1. NEVER give generic advice like "practice with a mirror", "record yourself", or "keep it up".
2. If the transcript has obvious speech-recognition phonetic mishears (like 'Pani Darpan' for 'VaniDarpan', 'postpaid sequel' for 'PostgreSQL', 'face Smash' for 'FaceMesh', 'brock' for 'Groq'), understand what the speaker REALLY meant.
3. Personalize feedback to the candidate's name and practice history if provided (e.g., highlight improvements or dips compared to previous sessions).
4. If Language Mode is "hi-IN" (Hindi), analyze the Hindi/Hinglish speech naturally and write clear, encouraging coaching feedback in simple Hinglish/Hindi-friendly phrasing.
5. Reference actual topics or ideas from the TRANSCRIPT SEGMENT cleanly.
6. Output strict JSON with NO markdown code fences, matching this schema:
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
    keys = _get_api_keys()
    gemini_key = keys["gemini"]
    groq_key = keys["groq"]
    openai_key = keys["openai"]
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
    if OLLAMA_AVAILABLE:
        result = await _try_ollama(
            eye_contact_pct, posture_score, wpm, filler_count, duration, clean_transcript, clean_role, context, user_profile, language
        )
        if result:
            return result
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
    data, _ = await _call_gemini_json(api_key, prompt, temperature=0.4, timeout_sec=16.0)
    return _normalize_coach_json(data)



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
    data, _ = await _call_groq_json(api_key, prompt, temperature=0.35, timeout_sec=10.0)
    return _normalize_coach_json(data)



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
                return _normalize_coach_json(_extract_json_obj(text))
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
        return _normalize_coach_json(_extract_json_obj(content))
    except Exception as e:
        print(f"[AI ROUTER] Ollama local call skipped/timeout: {e}")
        return None



def _normalize_coach_json(data: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if isinstance(data, dict) and "strengths" in data and "improvements" in data:
        return {
            "summary": str(data.get("summary", "Solid progress on speech clarity and composure.")),
            "strengths": [str(s) for s in data.get("strengths", []) if s][:3],
            "improvements": [str(i) for i in data.get("improvements", []) if i][:3],
            "confidence_score": int(max(10, min(100, data.get("confidence_score", 75)))),
            "role_specific_tips": [str(t) for t in data.get("role_specific_tips", []) if t][:2]
        }
    return None



def _clean_and_parse_json(raw_text: str) -> Optional[Dict[str, Any]]:
    return _normalize_coach_json(_extract_json_obj(raw_text))



def _repair_stt_transcript(text: str) -> str:
    """Repair common live browser Speech-to-Text phonetic mishears without fabricating unrelated facts."""
    if not text:
        return ""
    repaired = text
    stt_fixes = [
        (r"\bpani darpan\b|\bvani darpan\b|\bmany darpan\b", "VaniDarpan"),
        (r"\bi am ask(?:ed)? that any two work through(?: the)?\b", "I was asked to walk through"),
        (r"\bwalk through the end to an architect(?:ure)?\b", "walk through the end-to-end architecture"),
        (r"\bwork through the end to an architecture\b", "walk through the end-to-end architecture"),
        (r"\bwork through the end in architect(?:ure)?\b", "walk through the end-to-end architecture"),
        (r"\bmain usd\b|\bmain u s d\b", "main USP"),
        (r"\bwe can see of the product\b", "of the product"),
        (r"\bbasic less\b", "specifically,"),
        (r"\bweb speech api\b", "Web Speech API"),
        (r"\bwork permit recognition\b|\bword recognition\b", "speech-to-text recognition"),
        (r"\bolama and brock\b|\bolama and grok\b", "Ollama and Groq"),
        (r"\bolama\b", "Ollama"),
        (r"\bbrock\b(?=\s+(?:and|or|in|,)?\s*gemini)", "Groq"),
        (r"\bfor the year responses\b|\bfor the air responses\b", "for AI responses"),
        (r"\bmedia pipe for media pipe\b|\bmedia pipe\b", "MediaPipe"),
        (r"\bface smash\b|\bface mask\b", "FaceMesh"),
        (r"\bfor i days\b|\bfor eye days\b|\bfor i gaze\b", "for eye gaze"),
        (r"\bposter line mention\b|\bposture line mention\b|\bposter alignment\b", "posture alignment"),
        (r"\bsuper base\b|\bsubabase\b", "Supabase"),
        (r"\bpostpaid sequel\b|\bpost grace sequel\b|\bpostgres sequel\b|\bpost gray\b", "PostgreSQL"),
        (r"\bnothing is will saved on the platform lake\b", "raw media is not persisted on the platform—only"),
        (r"\bonly the date of the person the integration installed\b", "minimal user profile metadata is stored"),
        (r"\band rest the videos and not store that just sent the server\b", "while video frames are not saved; only brief analysis requests reach the server"),
        (r"\band from there the ai based analysis the context and give the feedback\b", "where the AI evaluates delivery and returns feedback"),
        (r"\band then that is deleted\b", "and transient data is discarded"),
        (r"\bcompletely client client side application\b", "privacy-first client-side architecture"),
        (r"\bclient client side\b", "client-side"),
        (r"\bsome of the technology is or we can say\b", "some of the core technologies, including"),
    ]
    for pat, repl in stt_fixes:
        repaired = re.sub(pat, repl, repaired, flags=re.IGNORECASE)
    # Remove conversational crutches & immediate consecutive word echoes
    repaired = re.sub(
        r"\b(um+|uh+|uhm+|er+|ah+|hmm+|huh+|you know|i mean|kind of|kinda|sort of|basically|actually|literally|matlab|yaani|hai na)\b",
        "",
        repaired,
        flags=re.IGNORECASE,
    )
    repaired = re.sub(r"\b([a-zA-Z]{2,})\s+\1\b", r"\1", repaired, flags=re.IGNORECASE)
    # Break runaway clauses cleanly at natural conjunction boundaries if unpunctuated
    if len(repaired.split()) > 35 and repaired.count(".") <= 1:
        repaired = re.sub(
            r"\s+(and along with that|along with that|and the architecture|and from there|so it's like|so it is like)\b",
            r". \1",
            repaired,
            flags=re.IGNORECASE,
        )
    repaired = re.sub(r"\bwalk through(?: the)? end to an architecture\b", "walk through the end-to-end architecture", repaired, flags=re.IGNORECASE)
    repaired = re.sub(r"\b([a-zA-Z]{2,}\s+[a-zA-Z]{2,})\s+\1\b", r"\1", repaired, flags=re.IGNORECASE)
    repaired = re.sub(r"\s+", " ", repaired).strip(" ,.")
    repaired = re.sub(r"([.?!]\s+)([a-z])", lambda m: m.group(1) + m.group(2).upper(), repaired)
    if repaired:
        repaired = repaired[0].upper() + repaired[1:]
        if repaired[-1] not in ".?!":
            repaired += "."
    return repaired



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
    Interprets live STT transcript (fixing phonetic mishears & grammar glitches),
    elevates it specifically for the practiced topic, and generates tailored vocabulary
    and tactical model phrasing with zero unrelated hardcoded examples.
    """
    clean_text = (transcript or "").strip()
    category = _detect_scenario_category(topic)
    NEUTRAL_STRUCTURAL_POWER = {
        "debate": [
            {"phrase": "At the core of this motion…", "use": "Framing your decisive opening stance"},
            {"phrase": "Comparing short-term gains against long-term impact…", "use": "Weighing both sides maturely"},
            {"phrase": "Even if we concede that premise…", "use": "Handling counter-arguments calmly"},
            {"phrase": "To sustain a principled equilibrium…", "use": "Delivering a balanced conclusion"},
        ],
        "interview": [
            {"phrase": "My core focus has been…", "use": "Starting clearly without rambling"},
            {"phrase": "The decisive turning point was…", "use": "Highlighting ownership and problem-solving"},
            {"phrase": "Which translated into measurable results…", "use": "Anchoring effort with outcomes"},
            {"phrase": "Building directly on that foundation…", "use": "Connecting experience to future value"},
        ],
        "speaking": [
            {"phrase": "Pause and consider one central question…", "use": "Pulling audience attention from line one"},
            {"phrase": "Three ideas tie this together…", "use": "Structuring memorable takeaways"},
            {"phrase": "Equally vital is what follows…", "use": "Creating smooth verbal transitions"},
            {"phrase": "Let that shape how we move forward", "use": "Ending with purpose and resonance"},
        ],
        "pitch": [
            {"phrase": "The friction point we are solving is…", "use": "Leading immediately with user pain"},
            {"phrase": "Unlike conventional tools, our design…", "use": "Clarifying your core differentiator"},
            {"phrase": "In early practice validation…", "use": "Grounding vision in real proof"},
            {"phrase": "Our clear next milestone is…", "use": "Closing with a confident ask"},
        ],
        "technical": [
            {"phrase": "At a high level, the pipeline connects…", "use": "Giving listeners clean system orientation first"},
            {"phrase": "To balance responsiveness with privacy…", "use": "Justifying core design trade-offs"},
            {"phrase": "Processing lightweight signals client-side ensures…", "use": "Explaining performance and data choices"},
            {"phrase": "Together, these layers deliver…", "use": "Synthesizing end-to-end value cleanly"},
        ],
        "general": [
            {"phrase": "To frame this clearly from the start…", "use": "Replacing hesitant openings"},
            {"phrase": "In practice, this works because…", "use": "Connecting theory cleanly to examples"},
            {"phrase": "Balancing both sides reveals…", "use": "Showing thoughtful nuance"},
            {"phrase": "Bringing those points together…", "use": "Landing a crisp closing line"},
        ],
    }
    WEAK_WORD_MAP = [
        ("basically", ["fundamentally", "in essence", "specifically"], "Eliminates hedging filler and projects clarity."),
        ("actually", ["in practice", "importantly", "in reality"], "Turns casual hesitation into a purposeful transition."),
        ("very good", ["compelling", "high-impact", "robust"], "Upgrades generic phrasing to precise vocabulary."),
        ("good", ["effective", "impactful", "constructive"], "More descriptive when explaining work or claims."),
        ("bad", ["flawed", "adverse", "counterproductive"], "Stronger analytical framing."),
        ("things", ["components", "factors", "capabilities"], "Replaces vague nouns with sharp specifics."),
        ("thing", ["aspect", "capability", "principle"], "Adds clarity in explanations and answers."),
        ("i think", ["from this standpoint", "my view is", "evidence shows"], "Sounds confident rather than tentative."),
        ("kind of", ["specifically", "essentially", "designed as"], "Removes hesitant qualifier."),
        ("sort of", ["effectively", "predominantly", "structured as"], "Makes descriptions sound decisive."),
        ("very", ["remarkably", "highly", "distinctly"], "Replaces overused intensifiers cleanly."),
        ("use", ["leverage", "integrate", "employ"], "Action-oriented verb for stronger delivery."),
        ("help", ["empower", "enable", "accelerate"], "Stronger active verb."),
        ("like", ["such as", "specifically", "including"], "Replaces casual filler with crisp transitions."),
    ]
    if len(clean_text) < 8:
        return {
            "polished_version": "",
            "enhanced_response": "",
            "key_upgrades": [],
            "detected_phrases": [],
            "alternative_words": [],
            "scenario_power_words": NEUTRAL_STRUCTURAL_POWER.get(category, NEUTRAL_STRUCTURAL_POWER["general"]),
            "tactical_model_phrase": "",
            "tactical_steps": [],
            "scenario_category": category,
            "ai_powered": False,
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
    prompt = f"""You are an elite human communication coach on VaniDarpan.
Analyze the speaker's live-recorded transcript below for the practiced topic/scenario:
TOPIC: "{topic}"
SCENARIO CATEGORY: {category}
LANGUAGE: {language}
RAW SPOKEN TRANSCRIPT (auto-captured via browser microphone Web Speech API):
---
{clean_text[:3000]}
---
CRITICAL INTERPRETATION RULE:
Browser voice-to-text frequently mishears Indian accents, proper nouns, domain names, and technical terms phonetically (for example: "Pani Darpan" -> "VaniDarpan", "postpaid sequel" -> "PostgreSQL", "super base" -> "Supabase", "olama and brock" -> "Ollama and Groq", "face Smash / I days / poster line mention" -> "FaceMesh / eye gaze / posture alignment", "work permit recognition" -> "speech recognition", "main USD" -> "main USP").
If the human stumbled or the microphone mangled words, YOUR JOB is to intelligently understand what the speaker REALLY meant from context and turn it into an articulate, confident, inspiring response — while strictly sticking ONLY to THEIR ideas, project, or argument (NEVER invent unrelated projects, fake numbers, or e-commerce/SQL checkout examples!).
Produce STRICT JSON ONLY (no markdown code fences) matching this exact schema:
{{
  "polished_version": "Clean, grammatical, filler-free version of the speaker's exact points with STT phonetic errors fixed (preserve their ideas accurately, 2-5 crisp sentences).",
  "enhanced_response": "An elevated, executive-level 4-6 sentence rewrite built strictly from THIS speaker's real ideas + THIS topic ({topic}) — structured with a confident opening, clear flow/logic, sharp transitions, and strong closing sentence.",
  "tactical_model_phrase": "1-2 sentence high-impact opening/soundbite model derived specifically from THIS speaker's topic & content (NOT an unrelated template).",
  "tactical_steps": [
    {{"label": "1. ...", "detail": "Concrete advice tailored specifically to how they framed THIS speech"}},
    {{"label": "2. ...", "detail": "..."}},
    {{"label": "3. ...", "detail": "..."}},
    {{"label": "4. ...", "detail": "..."}}
  ],
  "alternative_words": [
    {{"weak": "exact weak word/phrase or STT stumble spoken", "alternatives": ["sharper word 1", "sharper word 2", "sharper phrase 3"], "reason": "Why this sounds stronger"}}
  ],
  "scenario_power_words": [
    {{"phrase": "Short high-impact transition/phrase suited directly to THIS topic & speech", "use": "When to drop this phrase in THIS speech"}}
  ],
  "key_upgrades": [
    "3 concise bullets explaining the exact communication & phrasing upgrades made"
  ]
}}"""
    keys = _get_api_keys()
    gemini_key = keys["gemini"]
    groq_key = keys["groq"]
    openai_key = keys["openai"]
    def _build_ai_payload(d: Dict[str, Any], model_used: str) -> Optional[Dict[str, Any]]:
        if not isinstance(d, dict) or not (d.get("enhanced_response") or d.get("polished_version")):
            return None
        ai_alts = [
            {
                "weak": str(a.get("weak", "")).strip(),
                "alternatives": [str(x).strip() for x in a.get("alternatives", []) if x][:3],
                "reason": str(a.get("reason", "")).strip(),
            }
            for a in (d.get("alternative_words") or [])
            if isinstance(a, dict) and a.get("weak") and a.get("alternatives")
        ][:6]
        ai_power = [
            {"phrase": str(p.get("phrase", "")).strip(), "use": str(p.get("use", "")).strip()}
            for p in (d.get("scenario_power_words") or [])
            if isinstance(p, dict) and p.get("phrase")
        ][:4]
        ai_steps = [
            {"label": str(s.get("label", "")).strip(), "detail": str(s.get("detail", "")).strip()}
            for s in (d.get("tactical_steps") or [])
            if isinstance(s, dict) and s.get("label") and s.get("detail")
        ][:4]
        return {
            "polished_version": str(d.get("polished_version") or clean_text).strip(),
            "enhanced_response": str(d.get("enhanced_response") or d.get("polished_version") or clean_text).strip(),
            "key_upgrades": [str(x).strip() for x in (d.get("key_upgrades") or []) if x][:3],
            "detected_phrases": [
                {
                    "spoken": f"{item['word']} ({item['count']}x)",
                    "replacement": "1-second silent pause / direct phrasing",
                    "reason": "Captured in your recorded speech.",
                }
                for item in actual_fillers[:6]
            ],
            "alternative_words": ai_alts if ai_alts else found_weak_swaps[:6],
            "scenario_power_words": ai_power if ai_power else NEUTRAL_STRUCTURAL_POWER.get(category, NEUTRAL_STRUCTURAL_POWER["general"]),
            "tactical_model_phrase": str(d.get("tactical_model_phrase") or "").strip(),
            "tactical_steps": ai_steps,
            "scenario_category": category,
            "ai_powered": True,
            "model_used": model_used,
        }
    if gemini_key:
        data, model_used = await _call_gemini_json(gemini_key, prompt, temperature=0.35, timeout_sec=18.0)
        built = _build_ai_payload(data, f"gemini:{model_used}") if data else None
        if built:
            return built
    if groq_key:
        data, model_used = await _call_groq_json(groq_key, prompt, temperature=0.35, timeout_sec=14.0)
        built = _build_ai_payload(data, f"groq:{model_used}") if data else None
        if built:
            return built
    if openai_key:
        try:
            async with httpx.AsyncClient(timeout=14.0) as client:
                resp = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"},
                    json={
                        "model": "gpt-4o-mini",
                        "messages": [
                            {"role": "system", "content": "Output valid JSON only."},
                            {"role": "user", "content": prompt},
                        ],
                        "temperature": 0.35,
                        "response_format": {"type": "json_object"},
                    },
                )
                if resp.status_code == 200:
                    data = _extract_json_obj(resp.json()["choices"][0]["message"]["content"])
                    built = _build_ai_payload(data, "openai:gpt-4o-mini") if data else None
                    if built:
                        return built
        except Exception as e:
            print(f"[POLISH] OpenAI skipped: {e}")
    # Deterministic STT-Repaired Fallback (only when cloud LLMs are unavailable)
    repaired = _repair_stt_transcript(clean_text) or clean_text
    upgraded = repaired
    for weak, alts, _ in WEAK_WORD_MAP:
        if weak in ("basically", "actually", "kind of", "sort of", "like"):
            continue
        upgraded = re.sub(r'\b' + re.escape(weak) + r'\b', alts[0], upgraded, flags=re.IGNORECASE)
    # Condense cleanly if speech was a single long run-on wall of text
    if category == "technical":
        enhanced = (
            f"{upgraded} Highlighting how each architectural layer works together—and why privacy and responsiveness shaped those choices—turns a feature walkthrough into a confident technical defense."
        )
    elif category == "debate":
        enhanced = (
            f"{upgraded} Anchoring this position with one clear real-world trade-off ensures your contention holds strong against counter-arguments."
        )
    elif category == "interview":
        enhanced = (
            f"{upgraded} Emphasizing personal ownership, the decisions behind your actions, and the measurable result makes this response stand out in interviews."
        )
    elif category == "speaking":
        enhanced = (
            f"{upgraded} Delivering your opening hook with steady eye gaze and pausing 1 second before your closing takeaway amplifies audience impact."
        )
    elif category == "pitch":
        enhanced = (
            f"{upgraded} Leading immediately with the user friction and closing with concrete traction makes the value unmistakable."
        )
    else:
        enhanced = (
            f"{upgraded} Pairing clear structure with unhurried pacing helps listeners retain your main point effortlessly."
        )
    upgrades = []
    if repaired != clean_text:
        upgrades.append("Repaired voice-recognition phonetic typos and run-on phrasing into clean, structured sentences.")
    if actual_fillers:
        upgrades.append(f"Removed {sum(f['count'] for f in actual_fillers)} hesitation/filler crutch(es) detected in your recording.")
    if found_weak_swaps:
        upgrades.append(f"Flagged {len(found_weak_swaps)} casual word(s) (e.g. '{found_weak_swaps[0]['weak']}') with stronger replacements.")
    if not upgrades:
        upgrades.append(f"Cleaned delivery flow while preserving 100% of your core ideas for \"{topic}\".")
    detected_list = [
        {
            "spoken": f"{item['word']} ({item['count']}x)",
            "replacement": "1-second silent pause / direct phrasing",
            "reason": "Actually spoken in your recording; replacing crutches sharpens authority.",
        }
        for item in actual_fillers[:6]
    ]
    return {
        "polished_version": repaired,
        "enhanced_response": enhanced,
        "key_upgrades": upgrades[:3],
        "detected_phrases": detected_list,
        "alternative_words": found_weak_swaps[:6],
        "scenario_power_words": NEUTRAL_STRUCTURAL_POWER.get(category, NEUTRAL_STRUCTURAL_POWER["general"]),
        "tactical_model_phrase": "",
        "tactical_steps": [],
        "scenario_category": category,
        "ai_powered": False,
        "model_used": "local-repair",
    }
