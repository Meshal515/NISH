"""Process-local event index. WinEvent callbacks never walk UIA or block on COM."""

import ctypes as c
from ctypes import wintypes as w
import threading, time
from collections import deque
import win32gui
import win32api


class DesktopIndex:
    def __init__(self):
        self.epoch = 0
        self.snapshot = None
        self.foreground = win32gui.GetForegroundWindow()
        self.events = deque(maxlen=64)
        self.audit = deque(maxlen=64)
        self.lock = threading.Lock()
        self.thread = None
        self.ready = threading.Event()
        self.active = False

    def invalidate(self):
        self.epoch += 1
        self.snapshot = None

    def start(self):
        if self.thread is None:
            self.thread = threading.Thread(target=self.watch, daemon=True)
            self.thread.start()
            self.ready.wait(0.3)

    def watch(self):
        self.tid = win32api.GetCurrentThreadId()
        u = c.WinDLL("user32", use_last_error=True)
        callback = c.WINFUNCTYPE(None, w.HANDLE, w.DWORD, w.HWND, w.LONG, w.LONG, w.DWORD, w.DWORD)

        @callback
        def receive(hook, event, hwnd, obj, child, tid, stamp):
            if not hwnd:
                return
            if event == 3:
                self.foreground = hwnd
            if event != 3 and hwnd != self.foreground and u.GetAncestor(hwnd, 2) != self.foreground:
                return
            self.invalidate()
            self.events.append((event, (c.windll.kernel32.GetTickCount() - stamp) & 0xFFFFFFFF))

        u.GetAncestor.restype = w.HWND
        u.SetWinEventHook.argtypes = [w.DWORD, w.DWORD, w.HMODULE, callback, w.DWORD, w.DWORD, w.DWORD]
        u.SetWinEventHook.restype = w.HANDLE
        handles = [
            u.SetWinEventHook(a, b, None, receive, 0, 0, 2) for a, b in [(3, 3), (0x8000, 0x8005), (0x800A, 0x800E)]
        ]
        self.active = all(handles)
        self.ready.set()
        try:
            win32gui.PumpMessages()
        finally:
            for h in handles:
                if h:
                    u.UnhookWinEvent(w.HANDLE(h))
            self.active = False

    def read(self, scan, width, height):
        self.start()
        with self.lock:
            row = self.snapshot
            key = (win32gui.GetForegroundWindow(), width, height, self.epoch)
            if self.active and row and row[0] == key and time.monotonic() - row[1] < 0.65:
                return row[2]
            result = scan(width, height)
            if key[3] == self.epoch and key[0] == result[0]:
                self.snapshot = key, time.monotonic(), result
            return result

    def record(self, kind, status, ms):
        self.audit.append(dict(time=round(time.time(), 2), action=kind, status=status, ms=round(ms, 2)))

    def close(self):
        if self.active:
            win32api.PostThreadMessage(self.tid, 18, 0, 0)
