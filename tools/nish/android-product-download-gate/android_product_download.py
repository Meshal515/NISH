#!/usr/bin/env python3
"""Acceptance driver for a real, already-installed NISH ARM64 QA APK.

This does not create a model turn, install, access any physical device, or start
an app with substituted server code. Prepare the synthetic chat/project in the
real APK first and then drive one uniquely named case per invocation.
"""
from __future__ import annotations

import argparse
import hashlib
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from collections.abc import Callable
from pathlib import Path

PACKAGES = ("app.nish.hub.beta", "app.nish.hub")
DOCUMENTS = ("com.android.documentsui", "com.google.android.documentsui")
SAVE_LABELS = ("save", "حفظ")
FILENAME_RE = re.compile(r"nish-download-qa-[a-z0-9]{8,32}-[a-z][a-z0-9-]{0,27}\.[a-z0-9]{1,8}")
DIGEST_RE = re.compile(r"[a-f0-9]{64}")
ROW_RE = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")
SELECTOR_RE = re.compile(r"[\S ]{1,180}")


class GateError(RuntimeError):
    pass


def choose_device(serial: str) -> None:
    if not re.fullmatch(r"emulator-[0-9]{4,6}", serial):
        raise GateError("An explicitly identified disposable emulator is required; physical devices are not accepted.")


def expected_filename(name: str) -> str:
    if not FILENAME_RE.fullmatch(name):
        raise GateError("Filename must be a unique synthetic nish-download-qa-<nonce>-<case>.<ext> filename.")
    return name


def check_digest(digest: str) -> str:
    if not DIGEST_RE.fullmatch(digest):
        raise GateError("Supply the expected lowercase SHA-256.")
    return digest


@dataclass(frozen=True)
class Node:
    label: str
    package: str
    clickable: bool
    enabled: bool
    point: tuple[int, int] | None


def ui_nodes(xml: str) -> list[Node]:
    try:
        root = ET.fromstring(xml)
    except ET.ParseError as error:
        raise GateError("UI hierarchy was unavailable.") from error
    nodes = []
    for raw in root.iter("node"):
        bounds = ROW_RE.fullmatch(raw.get("bounds", ""))
        point = None
        if bounds:
            x1, y1, x2, y2 = map(int, bounds.groups())
            if x2 > x1 and y2 > y1:
                point = ((x1 + x2) // 2, (y1 + y2) // 2)
        if raw.get("visible-to-user", "true") != "true":
            continue
        for label in {raw.get("content-desc", "").strip(), raw.get("text", "").strip()} - {""}:
            nodes.append(Node(label, raw.get("package", ""), raw.get("clickable") == "true",
                              raw.get("enabled") == "true", point))
    return nodes


def sole_target(nodes: list[Node], packages: tuple[str, ...],
                expected: tuple[str, ...]) -> tuple[int, int] | None:
    points = {
        node.point for node in nodes
        if node.package in packages and node.clickable and node.enabled and node.point
        and node.label.casefold() in expected
    }
    if len(points) > 1:
        raise GateError("Multiple matching controls; isolate the exact Download button before running.")
    return next(iter(points)) if points else None


def read_current_focus(output: str) -> str | None:
    match = re.search(r"(?m)^\s*mCurrentFocus=.*?\s([A-Za-z0-9_.]+)/[^\s}]+", output)
    return match.group(1) if match else None


def artifact_checks(data: bytes, expected_sha: str, expected_size: int) -> str:
    if len(data) != expected_size:
        raise GateError(f"Saved file size mismatch: expected {expected_size}, received {len(data)}.")
    result = hashlib.sha256(data).hexdigest()
    if result != expected_sha:
        raise GateError("Saved file SHA-256 does not match the canonical artifact.")
    return result


class Device:
    def __init__(self, serial: str):
        choose_device(serial)
        self.serial = serial

    def adb(self, *args: str, timeout: int = 25, check: bool = True) -> subprocess.CompletedProcess[bytes]:
        try:
            process = subprocess.run(["adb", "-s", self.serial, *args], capture_output=True,
                                     timeout=timeout, check=False)
        except (FileNotFoundError, subprocess.TimeoutExpired) as error:
            raise GateError("ADB is unavailable or its operation timed out.") from error
        if check and process.returncode != 0:
            # Never dump device logs, UI hierarchies, IDs, or credentials into the report.
            raise GateError(f"ADB {args[0]} failed (exit={process.returncode}).")
        return process

    def text(self, *args: str) -> str:
        return self.adb(*args).stdout.decode("utf-8", "replace").strip()

    def preflight(self, package: str, apk_sha: str) -> str:
        if self.text("shell", "getprop", "ro.kernel.qemu") != "1":
            raise GateError("ADB target is not confirmed as a disposable emulator.")
        abi = self.text("shell", "getprop", "ro.product.cpu.abilist").split(",")[0]
        if abi != "arm64-v8a":
            raise GateError("Real product verification needs native ARM64; x86 save fixtures are not accepted.")
        paths = self.text("shell", "pm", "path", package).splitlines()
        if len(paths) != 1 or not re.fullmatch(r"package:/data/app/[A-Za-z0-9_~+./=-]+/base\.apk", paths[0]):
            raise GateError("Exactly one installed product APK is required, not a bridge fixture.")
        path = paths[0].removeprefix("package:")
        apk = self.adb("exec-out", "cat", path, timeout=60).stdout
        if hashlib.sha256(apk).hexdigest() != apk_sha:
            raise GateError("The installed APK SHA-256 does not match this QA candidate.")
        return self.text("shell", "getprop", "ro.build.version.sdk")

    def focus(self) -> str | None:
        return read_current_focus(self.text("shell", "dumpsys", "window", "windows"))

    def ui(self, name: str) -> list[Node]:
        xml = f"/data/local/tmp/nish-qa-{expected_filename(name)}.xml"
        self.adb("shell", "uiautomator", "dump", xml)
        return ui_nodes(self.text("shell", "cat", xml))

    def exists(self, canonical: str) -> bool:
        return self.adb("shell", "test", "-e", canonical, check=False).returncode == 0

    def tap(self, point: tuple[int, int]) -> None:
        self.adb("shell", "input", "tap", *map(str, point))


def wait_for(condition: Callable[[], object], label: str, seconds: float = 20) -> object:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if result := condition():
            return result
        time.sleep(0.35)
    raise GateError(f"Timed out: {label}.")


def validate_case(args) -> None:
    choose_device(args.serial)
    expected_filename(args.filename)
    check_digest(args.apk_sha256)
    if not SELECTOR_RE.fullmatch(args.trigger.strip()):
        raise GateError("Provide the exact accessible name of the intended Download control.")
    if args.outcome == "saved":
        check_digest(args.expected_sha256)
        if not 0 <= args.expected_size <= 16 * 1024 * 1024:
            raise GateError("Use a synthetic fixture from zero to 16 MiB.")
    if args.outcome == "denied" and not SELECTOR_RE.fullmatch(args.error_label.strip()):
        raise GateError("Provide the exact visible localized failure label for a denied file.")


def run_case(args) -> None:
    validate_case(args)
    dev = Device(args.serial)
    api = dev.preflight(args.package, args.apk_sha256)
    path = "/sdcard/Download/" + args.filename
    if dev.exists(path):
        raise GateError("The synthetic destination already exists. Choose a fresh run nonce; nothing was deleted.")
    if dev.focus() != args.package:
        raise GateError("Open the synthetic NISH chat or preview before running this case.")
    trigger = sole_target(dev.ui(args.filename), (args.package,), (args.trigger.strip().casefold(),))
    if trigger is None:
        raise GateError("The exact Download button is absent, disabled, or not tappable.")
    if dev.focus() != args.package:
        raise GateError("NISH lost foreground focus before the download.")
    print(f"stage=product-tap api={api} name={args.filename}", flush=True)
    dev.tap(trigger)

    def picker():
        if dev.focus() not in DOCUMENTS:
            return None
        nodes = dev.ui(args.filename)
        if not any(node.label == args.filename and node.package in DOCUMENTS for node in nodes):
            return None
        return sole_target(nodes, DOCUMENTS, SAVE_LABELS)

    save = wait_for(picker, "real Android DocumentsUI with the exact synthetic filename")
    if dev.focus() not in DOCUMENTS:
        raise GateError("DocumentsUI lost focus before confirmation.")
    print("stage=documentsui-confirmed", flush=True)
    if args.outcome == "cancelled":
        dev.adb("shell", "input", "keyevent", "KEYCODE_BACK")
    else:
        dev.tap(save)
    wait_for(lambda: dev.focus() == args.package, "return to the same NISH APK")
    if args.outcome == "saved":
        until = time.monotonic() + 25
        reason = "No output file appeared in Downloads."
        while time.monotonic() < until:
            if dev.exists(path):
                if dev.text("shell", "stat", "-c", "%s", path) != str(args.expected_size):
                    reason = "Output size was incorrect after the picker returned."
                else:
                    data = dev.adb("exec-out", "cat", path).stdout
                    sha = artifact_checks(data, args.expected_sha256, args.expected_size)
                    print(f"PASS Android product downloaded {args.filename} "
                          f"bytes={len(data)} sha256={sha}", flush=True)
                    return
            time.sleep(.35)
        raise GateError(reason)

    if args.outcome == "denied":
        def failure_label():
            return any(node.package == args.package and node.label == args.error_label.strip()
                       for node in dev.ui(args.filename))
        wait_for(failure_label, "visible save failure after permission was denied")
    # Including a provider-created zero-byte placeholder is a failure on the
    # built-in Downloads provider. Existing unrelated user files are never read.
    time.sleep(1.2)
    if dev.exists(path):
        raise GateError("Cancellation or denial left a file in the claimed download location.")
    print(f"PASS Android product {args.outcome}: no file in Downloads", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serial", required=True)
    parser.add_argument("--package", choices=PACKAGES, required=True)
    parser.add_argument("--apk-sha256", required=True)
    parser.add_argument("--filename", required=True)
    parser.add_argument("--trigger", required=True)
    parser.add_argument("--outcome", choices=("saved", "cancelled", "denied"), required=True)
    parser.add_argument("--expected-size", type=int, default=-1)
    parser.add_argument("--expected-sha256", default="")
    parser.add_argument("--error-label", default="")
    try:
        run_case(parser.parse_args())
        return 0
    except GateError as error:
        print(f"NOT VERIFIED: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
