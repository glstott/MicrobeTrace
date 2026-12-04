import copy
import io
from pathlib import Path
import unittest

from pypdf import PdfReader, PdfWriter
from pypdf.generic import BooleanObject, DictionaryObject, NameObject

from validate_report import inspect_pdf, tree_entries, verify_verapdf, VERAPDF_VERSION


class ValidatorTests(unittest.TestCase):
    def report(self):
        return {"report": {"buildInformation": {"releaseDetails": [{"id":"core", "version":VERAPDF_VERSION}]},
            "jobs": [{"itemDetails": {"name":str(Path("report.pdf").resolve())}, "validationResult": [{
                "compliant":True, "profileName":"PDF/UA-1 validation profile", "jobEndStatus":"normal",
                "details":{"passedRules":106,"failedRules":0,"failedChecks":0}}]}],
            "batchSummary":{"totalJobs":1,"validationSummary":{"failedJobCount":0}}}}

    def test_accepts_successful_pdfua_report(self):
        result = verify_verapdf(self.report(), Path("report.pdf"))
        self.assertTrue(result["passed"])
        self.assertEqual(result["passedRules"], 106)

    def test_never_passes_missing_wrong_failed_or_empty_validator_results(self):
        changes = {
            "no jobs": lambda r: r["report"].update(jobs=[]),
            "wrong input": lambda r: r["report"]["jobs"][0]["itemDetails"].update(name="another.pdf"),
            "no validation": lambda r: r["report"]["jobs"][0].update(validationResult=[]),
            "false result": lambda r: r["report"]["jobs"][0]["validationResult"][0].update(compliant=False),
            "truthy string": lambda r: r["report"]["jobs"][0]["validationResult"][0].update(compliant="true"),
            "wrong profile": lambda r: r["report"]["jobs"][0]["validationResult"][0].update(profileName="PDF/A-1b validation profile"),
            "no rules": lambda r: r["report"]["jobs"][0]["validationResult"][0]["details"].update(passedRules=0),
            "partial rules": lambda r: r["report"]["jobs"][0]["validationResult"][0]["details"].update(passedRules=1),
            "failed checks": lambda r: r["report"]["jobs"][0]["validationResult"][0]["details"].update(failedChecks=1),
            "failed rules": lambda r: r["report"]["jobs"][0]["validationResult"][0]["details"].update(failedRules=1),
            "parsing failure": lambda r: r["report"]["batchSummary"].update(failedParsingJobs=1),
            "out of memory": lambda r: r["report"]["batchSummary"].update(outOfMemory=1),
            "missing job": lambda r: r["report"]["batchSummary"]["validationSummary"].update(failedJobCount=1),
            "wrong version": lambda r: r["report"]["buildInformation"]["releaseDetails"][0].update(version="0.0"),
        }
        for name, change in changes.items():
            with self.subTest(name=name):
                report = copy.deepcopy(self.report()); change(report)
                with self.assertRaises((ValueError, KeyError)):
                    verify_verapdf(report, Path("report.pdf"))

    def test_split_name_and_number_trees(self):
        self.assertEqual(tree_entries({"/Kids":[{"/Nums":[0,"a"]},{"/Nums":[7,"b"]}]}, "/Nums"), {0:"a",7:"b"})
        self.assertEqual(tree_entries({"/Names":["section","target"]}, "/Names"), {"section":"target"})
        for broken in [{"/Nums":[1]}, {"/Kids":[{"/Nums":[1,"a"]},{"/Nums":[1,"b"]}]}]:
            with self.assertRaises(ValueError):
                tree_entries(broken, "/Nums")

    def reader(self):
        writer = PdfWriter(); writer.pdf_header = b"%PDF-1.7"
        writer.add_blank_page(width=200, height=200); writer.add_metadata({"/Title":"Test report"})
        writer._root_object.update({NameObject("/Lang"):NameObject("/en"),
            NameObject("/MarkInfo"):DictionaryObject({NameObject("/Marked"):BooleanObject(True)}),
            NameObject("/ViewerPreferences"):DictionaryObject({NameObject("/DisplayDocTitle"):BooleanObject(False)})})
        data = io.BytesIO(); writer.write(data); data.seek(0)
        return PdfReader(data)

    def test_tagged_flag_alone_cannot_pass(self):
        result = inspect_pdf(self.reader(), {"title":"Test report", "language":"en", "figureCount":1})
        self.assertFalse(result["passed"])
        for message in ["Logical structure tree missing", "Meaningful /H1 tags missing", "Figure tag count differs from captured images",
                        "Display-document-title preference missing", "Heading bookmarks missing"]:
            self.assertIn(message, result["errors"])

    def test_missing_text_and_literal_inputs_fail(self):
        result = inspect_pdf(self.reader(), {"title":"Expected title", "text":["Café αβ"], "literals":["ACGT0123456789"]})
        self.assertIn("Document title does not match the captured report", result["errors"])
        self.assertIn("Expected readable text missing: Café αβ", result["errors"])
        self.assertIn("Literal identifier/checksum/sequence was altered: ACGT0123456789", result["errors"])


if __name__ == "__main__":
    unittest.main()
