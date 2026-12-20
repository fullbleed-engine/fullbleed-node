"""Read the exact published packages used by the static browser examples."""
import hashlib
import io
import tarfile
from urllib.request import urlopen

PACKAGES = {
    "fullbleed": ("0.12.1", "4c875d1faa081858cb1b5b40bf0609262fe81f3ffa8fc91ef36338091d50f5ba"),
    "markdown-it": ("15.1.0", "78843d5de9cb8f96d57c544fe737ec9b0bde8dd9389c7c1966bdd61fd7cfadc3"),
}


def fetch(name: str, *, pin: tuple[str, str] | None = None) -> tarfile.TarFile:
    version, digest = pin or PACKAGES[name]
    url = f"https://registry.npmjs.org/{name}/-/{name}-{version}.tgz"
    with urlopen(url, timeout=45) as remote:
        data = remote.read(15_000_000)
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Unexpected archive for {name}")
    return tarfile.open(fileobj=io.BytesIO(data), mode="r:gz")


def member(archive: tarfile.TarFile, name: str) -> bytes:
    item = archive.getmember("package/" + name)
    if not item.isfile() or item.size > 12_000_000:
        raise ValueError(name)
    return archive.extractfile(item).read()
