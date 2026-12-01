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

ROLE_EVALUATION_RUBRICS: Dict[str, Dict[str, Any]] = {
    "educator": {
        "label": "Faculty Lecture, Teaching & Academic Seminar",
        "wpm_min": 115,
        "wpm_max": 142,
        "target_eye": 75,
        "target_posture": 78,
        "rubric": (
            "Evaluate instructional clarity: (1) intuitive concept framing before technical notation, "
            "(2) concrete classroom examples or analogies, (3) calm 115-142 WPM pacing for student comprehension, "
            "(4) warm eye scan and upright stance that projects scholarly authority."
        ),
        "tips": [
            "Open each concept with a 1-sentence intuition or relatable campus analogy before giving definitions.",
            "Pause 1-2 seconds after core formulas or takeaways so listeners absorb key steps before moving on.",
        ],
    },
    "technical": {
        "label": "Technical Interview, System Design & Viva Defense",
        "wpm_min": 122,
        "wpm_max": 150,
        "target_eye": 70,
        "target_posture": 75,
        "rubric": (
            "Evaluate engineering rigor: (1) clear end-to-end system flow before implementation details, "
            "(2) explicit architecture trade-offs ('because / rather than / scaling cost'), "
            "(3) handling constraints, edge cases, and reliability instead of listing buzzwords."
        ),
        "tips": [
            "Use PREP for architecture answers: State Point, Engineering Reason, Concrete Trade-off/Example, and Outcome.",
            "Connect tools with explicit 'why' logic (latency, consistency, privacy, or cost) rather than naming a flat list.",
        ],
    },
    "interview": {
        "label": "HR, Behavioral & Placement Interview",
        "wpm_min": 130,
        "wpm_max": 155,
        "target_eye": 75,
        "target_posture": 75,
        "rubric": (
            "Evaluate candidate readiness: (1) crisp opening headline directly answering the prompt, "
            "(2) clear personal ownership ('I diagnosed / built / resolved') rather than vague team statements, "
            "(3) STAR progression leading to a concrete outcome, paired with calm 130-155 WPM composure."
        ),
        "tips": [
            "Keep STAR concise: spend 20% on Situation/Task, 55% on YOUR specific Actions, and 25% on Measurable Result.",
            "Lead with active ownership verbs ('Architected', 'Led', 'Resolved') and keep chin level toward the camera.",
        ],
    },
    "debate": {
        "label": "Debate, Motion, MUN & Group Discussion",
        "wpm_min": 135,
        "wpm_max": 162,
        "target_eye": 75,
        "target_posture": 80,
        "rubric": (
            "Evaluate persuasive argumentation: (1) unambiguous stance in the first 10 seconds, "
            "(2) causal reasoning backed by real-world policy/market examples, "
            "(3) preempting or rebutting the strongest counter-view cleanly without tentative hedging."
        ),
        "tips": [
            "Declare your core contention upfront, support it with one concrete precedent, then weigh why the downside is smaller.",
            "Replace hedging ('I feel like', 'basically') with decisive bridges ('The empirical evidence shows...', 'Even granting that...').",
        ],
    },
    "pitch": {
        "label": "Startup Pitch, Demo Day & Client Persuasion",
        "wpm_min": 138,
        "wpm_max": 165,
        "target_eye": 80,
        "target_posture": 80,
        "rubric": (
            "Evaluate conviction and urgency: (1) painful real-world problem hook in the first 15 seconds, "
            "(2) unmistakable differentiator over existing alternatives, "
            "(3) grounded validation/pilot evidence and a bold, clear closing ask."
        ),
        "tips": [
            "Anchor your opening in who hurts today and why existing fixes fail before describing features.",
            "Hold 80%+ lens focus on your closing call-to-action — never trail off on 'thank you'.",
        ],
    },
    "leadership": {
        "label": "Leadership, Management & Product Strategy",
        "wpm_min": 125,
        "wpm_max": 150,
        "target_eye": 78,
        "target_posture": 80,
        "rubric": (
            "Evaluate executive clarity: (1) bottom-line decision or priority stated upfront, "
            "(2) structured stakeholder/risk alignment across teams, "
            "(3) crisp next-step ownership with measured, authoritative pacing (125-150 WPM)."
        ),
        "tips": [
            "Lead executive updates with BLUF (Bottom Line Up Front), then group supporting rationale into two or three pillars.",
            "Name constraints, risks, and decision owners explicitly to align stakeholders fast.",
        ],
    },
    "speaking": {
        "label": "Keynote, Campus Address & Public Speaking",
        "wpm_min": 120,
        "wpm_max": 145,
        "target_eye": 75,
        "target_posture": 80,
        "rubric": (
            "Evaluate stage command: (1) engaging opening hook (question, contrast, or story), "
            "(2) clean thematic flow (Rule of Three) easy to follow by ear, "
            "(3) deliberate 1-second silent pauses before key takeaways paired with upright stage presence."
        ),
        "tips": [
            "Open with a sharp relatable contrast or question for the room instead of generic greetings alone.",
            "Slow down right before your final closing sentence and pause cleanly so the takeaway lands.",
        ],
    },
    "general": {
        "label": "Structured Communication & Everyday Fluency",
        "wpm_min": 125,
        "wpm_max": 155,
        "target_eye": 75,
        "target_posture": 75,
        "rubric": (
            "Evaluate everyday clarity: (1) direct main point without long wind-ups, "
            "(2) concrete example grounding abstract thoughts, "
            "(3) minimal verbal crutches paired with balanced eye gaze and posture."
        ),
        "tips": [
            "State your main point in one crisp sentence before adding supporting background.",
            "Trade filler words ('um', 'like', 'basically') for a 1-second silent breath between thoughts.",
        ],
    },
}


def _detect_scenario_category(
    topic: str,
    target_role: Optional[str] = None,
    account_track: Optional[str] = None,
) -> str:
    """Resolve role category prioritizing explicit scenario topic, then user's target_role/account_track."""
    candidates = [topic or "", f"{target_role or ''} {account_track or ''}"]
    patterns = [
        ("educator", r'\b(professor|faculty|lecturer|teacher|teaching|classroom|pedagogy|academic|department lecture|convocation|hod|dean|seminar|welcome address)\b'),
        ("debate", r'\b(debate|motion|mun|gd|group discussion|roundtable|rebuttal|extempore|panel discussion)\b'),
        ("technical", r'\b(viva|capstone|system design|coding|software engineering|architecture|backend|frontend|technical interview|technical round|sde|algorithm|devops|database|api design)\b'),
        ("pitch", r'\b(pitch|startup|investor|founder|hackathon|venture|demo day|fundraising|sales|client|negotiation)\b'),
        ("leadership", r'\b(leadership|management|manager|product manager|pm case|executive brief|townhall|stakeholder|strategy|director|team lead)\b'),
        ("interview", r'\b(hr|placement|interview|behavioral|behavioural|self[- ]?introduction|self[- ]?intro|recruiter|hiring)\b'),
        ("speaking", r'\b(public speaking|keynote|speech|welcoming|farewell|assembly|storytelling|elocution|anchoring|emcee|toast)\b'),
    ]
    for idx, text in enumerate(candidates):
        t = text.lower()
        if not t.strip():
            continue
        if idx == 1 and re.search(r'\b(faculty|educator|professor|trainer|academic)\b', t):
            return "educator"
        for cat, pat in patterns:
            if re.search(pat, t):
                return cat
    return "general"


COACH_PROMPT_TEMPLATE = """You are a domain-expert Communication & Executive Coach on VaniDarpan.
Analyze ONLY this speaker's actual session below and evaluate strictly through the practiced role's rubric.

ROLE TRACK: {role_label}
PRACTICED TOPIC / SCENARIO: {role}
ROLE EVALUATION RUBRIC:
{role_rubric}

SESSION TELEMETRY:
- Eye Contact / Camera Fixation: {eye_contact:.1f}% (Role target: {target_eye}%+)
- Posture Alignment Score: {posture:.1f}% (Role target: {target_posture}%+)
- Speaking Rate: {wpm:.1f} WPM (Role sweet spot: {wpm_range} WPM)
- Filler Word Count: {fillers}
- Duration: {duration_formatted}
- Language Mode: {language}
{profile_section}{context_section}
TRANSCRIPT SEGMENT (from live microphone recognition — may contain phonetic STT typos):
{transcript_preview}

STRICT ANTI-REPETITION & ROLE-ACCURACY RULES:
1. NEVER write generic boilerplate ("practice with a mirror", "keep it up", "maintain good eye contact and posture", or canned phrasing usable for every user).
2. Anchor EVERY strength and improvement in THIS speaker's real transcript ideas/phrases + THEIR exact role track ({role_label}).
   - E.g. for Faculty/Professor: focus on conceptual scaffolding, example clarity, pacing for comprehension, academic authority.
   - E.g. for Technical Interview/Viva: focus on system flow, engineering trade-offs, scalability/privacy reasoning.
   - E.g. for HR/Placement: focus on personal accountability, STAR clarity, measurable impact.
   - E.g. for Debate/GD: focus on decisive stance, causal proof, counter-argument rebuttal.
3. Do NOT repeat raw benchmark labels that already appear in telemetry cards unless explaining WHY it matters for {role_label}.
4. Understand phonetic STT typos cleanly from context (e.g. 'Pani Darpan'->'VaniDarpan', 'postpaid sequel'->'PostgreSQL', 'face Smash'->'FaceMesh', 'brock'->'Groq').
5. If Language Mode is "hi-IN", respond naturally in clear Hindi-friendly Hinglish.
6. Set "confidence_score" honestly (cap below 55 if WPM=0 or fewer than 8 words).
7. Output strict JSON with NO markdown code fences matching this schema:
{{
  "summary": "1-2 sentence role-calibrated synthesis mentioning what the speaker actually covered and their clearest growth lever",
  "strengths": ["2-3 specific strengths quoting or referencing actual ideas/signals from this session for {role_label}"],
  "improvements": ["2-3 specific, role-tailored upgrades citing what to tighten or add to THIS response"],
  "confidence_score": 78,
  "role_specific_tips": ["2 advanced techniques specific to {role_label} tailored to this speaker's delivery"]
}}
"""


def _build_profile_section(user_profile: Optional[Dict[str, Any]]) -> str:
    if not user_profile:
        return ""
    lines = ["\nSPEAKER PROFILE & PRACTICE HISTORY:"]
    if user_profile.get("name"):
        lines.append(f"- Speaker Name: {user_profile['name']}")
    if user_profile.get("account_track"):
        lines.append(f"- Account Track: {user_profile['account_track']}")
    if user_profile.get("target_role"):
        lines.append(f"- Target Role: {user_profile['target_role']}")
    if user_profile.get("skill_level"):
        lines.append(f"- Comfort Level: {user_profile['skill_level']}")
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


def _format_coach_prompt(
    eye_contact: float,
    posture: float,
    wpm: float,
    fillers: int,
    duration: int,
    transcript: str,
    role: str,
    context: str,
    user_profile: Optional[Dict[str, Any]] = None,
    language: str = "en-IN",
    max_transcript_chars: int = 2000,
) -> str:
    target_role = (user_profile or {}).get("target_role")
    account_track = (user_profile or {}).get("account_track")
    cat = _detect_scenario_category(role, target_role=target_role, account_track=account_track)
    rubric_info = ROLE_EVALUATION_RUBRICS.get(cat, ROLE_EVALUATION_RUBRICS["general"])
    context_sec = f"\nADDITIONAL CONTEXT: {context}\n" if context else ""
    return COACH_PROMPT_TEMPLATE.format(
        role_label=rubric_info["label"],
        role_rubric=rubric_info["rubric"],
        eye_contact=eye_contact,
        posture=posture,
        wpm=wpm,
        target_eye=rubric_info["target_eye"],
        target_posture=rubric_info["target_posture"],
        wpm_range=f"{rubric_info['wpm_min']}-{rubric_info['wpm_max']}",
        fillers=fillers,
        duration_formatted=f"{duration}s ({duration // 60}m {duration % 60}s)",
        role=role,
        language=language or "en-IN",
        profile_section=_build_profile_section(user_profile),
        context_section=context_sec,
        transcript_preview=transcript[:max_transcript_chars] if transcript else "(No spoken words recorded yet)",
    )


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
    Generate executive communication feedback using multi-tier AI routing:
    Tier 1: Cloud Gemini / Groq / OpenAI (if configured in environment)
    Tier 2: Local Ollama (if running)
    Tier 3: VaniDarpan Autonomous Executive Speech Engine (VASE - Role-Calibrated Heuristic Engine)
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
    prompt = _format_coach_prompt(
        eye_contact, posture, wpm, fillers, duration, transcript, role, context, user_profile, language, max_transcript_chars=2200
    )
    data, _ = await _call_gemini_json(api_key, prompt, temperature=0.45, timeout_sec=16.0)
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
    prompt = _format_coach_prompt(
        eye_contact, posture, wpm, fillers, duration, transcript, role, context, user_profile, language, max_transcript_chars=2200
    )
    data, _ = await _call_groq_json(api_key, prompt, temperature=0.4, timeout_sec=10.0)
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
        prompt = _format_coach_prompt(
            eye_contact, posture, wpm, fillers, duration, transcript, role, context, user_profile, language, max_transcript_chars=2200
        )
        payload = {
            "model": "gpt-4o-mini",
            "messages": [
                {"role": "system", "content": "You are a domain-specific speech coach. Output strict JSON only."},
                {"role": "user", "content": prompt}
            ],
            "temperature": 0.35,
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
        prompt = _format_coach_prompt(
            eye_contact, posture, wpm, fillers, duration, transcript, role, context, user_profile, language, max_transcript_chars=1500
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



_SIGNAL_STOPWORDS = {
    "this", "that", "with", "from", "they", "them", "their", "have", "been", "were", "will",
    "would", "could", "should", "about", "there", "these", "those", "which", "where", "when",
    "what", "into", "over", "also", "then", "than", "very", "just", "some", "more", "most",
    "like", "basically", "actually", "really", "well", "good", "make", "made", "such", "many",
    "each", "every", "here", "today", "hello", "everyone", "thank", "thanks", "welcome", "please",
    "talk", "talking", "speak", "speaking", "session", "practice", "topic",
    "across", "during", "because", "while", "though", "although", "since", "using", "through",
    "around", "before", "after", "under", "between", "within", "without", "among", "against",
    "first", "second", "third", "high", "three", "percent",
}


def _extract_transcript_signals(transcript: str) -> Dict[str, Any]:
    """Extract real linguistic evidence from spoken speech so feedback never relies on boilerplate."""
    repaired = _repair_stt_transcript(transcript)
    raw_words = [w for w in re.findall(r'\b[a-zA-Z][a-zA-Z0-9-]*\b', repaired.lower()) if len(w) >= 2]
    content_counts: Dict[str, int] = {}
    for w in raw_words:
        if len(w) >= 4 and w not in _SIGNAL_STOPWORDS and not w.isdigit():
            content_counts[w] = content_counts.get(w, 0) + 1
    top_terms = [k for k, _ in sorted(content_counts.items(), key=lambda kv: (-kv[1], kv[0]))[:4]]
    low = repaired.lower()
    return {
        "repaired": repaired,
        "word_count": len(re.findall(r'\b\w+\b', repaired)),
        "top_terms": top_terms,
        "has_numbers": bool(re.search(r'\b\d+(?:\.\d+)?%?(?:\s*(?:ms|sec|seconds|minutes|hrs|hours|users|students|people|times|x|lakhs|crores|k|m))?\b', low)),
        "has_examples": bool(re.search(r'\b(for example|for instance|such as|consider|imagine|specifically|case study|real world|real-world)\b', low)),
        "has_reasoning": bool(re.search(r'\b(because|therefore|however|consequently|instead|trade-?off|whereas|although|even though|so that|while)\b', low)),
        "has_ownership": bool(re.search(r'\b(i built|i led|i designed|i created|i solved|i managed|i handled|my role|my responsibility|we delivered)\b', low)),
        "has_counter": bool(re.search(r'\b(however|although|on the other hand|critics|even if|despite|counter|opposing)\b', low)),
        "has_engagement": ("?" in repaired) or bool(re.search(r'\b(notice|imagine|think about|ask yourself|let us|consider why|students|audience)\b', low)),
    }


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
    Role-calibrated, transcript-grounded heuristic evaluator when cloud LLMs are unavailable.
    """
    profile = user_profile or {}
    category = _detect_scenario_category(
        role,
        target_role=profile.get("target_role"),
        account_track=profile.get("account_track"),
    )
    rubric = ROLE_EVALUATION_RUBRICS.get(category, ROLE_EVALUATION_RUBRICS["general"])
    role_label = rubric["label"]
    wpm_min, wpm_max = rubric["wpm_min"], rubric["wpm_max"]
    target_eye, target_posture = rubric["target_eye"], rubric["target_posture"]

    signals = _extract_transcript_signals(transcript)
    word_count = signals["word_count"]
    top_terms = signals["top_terms"]
    terms_phrase = ", ".join(f"'{t}'" for t in top_terms[:3])

    from audio_utils import detect_filler_words, generate_confidence_score
    matched_fillers = detect_filler_words(transcript)
    detected_fillers = [item["word"] for item in matched_fillers]

    strengths: List[str] = []
    improvements: List[str] = []

    # 1. Transcript content & role structure assessment first (unique to what was said & role!)
    if word_count < 8 or wpm <= 0:
        improvements.append(
            f"Only {word_count} spoken word(s) reached transcription on '{role}'. Speak clearly near the mic for 20+ seconds to score {role_label}."
        )
    else:
        if top_terms:
            if category == "educator":
                if signals["has_examples"] or signals["has_engagement"]:
                    strengths.append(f"Anchored lecture concepts ({terms_phrase}) with relatable framing suited for classroom comprehension.")
                else:
                    improvements.append(f"When teaching {terms_phrase}, insert one quick everyday analogy or student check-in question before defining details.")
            elif category == "technical":
                if signals["has_reasoning"] or signals["has_numbers"]:
                    strengths.append(f"Explained technical ideas around {terms_phrase} with cause-and-effect architecture logic rather than isolated buzzwords.")
                else:
                    improvements.append(f"For '{role}', go beyond naming {terms_phrase} — state ONE explicit engineering trade-off (latency, cost, or failure handling).")
            elif category == "interview":
                if signals["has_ownership"] or signals["has_numbers"]:
                    strengths.append(f"Demonstrated direct ownership around {terms_phrase} rather than passive background narration.")
                else:
                    improvements.append(f"In HR evaluation for '{role}', convert general references to {terms_phrase} into STAR format showing YOUR action and one measurable outcome.")
            elif category == "debate":
                if signals["has_counter"] or signals["has_reasoning"]:
                    strengths.append(f"Built reasoned argumentation across {terms_phrase} using causal or contrasting transition markers.")
                else:
                    improvements.append(f"Strengthen your stance on '{role}' by explicitly addressing the strongest counter-argument before proving why {top_terms[0]} prevails.")
            elif category == "pitch":
                if signals["has_numbers"] or signals["has_reasoning"]:
                    strengths.append(f"Grounded your value story around {terms_phrase} with concrete reasoning or proof signals.")
                else:
                    improvements.append(f"Pair your pitch narrative ({terms_phrase}) with one quantified learner/user friction metric and end on an explicit closing ask.")
            elif category == "leadership":
                if signals["has_reasoning"] or signals["has_ownership"]:
                    strengths.append(f"Communicated strategic alignment around {terms_phrase} with clear ownership cues.")
                else:
                    improvements.append(f"Open '{role}' with your bottom-line priority first, then assign clear risks or next-step owners across {terms_phrase}.")
            elif category == "speaking":
                if signals["has_engagement"] or signals["has_examples"]:
                    strengths.append(f"Connected '{role}' themes ({terms_phrase}) using audience-facing imagery and engaging framing.")
                else:
                    improvements.append(f"Open '{role}' with a vivid question or contrast on {top_terms[0]} before walking into your main three takeaways.")
            else:
                if signals["has_examples"] or signals["has_reasoning"]:
                    strengths.append(f"Structured ideas on {terms_phrase} using clear supporting reasoning.")
                else:
                    improvements.append(f"Illustrate {terms_phrase} with one real example so listeners immediately grasp your central point.")

        # 2. Articulation & fillers calibrated cleanly
        if filler_count == 0 and word_count >= 15:
            strengths.append(f"Crisp verbal discipline across {word_count} spoken words with zero detected filler crutches.")
        elif filler_count > 2:
            sample = f" ({', '.join(repr(x) for x in detected_fillers[:3])})" if detected_fillers else ""
            improvements.append(f"Cut {filler_count} hesitation crutches{sample} detected in '{role}' by holding a calm 1-second silent pause between points.")

    # 3. Role-calibrated pacing evaluation (NO universal interview WPM string!)
    if word_count >= 8 and wpm > 0:
        if wpm_min <= wpm <= wpm_max:
            strengths.append(f"Well-calibrated {wpm:.0f} WPM pace right inside the {wpm_min}-{wpm_max} WPM target for {role_label}.")
        elif wpm < wpm_min:
            improvements.append(f"Measured pace was {wpm:.0f} WPM (role sweet spot: {wpm_min}-{wpm_max} WPM for {role_label}). Trim long mid-sentence pauses to maintain momentum.")
        else:
            improvements.append(f"Rapid delivery at {wpm:.0f} WPM vs {wpm_min}-{wpm_max} WPM ideal for {role_label}. Pause briefly after core claims so listeners retain details.")

    # 4. Role-calibrated gaze & posture (only cite as strength or gap once)
    if eye_contact_pct >= target_eye and len(strengths) < 3:
        strengths.append(f"Strong lens connection ({eye_contact_pct:.0f}% vs {target_eye}%+ benchmark) built trust during your {category} delivery.")
    elif eye_contact_pct < target_eye:
        improvements.append(f"Hold direct camera focus (recorded {eye_contact_pct:.0f}% vs {target_eye}%+ target for {role_label}); place cue notes right next to the webcam.")

    if posture_score >= target_posture and len(strengths) < 3:
        strengths.append(f"Steady upright alignment ({posture_score:.0f}%) supported breath projection throughout '{role}'.")
    elif posture_score < target_posture and len(improvements) < 3:
        improvements.append(f"Raise camera framing slightly and square shoulders (posture {posture_score:.0f}% vs {target_posture}%+ goal) for stronger room presence.")

    # Guarantee concise role-specific non-generic entries if list still < 2
    if not strengths:
        strengths.append(f"Completed active {duration}s practice calibrated against the {role_label} evaluation criteria.")
    if not improvements:
        improvements.append(rubric["tips"][0])

    composite_score = generate_confidence_score(
        eye_contact_percentage=eye_contact_pct,
        wpm=wpm,
        filler_words_count=filler_count,
        duration_seconds=max(1, duration),
        posture_score=posture_score,
        word_count=word_count,
    )

    candidate_name = profile.get("name")
    past_count = profile.get("total_sessions", 0)
    conf_delta = profile.get("confidence_delta")
    eye_delta = profile.get("eye_delta")
    name_prefix = f"{candidate_name}, " if candidate_name else ""

    if past_count > 0 and conf_delta is not None:
        if conf_delta >= 4:
            strengths.insert(0, f"Upward trajectory in {role_label}: score rose +{conf_delta:.0f}% over your previous run (Session #{past_count + 1}).")
        elif conf_delta <= -5:
            improvements.insert(0, f"Score dipped {abs(conf_delta):.0f}% vs last run — anchor your opening 15 seconds on '{role}' with steady gaze.")
    if past_count > 0 and eye_delta is not None and eye_delta >= 5 and len(strengths) < 3:
        strengths.append(f"Visual improvement (+{eye_delta:.0f}% camera focus gain vs your prior session).")

    if language == "hi-IN":
        if composite_score >= 75:
            strengths.append("हिन्दी/Hinglish delivery में आत्मविश्वास और विषय पर पकड़ साफ़ दिखी।")
        else:
            improvements.append("हिन्दी में बोलते समय मुख्य बिंदुओं के बीच 1 सेकंड का शांत विराम (pause) लें ताकि प्रवाह और स्पष्ट बने।")

    trend_note = ""
    if past_count > 0 and conf_delta is not None:
        trend_note = f" ({conf_delta:+.0f}% vs last run across {past_count + 1} sessions)"

    topic_note = f" covering {terms_phrase}" if top_terms else ""
    if word_count < 8 or wpm <= 0:
        summary = f"{name_prefix}completed a visual presence audit on '{role}' ({eye_contact_pct:.0f}% gaze, {posture_score:.0f}% posture){trend_note}; check mic signal and speak 20+ seconds for full {role_label} scoring."
    elif composite_score >= 82:
        summary = f"{name_prefix}strong {role_label} run on '{role}'{topic_note}{trend_note} — {wpm:.0f} WPM pace and {eye_contact_pct:.0f}% gaze projected authority."
    elif composite_score >= 68:
        summary = f"{name_prefix}solid {role_label} attempt on '{role}'{topic_note}{trend_note}. Tightening {role_label} structure and hitting {wpm_min}-{wpm_max} WPM will lift you into top tier."
    else:
        summary = f"{name_prefix}foundational {role_label} run on '{role}'{topic_note}{trend_note}. Focus on {target_eye}%+ camera focus and sharper {category} framing next round."

    role_tips = list(rubric["tips"])
    if top_terms and category in ("technical", "educator", "debate", "pitch"):
        role_tips[0] = f"{role_tips[0]} (Apply this directly when discussing {top_terms[0]}.)"

    return {
        "summary": summary,
        "strengths": strengths[:3],
        "improvements": improvements[:3],
        "confidence_score": composite_score,
        "role_specific_tips": role_tips[:2],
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
    target_role: Optional[str] = None,
    account_track: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Interprets live STT transcript (fixing phonetic mishears & grammar glitches),
    elevates it specifically for the practiced topic & role track, and generates tailored
    vocabulary and tactical model phrasing with zero unrelated hardcoded examples.
    """
    clean_text = (transcript or "").strip()
    category = _detect_scenario_category(topic, target_role=target_role, account_track=account_track)
    rubric = ROLE_EVALUATION_RUBRICS.get(category, ROLE_EVALUATION_RUBRICS["general"])
    NEUTRAL_STRUCTURAL_POWER = {
        "educator": [
            {"phrase": "Think of this through a simple analogy first…", "use": "Building intuitive clarity before formulas or theory"},
            {"phrase": "Notice why step two depends on step one…", "use": "Scaffolding difficult concepts calmly for students"},
            {"phrase": "In a practical classroom or industry setting…", "use": "Grounding theory in memorable real-world relevance"},
            {"phrase": "Take one moment to reflect on this core question…", "use": "Holding audience engagement cleanly"},
        ],
        "leadership": [
            {"phrase": "The bottom-line decision here is…", "use": "Opening executive updates with clarity"},
            {"phrase": "Across engineering and operations timelines…", "use": "Aligning stakeholders around shared milestones"},
            {"phrase": "To mitigate the primary execution risk…", "use": "Showing proactive ownership of constraints"},
            {"phrase": "Our immediate action owner and next checkpoint…", "use": "Closing meetings with decisive accountability"},
        ],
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
    prompt = f"""You are a specialist Communication & Domain Coach on VaniDarpan.
Analyze the speaker's live-recorded transcript below strictly through their practiced role track:
TOPIC: "{topic}"
ROLE TRACK: {rubric["label"]} ({category})
SPEAKER TARGET ROLE: {target_role or "Not specified"} ({account_track or "General track"})
ROLE EVALUATION RUBRIC: {rubric["rubric"]}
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
    if category == "educator":
        enhanced = (
            f"{upgraded} Anchoring this explanation on \"{topic}\" with an intuitive everyday analogy first, followed by one interactive takeaway question, builds unmistakable classroom authority."
        )
    elif category == "leadership":
        enhanced = (
            f"{upgraded} Stating the bottom-line priority upfront, weighing key execution risks across teams, and naming a clear next milestone gives stakeholders immediate confidence."
        )
    elif category == "technical":
        enhanced = (
            f"{upgraded} Highlighting how each architectural layer works together—and why latency, reliability, or privacy shaped those trade-offs—turns a feature summary into a crisp technical defense."
        )
    elif category == "debate":
        enhanced = (
            f"{upgraded} Pairing this contention on \"{topic}\" with one real-world precedent and addressing the strongest counter-view makes your rebuttal stand out."
        )
    elif category == "interview":
        enhanced = (
            f"{upgraded} Emphasizing personal ownership, the decisions behind your actions, and one measurable result elevates this answer for placement or HR evaluators."
        )
    elif category == "speaking":
        enhanced = (
            f"{upgraded} Opening \"{topic}\" with steady camera focus and pausing one full second before your closing line amplifies stage resonance."
        )
    elif category == "pitch":
        enhanced = (
            f"{upgraded} Leading immediately with the user friction and closing with concrete proof or pilot milestones makes your pitch persuasive."
        )
    else:
        enhanced = (
            f"{upgraded} Structuring \"{topic}\" around two concrete points with calm transitions ensures listeners retain your core message."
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
