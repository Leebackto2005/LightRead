"""Verify runtime inputs and create a credential-free unpacked extension archive."""
from __future__ import annotations
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "extension"
FILES = set("""audio.js content.js manifest.json offscreen.html offscreen.js popup.css popup.html
popup.js speech-ui.js syntax.js tts.js vault.js vocab.js worker.js""".split())
LICENSES = set("""ECDICT.txt UK-GPL3.txt US-cmudict-ipa.txt US-cmudict.txt buffer-MIT.txt
eng-model-Apache.txt ieee754-BSD.txt ipa-LICENSE ipa-README.md ipa-en_UK.txt ipa-en_US.txt
regenerator-runtime.txt tesseract-core.txt tesseract.js.md tesseract.min.js.LICENSE.txt
worker.min.js.LICENSE.txt zlibjs.txt""".split())
OCR = set("""eng.traineddata.gz tesseract-core-lstm.wasm.js tesseract-core-simd-lstm.wasm.js
tesseract.min.js worker.min.js""".split())
PATTERNS = (
    rb"(?i)\bsk-(?:api-)?[a-z0-9_-]{23,}",
    rb"(?i)\b(?:gh[pousr]_|github_pat_)[a-z0-9_]{25,}",
    rb"-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----",
    rb"(?i)(?:[a-z]:[\\/]+users[\\/]+|/Users/)[a-z0-9_-]+[\\/]",
    rb"(?i)\bBearer\s+[a-z0-9_.-]{22,}",
)
CHECK = [re.compile(p) for p in PATTERNS]


def require(ok, label):
    if not ok:
        raise ValueError(label)


def scan(path: Path, data: bytes):
    for i, pattern in enumerate(CHECK):
        require(not pattern.search(data), f"Check private data in {path.name} (rule {i+1})")


def entries():
    data = {}
    expected = FILES | {"licenses/" + x for x in LICENSES} | {"ocr/" + x for x in OCR}
    expected.update(f"icons/{i}.png" for i in (16, 32, 48, 128))
    keys = set()
    for f in sorted(EXT.rglob("*")):
        require(not f.is_symlink(), "No linked files allowed")
        if not f.is_file():
            continue
        name = f.relative_to(EXT).as_posix()
        content = f.read_bytes()
        require(bool(content), f"Empty file: {name}")
        scan(f, content)
        if re.fullmatch(r"dict/[a-z][a-z_]?\.json", name):
            shard = json.loads(content)
            for word in shard:
                require(word not in keys, f"Duplicate word in {name}")
                require(re.sub("[^a-z]", "_", word[:2]) == f.stem, f"Wrong index in {name}")
            keys.update(shard)
        else:
            require(name in expected, f"Unexpected file: {name}")
            expected.remove(name)
        data[name] = content
    require(not expected, f"Missing files: {sorted(expected)}")
    require(len(keys) == 399200, "Check dictionary size against source version")
    manifest = json.loads(data["manifest.json"])
    require(manifest["manifest_version"] == 3, "Expected Manifest V3")
    require(set(manifest["permissions"]) == {"storage", "activeTab", "offscreen"}, "Check extension permissions")
    require(set(manifest["host_permissions"]) == {
        "https://api.deepseek.com/*", "https://api.minimaxi.com/*"
    }, "Unexpected host permissions")
    for path in FILES:
        require(b"127.0.0.1" not in data[path] and b"localhost" not in data[path], "Unexpected local endpoint")
    require(re.fullmatch(r"\d+\.\d+\.\d+", manifest["version"]), "Invalid version")
    for name in ("GUIDE.md", "THIRD_PARTY.md"):
        data[name] = (ROOT / name).read_bytes()
        scan(Path(name), data[name])
    return manifest["version"], data


def main():
    version, data = entries()
    folder = ROOT / "dist"
    folder.mkdir(exist_ok=True)
    dest = folder / f"LightRead-EgoLite-{version}.zip"
    with ZipFile(dest, "w") as z:
        for name, raw in sorted(data.items()):
            info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, raw, compress_type=ZIP_DEFLATED, compresslevel=7)
    with ZipFile(dest) as z:
        require(z.testzip() is None, "CRC error")
        require(set(z.namelist()) == set(data), "Unexpected contents")
        for name, raw in data.items():
            require(z.read(name) == raw, name)
    digest = hashlib.sha256(dest.read_bytes()).hexdigest()
    (folder / "SHA256SUMS.txt").write_bytes(f"{digest}  {dest.name}\n".encode("ascii"))
    print(f"Verified {len(data)} files, {dest.stat().st_size:,} bytes, SHA-256 {digest}")


if __name__ == "__main__":
    main()
