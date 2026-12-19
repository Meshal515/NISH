"""Regression tests for the optional Windows NISH bridge. No live input or network."""

import sys
from unittest.mock import AsyncMock, Mock

import pytest

if sys.platform != "win32":
    pytest.skip("Windows bridge", allow_module_level=True)
pytest.importorskip("PyQt6")
pytest.importorskip("faster_whisper")
pytest.importorskip("win32gui")
import fast_commands as fc
import win_desktop
import win_hud


@pytest.mark.parametrize(
    "phrase",
    [
        "كيف افتح قيت هب",
        "لا تفتح يوتيوب",
        "افتح يوتيوب وعلمني عنه",
        "ارفع صوت الفيديو ثم افتح المتصفح",
        "افتح موضوع عن GitHub",
        "هل اخفي الماوس",
        "وقف الفيديو وارجع",
    ],
)
def test_ambiguous_or_negative(monkeypatch, phrase):
    monkeypatch.setattr(win_desktop, "apps", lambda: ())
    monkeypatch.setattr(fc.webbrowser, "open", Mock(side_effect=AssertionError))
    assert not fc.run_fast_command(phrase, live=True).handled


@pytest.mark.parametrize(
    "phrase", ["افتح قيت هب", "وقف الفيديو", "أرخ صوت الفيديو", "شغل فيديو عن القطط", "فك كتم الصوت"]
)
def test_preview_no_effects(monkeypatch, phrase):
    effect = Mock(side_effect=AssertionError)
    monkeypatch.setattr(fc, "_adjust_media_volume", effect)
    monkeypatch.setattr(fc.webbrowser, "open", effect)
    monkeypatch.setattr(fc, "_transport", effect)
    assert fc.run_fast_command(phrase).preview
    effect.assert_not_called()


def test_compound(monkeypatch):
    volume = Mock(return_value="selected app")
    launch = Mock(return_value=True)
    monkeypatch.setattr(fc, "_adjust_media_volume", volume)
    monkeypatch.setattr(fc.webbrowser, "open", launch)
    result = fc.run_fast_command("ارخ صوت الفيديو وحط الفيديو حق برمجة C++", live=True)
    volume.assert_called_once_with("down", None)
    assert result.pending and not result.is_stop
    assert fc.urllib.parse.unquote(launch.call_args.args[0]).endswith("برمجة C++")


def test_no_toggle(monkeypatch):
    transport = AsyncMock()
    monkeypatch.setattr(fc, "_transport", transport)
    for phrase, operation in [("وقف الفيديو", "pause"), ("شغل الفيديو", "play"), ("المقطع التالي", "skip_next")]:
        assert not fc.run_fast_command(phrase, live=True).is_stop
        transport.assert_awaited_with(operation)
    assert fc.volume_intent("فك كتم الصوت") == ("unmute", None)
    assert fc.is_real_stop("وقف")


def test_new_apps_without_new_rules(monkeypatch):
    monkeypatch.setattr(win_desktop, "apps", lambda: (("Orbit Example", "example"),))
    launch = Mock(return_value={"status": "dispatched"})
    monkeypatch.setattr(win_desktop, "open_target", launch)
    assert fc.run_fast_command("افتح Orbit Example", live=True).pending
    assert not fc.run_fast_command("افتح Orbit", live=True).handled
    launch.assert_called_once()


def test_no_fake_success(monkeypatch):
    monkeypatch.setattr(fc.webbrowser, "open", lambda url: False)
    assert fc.run_fast_command("رح قتهب", live=True).error
    assert fc.run_fast_command("رح قتهب", live=True, stopped=lambda: True).is_stop


def test_identity():
    assert win_hud.identity("GPT-6.3 Astra")[1] == "openai"
    assert win_hud.identity("Claude Opus 5.5")[1] == "claude"
    assert win_hud.identity("")[1] == ""
    assert win_hud.identity("Some Custom LLM")[1] == ""


def test_stream_context():
    import local_audio
    import numpy as np

    vad = local_audio.SileroStreamVAD()
    sample = np.full(512, 100, dtype=np.int16).tobytes()
    vad.feed(sample)
    vad.feed(bytes(1024))
    assert np.allclose(vad._window[0, :64], 100 / 32768)
    vad._reset_state()
    assert not np.any(vad._window)


def test_version_resolution(monkeypatch):
    monkeypatch.setattr(
        win_desktop, "apps", lambda: (("Orbit 4.9", "a"), ("Orbit 4.10", "b"), ("Orbit Helper 5.0", "c"))
    )
    assert win_desktop.resolve_app("orbit") == [("Orbit 4.10", "b")]
    assert win_desktop.resolve_app("Orbit 4.9") == [("Orbit 4.9", "a")]
    assert win_desktop.resolve_app("Or") == []


@pytest.mark.parametrize("phrase", ["ادخل قتب.", "رح قتوب", "ادخل قتهب", "ادخل قيت هب", "افتح قية هب", "روح لقيتهب"])
def test_github_speech(monkeypatch, phrase):
    open_url = Mock(return_value=True)
    monkeypatch.setattr(fc.webbrowser, "open", open_url)
    assert fc.run_fast_command(phrase, live=True).action == "open_url"
    open_url.assert_called_once_with("https://github.com")


def test_uncertain_speech(monkeypatch):
    launch = Mock()
    monkeypatch.setattr(fc.webbrowser, "open", launch)
    assert fc.run_fast_command("خلو لتهب", live=True).pending
    launch.assert_not_called()
