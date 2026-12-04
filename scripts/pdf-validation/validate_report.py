"""Validate actual downloaded reports. Machine checks do not certify Section 508 compliance."""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

from pypdf import PdfReader
from pypdf.generic import ArrayObject, ContentStream, DictionaryObject, IndirectObject, NumberObject

VERAPDF_VERSION = "1.30.4"
PDFUA_RULES = 106


def resolve(value):
    return value.get_object() if isinstance(value, IndirectObject) else value


def reference(value):
    ref = value if isinstance(value, IndirectObject) else getattr(value, "indirect_reference", None)
    return (ref.idnum, ref.generation) if ref else None


def tree_entries(tree, field):
    """Read PDF name/number trees, including split trees rather than only their first leaf."""
    tree = resolve(tree)
    if not tree:
        return {}
    pairs = resolve(tree.get(field, []))
    if len(pairs) % 2:
        raise ValueError(f"Malformed PDF {field} tree")
    entries = {str(pairs[i]) if field == "/Names" else int(pairs[i]): pairs[i + 1] for i in range(0, len(pairs), 2)}
    for child in resolve(tree.get("/Kids", [])):
        more = tree_entries(child, field)
        if entries.keys() & more.keys():
            raise ValueError(f"Duplicate PDF {field} tree key")
        entries.update(more)
    return entries


def inspect_pdf(reader, expected):
    errors = []
    def check(condition, message):
        if not condition:
            errors.append(message)

    root = reader.trailer["/Root"]
    check(reader.pdf_header == "%PDF-1.7", "Expected PDF 1.7")
    check(not reader.is_encrypted, "Report must be readable without encryption/passwords")
    check(root.get("/Lang") == expected.get("language", "en"), "Document language does not match")
    check(reader.metadata.title == expected["title"], "Document title does not match the captured report")
    check(resolve(root.get("/MarkInfo", {})).get("/Marked") == True, "Marked document metadata missing")
    check(resolve(root.get("/ViewerPreferences", {})).get("/DisplayDocTitle") == True, "Display-document-title preference missing")
    pages = {reference(page): index for index, page in enumerate(reader.pages)}
    structure = resolve(root.get("/StructTreeRoot", {}))
    check(bool(structure), "Logical structure tree missing")
    parents = tree_entries(structure.get("/ParentTree"), "/Nums")
    tags, elements, element_types, owners, object_links, order = Counter(), [], {}, {}, {}, []
    seen = set()

    def visit(value, page=None, owner=None):
        ref = reference(value)
        value = resolve(value)
        if isinstance(value, ArrayObject):
            for child in value:
                visit(child, page, owner)
        elif isinstance(value, DictionaryObject):
            if ref:
                if ref in seen:
                    check(False, "Duplicate/cyclic structure-tree reference")
                    return
                seen.add(ref)
            page = value.get("/Pg", page)
            if value.get("/S"):
                tags[str(value["/S"])] += 1
                element_types[ref] = str(value["/S"])
                elements.append(value)
                owner = ref
            if "/MCID" in value:
                content(int(value["/MCID"]), page, owner)
            elif value.get("/Type") == "/OBJR":
                object_links[reference(value.get("/Obj"))] = owner
            elif "/K" in value:
                visit(value["/K"], page, owner)
        elif isinstance(value, NumberObject):
            content(int(value), page, owner)

    def content(mcid, page, owner):
        page_ref = reference(page)
        check(page_ref in pages and owner is not None and mcid >= 0, "Structure content has an invalid page/owner")
        key = (page_ref, mcid)
        check(key not in owners, "Duplicate structure content reference")
        owners[key] = owner
        if page_ref in pages:
            order.append(pages[page_ref])

    visit(structure.get("/K"))
    for tag in ["/Document", "/H1", "/H2", "/P", "/TOC", "/TOCI", "/Table", "/TR", "/TH", "/TD", "/Link"]:
        check(tags[tag] > 0, f"Meaningful {tag} tags missing")
    check(bool(order) and order == sorted(order), "Logical reading order jumps to an earlier page")
    count = expected.get("figureCount", 0)
    check(tags["/Figure"] == count, "Figure tag count differs from captured images")
    check(tags["/Caption"] >= count, "Figure captions are missing from the structure tree")
    for element in elements:
        if element.get("/S") == "/Figure":
            check(bool(str(element.get("/Alt", "")).strip()), "Figure alternative is empty")
        if element.get("/S") == "/TH":
            attributes = resolve(element.get("/A", []))
            if isinstance(attributes, DictionaryObject):
                attributes = [attributes]
            check(any(resolve(a).get("/O") == "/Table" and resolve(a).get("/Scope") in ["/Row", "/Column", "/Both"]
                      for a in attributes if isinstance(resolve(a), DictionaryObject)), "Table header lacks a valid scope")

    destinations = tree_entries(resolve(root.get("/Names", {})).get("/Dests"), "/Names")
    destinations.update({str(k).lstrip("/"): v for k, v in resolve(root.get("/Dests", {})).items()})
    def valid_destination(value):
        value = resolve(value)
        if isinstance(value, DictionaryObject):
            value = resolve(value.get("/D"))
        if isinstance(value, ArrayObject):
            return bool(value) and reference(value[0]) in pages
        if isinstance(value, str):
            target = destinations.get(value.lstrip("/"))
            return target is not None and valid_destination(target) if not isinstance(resolve(target), str) else False
        return False

    check(bool(destinations), "Named section destinations missing")
    for name, destination in destinations.items():
        check(valid_destination(destination), f"Invalid named destination: {name}")
    annotations, fonts, marked = 0, set(), set()
    for page in reader.pages:
        page_ref = reference(page)
        check(page.get("/Tabs") == "/S", "Page lacks document-structure tab order")
        parent_array = resolve(parents.get(page.get("/StructParents"), []))
        for operands, operator in ContentStream(page.get_contents(), reader).operations:
            if operator == b"BDC" and len(operands) > 1:
                properties = resolve(operands[1])
                if isinstance(properties, DictionaryObject) and "/MCID" in properties:
                    mcid = int(properties["/MCID"])
                    key = (page_ref, mcid)
                    marked.add(key)
                    check(key in owners, "Painted marked content is absent from the structure tree")
                    check(isinstance(parent_array, ArrayObject) and 0 <= mcid < len(parent_array)
                          and reference(parent_array[mcid]) == owners.get(key), "Page ParentTree association is invalid")
        for ref in resolve(page.get("/Annots", [])):
            annotation = resolve(ref)
            if annotation.get("/Subtype") != "/Link":
                continue
            annotations += 1
            parent = reference(parents.get(annotation.get("/StructParent")))
            owner = object_links.get(reference(ref))
            check(owner is not None and owner == parent and element_types.get(owner) == "/Link", "Link annotation lacks its matching structure/ParentTree references")
            check(bool(str(annotation.get("/Contents", "")).strip()), "Link annotation has no accessible description")
            action = resolve(annotation.get("/A", {}))
            if action.get("/S") == "/URI":
                check(bool(action.get("/URI")), "External link target is empty")
            else:
                check(action.get("/S") in [None, "/GoTo"] and valid_destination(action.get("/D", annotation.get("/Dest"))),
                      "Internal link target is invalid")
        for font in resolve(page["/Resources"].get("/Font", {})).values():
            if reference(font) in fonts:
                continue
            fonts.add(reference(font))
            font = resolve(font)
            mapping = resolve(font.get("/ToUnicode"))
            check(mapping is not None and bool(mapping.get_data()), "Font lacks a Unicode mapping")
            descendants = resolve(font.get("/DescendantFonts", [font]))
            for descendant in descendants:
                descriptor = resolve(resolve(descendant).get("/FontDescriptor", {}))
                embedded = next((resolve(descriptor[key]) for key in ["/FontFile", "/FontFile2", "/FontFile3"] if key in descriptor), None)
                check(embedded is not None and bool(embedded.get_data()), "Font program is not embedded")
    check(bool(fonts) and annotations > 0, "Fonts or navigable links missing")
    check(set(owners) <= marked, "Structure references content that is not painted")

    bookmarks, outline_seen = [], set()
    def outline(value):
        while value:
            ref, item = reference(value), resolve(value)
            if ref in outline_seen:
                check(False, "Cyclic bookmark chain")
                return
            outline_seen.add(ref)
            bookmarks.append(str(item.get("/Title", "")))
            check(bool(bookmarks[-1].strip()), "Bookmark title is empty")
            action = resolve(item.get("/A", {}))
            check(valid_destination(item.get("/Dest", action.get("/D"))), "Bookmark target is invalid")
            outline(item.get("/First"))
            value = item.get("/Next")
    outline(resolve(root.get("/Outlines", {})).get("/First"))
    check(bool(bookmarks), "Heading bookmarks missing")
    for heading in expected.get("headings", []):
        check(heading in bookmarks, f"Heading bookmark missing: {heading}")
    text = "\n".join(page.extract_text() or "" for page in reader.pages)
    check("\ufffd" not in text, "Extracted text contains replacement characters")
    normalized = " ".join(text.split())
    literal = re.sub(r"\s+", "", text).replace("\u200b", "").replace("\u00ad", "")
    for value in expected.get("text", []):
        check(" ".join(value.split()) in normalized, f"Expected readable text missing: {value}")
    for value in expected.get("literals", []):
        check(re.sub(r"\s+", "", value) in literal, f"Literal identifier/checksum/sequence was altered: {value}")
    return {"passed": not errors, "errors": errors, "pages": len(reader.pages), "tags": dict(tags), "fonts": len(fonts),
            "links": annotations, "destinations": len(destinations), "bookmarks": bookmarks, "markedContent": len(marked), "text": text}


def verify_verapdf(payload, pdf):
    report = payload["report"]
    jobs = report.get("jobs", [])
    if len(jobs) != 1 or Path(jobs[0]["itemDetails"]["name"]).resolve() != pdf.resolve():
        raise ValueError("veraPDF did not validate exactly the requested PDF")
    results = jobs[0].get("validationResult", [])
    if isinstance(results, dict):
        results = [results]
    if len(results) != 1:
        raise ValueError("veraPDF validation results missing or ambiguous")
    result, batch = results[0], report["batchSummary"]
    details = result["details"]
    if (result.get("compliant") is not True or result.get("profileName") != "PDF/UA-1 validation profile"
        or result.get("jobEndStatus") != "normal" or details.get("passedRules") != PDFUA_RULES
        or details.get("failedRules") != 0 or details.get("failedChecks") != 0
        or batch.get("totalJobs") != 1 or batch["validationSummary"].get("failedJobCount") != 0
        or any(batch.get(key, 0) for key in ["outOfMemory", "veraExceptions", "failedEncryptedJobs", "failedParsingJobs"])):
        raise ValueError("veraPDF PDF/UA-1 validation failed; see the retained raw report")
    releases = report["buildInformation"]["releaseDetails"]
    if not any(item.get("id") == "core" and item.get("version") == VERAPDF_VERSION for item in releases):
        raise ValueError(f"Expected veraPDF {VERAPDF_VERSION}")
    return {"passed": True, "version": VERAPDF_VERSION, "profile": result["profileName"], **details}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("--expected", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--verapdf-home", type=Path, default=os.environ.get("VERAPDF_HOME", "tmp/verapdf/validator"))
    args = parser.parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    result = {"passed": False, "pdf": str(args.pdf.resolve()), "manualAcceptance": "Still required; this is not Section 508 certification."}
    try:
        expected = json.loads(args.expected.read_text(encoding="utf-8-sig"))
        result["sha256"] = hashlib.sha256(args.pdf.read_bytes()).hexdigest()
        result["structure"] = inspect_pdf(PdfReader(args.pdf, strict=True), expected)
        args.output.with_suffix(".text.txt").write_text(result["structure"].pop("text"), encoding="utf-8")
        java = str(Path(os.environ["JAVA_HOME"]) / "bin" / ("java.exe" if os.name == "nt" else "java")) if os.environ.get("JAVA_HOME") else shutil.which("java")
        if not java or not (args.verapdf_home / "bin" / f"cli-{VERAPDF_VERSION}.jar").is_file():
            raise ValueError("Install Java and the pinned veraPDF CLI; configure JAVA_HOME and VERAPDF_HOME. Validation cannot be skipped.")
        process = subprocess.run([java, "-XX:+IgnoreUnrecognizedVMOptions", "--add-exports=java.base/sun.security.pkcs=ALL-UNNAMED",
            "-Dfile.encoding=UTF-8", f"-Dapp.home={args.verapdf_home.resolve()}", f"-Dbasedir={args.verapdf_home.resolve()}",
            "-cp", str(args.verapdf_home.resolve() / "bin" / "*"), "org.verapdf.apps.GreenfieldCliWrapper", "-f", "ua1", "--format", "json", str(args.pdf.resolve())],
            capture_output=True, text=True, encoding="utf-8", timeout=120, check=False)
        args.output.with_suffix(".verapdf.json").write_text(process.stdout, encoding="utf-8")
        args.output.with_suffix(".verapdf.stderr.txt").write_text(process.stderr, encoding="utf-8")
        if process.returncode:
            raise ValueError(f"veraPDF exited with code {process.returncode}")
        result["verapdf"] = verify_verapdf(json.loads(process.stdout), args.pdf)
        result["passed"] = result["structure"]["passed"] and result["verapdf"]["passed"]
    except Exception as error:
        result["error"] = str(error)
    args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({key: result[key] for key in ["passed", "pdf", "error"] if key in result}, ensure_ascii=True))
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
