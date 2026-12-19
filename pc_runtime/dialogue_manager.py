"""True Concurrent Full-Duplex Dialogue & Priority Intent Manager (<5ms local routing).

Connects directly to PriorityEventBus, WorldState, ContextCorrector, PlanExecutor,
and NaayfSpeaker so every utterance is classified and routed on the right lane:
- P0 EMERGENCY (`انهي المكالمة`, `اقفل المكالمة`): stops the call cleanly.
- P1 MEDIA_INTERRUPT (`لا، وقف الفيديو`, `وقف الفيديو`, `ارخ صوت الفيديو`, `ارفع صوت الفيديو`,
  `اكتم الصوت`, `فك الكتم`): executes IMMEDIATELY (<10-20ms) via CDP/SMTC/WASAPI in parallel
  without closing the call or waiting on any slow task!
- P2 TASK_CANCEL (`وقف`, `الغي`, `لا لا`, `خلاص بس`): cancels ONLY active task (`Level-1`),
  keeps call, mic, and context alive!
- P3 SIDE_QUERY (`تسمعني؟`, `انت معي؟`, `وش تسوي؟`, `وين وصلت؟`): replies IMMEDIATELY
  on a parallel side-channel while active tasks keep running untouched!
- P4 NEGATED_ACTION (`لا تفتح قيت هب`, `لا تشغل الفيديو`): refuses action truthfully,
  cancels if that target was currently launching, never executes negated commands!
- P4 MODIFY / FOLLOW-UP:
  * Contrast replacement (`لا مو هذا، افتح الثاني`, `لا، افتح كروم`)
  * Active-task extension (`شغل فيديو عبدالله ريفيوز` while YouTube is opening/open)
- P5 ACTION: Verified real PC control (`open_url`, `youtube_play`, `open_folder`, `open_app`,
  `browser_tabs`, `browser_close_tab`, `browser_history`, `cursor`, `close_window`, `overlay_clear`).
- ESCALATION TO OPUS: Any complex, multi-step, coding, low-confidence, or user-screenshot-attached
  request emits `escalation.needed` with compact `WorldState.context_delta()` — preserving Opus's
  full intelligence with ZERO unnecessary screenshots!
"""

from __future__ import annotations

import asyncio
import uuid
import weakref
import re
import time
from collections import deque
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any

from .cloud_bridge import ParallelCloudBridge
from .context_corrector import ContextCorrector, CorrectionResult
from .event_bus import (
    CancellationToken,
    EpochController,
    EventPriority,
    PriorityEventBus,
    RuntimeEvent,
    TaskCancelledError,
)
from .plan_executor import KNOWN_FOLDERS, SITE_URLS, PlanExecutor
from .semantic_router import DiscourseContext, SemanticMatch, SemanticRouter
from .world_state import WorldState, normalize_text

# Site keyword mappings (normalized Arabic + English)
_SITE_KEYWORDS: dict[str, str] = {
    "يوتيوب": "youtube", "اليوتيوب": "youtube", "youtube": "youtube", "yt": "youtube",
    "قيت هب": "github", "جيت هب": "github", "قيتهاب": "github", "قيتهوب": "github",
    "قت هب": "github", "قتهب": "github", "github": "github", "git hub": "github",
    "قوقل": "google", "جوجل": "google", "google": "google",
    "تويتر": "x", "اكس": "x", "منصه اكس": "x", "twitter": "x",
    "ريديت": "reddit", "reddit": "reddit",
    "تشات جي بي تي": "chatgpt", "شات جي بي تي": "chatgpt", "chatgpt": "chatgpt",
    "كلود": "claude", "claude": "claude",
    "انستقرام": "instagram", "انستا": "instagram", "instagram": "instagram",
    "تيك توك": "tiktok", "tiktok": "tiktok",
    "واتساب ويب": "whatsapp",
}

_FOLDER_KEYWORDS: dict[str, str] = {
    "ملفاتي": "home", "الملفات": "home", "مجلداتي": "home", "home": "home",
    "التنزيلات": "downloads", "تنزيلات": "downloads", "التحميلات": "downloads", "تحميلات": "downloads", "downloads": "downloads",
    "سطح المكتب": "desktop", "المكتب": "desktop", "desktop": "desktop",
    "المستندات": "documents", "مستندات": "documents", "documents": "documents",
    "الصور": "pictures", "مجلد الصور": "pictures", "صور": "pictures", "pictures": "pictures",
    "الفيديوهات": "videos", "مجلد الفيديو": "videos", "videos": "videos",
    "الموسيقي": "music", "music": "music",
}

_EMERGENCY_EXACT = {
    "انهي المكالمه", "انه المكالمه", "اقفل المكالمه", "سكر المكالمه",
    "وقف المكالمه", "اغلق المكالمه", "end call", "stop call", "hang up",
}

_TASK_CANCEL_EXACT = {
    "وقف", "توقف", "قف", "اوقف", "الغي", "الغاء", "لا لا", "خلاص وقف", "خلاص بس", "بس",
    "stop", "cancel", "abort",
}

_SIDE_QUERY_HEARING = {
    "تسمعني", "هل تسمعني", "انت تسمعني", "تسمعني الحين", "تسمعني ولا لا",
    "انت معي", "معي", "موجود", "الو", "هلا تسمعني", "can you hear me", "you there",
}

_SIDE_QUERY_STATUS = {
    "وش تسوي", "وش تسوي الحين", "وش قاعد تسوي", "وش صار", "وين وصلت",
    "خلصت", "انتهيت", "وش الوضع", "what are you doing", "status",
}

_ORDINALS: dict[str, int] = {
    "الاول": 0, "الاولي": 0, "1": 0, "واحد": 0, "first": 0,
    "الثاني": 1, "الثانيه": 1, "2": 1, "اثنين": 1, "second": 1,
    "الثالث": 2, "الثالثه": 2, "3": 2, "ثلاثه": 2, "third": 2,
    "الرابع": 3, "الرابعه": 3, "4": 3, "اربعه": 3, "fourth": 3,
}


@dataclass(slots=True)
class IntentDecision:
    lane: EventPriority
    kind: str
    confidence: float
    steps: list[dict[str, Any]] = field(default_factory=list)
    reply_ar: str = ""
    escalate: bool = False
    cancels_current: bool = False
    is_followup: bool = False
    meta: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "lane": self.lane.name,
            "kind": self.kind,
            "confidence": round(self.confidence, 3),
            "steps": self.steps,
            "reply_ar": self.reply_ar,
            "escalate": self.escalate,
            "cancels_current": self.cancels_current,
            "is_followup": self.is_followup,
            "meta": self.meta,
        }


# The exchange being handled. Tasks started for it inherit the id, so a late result still lands
# under its own question when several run at once.
_current_turn: ContextVar[str] = ContextVar("pc_runtime_turn", default="")

# Only picks the drawing; the words come from the call itself, so any tool can be described.
TOOL_ACTIVITY = (
    (r"browser|WebFetch", "browsing"),
    (r"vision|state|Read", "seeing"),
    (r"Edit|Write", "editing"),
    (r"Grep|Glob|Search", "searching"),
    (r"Bash|PowerShell", "running"),
)

# A host that has not asked for work within this long is treated as not connected.
HOST_POLL_WINDOW_S = 30.0


class DialogueManager:
    """Real-time priority intent classifier & full-duplex concurrent task orchestrator."""

    def __init__(
        self,
        *,
        bus: PriorityEventBus,
        world: WorldState,
        executor: PlanExecutor,
        corrector: ContextCorrector | None = None,
        semantic_router: SemanticRouter | None = None,
        cloud: ParallelCloudBridge | None = None,
        speaker: Any = None,
        overlay: Any = None,
        auto_cloud: bool = False,
    ) -> None:
        self.bus = bus
        self.epochs: EpochController = bus.epochs
        self.world = world
        self.executor = executor
        self.corrector = corrector or ContextCorrector(world=world)
        self.semantic = semantic_router or SemanticRouter(world=world)
        self.cloud = cloud or ParallelCloudBridge(bus=bus)
        self.auto_cloud = auto_cloud
        self.speaker = speaker
        self.overlay = overlay
        # Weak, so manager and bridge do not keep each other alive: the manager owns a large app
        # catalogue, and collecting such a cycle stalls the event loop for over 200 ms.
        on_update = weakref.WeakMethod(self._on_cloud_update)
        self.cloud.on_update = lambda *update: (handler := on_update()) and handler(*update)
        self._last_host_poll: float | None = None
        self._hearing = False

        self._active_action_task: asyncio.Task[Any] | None = None
        self._active_task_info: dict[str, Any] | None = None
        self._recent_turns: deque[dict[str, Any]] = deque(maxlen=15)
        self._last_youtube_alternatives: list[dict[str, Any]] = []
        self._last_youtube_query: str = ""
        self._last_youtube_index: int = 0
        self._last_intent: str = ""
        self._pending_escalations: deque[dict[str, Any]] = deque(maxlen=32)
        self._escalation_waiter: asyncio.Event = asyncio.Event()
        self._unsubs: list[Any] = []

        # Latency metrics recorded on the REAL path (speech_end -> first_real_action)
        self.metrics: dict[str, list[float]] = {
            "classify_ms": [],
            "correct_ms": [],
            "semantic_ms": [],
            "side_query_ms": [],
            "media_interrupt_ms": [],
            "cancel_ms": [],
            "speech_end_to_first_action_ms": [],
        }

    def attach_to_bus(self) -> None:
        # Express concurrent subscribers so high-priority events NEVER queue behind slow tasks!
        self._unsubs.append(self.bus.subscribe("asr.final", self._on_utterance_event, concurrent=True))
        for kind in ("vad.start", "asr.partial", "vad.end", "asr.empty"):
            self._unsubs.append(self.bus.subscribe(kind, self._on_hearing_event, concurrent=True))
        self._unsubs.append(self.bus.subscribe("user.text", self._on_utterance_event, concurrent=True))
        self._unsubs.append(self.bus.subscribe("user.screenshot", self._on_screenshot_event, concurrent=True))
        self._unsubs.append(self.bus.subscribe("emergency.stop", self._on_emergency_event, concurrent=True))

    def detach_from_bus(self) -> None:
        for u in self._unsubs:
            u()
        self._unsubs.clear()

    def classify(self, raw_text: str, *, has_attachment: bool = False) -> tuple[CorrectionResult, IntentDecision]:
        """Classify utterance into Priority Lane + Intent in <3ms with negation/contrast scope parsing."""
        t0 = time.perf_counter()
        corr = self.corrector.correct(raw_text)
        text = corr.corrected
        n = normalize_text(text)

        # If user explicitly attached a screenshot from the NISH pill, route directly to Opus with context!
        if has_attachment:
            dec = IntentDecision(
                lane=EventPriority.ACTION,
                kind="escalate_with_screenshot",
                confidence=1.0,
                escalate=True,
                reply_ar="وصلت اللقطة، قاعد أحللها الآن",
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        if not n:
            dec = IntentDecision(lane=EventPriority.BACKGROUND, kind="empty", confidence=1.0)
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        # 1. P0 EMERGENCY: end entire call
        if n in _EMERGENCY_EXACT or re.fullmatch(r"(?:خلاص )?(?:انهي|انه|اقفل|سكر|وقف|اغلق) المكالمه", n):
            dec = IntentDecision(
                lane=EventPriority.EMERGENCY,
                kind="end_call",
                confidence=0.99,
                reply_ar="تم، أنهيت المكالمة",
                cancels_current=True,
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        # 2. P3 SIDE_QUERY: hearing check & live status check (works even mid-task!)
        if n in _SIDE_QUERY_HEARING or re.fullmatch(r"(?:الو |هلا )?(?:انت )?تسمعني(?: الحين| الان| زين| ولا لا)?", n):
            dec = IntentDecision(
                lane=EventPriority.SIDE_QUERY,
                kind="side_query_hearing",
                confidence=0.98,
                reply_ar=self._build_hearing_reply(),
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        if n in _SIDE_QUERY_STATUS or re.fullmatch(r"وش (?:قاعد )?تسوي(?: الحين| الان)?|وين وصلت(?: الحين)?|وش صار(?: الحين)?", n):
            dec = IntentDecision(
                lane=EventPriority.SIDE_QUERY,
                kind="side_query_status",
                confidence=0.96,
                reply_ar=self._build_status_reply(),
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        # 3. Contrast & Negation Scope Analysis!
        # Examples:
        #   "لا، وقف الفيديو"          -> contrast prefix ("لا") + positive command ("وقف الفيديو")
        #   "لا مو هذا، افتح الثاني"   -> contrast replacement -> modify/select 2nd alternative!
        #   "لا تفتح قيت هب"           -> pure negation -> DO NOT EXECUTE!
        #   "افتح يوتيوب بدون صوت"     -> positive action WITH modifier `muted=True`!
        had_contrast_prefix = False
        clause = n
        # Split contrast replacement: "لا مو هذا افتح الثاني" / "لا، وقف الفيديو" / "مو هذا شغل الثاني"
        contrast_m = re.match(
            r"^(?:لا|مو هذا|مب هذا|لا مو هذا|لا مب هذا|خلاص لا)\s+(?=(?:وقف|اوقف|شغل|افتح|حط|ارخ|ارفع|اكتم|فك|اخف|طلع|قفل|سكر|رجع|حول|روح|رح|خش))(.+)$",
            n,
        )
        if contrast_m:
            had_contrast_prefix = True
            clause = contrast_m.group(1).strip()
        else:
            # Pure negation guard: "لا تفتح قيت هب", "لا تشغل الفيديو", "لا تقفل", "ما ابي تفتح..."
            if re.match(r"^(?:لا ت|لا ي|لات|مو لازم|لا تسوي|لا تضغط|ما ابي|مابي|dont |don t |do not |never )", n):
                dec = IntentDecision(
                    lane=EventPriority.MODIFY,
                    kind="negated_no_action",
                    confidence=0.95,
                    reply_ar="تمام، ما نفّذت شي",
                    meta={"negated_phrase": n},
                )
                self._record_classify_ms(t0, corr.elapsed_ms)
                return corr, dec

        # 4. P1 MEDIA_INTERRUPT (pause/play/mute/unmute/volume — NEVER closes call!)
        media_dec = self._match_media(clause, had_contrast=had_contrast_prefix)
        if media_dec is not None:
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, media_dec

        # 5. P2 TASK_CANCEL (Level-1: cancels active task ONLY, keeps call & mic alive!)
        if clause in _TASK_CANCEL_EXACT:
            dec = IntentDecision(
                lane=EventPriority.TASK_CANCEL,
                kind="cancel_task_only",
                confidence=0.97,
                cancels_current=True,
                reply_ar="أوقفت المهمة الحالية، أنا معك",
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        # 6. P4 MODIFY: select ordinal alternative ("افتح الثاني", "لا مو هذا، افتح الثاني")
        ord_m = re.fullmatch(r"(?:افتح|شغل|حط|اختار|اختر) (?:الفيديو |المقطع |الخيار )?(" + "|".join(_ORDINALS.keys()) + r")", clause)
        if ord_m:
            idx = _ORDINALS[ord_m.group(1)]
            if self._last_youtube_query:
                dec = IntentDecision(
                    lane=EventPriority.MODIFY,
                    kind="modify_task",
                    confidence=0.93,
                    cancels_current=True,
                    is_followup=True,
                    steps=[{"op": "youtube_play", "query": self._last_youtube_query, "pick_index": idx}],
                    reply_ar=f"بشغّل الخيار رقم {idx + 1}",
                    meta={"pick_index": idx},
                )
            else:
                dec = IntentDecision(
                    lane=EventPriority.MODIFY,
                    kind="modify_task",
                    confidence=0.88,
                    cancels_current=had_contrast_prefix,
                    is_followup=True,
                    escalate=True,
                    meta={"pick_index": idx, "needs_context": True},
                )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        # 7. Check for muted modifier ("بدون صوت" / "مكتوم") cleanly WITHOUT false-rejecting!
        muted_modifier = False
        if re.search(r"\b(?:بدون صوت|بلا صوت|مكتوم|كتم|muted?)\b", clause):
            muted_modifier = True
            clause = re.sub(r"\b(?:بدون صوت|بلا صوت|مكتوم|كتم|muted?)\b", "", clause).strip()
            clause = " ".join(clause.split())

        # 8. Cursor & Overlay controls
        cur_m = re.fullmatch(
            r"(اخف|اخفي|خبي|خب|شيل|امسح|hide|اظهر|طلع|رجع|بين|وريني|show) (?:ال|the )?(?:ماوس|موشر|سهم|mouse|cursor|pointer)",
            clause,
        )
        if cur_m:
            hide = cur_m.group(1) in ("اخف", "اخفي", "خبي", "خب", "شيل", "امسح", "hide")
            dec = IntentDecision(
                lane=EventPriority.ACTION,
                kind="cursor_hide" if hide else "cursor_show",
                confidence=0.97,
                steps=[{"op": "cursor", "visible": not hide}],
                reply_ar="أخفيت المؤشر" if hide else "أظهرت المؤشر",
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        if clause in ("امسح الرسم", "نظف الشاشه", "شيل الرسم", "clear screen", "clear drawing"):
            dec = IntentDecision(
                lane=EventPriority.ACTION,
                kind="overlay_clear",
                confidence=0.96,
                steps=[{"op": "overlay_clear"}],
                reply_ar="مسحت الرسم",
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        # 9. Browser tab & navigation commands (real CDP!)
        if re.search(r"(?:وش |ايش |اعرض |وريني )?(?:ال)?تبويبات(?: المفتوحه)?(?: في المتصفح)?|list tabs|open tabs", clause):
            dec = IntentDecision(
                lane=EventPriority.SIDE_QUERY,
                kind="browser_list_tabs",
                confidence=0.94,
                steps=[{"op": "browser_tabs"}],
                reply_ar="أجيب لك التبويبات المفتوحة",
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        if re.fullmatch(r"(?:قفل|اقفل|سكر|اغلق) (?:ال)?تبويب(?: هذا| الحالي)?|close tab", clause):
            dec = IntentDecision(
                lane=EventPriority.ACTION,
                kind="browser_close_tab",
                confidence=0.95,
                steps=[{"op": "browser_close_tab"}],
                reply_ar="قفّلت التبويب",
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        if re.fullmatch(r"(?:رجعني|ارجع) (?:للصفحه اللي قبل|للخلف|ورا|back)|go back|browser back", clause):
            dec = IntentDecision(
                lane=EventPriority.ACTION,
                kind="browser_back",
                confidence=0.95,
                steps=[{"op": "browser_history", "direction": "back"}],
                reply_ar="رجعت للصفحة السابقة",
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        # 10. YouTube play / search-and-play ("شغل فيديو عبدالله ريفيوز", "حط مقطع ...")
        yt_m = re.fullmatch(
            r"(?:شغل|حط|افتح|ابحث عن|دور علي|دور عن|play) (?:لي )?(?:فيديو|مقطع|قناه|قناة|يوتيوب|اغنيه|انشوده|video) (.+)",
            clause,
        )
        if yt_m:
            raw_q = yt_m.group(1).strip()
            # Keep original un-normalized Arabic spelling where possible for accurate YouTube search
            q = self._extract_original_tail(text, raw_q)
            is_ext = bool(self._active_task_info and self._active_task_info.get("domain") == "youtube")
            dec = IntentDecision(
                lane=EventPriority.MODIFY if (had_contrast_prefix or is_ext) else EventPriority.ACTION,
                kind="youtube_play",
                confidence=0.95,
                cancels_current=had_contrast_prefix,
                is_followup=is_ext,
                steps=[{"op": "youtube_play", "query": q}],
                reply_ar=f"بشغّل فيديو {q}",
                meta={"query": q, "domain": "youtube"},
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        # 11. Open Site / Folder / Installed App ("افتح يوتيوب", "خش ملفاتي", "افتح بلندر", "شغل في اس كود")
        open_m = re.fullmatch(
            r"(?:افتح|شغل|خش|ادخل|روح|رح|وديني|ودني|open|launch|go to) (?:لي )?(?:على |علي |الي |الى |ل)?(?:برنامج |تطبيق |موقع |مجلد )?(.+)",
            clause,
        )
        if open_m:
            target = open_m.group(1).strip()
            # Reject multi-clause complex requests so Opus keeps full intelligence (e.g. "افتح بلندر وعلمني كيف...")
            if re.search(r"\b(?:وعلمني|واشرح|وشرح|وكيف|واكتب|وسوي|وابحث|and )\b", target):
                dec = IntentDecision(
                    lane=EventPriority.ACTION,
                    kind="escalate_complex",
                    confidence=0.90,
                    escalate=True,
                )
                self._record_classify_ms(t0, corr.elapsed_ms)
                return corr, dec

            # 11a. Check Sites
            site_key = _SITE_KEYWORDS.get(target)
            if site_key and site_key in SITE_URLS:
                url, domain, display = SITE_URLS[site_key]
                dec = IntentDecision(
                    lane=EventPriority.MODIFY if had_contrast_prefix else EventPriority.ACTION,
                    kind=f"open_{site_key}" + ("_muted" if muted_modifier else ""),
                    confidence=0.97,
                    cancels_current=had_contrast_prefix,
                    steps=[{"op": "open_url", "url": url, "domain": domain, "muted": muted_modifier}],
                    reply_ar=f"أفتح {display}" + (" بدون صوت" if muted_modifier else ""),
                    meta={"domain": site_key, "muted": muted_modifier},
                )
                self._record_classify_ms(t0, corr.elapsed_ms)
                return corr, dec

            # 11b. Check Folders
            folder_key = _FOLDER_KEYWORDS.get(target)
            if folder_key:
                dec = IntentDecision(
                    lane=EventPriority.ACTION,
                    kind=f"open_folder_{folder_key}",
                    confidence=0.96,
                    steps=[{"op": "open_folder", "target": folder_key}],
                    reply_ar=f"أفتح مجلد {target}",
                    meta={"folder": folder_key},
                )
                self._record_classify_ms(t0, corr.elapsed_ms)
                return corr, dec

            # 11c. Check Installed Windows App Catalog (with Arabic->Latin phonetic matching!)
            res = self.world.catalog.resolve(target)
            if res.status == "installed" and res.best is not None:
                dec = IntentDecision(
                    lane=EventPriority.MODIFY if had_contrast_prefix else EventPriority.ACTION,
                    kind=f"open_app_{res.best.canonical_key}",
                    confidence=res.matches[0][1],
                    cancels_current=had_contrast_prefix,
                    steps=[{"op": "open_app", "app": target}],
                    reply_ar=f"أفتح {res.best.name}",
                    meta={"app": res.best.name, "canonical_key": res.best.canonical_key},
                )
                self._record_classify_ms(t0, corr.elapsed_ms)
                return corr, dec
            if res.status == "ambiguous":
                cands = [e.name for e, _ in res.matches[:3]]
                dec = IntentDecision(
                    lane=EventPriority.ACTION,
                    kind="clarify_app",
                    confidence=0.70,
                    escalate=True,
                    reply_ar=f"لقيت أكثر من تطبيق: {' أو '.join(cands)}. أي واحد تقصد؟",
                    meta={"candidates": cands},
                )
                self._record_classify_ms(t0, corr.elapsed_ms)
                return corr, dec
            # Not installed -> escalate cleanly with truthful `not_installed` fact so Opus can offer winget_search!
            dec = IntentDecision(
                lane=EventPriority.ACTION,
                kind="app_not_installed_escalate",
                confidence=0.85,
                escalate=True,
                meta={"app_query": target, "catalog_status": "not_installed"},
            )
            self._record_classify_ms(t0, corr.elapsed_ms)
            return corr, dec

        # 12. Genuine Local Neural Semantic & Contextual Understanding (`multilingual-e5-small` ONNX)
        # Handles arbitrary unseen Saudi Arabic / Gulf / MSA / English paraphrases,
        # anaphora ("لا، أقصد فيديو ثاني", "مب هذا غيره"), software status checks
        # ("هل After Effects مثبت عندي؟"), colloquial media controls ("وطي حس المقطع شويه"),
        # and escalates complex reasoning/coding/multi-step requests cleanly to Opus!
        ctx = self._discourse_context()
        sem = self.semantic.route(text, ctx=ctx)
        self.metrics["semantic_ms"].append(sem.elapsed_ms)
        dec = self._decision_from_semantic(sem, text)
        self._record_classify_ms(t0, corr.elapsed_ms)
        return corr, dec

    def _discourse_context(self) -> DiscourseContext:
        t = self._active_task_info or {}
        snap = self.world.snapshot(compact=True)
        media_active = bool(snap.get("media") or self._last_youtube_query)
        return DiscourseContext(
            active_task_label=str(t.get("label") or ""),
            active_task_domain=str(t.get("domain") or ""),
            active_task_running=(t.get("status") == "running"),
            last_youtube_query=self._last_youtube_query,
            last_youtube_index=self._last_youtube_index,
            last_youtube_alternatives=list(self._last_youtube_alternatives),
            media_active=media_active,
            last_intent=self._last_intent,
        )

    def _decision_from_semantic(self, sem: SemanticMatch, text: str) -> IntentDecision:
        meta_base: dict[str, Any] = {"semantic": sem.to_dict()}
        ent = sem.entities

        if sem.intent == "negated_no_action":
            return IntentDecision(
                lane=EventPriority.MODIFY,
                kind="negated_no_action",
                confidence=sem.score,
                reply_ar="تمام، ما نفّذت شي",
                meta=meta_base,
            )
        if sem.intent == "end_call":
            return IntentDecision(
                lane=EventPriority.EMERGENCY,
                kind="end_call",
                confidence=sem.score,
                reply_ar="تم، أنهيت المكالمة",
                cancels_current=True,
                meta=meta_base,
            )
        if sem.intent == "side_query_hearing":
            return IntentDecision(
                lane=EventPriority.SIDE_QUERY,
                kind="side_query_hearing",
                confidence=sem.score,
                reply_ar=self._build_hearing_reply(),
                meta=meta_base,
            )
        if sem.intent == "side_query_status":
            return IntentDecision(
                lane=EventPriority.SIDE_QUERY,
                kind="side_query_status",
                confidence=sem.score,
                reply_ar=self._build_status_reply(),
                meta=meta_base,
            )
        if sem.intent == "task_cancel":
            return IntentDecision(
                lane=EventPriority.TASK_CANCEL,
                kind="cancel_task_only",
                confidence=sem.score,
                cancels_current=True,
                reply_ar="أوقفت المهمة الحالية، أنا معك",
                meta=meta_base,
            )
        if sem.intent == "media_pause":
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_pause",
                confidence=sem.score,
                cancels_current=True,
                steps=[{"op": "media", "action": "pause"}],
                reply_ar="أوقفت الفيديو",
                meta=meta_base,
            )
        if sem.intent == "media_play":
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_play",
                confidence=sem.score,
                steps=[{"op": "media", "action": "play"}],
                reply_ar="شغّلت الفيديو",
                meta=meta_base,
            )
        if sem.intent == "media_volume_down":
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_volume_down",
                confidence=sem.score,
                steps=[{"op": "media", "action": "volume_down", "delta": 0.25}],
                reply_ar="خفّضت الصوت",
                meta=meta_base,
            )
        if sem.intent == "media_volume_up":
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_volume_up",
                confidence=sem.score,
                steps=[{"op": "media", "action": "volume_up", "delta": 0.25}],
                reply_ar="رفعت الصوت",
                meta=meta_base,
            )
        if sem.intent == "media_mute":
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_mute",
                confidence=sem.score,
                steps=[{"op": "media", "action": "mute"}],
                reply_ar="كتمت الصوت",
                meta=meta_base,
            )
        if sem.intent == "media_unmute":
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_unmute",
                confidence=sem.score,
                steps=[{"op": "media", "action": "unmute"}],
                reply_ar="فكّيت الكتم",
                meta=meta_base,
            )
        if sem.intent == "switch_alternative":
            idx = int(ent.get("pick_index", self._last_youtube_index + 1))
            if self._last_youtube_query:
                return IntentDecision(
                    lane=EventPriority.MODIFY,
                    kind="modify_task",
                    confidence=sem.score,
                    cancels_current=True,
                    is_followup=True,
                    steps=[{"op": "youtube_play", "query": self._last_youtube_query, "pick_index": idx}],
                    reply_ar=f"بشغّل الفيديو رقم {idx + 1}",
                    meta={**meta_base, "pick_index": idx, "domain": "youtube"},
                )
            return IntentDecision(
                lane=EventPriority.MODIFY,
                kind="modify_task",
                confidence=sem.score,
                cancels_current=sem.contrast_prefix,
                is_followup=True,
                escalate=True,
                meta={**meta_base, "pick_index": idx, "needs_context": True},
            )
        if sem.intent == "youtube_play" and ent.get("youtube_query"):
            q = str(ent["youtube_query"])
            is_ext = bool(self._active_task_info and self._active_task_info.get("domain") == "youtube")
            return IntentDecision(
                lane=EventPriority.MODIFY if (sem.contrast_prefix or is_ext) else EventPriority.ACTION,
                kind="youtube_play",
                confidence=sem.score,
                cancels_current=sem.contrast_prefix,
                is_followup=is_ext,
                steps=[{"op": "youtube_play", "query": q}],
                reply_ar=f"بشغّل فيديو {q}",
                meta={**meta_base, "query": q, "domain": "youtube"},
            )
        if sem.intent == "open_site" and ent.get("site") in SITE_URLS:
            site_key = str(ent["site"])
            url, domain, display = SITE_URLS[site_key]
            return IntentDecision(
                lane=EventPriority.MODIFY if sem.contrast_prefix else EventPriority.ACTION,
                kind=f"open_{site_key}" + ("_muted" if sem.muted else ""),
                confidence=sem.score,
                cancels_current=sem.contrast_prefix,
                steps=[{"op": "open_url", "url": url, "domain": domain, "muted": sem.muted}],
                reply_ar=f"أفتح {display}" + (" بدون صوت" if sem.muted else ""),
                meta={**meta_base, "domain": site_key, "muted": sem.muted},
            )
        if sem.intent == "open_folder" and ent.get("folder"):
            fk = str(ent["folder"])
            return IntentDecision(
                lane=EventPriority.ACTION,
                kind=f"open_folder_{fk}",
                confidence=sem.score,
                steps=[{"op": "open_folder", "target": fk}],
                reply_ar=f"أفتح مجلد {fk}",
                meta={**meta_base, "folder": fk},
            )
        if sem.intent == "check_app_installed" and ent.get("software"):
            sw = ent["software"]
            pretty = str(sw.get("resolved_name") or sw.get("query") or "البرنامج")
            installed = bool(sw.get("installed"))
            reply = (
                f"ايه، {pretty} مثبت على جهازك"
                if installed
                else f"لا، {pretty} غير مثبت على جهازك حالياً"
            )
            return IntentDecision(
                lane=EventPriority.SIDE_QUERY,
                kind="check_app_installed",
                confidence=sem.score,
                reply_ar=reply,
                meta={**meta_base, "software": sw, "installed": installed},
            )
        if sem.intent == "open_app" and ent.get("software"):
            sw = ent["software"]
            if sw.get("installed"):
                return IntentDecision(
                    lane=EventPriority.MODIFY if sem.contrast_prefix else EventPriority.ACTION,
                    kind=f"open_app_{sw.get('query')}",
                    confidence=sem.score,
                    cancels_current=sem.contrast_prefix,
                    steps=[{"op": "open_app", "app": str(sw.get("query"))}],
                    reply_ar=f"أفتح {sw.get('resolved_name')}",
                    meta={**meta_base, "software": sw},
                )
            return IntentDecision(
                lane=EventPriority.SIDE_QUERY,
                kind="app_not_installed",
                confidence=sem.score,
                reply_ar=f"{sw.get('resolved_name')} غير مثبت على جهازك، تبغاني أبحث لك عنه في winget؟",
                meta={**meta_base, "software": sw, "installed": False},
            )
        if sem.intent == "browser_tabs":
            return IntentDecision(
                lane=EventPriority.SIDE_QUERY,
                kind="browser_list_tabs",
                confidence=sem.score,
                steps=[{"op": "browser_tabs"}],
                reply_ar="أجيب لك التبويبات المفتوحة",
                meta=meta_base,
            )
        if sem.intent == "browser_close_tab":
            return IntentDecision(
                lane=EventPriority.ACTION,
                kind="browser_close_tab",
                confidence=sem.score,
                steps=[{"op": "browser_close_tab"}],
                reply_ar="قفّلت التبويب",
                meta=meta_base,
            )
        if sem.intent == "browser_back":
            return IntentDecision(
                lane=EventPriority.ACTION,
                kind="browser_back",
                confidence=sem.score,
                steps=[{"op": "browser_history", "direction": "back"}],
                reply_ar="رجعت للصفحة السابقة",
                meta=meta_base,
            )
        if sem.intent == "cursor_control" and "cursor_visible" in ent:
            vis = bool(ent["cursor_visible"])
            return IntentDecision(
                lane=EventPriority.ACTION,
                kind="cursor_show" if vis else "cursor_hide",
                confidence=sem.score,
                steps=[{"op": "cursor", "visible": vis}],
                reply_ar="أظهرت المؤشر" if vis else "أخفيت المؤشر",
                meta=meta_base,
            )

        return IntentDecision(
            lane=EventPriority.ACTION,
            kind="escalate_llm",
            confidence=sem.score,
            escalate=True,
            meta=meta_base,
        )

    def _match_media(self, clause: str, *, had_contrast: bool) -> IntentDecision | None:
        # Pause/stop video or audio
        if re.fullmatch(
            r"(?:وقف|اوقف|توقف عن تشغيل|pause|stop) (?:ال)?(?:فيديو|مقطع|اغنيه|صوت|موسيقي|فييو|الفييو|video|media)",
            clause,
        ):
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_pause",
                confidence=0.98,
                cancels_current=True,  # Cancel any pending youtube play/search retries, NOT the call!
                steps=[{"op": "media", "action": "pause"}],
                reply_ar="أوقفت الفيديو",
            )
        # Resume/play video
        if re.fullmatch(
            r"(?:شغل|كمل|استكمل|واصل|play|resume) (?:ال)?(?:فيديو|مقطع|اغنيه|موسيقي|video|media)",
            clause,
        ):
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_play",
                confidence=0.97,
                steps=[{"op": "media", "action": "play"}],
                reply_ar="شغّلت الفيديو",
            )
        # Mute / Unmute
        if re.fullmatch(r"(?:اكتم|كتم|صمت|mute)(?: صوت)?(?: ال?(?:فيديو|مقطع|متصفح|صوت))?", clause):
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_mute",
                confidence=0.97,
                steps=[{"op": "media", "action": "mute"}],
                reply_ar="كتمت الصوت",
            )
        if re.fullmatch(r"(?:فك|شيل|الغي|رجع) (?:ال)?(?:كتم|صمت)(?: عن الصوت)?|رجع الصوت(?: زي ما كان)?|unmute", clause):
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_unmute",
                confidence=0.97,
                steps=[{"op": "media", "action": "unmute"}],
                reply_ar="فكّيت الكتم",
            )
        # Volume down / up
        if re.fullmatch(
            r"(?:ارخ|رخ|وطي|وط|خفض|نزل|قصر|قلل|lower|decrease) (?:صوت )?(?:ال)?(?:فيديو|مقطع|صوت|متصفح|مشغل|يوتيوب)(?: شوي| قليل| اكثر| شويه)?",
            clause,
        ):
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_volume_down",
                confidence=0.97,
                steps=[{"op": "media", "action": "volume_down", "delta": 0.25}],
                reply_ar="خفّضت صوت الفيديو",
            )
        if re.fullmatch(
            r"(?:ارفع|علي|عل|زود|زيد|اعلي|raise|increase) (?:صوت )?(?:ال)?(?:فيديو|مقطع|صوت|متصفح|مشغل|يوتيوب)(?: شوي| قليل| اكثر| شويه)?",
            clause,
        ):
            return IntentDecision(
                lane=EventPriority.MEDIA_INTERRUPT,
                kind="media_volume_up",
                confidence=0.97,
                steps=[{"op": "media", "action": "volume_up", "delta": 0.25}],
                reply_ar="رفعت صوت الفيديو",
            )
        return None

    @staticmethod
    def _extract_original_tail(original: str, norm_tail: str) -> str:
        n_words = len(norm_tail.split())
        orig_words = original.split()
        if 0 < n_words <= len(orig_words):
            return " ".join(orig_words[-n_words:]).strip(" ،.؟!")
        return norm_tail

    def _build_hearing_reply(self) -> str:
        t = self._active_task_info
        if t and t.get("status") == "running":
            return f"ايه أسمعك، قاعد أنفّذ {t.get('label', 'طلبك')} الآن"
        if self.cloud and self.cloud.active_count > 0:
            return "ايه أسمعك، والنموذج السحابي شغّال بالخلفية على طلبك"
        return "ايه أسمعك، تفضل"

    def _build_status_reply(self) -> str:
        t = self._active_task_info
        if t and t.get("status") == "running":
            return f"قاعد أشتغل على {t.get('label', 'المهمة الحالية')}"
        if self.cloud and self.cloud.active_count > 0:
            return "النموذج السحابي قاعد يعالج طلبك بالتوازي وأنا معك لأي أمر فوري"
        if t and t.get("status") == "done":
            return f"خلصت {t.get('label', 'آخر مهمة')}، جاهز لطلبك الجاي"
        return "جاهز وأسمعك"

    def _record_classify_ms(self, t0: float, corr_ms: float) -> None:
        self.metrics["classify_ms"].append((time.perf_counter() - t0) * 1000.0)
        self.metrics["correct_ms"].append(corr_ms)

    def _hud(self, method: str, *args: Any) -> None:
        if self.overlay:
            try:
                getattr(self.overlay, method)(*args)
            except Exception:
                pass

    async def _on_hearing_event(self, ev: RuntimeEvent) -> None:
        """Show the user's words while they speak. The corrected sentence replaces them at the end."""
        if ev.kind == "vad.start":
            self._hearing = True
            self._hud("heard", "speaking")
        elif ev.kind == "asr.partial":
            if self._hearing:  # a guess that finishes late must not undo the final words
                self._hud("heard", "speaking", str(ev.payload.get("text") or ""), str(ev.payload.get("committed") or ""))
        else:
            self._hearing = False
            self._hud("heard", "settling" if ev.kind == "vad.end" else "nothing")

    def _on_cloud_update(self, request_id: str, kind: str, text: str) -> None:
        if kind == "text":
            self._hud("stream", text, request_id)
        elif kind == "tool":
            name, _, detail = text.partition("\n")
            state = next((kind for pattern, kind in TOOL_ACTIVITY if re.search(pattern, name)), "acting")
            if detail and state in ("editing", "searching"):
                detail = f"{'يعدّل' if state == 'editing' else 'يبحث:'} {detail}"
            self._hud("set_status", state, detail, request_id)
        elif kind == "done":
            self._hud("set_status", "reply", text, request_id)
        elif kind == "stopped":
            self._hud("stop_turns", request_id)
        else:
            detail = text.strip().splitlines()[0][:200] if text.strip() else ""
            if re.match(r"\w+(Error|Exception)\b|timeout_after", detail):
                detail = ""  # internal, means nothing to the user
            self._hud("set_status", "error", f"ما قدر النموذج يرد.\n\n{detail}".strip(), request_id)

    def _speak_and_hud(self, text: str, *, state: str = "listening", sub_label: str = "", preempt: bool = False) -> None:
        self._hud("set_status", state, sub_label or text, _current_turn.get())
        if self.speaker and text:
            try:
                self.speaker.speak(text, preempt=preempt)
            except Exception:
                pass

    async def handle_utterance(
        self,
        text: str,
        *,
        trace_id: str = "",
        t_speech_end: float | None = None,
        source: str = "voice",
        attachment: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Full-duplex real-path utterance handler: never blocks express lanes on slow tasks!"""
        t_enter = time.perf_counter()
        t_ref = t_speech_end if t_speech_end is not None else t_enter
        turn = uuid.uuid4().hex
        _current_turn.set(turn)
        self._hud("begin_turn", turn)
        corr, dec = self.classify(text, has_attachment=bool(attachment))
        # Typed words are the user's own spelling; only speech is shown as the runtime corrected it.
        self._hud("heard", "final", corr.corrected if source == "voice" else text)
        if trace_id:
            self.bus.spans.mark(
                trace_id,
                "dialogue.classified",
                lane=dec.lane.name,
                kind=dec.kind,
                corrected=corr.corrected,
            )

        self._recent_turns.append(
            {
                "ts": round(time.time(), 3),
                "source": source,
                "original": corr.original,
                "corrected": corr.corrected,
                "lane": dec.lane.name,
                "kind": dec.kind,
                "has_attachment": bool(attachment),
            }
        )

        # ---- P0 EMERGENCY ----
        if dec.lane == EventPriority.EMERGENCY:
            self.epochs.emergency_stop("user_end_call")
            self._cancel_active_asyncio_task()
            self._speak_and_hud(dec.reply_ar, state="idle", preempt=True)
            self.bus.publish(
                "emergency.stop",
                {"reason": "user_end_call", "text": corr.corrected},
                priority=EventPriority.EMERGENCY,
                trace_id=trace_id,
            )
            return {"handled": True, "decision": dec.to_dict(), "ended_call": True}

        # ---- P3 SIDE_QUERY (IMMEDIATE parallel reply — NEVER touches or waits for active task!) ----
        if dec.lane == EventPriority.SIDE_QUERY and not dec.steps:
            side_ms = (time.perf_counter() - t_enter) * 1000.0
            e2e_ms = (time.perf_counter() - t_ref) * 1000.0
            self.metrics["side_query_ms"].append(side_ms)
            self.metrics["speech_end_to_first_action_ms"].append(e2e_ms)
            self._speak_and_hud(dec.reply_ar, state="listening", sub_label=dec.reply_ar, preempt=True)
            if trace_id:
                self.bus.spans.mark(trace_id, "first_action.side_query", side_ms=round(side_ms, 2), e2e_ms=round(e2e_ms, 2))
            self.bus.publish(
                "side_query.reply",
                {"question": corr.corrected, "reply": dec.reply_ar, "active_task": self._active_task_info, "ms": round(side_ms, 2)},
                priority=EventPriority.SIDE_QUERY,
                trace_id=trace_id,
            )
            return {"handled": True, "decision": dec.to_dict(), "reply_ar": dec.reply_ar, "ms": round(side_ms, 2)}

        # ---- P1 MEDIA_INTERRUPT (IMMEDIATE parallel execution — NEVER closes call, NEVER waits for slow task!) ----
        if dec.lane == EventPriority.MEDIA_INTERRUPT:
            if dec.cancels_current:
                # Cancel any in-flight play/search task ONLY; keep call alive!
                self.epochs.cancel_active_task(f"media_interrupt:{dec.kind}")
                self._cancel_active_asyncio_task()
                self._set_task_state(None)
            # Execute media control immediately with fresh token (never queued behind slow tasks!)
            media_token = CancellationToken(task_id=f"media-{trace_id}", epoch=self.epochs.task_epoch)
            res = await self.executor.execute_plan(
                dec.steps, token=media_token, trace_id=trace_id, goal=dec.kind
            )
            m_ms = (time.perf_counter() - t_enter) * 1000.0
            e2e_ms = (time.perf_counter() - t_ref) * 1000.0
            self.metrics["media_interrupt_ms"].append(m_ms)
            self.metrics["speech_end_to_first_action_ms"].append(e2e_ms)
            if trace_id:
                self.bus.spans.mark(trace_id, "first_action.media_interrupt", ms=round(m_ms, 2), e2e_ms=round(e2e_ms, 2), ok=res.get("ok"))
            reply = dec.reply_ar if res.get("ok") else "ما لقيت مقطع شغال حالياً"
            self._speak_and_hud(reply, state="listening", sub_label=reply, preempt=True)
            self.bus.publish(
                "media.interrupted",
                {"kind": dec.kind, "result": res, "reply": reply, "ms": round(m_ms, 2)},
                priority=EventPriority.MEDIA_INTERRUPT,
                trace_id=trace_id,
            )
            return {"handled": True, "decision": dec.to_dict(), "result": res, "reply_ar": reply, "ms": round(m_ms, 2)}

        # ---- P2 TASK_CANCEL (Level-1: stops active task ONLY, keeps call alive!) ----
        if dec.lane == EventPriority.TASK_CANCEL:
            new_epoch, _ = self.epochs.cancel_active_task("user_stop_task")
            self._cancel_active_asyncio_task()
            self._set_task_state(None)
            c_ms = (time.perf_counter() - t_enter) * 1000.0
            e2e_ms = (time.perf_counter() - t_ref) * 1000.0
            self.metrics["cancel_ms"].append(c_ms)
            self.metrics["speech_end_to_first_action_ms"].append(e2e_ms)
            if trace_id:
                self.bus.spans.mark(trace_id, "first_action.task_cancel", ms=round(c_ms, 2), e2e_ms=round(e2e_ms, 2))
            self._speak_and_hud(dec.reply_ar, state="listening", sub_label="توقفت المهمة", preempt=True)
            self._hud("stop_turns")
            self.bus.publish(
                "task.cancelled",
                {"reason": "user_stop_task", "new_task_epoch": new_epoch, "call_alive": True},
                priority=EventPriority.TASK_CANCEL,
                trace_id=trace_id,
            )
            return {"handled": True, "decision": dec.to_dict(), "new_task_epoch": new_epoch, "call_alive": True}

        # ---- P4 NEGATED_ACTION ----
        if dec.kind == "negated_no_action":
            ref_ms = (time.perf_counter() - t_enter) * 1000.0
            e2e_ms = (time.perf_counter() - t_ref) * 1000.0
            self.metrics["speech_end_to_first_action_ms"].append(e2e_ms)
            self._speak_and_hud(dec.reply_ar, state="listening", sub_label=dec.reply_ar, preempt=True)
            if trace_id:
                self.bus.spans.mark(trace_id, "first_action.negated_refused", ms=round(ref_ms, 2), e2e_ms=round(e2e_ms, 2))
            self.bus.publish(
                "dialogue.refused",
                {"text": corr.corrected, "reply": dec.reply_ar, "ms": round(ref_ms, 2)},
                priority=EventPriority.MODIFY,
                trace_id=trace_id,
            )
            return {"handled": True, "decision": dec.to_dict(), "executed": False, "ms": round(ref_ms, 2)}

        # ---- ESCALATION TO OPUS (with fresh compact Context Delta, zero unnecessary screenshot!) ----
        if dec.escalate or not dec.steps:
            self.world.ensure_fresh(max_age_ms=80.0)
            delta = self.world.context_delta("host_llm")
            esc_payload: dict[str, Any] = {
                "original": corr.original,
                "text": corr.corrected,
                "corrections": [e.replacement for e in corr.edits],
                "source": source,
                "decision": dec.to_dict(),
                "context_delta": delta,
                "recent_turns": list(self._recent_turns)[-5:],
                "trace_id": trace_id,
                "task_epoch": self.epochs.task_epoch,
                "session_epoch": self.epochs.session_epoch,
            }
            if attachment:
                esc_payload["attachment"] = attachment
                # User-sent screenshots from the NISH pill jump to the front of pending escalations!
                self._pending_escalations.appendleft(esc_payload)
            else:
                self._pending_escalations.append(esc_payload)
            self._escalation_waiter.set()
            if dec.reply_ar and self.speaker:
                self.speaker.speak(dec.reply_ar)
            # The turn already reads "thinking"; the user's own words are not a reply.
            self.bus.publish(
                "escalation.needed",
                esc_payload,
                priority=EventPriority.ACTION,
                trace_id=trace_id,
                task_scoped=True,
            )
            cloud_launched = False
            if self.auto_cloud and self.cloud is not None:
                prompt = corr.corrected
                if attachment and attachment.get("path"):
                    prompt += f"\n\nThe user attached this image, read it first: {attachment['path']}"
                self.cloud.launch_background(
                    prompt,
                    context_delta=delta,
                    token=self.epochs.task_token,
                    request_id=turn,
                )
                cloud_launched = True
            elif self._last_host_poll is None or time.monotonic() - self._last_host_poll > HOST_POLL_WINDOW_S:
                self._hud("set_status", "error", "طلبك محفوظ، بس ما فيه نموذج متصل يرد عليه الحين.", turn)
            return {
                "handled": False,
                "escalated": True,
                "cloud_launched_parallel": cloud_launched,
                "decision": dec.to_dict(),
                "payload": esc_payload,
            }

        # ---- P4/P5 ACTION OR FOLLOWUP (launches non-blocking so SIDE_QUERY/INTERRUPT run in parallel!) ----
        self._last_intent = dec.kind
        if dec.cancels_current or (self._active_action_task and not self._active_action_task.done() and not dec.is_followup):
            self.epochs.cancel_active_task(f"replaced_by:{dec.kind}")
            self._cancel_active_asyncio_task()

        # Track YouTube query & active pick_index cleanly so "لا، أقصد فيديو ثاني" advances deterministically!
        if dec.kind == "youtube_play":
            self._last_youtube_query = str(dec.meta.get("query") or "")
            self._last_youtube_index = 0
            if self._active_action_task and not self._active_action_task.done():
                # Supersede plain YouTube homepage load directly with search+play on the same browser!
                self.epochs.cancel_active_task("extended_to_youtube_play")
                self._cancel_active_asyncio_task()
        elif dec.kind == "modify_task" and "pick_index" in dec.meta:
            self._last_youtube_index = int(dec.meta["pick_index"])

        token = self.epochs.task_token
        task_epoch = self.epochs.task_epoch
        task_label = dec.reply_ar or dec.kind
        task_info = {
            "kind": dec.kind,
            "label": task_label,
            "domain": dec.meta.get("domain", ""),
            "status": "running",
            "task_epoch": task_epoch,
            "trace_id": trace_id,
            "started_at": time.perf_counter(),
        }
        self._set_task_state(task_info)
        dispatch_e2e_ms = (time.perf_counter() - t_ref) * 1000.0
        self.metrics["speech_end_to_first_action_ms"].append(dispatch_e2e_ms)
        if trace_id:
            self.bus.spans.mark(trace_id, "first_action.dispatched", kind=dec.kind, e2e_ms=round(dispatch_e2e_ms, 2))
        self.bus.publish(
            "task.started",
            task_info,
            priority=EventPriority.ACTION,
            trace_id=trace_id,
            task_scoped=True,
        )
        in_browser = any("youtube" in str(st.get("op")) or "url" in str(st.get("op")) for st in dec.steps)
        self._hud("set_status", "browsing" if in_browser else "acting", task_label, turn)

        # Spawn background task so DialogueManager returns immediately and stays 100% responsive!
        self._active_action_task = asyncio.create_task(
            self._run_action_task(dec, token, task_info, trace_id),
            name=f"pc_runtime.action:{dec.kind}",
        )
        return {
            "handled": True,
            "dispatched": True,
            "decision": dec.to_dict(),
            "task_epoch": task_epoch,
            "dispatch_ms": round((time.perf_counter() - t_enter) * 1000.0, 2),
        }

    async def _run_action_task(
        self,
        dec: IntentDecision,
        token: CancellationToken,
        task_info: dict[str, Any],
        trace_id: str,
    ) -> None:
        turn = _current_turn.get()
        try:
            res = await self.executor.execute_plan(
                dec.steps,
                token=token,
                trace_id=trace_id,
                goal=dec.kind,
            )
            if token.is_cancelled or task_info["task_epoch"] != self.epochs.task_epoch:
                self._hud("stop_turns", turn)
                return
            task_info["status"] = "done" if res.get("ok") else "failed"
            task_info["result"] = res
            self._set_task_state(task_info)
            # Store YouTube alternatives if returned so "لا مو هذا، افتح الثاني" works immediately!
            for sr in res.get("results", []):
                if sr.get("op") == "youtube_play" and sr.get("alternatives"):
                    self._last_youtube_alternatives = sr["alternatives"]
            if trace_id:
                self.bus.spans.mark(trace_id, "task.verified_done", ok=res.get("ok"), verified=res.get("verified"))
            self.bus.publish(
                "task.done" if res.get("ok") else "task.failed",
                {"kind": dec.kind, "result": res, "label": task_info["label"]},
                priority=EventPriority.ACTION,
                trace_id=trace_id,
                task_scoped=True,
            )
            if res.get("ok") and res.get("verified"):
                self._speak_and_hud(dec.reply_ar, state="listening", sub_label=f"تم: {dec.reply_ar}")
            elif res.get("ok"):
                self._speak_and_hud(f"نفّذت {dec.reply_ar} وجاري التحقق", state="listening", sub_label=dec.reply_ar)
            else:
                err = res.get("results", [{}])[-1].get("error", "تعذّر التنفيذ")
                self._speak_and_hud(f"ما قدرت أكمل: {err}", state="error", sub_label=f"ما قدرت أكمل: {task_info['label']}")
        except TaskCancelledError:
            self._hud("stop_turns", turn)
            if task_info["task_epoch"] == self.epochs.task_epoch:
                task_info["status"] = "cancelled"
                self._set_task_state(None)
        except asyncio.CancelledError:
            self._hud("stop_turns", turn)
            raise
        except Exception as exc:
            self._hud("set_status", "error", f"ما قدرت أكمل: {task_info['label']}", turn)
            task_info["status"] = "failed"
            self._set_task_state(task_info)
            self.bus.publish(
                "task.failed",
                {"kind": dec.kind, "error": f"{type(exc).__name__}: {exc}"},
                priority=EventPriority.ACTION,
                trace_id=trace_id,
            )

    def _set_task_state(self, info: dict[str, Any] | None) -> None:
        self._active_task_info = info
        self.world.set_active_task(
            {k: v for k, v in info.items() if k != "result"} if info else None
        )

    def _cancel_active_asyncio_task(self) -> None:
        if self._active_action_task and not self._active_action_task.done():
            self._active_action_task.cancel()

    async def _on_utterance_event(self, ev: RuntimeEvent) -> None:
        text = str(ev.payload.get("text") or "").strip()
        if not text:
            return
        await self.handle_utterance(
            text,
            trace_id=ev.trace_id,
            t_speech_end=ev.payload.get("t_speech_end"),
            source=str(ev.payload.get("source") or ("voice" if ev.kind == "asr.final" else "pill_text")),
            attachment=ev.payload.get("attachment"),
        )

    async def _on_screenshot_event(self, ev: RuntimeEvent) -> None:
        prompt = str(ev.payload.get("text") or "شوف لقطة الشاشة هذي").strip()
        attachment = ev.payload.get("attachment") or ev.payload
        await self.handle_utterance(
            prompt,
            trace_id=ev.trace_id,
            source="pill_screenshot",
            attachment=attachment,
        )

    async def _on_emergency_event(self, _ev: RuntimeEvent) -> None:
        self._cancel_active_asyncio_task()
        self._set_task_state(None)

    async def pop_next_escalation(self, timeout: float = 5.0) -> dict[str, Any] | None:
        self._last_host_poll = time.monotonic()
        # Evict stale escalations from superseded sessions/tasks before popping!
        while self._pending_escalations:
            cand = self._pending_escalations.popleft()
            if cand.get("session_epoch", 0) == self.epochs.session_epoch and (
                cand.get("attachment") or cand.get("task_epoch", 0) >= self.epochs.task_epoch
            ):
                return cand
        self._escalation_waiter.clear()
        try:
            await asyncio.wait_for(self._escalation_waiter.wait(), timeout=timeout)
        except asyncio.TimeoutError:
            return None
        while self._pending_escalations:
            cand = self._pending_escalations.popleft()
            if cand.get("session_epoch", 0) == self.epochs.session_epoch and (
                cand.get("attachment") or cand.get("task_epoch", 0) >= self.epochs.task_epoch
            ):
                return cand
        return None
