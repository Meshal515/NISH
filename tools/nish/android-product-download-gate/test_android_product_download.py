import hashlib
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import android_product_download as gate


def node(label, package="com.google.android.documentsui", clickable=True, enabled=True,
         bounds="[0,0][20,20]"):
    return gate.Node(label, package, clickable, enabled,
                     (10, 10) if bounds == "[0,0][20,20]" else (20, 20))


class GateChecks(unittest.TestCase):
    def test_refuses_all_non_emulator_serials(self):
        for serial in ("", "R52PRIVATE", "localhost:5555", "emulator-5554;echo no"):
            with self.subTest(serial=serial), self.assertRaises(gate.GateError):
                gate.choose_device(serial)
        gate.choose_device("emulator-5554")

    def test_allows_only_synthetic_basename(self):
        self.assertEqual("nish-download-qa-b2a7ef80-inline.html",
                         gate.expected_filename("nish-download-qa-b2a7ef80-inline.html"))
        for name in ("user.pdf", "../private.pdf", "/sdcard/Download/test.pdf", "file;pwd.pdf"):
            with self.subTest(name=name), self.assertRaises(gate.GateError):
                gate.expected_filename(name)

    def test_exact_hash_and_size(self):
        data = b"%PDF-1.4"
        sha = hashlib.sha256(data).hexdigest()
        self.assertEqual(sha, gate.artifact_checks(data, sha, len(data)))
        with self.assertRaisesRegex(gate.GateError, "size mismatch"):
            gate.artifact_checks(data, sha, 2)
        with self.assertRaisesRegex(gate.GateError, "SHA-256"):
            gate.artifact_checks(data+b"A", sha, len(data)+1)

    def test_current_focus_guard(self):
        self.assertEqual("app.nish.hub.beta", gate.read_current_focus(
            "    mCurrentFocus=Window{de98 u0 app.nish.hub.beta/app.buddy.assistant.NishActivity}"))
        self.assertIsNone(gate.read_current_focus("  mCurrentFocus=null"))

    def test_picker_button_is_exact_enabled_and_owned_by_documents_ui(self):
        controls = [node("Save", package="app.nish.hub.beta"),
                    node("Save as"), node("Save", enabled=False), node("حفظ")]
        self.assertEqual((10, 10), gate.sole_target(controls, gate.DOCUMENTS, gate.SAVE_LABELS))
        controls.append(node("حفظ", bounds="[0,0][40,40]"))
        with self.assertRaisesRegex(gate.GateError, "Multiple"):
            gate.sole_target(controls, gate.DOCUMENTS, gate.SAVE_LABELS)

    def test_nodes_ignore_hidden_invalid_unactionable_elements(self):
        xml = '''<hierarchy>
          <node package="app.nish.hub.beta" text="Download file" clickable="true"
                enabled="true" bounds="[10,20][110,70]"/>
          <node package="app.nish.hub.beta" content-desc="Download file" clickable="true"
                enabled="true" bounds="[60,60][90,75]" visible-to-user="false"/>
          <node package="app.nish.hub.beta" text="Download file" clickable="true"
                enabled="true" bounds="[0,0][0,0]"/>
        </hierarchy>'''
        self.assertEqual((60,45),gate.sole_target(gate.ui_nodes(xml),("app.nish.hub.beta",),
                                                  ("download file",)))

    def test_preflight_does_not_mistake_x86_fixture_for_product(self):
        d=gate.Device("emulator-5554")
        with patch.object(d,"text",side_effect=["1","x86_64,arm64-v8a"]) as text:
            with self.assertRaisesRegex(gate.GateError,"ARM64"):
                d.preflight("app.nish.hub.beta","a"*64)
            self.assertEqual(2,text.call_count)
        with patch.object(d,"text",side_effect=["0"]) as text:
            with self.assertRaisesRegex(gate.GateError,"emulator"):
                d.preflight("app.nish.hub.beta","a"*64)
            self.assertEqual(1,text.call_count)

    def test_preflight_pins_exact_installed_apk_before_using_ui(self):
        d=gate.Device("emulator-5554")
        with patch.object(d,"text",side_effect=["1","arm64-v8a","package:/data/app/~~safe/app.nish.hub.beta-X/base.apk","34"]):
            with patch.object(d,"adb",return_value=SimpleNamespace(stdout=b"QA-product")):
                self.assertEqual("34",d.preflight("app.nish.hub.beta",hashlib.sha256(b"QA-product").hexdigest()))
        with patch.object(d,"text",side_effect=["1","arm64-v8a","package:/data/app/~~safe/app.nish.hub.beta-X/base.apk"]):
            with patch.object(d,"adb",return_value=SimpleNamespace(stdout=b"unrelated-apk")):
                with self.assertRaisesRegex(gate.GateError,"SHA-256"):
                    d.preflight("app.nish.hub.beta",hashlib.sha256(b"QA-product").hexdigest())


if __name__ == "__main__":
    unittest.main(verbosity=2)
