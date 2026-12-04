"""Install the pinned, checksum-verified veraPDF CLI into a local test-tools directory."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

VERSION = "1.30.4"
URL = f"https://software.verapdf.org/releases/1.30/verapdf-greenfield-{VERSION}-installer.zip"
INSTALLER_SHA256 = "81ff553ccea73dd262cce65d4c9918800754a50432424ec799e9d141e38e72bb"


def install(destination):
    destination = destination.resolve()
    cli = destination / "bin" / f"cli-{VERSION}.jar"
    if cli.is_file():
        return destination
    if destination.exists() and any(destination.iterdir()):
        raise ValueError("Choose an empty directory; an existing installation will not be replaced")
    java = str(Path(os.environ["JAVA_HOME"]) / "bin" / ("java.exe" if os.name == "nt" else "java")) if os.environ.get("JAVA_HOME") else shutil.which("java")
    if not java:
        raise ValueError("Install Java 17 or configure JAVA_HOME first")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="verapdf-install-", dir=destination.parent) as name:
        work = Path(name).resolve()
        if not work.is_relative_to(destination.parent):
            raise ValueError("Installer workspace escaped its destination parent")
        archive, installer, config = work / "installer.zip", work / "installer.jar", work / "auto-install.xml"
        with urllib.request.urlopen(URL, timeout=60) as response, archive.open("wb") as output:
            shutil.copyfileobj(response, output)
        with zipfile.ZipFile(archive) as package:
            entries = [name for name in package.namelist() if name.endswith(f"/verapdf-izpack-installer-{VERSION}.jar")]
            if len(entries) != 1:
                raise ValueError("Unexpected veraPDF installer archive")
            installer.write_bytes(package.read(entries[0]))
        if hashlib.sha256(installer.read_bytes()).hexdigest() != INSTALLER_SHA256:
            raise ValueError("veraPDF installer checksum mismatch; refusing to run downloaded code")
        root = ET.Element("AutomatedInstallation", langpack="eng")
        ET.SubElement(root, "com.izforge.izpack.panels.htmlhello.HTMLHelloPanel", id="welcome")
        target = ET.SubElement(root, "com.izforge.izpack.panels.target.TargetPanel", id="install_dir")
        ET.SubElement(target, "installpath").text = str(destination)
        packs = ET.SubElement(root, "com.izforge.izpack.panels.packs.PacksPanel", id="sdk_pack_select")
        for index, label in enumerate(["veraPDF GUI", "veraPDF CLI", "veraPDF Documentation", "veraPDF Sample Plugins"]):
            ET.SubElement(packs, "pack", index=str(index), name=label, selected=str(index == 1).lower())
        ET.SubElement(root, "com.izforge.izpack.panels.install.InstallPanel", id="install")
        ET.SubElement(root, "com.izforge.izpack.panels.finish.FinishPanel", id="finish")
        ET.ElementTree(root).write(config, encoding="utf-8", xml_declaration=True)
        result = subprocess.run([java, "-Djava.awt.headless=true", "-jar", str(installer), str(config)],
            capture_output=True, text=True, encoding="utf-8", timeout=180, check=False)
        (destination.parent / "verapdf-install.log").write_text(result.stdout + "\n" + result.stderr, encoding="utf-8")
        if result.returncode or not cli.is_file():
            raise ValueError("veraPDF installation failed; see verapdf-install.log")
    return destination


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--destination", type=Path, default=Path("tmp/verapdf/validator"))
    print(install(parser.parse_args().destination))
