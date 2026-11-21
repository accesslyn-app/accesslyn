"""Build a credential-free exam evidence archive from an explicit file list."""

import argparse
import hashlib
import json
import subprocess
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FILES = (
    "README.md",
    "docs/exam/EXAM_SETUP_AND_REPRODUCIBILITY.md",
    "docs/exam/UNIVERSITY_EXAM_DEMO_SCRIPT.md",
    "docs/exam/EXAM_RELEASE_CANDIDATE_MANIFEST.md",
    "docs/exam/EXAM_FIXTURE_MANIFEST.json",
    "docs/exam/backup.html",
    "docs/exam/evidence/results.json",
    "scripts/exam/package.py",
    "scripts/exam/clean_setup.sh",
    "scripts/exam/backup_video.py",
    "docs/acceptance/DAY29_RELEASE_CANDIDATE_DECISION.md",
    "docs/acceptance/DAY28_OWNER_WALKTHROUGH_ACCEPTANCE.md",
    "docs/performance/DAY27_PERFORMANCE_RELIABILITY.md",
    "docs/deployment/DEPLOYMENT_READINESS_ASSESSMENT.md",
    "backend/tests/integration/scenarios/demo-rehearsal-1.0.0.json",
    "backend/app/integration/reconciliation_scenarios.json",
)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def bundle(output, video=None):
    output = output.resolve()
    if output.is_relative_to(ROOT):
        raise ValueError("Choose an output directory outside the checkout")
    source_commit = subprocess.check_output(
        ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True
    ).strip()
    paths = list(FILES)
    paths += [
        p.relative_to(ROOT).as_posix()
        for p in sorted((ROOT / "docs/exam/evidence").glob("*.log"))
    ]
    paths += [
        p.relative_to(ROOT).as_posix()
        for p in sorted((ROOT / "database/tests/rehearsal").glob("*"))
        if p.is_file()
    ]
    output.mkdir(parents=True, exist_ok=True)
    source_archive = output / "accesslyn-source.tar.gz"
    with source_archive.open("wb") as source:
        subprocess.run(
            ["git", "archive", "--format=tar.gz", source_commit],
            cwd=ROOT,
            stdout=source,
            check=True,
        )
    files = {"accesslyn-source.tar.gz": digest(source_archive.read_bytes())}
    for name in sorted(set(paths)):
        path = ROOT / name
        if (
            path.is_symlink()
            or not path.is_file()
            or path.resolve().is_relative_to(ROOT) is False
        ):
            raise ValueError(f"Invalid package input {name}")
        data = path.read_bytes()
        files[name] = digest(data)
    if video:
        video = video.resolve()
        if not video.is_file() or video.suffix != ".mp4":
            raise ValueError("Provide the generated MP4 evidence presentation")
        files["backup.mp4"] = digest(video.read_bytes())
    manifest = {
        "version": "accesslyn-exam-rc1",
        "source_commit": source_commit,
        "fixture_version": "exam-fixtures-1.0.0",
        "migration": "022",
        "decision": "blocked",
        "owner_acceptance": "pending",
        "deployment_authorized": False,
        "files": files,
    }
    encoded = (json.dumps(manifest, indent=2, sort_keys=True) + "\n").encode()
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        metadata = Path(temporary) / "manifest.json"
        metadata.write_bytes(encoded)
        archive = output / "accesslyn-exam-rc1.tar.gz"
        with tarfile.open(archive, "w:gz") as stream:
            stream.add(metadata, arcname="manifest.json")
            for name in files:
                source = (
                    source_archive if name == "accesslyn-source.tar.gz" else ROOT / name
                )
                if name == "backup.mp4":
                    source = video
                stream.add(source, arcname=name, recursive=False)
    (output / "manifest.json").write_bytes(encoded)
    (output / "manifest.sha256").write_text(digest(encoded) + "  manifest.json\n")
    (output / "archive.sha256").write_text(
        digest(archive.read_bytes()) + "  " + archive.name + "\n"
    )
    return manifest


def verify(output):
    output = output.resolve()
    raw = (output / "manifest.json").read_bytes()
    expected = (output / "manifest.sha256").read_text().split()[0]
    if digest(raw) != expected:
        raise ValueError("Manifest checksum mismatch")
    manifest = json.loads(raw)
    archive = output / "accesslyn-exam-rc1.tar.gz"
    if (
        digest(archive.read_bytes())
        != (output / "archive.sha256").read_text().split()[0]
    ):
        raise ValueError("Archive checksum mismatch")
    with tarfile.open(archive, "r:gz") as stream:
        members = {member.name: member for member in stream.getmembers()}
        if set(members) != set(manifest["files"]) | {"manifest.json"}:
            raise ValueError("Unexpected archive entries")
        if stream.extractfile(members["manifest.json"]).read() != raw:
            raise ValueError("Archived manifest differs")
        for name, expected_hash in manifest["files"].items():
            member = members[name]
            if (
                not member.isfile()
                or digest(stream.extractfile(member).read()) != expected_hash
            ):
                raise ValueError(f"Evidence checksum mismatch {name}")
    return manifest


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("operation", choices=("build", "verify"))
    parser.add_argument("output", type=Path)
    parser.add_argument("--video", type=Path)
    args = parser.parse_args()
    manifest = (
        bundle(args.output, args.video)
        if args.operation == "build"
        else verify(args.output)
    )
    print(
        json.dumps(
            {
                "version": manifest["version"],
                "source_commit": manifest["source_commit"],
                "decision": manifest["decision"],
                "files": len(manifest["files"]),
            }
        )
    )
