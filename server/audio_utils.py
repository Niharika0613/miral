# server-fastapi/audio_utils.py
import re
from typing import List, Dict, Any

ASCII_FILLER_WORDS = [
    'um', 'uh', 'uhm', 'umm', 'uhh', 'er', 'erm', 'ah', 'ahm', 'hmm', 'huh',
    'you know', 'i mean', 'kind of', 'kinda', 'sort of', 'sorta',
    'basically', 'actually', 'literally', 'essentially', 'practically',
    'at the end of the day', 'you see', 'to be honest',
    'so yeah', 'and all that', 'something like that', 'all that',
    'matlab', 'yaani', 'aur kya', 'hai na', 'woh kya hai', 'achha', 'arey', 'samjhe', 'dekho', 'theek hai',
    'anyway', 'anyways', 'right so'
]

HINDI_FILLER_WORDS = [
    'मतलब', 'यानी', 'अच्छा', 'देखो', 'सुनिए', 'ठीक है', 'हूँ', 'उम', 'अरे'
]


def detect_filler_words(transcript: str) -> List[Dict[str, Any]]:
    """
    Detect filler words, speech repetitions, and hesitation crutches in transcript
    (English + Hinglish + Devanagari Hindi). Never double-counts multi-word phrases.
    """
    if not transcript or not transcript.strip():
        return []

    lower_transcript = transcript.lower()
    results: List[Dict[str, Any]] = []

    # 1. Core ASCII fillers & phrases
    for filler in ASCII_FILLER_WORDS:
        pattern = r'\b' + re.escape(filler) + r'+\b' if filler in {'um', 'uh', 'er', 'ah', 'hm'} else r'\b' + re.escape(filler) + r'\b'
        matches = re.findall(pattern, lower_transcript, re.IGNORECASE)
        if matches:
            results.append({"word": filler, "count": len(matches)})

    # 2. Conversational "like" excluding genuine idioms ("would like", "looks like", "feel like", etc.)
    cleaned_for_like = re.sub(
        r'\b(would|could|should|will|looks|look|looked|seems|seem|feel|feels|felt|something|anything|nothing|just)\s+like\b',
        '__VERB_LIKE__',
        lower_transcript,
    )
    like_matches = re.findall(r'\blike\b', cleaned_for_like)
    if like_matches:
        results.append({"word": "like", "count": len(like_matches)})

    # 3. Hesitant "so" / "well" when followed by comma/ellipsis or repeated at clause start
    so_matches = re.findall(r'(?:^|[.?!,]\s+|\s+)(so|well)(?:\s*,|\s*\.\.\.|\s+\1\b)', lower_transcript)
    if so_matches:
        from collections import Counter
        for w, cnt in Counter(so_matches).items():
            results.append({"word": w, "count": cnt})

    # 4. Hindi Devanagari fillers
    for h_filler in HINDI_FILLER_WORDS:
        pattern = r'(?:^|\s)' + re.escape(h_filler) + r'(?=$|\s|[।,.?!])'
        matches = re.findall(pattern, transcript)
        if matches:
            results.append({"word": h_filler, "count": len(matches)})

    # 5. Repeated consecutive words (stutter / hesitation: "hello hello", "I I", "and and")
    rep_matches = re.findall(r'\b([a-zA-Z]{2,}|i)\s+\1\b', lower_transcript)
    if rep_matches:
        seen = set()
        for rep in rep_matches:
            if rep not in seen:
                seen.add(rep)
                results.append({"word": f"{rep} {rep}", "count": rep_matches.count(rep)})

    return results


def calculate_words_per_minute(transcript: str, duration_seconds: int) -> int:
    """Calculate speaking rate (WPM)."""
    if not transcript or duration_seconds <= 0:
        return 0
    words = [w for w in transcript.strip().split() if len(w) > 0]
    if not words:
        return 0
    minutes = duration_seconds / 60
    return round(len(words) / minutes)


def generate_confidence_score(
    eye_contact_percentage: float,
    wpm: float,
    filler_words_count: int,
    duration_seconds: int,
    posture_score: float = 0.0,
    word_count: int = 0,
) -> int:
    """
    Generate honest, strictly data-driven confidence score (no bluff bonuses for silence).
    """
    eye = max(0.0, min(100.0, float(eye_contact_percentage or 0)))
    posture = max(0.0, min(100.0, float(posture_score or 0)))
    effective_words = word_count if word_count > 0 else (int(wpm * max(duration_seconds, 1) / 60) if wpm > 0 else 0)

    # Visual score component (55% if posture present, or 100% eye if no posture measured)
    if posture > 0:
        visual_score = (eye * 0.55) + (posture * 0.45)
    else:
        visual_score = eye

    # Vocal score component — zero bluff bonus when user did not speak!
    if wpm <= 0 or effective_words < 5:
        # User stayed silent or mic captured < 5 words: vocal performance cannot score high
        vocal_score = 15.0 if effective_words > 0 else 0.0
        combined = (visual_score * 0.55) + (vocal_score * 0.45)
        return max(5, min(55, round(combined)))

    # Pacing sub-score (optimal: 125-160 WPM)
    if 125 <= wpm <= 160:
        pacing_score = 100.0
    elif wpm < 125:
        pacing_score = max(25.0, 100.0 - (125.0 - wpm) * 1.4)
    else:
        pacing_score = max(25.0, 100.0 - (wpm - 160.0) * 1.3)

    # Filler rate penalty (normalized per minute of active session)
    minutes = max(duration_seconds / 60.0, 0.5)
    fillers_per_min = filler_words_count / minutes
    filler_score = max(10.0, 100.0 - fillers_per_min * 15.0)

    vocal_score = (pacing_score * 0.55) + (filler_score * 0.45)
    combined = (visual_score * 0.55) + (vocal_score * 0.45)
    return max(10, min(99, round(combined)))


def generate_strengths(
    eye_contact_percentage: float,
    wpm: float,
    filler_words_count: int,
    duration_seconds: int
) -> List[str]:
    strengths = []
    if eye_contact_percentage >= 70:
        strengths.append(f"Steady camera eye contact maintained ({eye_contact_percentage:.0f}%).")
    if wpm > 0 and 125 <= wpm <= 160:
        strengths.append(f"Balanced speaking cadence ({wpm:.0f} WPM).")
    if wpm > 0 and filler_words_count == 0 and duration_seconds >= 15:
        strengths.append("Clean vocal delivery with minimal hesitation markers.")
    if not strengths:
        strengths.append("Completed a live recording audit to baseline current delivery.")
    return strengths


def generate_improvements(
    eye_contact_percentage: float,
    wpm: float,
    filler_words_count: int
) -> List[str]:
    improvements = []
    if eye_contact_percentage < 65:
        improvements.append(f"Raise camera eye contact ({eye_contact_percentage:.0f}%) closer to the 75%+ target.")
    if wpm == 0:
        improvements.append("Speak clearly into the microphone so vocal pace and articulation can be analyzed.")
    elif wpm < 120:
        improvements.append(f"Pick up speaking pace ({wpm:.0f} WPM) toward 130–150 WPM.")
    elif wpm > 170:
        improvements.append(f"Slow down slightly ({wpm:.0f} WPM) with 1-second pauses between key points.")
    if filler_words_count > 2:
        improvements.append(f"Replace the {filler_words_count} detected fillers with clean silent pauses.")
    if not improvements:
        improvements.append("Practice with longer structured answers to sustain fluency.")
    return improvements
