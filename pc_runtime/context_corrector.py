"""Confidence-Gated Contextual & Phonetic Transcript Corrector (<2ms).

Zero hardcoded typo whac-a-mole:
- Uses live `WorldState` vocabulary (open apps, open window titles, browser tabs,
  installed PC apps, core sites, and user-taught corrections).
- Performs Arabic orthographic normalization + Arabic->Latin consonant-skeleton
  matching + normalized edit similarity.
- Applies a replacement ONLY when similarity >= threshold AND margin over runner-up
  is unambiguous — otherwise keeps the original transcript untouched so Opus receives
  honest ground truth.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any

from .world_state import (
    BILINGUAL_APP_ALIASES,
    WorldState,
    ar_to_latin_phonetic,
    consonant_skeleton,
    normalize_text,
    similarity,
)

# Canonical technical/domain vocabulary that Whisper frequently misspells in Saudi Arabic
DOMAIN_CANONICAL_TERMS: dict[str, tuple[str, ...]] = {
    "قيت هب": ("github", "git hub", "قيت هب", "جيت هب", "قيتهاب", "قيتهوب"),
    "يوتيوب": ("youtube", "يوتيوب", "اليوتيوب"),
    "قوقل": ("google", "قوقل", "جوجل"),
    "كروم": ("chrome", "كروم", "قوقل كروم"),
    "بلندر": ("blender", "بلندر"),
    "في اس كود": ("vscode", "vs code", "في اس كود"),
    "ديسكورد": ("discord", "ديسكورد", "دسكورد"),
    "سبوتيفاي": ("spotify", "سبوتيفاي"),
    "الماوس": ("mouse", "الماوس", "ماوس", "المؤشر"),
    "الفيديو": ("video", "الفيديو", "فيديو", "المقطع"),
    "التنزيلات": ("downloads", "التنزيلات", "التحميلات"),
    "ملفاتي": ("explorer", "ملفاتي", "مستكشف الملفات"),
}

# Common Arabic function words that must NEVER be rewritten into app/site names!
_PROTECTED_AR_STOPWORDS = {
    normalize_text(w)
    for w in (
        "افتح", "شغل", "وقف", "ارخ", "ارفع", "اكتم", "فك", "اخف", "اخفي", "طلع", "اظهر",
        "لا", "مو", "مب", "بدون", "في", "على", "علي", "عن", "من", "الى", "الي", "لي", "حق", "حقت",
        "هذا", "هذي", "الثاني", "الاول", "تسمعني", "معي", "وش", "تسوي", "صار", "وين",
        "صوت", "مقطع", "فيديو", "الماوس", "الشاشة", "التبويب", "الصفحة", "البرنامج", "تطبيق",
        "قفل", "سكر", "اقفل", "ارجع", "رجعني", "انزل", "اطلع", "اكتب", "ابحث", "دور",
        "الغي", "انهي", "المكالمة", "خش", "روح", "رح", "ادخل", "وديني", "علمني", "ابي",
        "خله", "يكمل", "الحين", "شوي", "شويه", "بسرعة", "بس", "ايه", "ايوه", "تمام", "طيب",
        "هل", "مثبت", "موجود", "عندي", "غيره", "اقصد", "قصدي", "ثاني",
    )
}


@dataclass(slots=True)
class CorrectionEdit:
    span: str
    replacement: str
    score: float
    reason: str


@dataclass(slots=True)
class CorrectionResult:
    original: str
    corrected: str
    edits: list[CorrectionEdit] = field(default_factory=list)
    confidence: float = 1.0
    elapsed_ms: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        return {
            "original": self.original,
            "corrected": self.corrected,
            "edits": [
                {"span": e.span, "replacement": e.replacement, "score": round(e.score, 3), "reason": e.reason}
                for e in self.edits
            ],
            "confidence": round(self.confidence, 3),
            "elapsed_ms": round(self.elapsed_ms, 3),
        }


class ContextCorrector:
    """Fast (<2ms) confidence-gated phonetic + contextual ASR transcript corrector."""

    def __init__(self, world: WorldState | None = None) -> None:
        self.world = world
        self._static_vocab: list[tuple[str, str, str]] = []  # (canonical, norm, skeleton)
        self._cached_vocab_version: int = -1
        self._cached_vocab: list[tuple[str, str, str]] = []
        self._exact_norm_set: set[str] = set()
        self._build_static_vocab()

    def _build_static_vocab(self) -> None:
        seen: set[str] = set()
        for canon, variants in DOMAIN_CANONICAL_TERMS.items():
            for v in (canon, *variants):
                nv = normalize_text(v)
                sk = consonant_skeleton(nv)
                key = f"{canon}|{nv}"
                if nv and key not in seen:
                    seen.add(key)
                    self._static_vocab.append((canon, nv, sk))
        for _k, aliases in BILINGUAL_APP_ALIASES.items():
            canon = aliases[0]
            for al in aliases:
                nv = normalize_text(al)
                sk = consonant_skeleton(nv)
                key = f"{canon}|{nv}"
                if nv and key not in seen:
                    seen.add(key)
                    self._static_vocab.append((canon, nv, sk))
        self._cached_vocab = list(self._static_vocab)
        self._exact_norm_set = {nv for _, nv, _ in self._cached_vocab} | {
            normalize_text(c) for c, _, _ in self._cached_vocab
        }

    def _dynamic_vocab(self) -> tuple[list[tuple[str, str, str]], set[str]]:
        if self.world is None:
            return self._cached_vocab, self._exact_norm_set
        ver = getattr(self.world, "_version", 0)
        if ver == self._cached_vocab_version:
            return self._cached_vocab, self._exact_norm_set
        vocab = list(self._static_vocab)
        exact = {nv for _, nv, _ in vocab} | {normalize_text(c) for c, _, _ in vocab}
        for term in self.world.hotwords_for_asr(max_terms=20):
            nt = normalize_text(term)
            if len(nt) >= 3:
                vocab.append((term, nt, consonant_skeleton(nt)))
                exact.add(nt)
        self._cached_vocab = vocab
        self._exact_norm_set = exact
        self._cached_vocab_version = ver
        return vocab, exact

    def correct(self, text: str) -> CorrectionResult:
        t0 = time.perf_counter()
        raw = " ".join((text or "").split()).strip()
        if not raw:
            return CorrectionResult(original="", corrected="", elapsed_ms=0.0)

        # 1. Exact user-taught correction memory first
        norm_full = normalize_text(raw)
        if self.world is not None:
            mem = self.world.get_user_corrections()
            if norm_full in mem:
                rep = mem[norm_full]
                return CorrectionResult(
                    original=raw,
                    corrected=rep,
                    edits=[CorrectionEdit(raw, rep, 1.0, "user_memory")],
                    confidence=1.0,
                    elapsed_ms=(time.perf_counter() - t0) * 1000.0,
                )

        tokens = raw.split()
        edits: list[CorrectionEdit] = []
        vocab, exact_set = self._dynamic_vocab()
        out_tokens: list[str] = []

        i = 0
        while i < len(tokens):
            # Try bigram then unigram phonetic correction (e.g., "قيت هوب" or "قتهب" -> "قيت هب")
            matched_len = 0
            best_replacement = ""
            best_score = 0.0
            best_reason = ""

            for span_len in (2, 1):
                if i + span_len > len(tokens):
                    continue
                span_raw = " ".join(tokens[i : i + span_len])
                span_norm = normalize_text(span_raw)
                if not span_norm or len(span_norm) < 3:
                    continue
                # Never overwrite protected Arabic verbs/stopwords!
                if span_len == 1 and span_norm in _PROTECTED_AR_STOPWORDS:
                    continue
                if span_len == 2 and any(normalize_text(tok) in _PROTECTED_AR_STOPWORDS for tok in tokens[i : i + 2]):
                    continue

                # Check user memory on span
                if self.world is not None:
                    mem = self.world.get_user_corrections()
                    if span_norm in mem:
                        matched_len = span_len
                        best_replacement = mem[span_norm]
                        best_score = 1.0
                        best_reason = "user_memory"
                        break

                # O(1) skip if already an exact canonical match
                if span_norm in exact_set:
                    break

                span_skel = consonant_skeleton(span_norm)
                span_lat = ar_to_latin_phonetic(span_norm)

                # Score against vocab using phonetic similarity (strict confidence gate!)
                top1 = ("", 0.0)
                top2 = ("", 0.0)
                for canon, nv, sk in vocab:
                    if abs(len(nv) - len(span_norm)) > max(3, len(span_norm) // 2):
                        continue
                    s_direct = similarity(span_norm, nv)
                    s_lat = similarity(span_lat, ar_to_latin_phonetic(nv))
                    s_skel = similarity(span_skel, sk) if (len(span_skel) >= 3 and len(sk) >= 3) else 0.0
                    # Weighted phonetic score
                    score = max(s_direct, 0.85 * s_lat, 0.90 * s_skel if abs(len(span_skel) - len(sk)) <= 1 else 0.0)
                    if canon == top1[0]:
                        if score > top1[1]:
                            top1 = (canon, score)
                    elif score > top1[1]:
                        top2 = top1
                        top1 = (canon, score)
                    elif score > top2[1] and canon != top1[0]:
                        top2 = (canon, score)

                margin = top1[1] - top2[1]
                if top1[1] >= 0.84 and (margin >= 0.07 or top1[1] >= 0.93):
                    matched_len = span_len
                    best_replacement = top1[0]
                    best_score = top1[1]
                    best_reason = "phonetic_context"
                    break

            if matched_len > 0 and normalize_text(best_replacement) != normalize_text(" ".join(tokens[i : i + matched_len])):
                span_raw = " ".join(tokens[i : i + matched_len])
                out_tokens.append(best_replacement)
                edits.append(CorrectionEdit(span_raw, best_replacement, best_score, best_reason))
                i += matched_len
            else:
                out_tokens.append(tokens[i])
                i += 1

        corrected = " ".join(out_tokens)
        conf = min((e.score for e in edits), default=1.0)
        return CorrectionResult(
            original=raw,
            corrected=corrected,
            edits=edits,
            confidence=conf,
            elapsed_ms=(time.perf_counter() - t0) * 1000.0,
        )
