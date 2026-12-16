"""Fetch a verified, checkout-local Node runtime when the pinned version is absent."""
from hashlib import sha256
from pathlib import Path
from platform import machine, system
from shutil import copyfileobj
from tarfile import open as open_tar
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
VERSION = (ROOT / ".node-version").read_text(encoding="utf-8").strip()
# nodejs.org/dist/v24.24.0/SHASUMS256.txt
CHECKSUMS = {
    "win-x64": "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc",
    "linux-x64": "e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17",
    "linux-arm64": "1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31",
}


def install():
    arch = {"x86_64":"x64", "amd64":"x64", "aarch64":"arm64", "arm64":"arm64"}.get(machine().lower())
    os_name = {"Windows":"win", "Linux":"linux"}.get(system())
    platform = f"{os_name}-{arch}"
    if platform not in CHECKSUMS:
        raise SystemExit(f"Provide Node {VERSION} on PATH for this platform.")
    if os_name == "linux":
        import tarfile
        if not hasattr(tarfile, "data_filter"):
            raise SystemExit("Use a patched Python 3.11 or later with tarfile data filters, or supply the pinned Node.")
    folder = f"node-v{VERSION}-{platform}"
    runtime = ROOT / ".runtime"
    destination = runtime / folder
    windows = os_name == "win"
    if (destination / ("node.exe" if windows else "bin/node")).is_file():
        print(destination)
        return
    if destination.exists():
        raise SystemExit(f"Move the incomplete portable Node directory first: {destination}")
    runtime.mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="node-download-", dir=runtime) as stage:
        archive = Path(stage) / (folder + (".zip" if windows else ".tar.xz"))
        url = f"https://nodejs.org/dist/v{VERSION}/{archive.name}"
        print("Downloading", url, flush=True)
        with urlopen(url, timeout=120) as response, archive.open("xb") as target:
            copyfileobj(response, target)
        if sha256(archive.read_bytes()).hexdigest() != CHECKSUMS[platform]:
            raise SystemExit("Node archive SHA-256 differs from the pinned official checksum.")
        if windows:
            with ZipFile(archive) as package:
                package.extractall(stage)
        else:
            with open_tar(archive, "r:xz") as package:
                package.extractall(stage, filter="data")
        (Path(stage) / folder).rename(destination)
    print(destination)


if __name__ == "__main__":
    install()
