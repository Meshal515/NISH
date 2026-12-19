"""Conservative, whole-utterance shortcuts for NISH on Windows."""

from __future__ import annotations

import contextlib
import asyncio
from functools import lru_cache
import re
import sys
import unicodedata
import urllib.parse
import webbrowser
from dataclasses import dataclass
from typing import Any

MEDIA_APP_NAMES = (
    "chrome.exe",
    "msedge.exe",
    "brave.exe",
    "firefox.exe",
    "opera.exe",
    "vivaldi.exe",
    "vlc.exe",
    "spotify.exe",
    "mpv.exe",
    "wmplayer.exe",
    "video.ui.exe",
    "microsoft.media.player.exe",
)

SITE_ALIASES: list[tuple[tuple[str, ...], str, str]] = [
    (
        (
            "قيت هب",
            "قية هب",
            "قيت هوب",
            "قتهوب",
            "غيت هب",
            "غيتهاب",
            "جيت هوب",
            "قت هب",
            "قتهب",
            "قيتهب",
            "جيتهب",
            "جت هب",
            "جيتهاب",
            "قيت هاب",
            "جيت هاب",
            "جيت هب",
            "قيتهوب",
            "github",
            "git hub",
        ),
        "https://github.com",
        "GitHub",
    ),
    (("يوتيوب", "اليوتيوب", "youtube", "yt"), "https://www.youtube.com", "YouTube"),
    (("جوجل", "قوقل", "google"), "https://www.google.com", "Google"),
    (("تويتر", "اكس", "منصة اكس", "twitter"), "https://x.com", "X"),
    (("ريديت", "reddit"), "https://www.reddit.com", "Reddit"),
    (("ديسكورد", "discord"), "https://discord.com/app", "Discord"),
    (("واتساب", "واتس", "whatsapp"), "https://web.whatsapp.com", "WhatsApp Web"),
    (("تشات جي بي تي", "شات جي بي تي", "chatgpt"), "https://chatgpt.com", "ChatGPT"),
    (("كلود", "claude"), "https://claude.ai", "Claude"),
    (("انستقرام", "انستا", "instagram"), "https://www.instagram.com", "Instagram"),
    (("تيك توك", "tiktok"), "https://www.tiktok.com", "TikTok"),
]

_STOP_EXACT = {
    "وقف",
    "توقف",
    "قف",
    "أوقف",
    "اوقف",
    "كفي",
    "وقف المكالمه",
    "انه المكالمه",
    "انهي المكالمه",
    "خلاص وقف",
    "إلغاء",
    "الغاء",
    "stop",
    "stop now",
    "cancel",
    "abort",
}


def normalize_ar(text: str) -> str:
    s = unicodedata.normalize("NFD", (text or "").lower())
    s = "".join(" " if unicodedata.category(ch)[0] == "P" else ch for ch in s if unicodedata.category(ch) != "Mn")
    # Normalize Arabic alef/ya/taa-marbuta forms for robust dialect matching.
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ة", "ه").replace("ى", "ي")
    return " ".join(s.split()).strip()


def is_real_stop(text: str) -> bool:
    """Strict whole-utterance stop only! Never triggers on 'وقف الفيديو' or 'ارخ صوت الفيديو'."""
    n = normalize_ar(text)
    if any(w in n for w in ("فيديو", "مقطع", "اغنيه", "صوت", "موسيقي", "الفييو", "فييو", "يوتيوب")):
        return False
    return n in _STOP_EXACT


@dataclass
class FastResult:
    handled: bool
    action: str = ""
    reply_ar: str = ""
    is_stop: bool = False
    error: bool = False
    pending: str = ""
    preview: bool = False


def _adjust_media_volume(kind: str, level: int | None) -> str:
    """Target a single active media app, never the default endpoint."""
    with contextlib.redirect_stdout(sys.stderr):
        import comtypes
        from pycaw.pycaw import AudioUtilities
    comtypes.CoInitialize()
    try:
        apps = {}
        for session in AudioUtilities.GetAllSessions():
            proc = session.Process
            if proc and session.State == 1:
                name = proc.name().lower()
                if name in MEDIA_APP_NAMES:
                    apps.setdefault(name, []).append(session.SimpleAudioVolume)
        if len(apps) != 1:
            raise ValueError("أكثر من مشغّل نشط، أي واحد تقصد؟" if apps else "ما لقيت مشغّل صوت نشط")
        name, channels = next(iter(apps.items()))
        app = name.removesuffix(".exe").title()
        for vol in channels:
            if kind in ("mute", "unmute"):
                vol.SetMute(int(kind == "mute"), None)
                summary = "مكتوم" if vol.GetMute() else "غير مكتوم"
            else:
                target = level / 100 if level is not None else vol.GetMasterVolume() + (0.15 if kind == "up" else -0.15)
                vol.SetMasterVolume(max(0.0, min(1.0, target)), None)
                summary = f"{round(vol.GetMasterVolume() * 100)}%"
                if vol.GetMute():
                    summary += " · مكتوم"
        return f"{app}  {summary}"
    finally:
        comtypes.CoUninitialize()


async def _transport(kind):
    from winrt.windows.media.control import GlobalSystemMediaTransportControlsSessionManager as Manager

    mgr = await Manager.request_async()
    session = mgr.get_current_session()
    if session is None:
        raise ValueError("ما لقيت مقطع مفتوح")
    # Explicit commands are idempotent. A toggle would resume an already paused video.
    method = getattr(session, "try_" + kind + "_async")
    if not await method():
        raise ValueError("المشغّل ما استجاب للأمر")


_VOLUME = re.compile(
    r"(ارخ[ي]?|وط[ي]?|قصر|خفض|نزل|خفف|ارفع|علي|عل|زود|اكتم|كتم|فك كتم|فك الكتم عن|رجع|شغل|خل|حط|اضبط)"
    r" (?:ال)?صوت(?: (?:ال)?(?:فيديو|فييو|مقطع|يوتيوب|متصفح))?"
    r"(?: (?:علي |الي |ل)?(\d{1,3})(?: بالميه| في الميه)?)?"
)
_VIDEO = re.compile(r"(حط|شغل|افتح|ابحث عن|دور علي|دور عن) (?:ال)?(?:فيديو|فييو|مقطع)(?: (?:حق|عن|ل|اسمه|بتاع))? (.+)")
_MEDIA = {
    "وقف": "pause",
    "اوقف": "pause",
    "علق": "pause",
    "كمل": "play",
    "شغل": "play",
    "pause": "pause",
    "play": "play",
    "resume": "play",
    "التالي": "skip_next",
    "السابق": "skip_previous",
    "next": "skip_next",
    "previous": "skip_previous",
}
_TARGET = r"(?:ال)?(?:فيديو|فييو|مقطع|اغنيه|موسيقي|video|song)"


def volume_intent(phrase):
    if phrase in ("فك الكتم", "الغ الكتم", "الغي الكتم", "unmute", "unmute video", "unmute audio", "unmute volume"):
        return "unmute", None
    if phrase in ("mute video", "mute audio", "mute volume"):
        return "mute", None
    if phrase in ("lower volume", "volume down", "lower video volume"):
        return "down", None
    if phrase in ("raise volume", "volume up", "raise video volume"):
        return "up", None
    m = _VOLUME.fullmatch(phrase)
    if not m:
        return None
    verb, number = m.groups()
    if number is not None:
        if int(number) > 100 or "كتم" in verb:
            return None
        return "set", int(number)
    if verb in ("خل", "حط", "اضبط"):
        return None
    if verb in ("رجع", "شغل", "فك كتم", "فك الكتم عن"):
        return "unmute", None
    if verb in ("اكتم", "كتم"):
        return "mute", None
    return ("up" if verb in ("ارفع", "علي", "عل", "زود") else "down"), None


def _query(original, normalized, match):
    # Preserve punctuation, case and Arabic spelling in search terms.
    prefix = normalized[: match.start()]
    words = list(re.finditer(r"\S+", original))
    for word in words:
        if normalize_ar(original[: word.start()]) == prefix.strip():
            return original[word.start() :].strip(" ،؟")
    return match.group().strip()


@lru_cache(maxsize=2)
def application_index(entries):
    result = {}
    for name, _ in entries:
        result.setdefault(normalize_ar(name), []).append(name)
        base = re.sub(r" +v?\d+(?:\.\d+)+$", "", name, flags=re.I)
        if base != name:
            result.setdefault(normalize_ar(base), []).append(name)
    return result


def app_matches(text):
    import win_desktop

    entries = tuple(win_desktop.apps())
    index = application_index(entries)
    query = normalize_ar(text)
    names = index.get(query, [])
    if len(names) > 1:
        return [name for name, _ in win_desktop.resolve_app(text)]
    return names


@lru_cache(maxsize=1)
def sites():
    return {normalize_ar(key): (link, name) for keys, link, name in SITE_ALIASES for key in keys}


def run_fast_command(text: str, *, overlay: Any = None, live: bool = False, stopped=lambda: False) -> FastResult:
    n = normalize_ar(text)
    if stopped() or is_real_stop(text):
        return FastResult(True, "stop", "توقفت", is_stop=True)
    if n in {"خلو لتهب", "خلو قتهب", "ادخل لتهب"}:
        return FastResult(
            True,
            "clarify",
            "تقصد أفتح GitHub؟",
            pending="Ask whether the user meant GitHub. Do not execute until confirmed.",
        )
    if not n or re.search(r"\b(?:لا|لاتفتح|مو|مب|بدون|ليش|كيف|هل|dont|not|never)\b", n):
        return FastResult(False)
    if n in ("اخف الموز", "اخفي الموز"):
        return FastResult(True, "clarify", "تقصد إخفاء المؤشر؟", pending="Ask if the user meant hide the pointer.")
    cursor = re.fullmatch(
        r"(اخف|اخفي|خبي|خب|شيل|امسح|سكر|hide|remove|اظهر|رجع|بين|وريني|شغل|طلع|show|enable) (?:ال|the )?(?:ماوس|موشر|سهم|mouse|cursor|pointer)",
        n,
    )
    if cursor:
        hide = cursor[1] in ("اخف", "اخفي", "خبي", "خب", "شيل", "امسح", "سكر", "hide", "remove")
        if overlay:
            overlay.set_cursor_visible(not hide)
        return FastResult(True, "cursor_hide" if hide else "cursor_show", "أخفيت المؤشر" if hide else "أظهرت المؤشر")
    if n in ("امسح الرسم", "نظف الشاشه", "شيل الرسم", "clear screen", "clear drawing"):
        if overlay:
            overlay.clear()
        return FastResult(True, "clear_overlay", "مسحت الرسم")

    # Build the entire plan before performing anything. Unknown continuations
    # go to the model intact instead of executing a convenient substring.
    clauses = re.split(r" و(?=(?:حط|افتح|شغل|ابحث|دور) )", n, maxsplit=1)
    volume = volume_intent(clauses[0])
    if len(clauses) > 1 and not volume:
        return FastResult(False)
    phrase = clauses[-1]
    url = pending = action = label = transport = ""
    site = re.sub(r"^(?:رح|راح|روح|افتح|وديني|ودني|ادخل|شغل|open|go to|goto) (?:لي )?(?:علي |الي |ل)?", "", phrase)
    if site in {"قتب", "قتوب"} and site != phrase:
        site = "github"
    video = _VIDEO.fullmatch(phrase)
    media = re.fullmatch(r"(\w+) " + _TARGET, phrase) or re.fullmatch(_TARGET + r" (\w+)", phrase)
    search = re.fullmatch(r"(?:ابحث عن|دور علي|دور عن|قوقل|جوجل|search(?: for)?) (.+)", phrase)
    if volume and len(clauses) == 1:
        pass
    elif media and media[1] in _MEDIA:
        transport = _MEDIA[media[1]]
        action = "media_" + transport
        label = {
            "pause": "أوقفت المقطع مؤقتًا",
            "play": "شغّلت المقطع",
            "skip_next": "المقطع التالي",
            "skip_previous": "المقطع السابق",
        }[transport]
    elif video or search:
        match = video or search
        normalized_query = match[2] if video else match[1]
        query = _query(text, n, re.search(re.escape(normalized_query) + r"$", n))
        url = (
            "https://www.youtube.com/results?search_query=" if video else "https://www.google.com/search?q="
        ) + urllib.parse.quote(query, safe="")
        action = "youtube_search" if video else "google_search"
        label = "بحث يوتيوب" if video else "بحث Google"
        if video and video[1] in ("حط", "شغل", "افتح"):
            pending = "Inspect the YouTube results and play the matching video, or ask if ambiguous. Search alone is incomplete."
    else:
        if site in sites():
            url, label = sites()[site]
            action = "open_url"
        if not url:
            # Resolve names from Windows rather than maintaining app-specific phrases.
            # Never launch a partial/fuzzy match or drop a second instruction.
            intent = re.fullmatch(
                r"(?:افتح|شغل|خش|ادخل|روح|رح|open|launch) (?:لي )?(?:برنامج |تطبيق |علي )?(.+)", phrase
            )
            if not intent or volume or not live:
                return FastResult(False)
            import win_desktop

            try:
                matches = app_matches(intent[1])
                if len(matches) != 1 or stopped():
                    return FastResult(False)
                result = win_desktop.open_target("app", matches[0], True, stopped)
                if result.get("status") not in ("verified", "dispatched"):
                    return FastResult(False)
                return FastResult(
                    True,
                    "app",
                    "طلب فتح · " + matches[0],
                    pending=""
                    if result["status"] == "verified"
                    else "Check whether the requested app is now open; do not launch twice.",
                )
            except PermissionError:
                return FastResult(True, "", "ويندوز رفض صلاحية الفتح", error=True)
            except Exception as exc:
                return FastResult(True, "", "تعذّر فتح التطبيق · " + type(exc).__name__, error=True)
    if not live:
        return FastResult(
            True, "preview", "معاينة فقط · " + ("التحكم بالمقطع" if transport else label or "صوت المشغّل"), preview=True
        )
    actions, replies, errors = [], [], []
    if volume:
        try:
            replies.append(_adjust_media_volume(*volume))
            actions.append("volume")
        except ValueError as exc:
            errors.append(str(exc))
        except Exception:
            errors.append("تعذّر تعديل صوت المشغّل")
    if stopped():
        return FastResult(True, "stop", "توقفت", is_stop=True)
    try:
        if transport:
            asyncio.run(asyncio.wait_for(_transport(transport), 2))
        elif url and not webbrowser.open(url):
            raise ValueError("تعذّر فتح المتصفح")
        if action:
            actions.append(action)
            replies.append(("أرسلت للمتصفح · " if url else "") + label)
    except ValueError as exc:
        errors.append(str(exc))
    except Exception:
        errors.append("تعذّر تنفيذ الأمر")
    return FastResult(
        True,
        " + ".join(actions),
        " · ".join(replies + errors),
        error=bool(errors),
        pending=pending if action in actions else "",
    )
