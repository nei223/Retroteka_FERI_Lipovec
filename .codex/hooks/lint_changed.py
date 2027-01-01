import json
import os
import re
import subprocess
import sys
from pathlib import Path


PATCH_PATH = re.compile(
    r"^\*\*\* (?:Update File|Add File|Delete File|Move to): (.+?)\s*$",
    re.M,
)
FRONTEND_EXTENSIONS = {".js", ".jsx", ".ts", ".tsx"}


def block(reason):
    return {"decision": "block", "reason": reason}


def changed_paths(patch, root):
    root = root.resolve()
    paths = []
    for raw_path in PATCH_PATH.findall(patch):
        normalized = raw_path.strip().replace("\\", "/")
        if not normalized:
            raise ValueError("An apply_patch path is empty.")

        candidate = Path(normalized)
        if not candidate.is_absolute():
            candidate = root / candidate
        candidate = candidate.resolve()
        try:
            relative = candidate.relative_to(root)
        except ValueError as error:
            raise ValueError("An apply_patch path is outside the repository root.") from error
        paths.append(relative.as_posix())

    if not paths:
        raise ValueError("No file paths were found in the apply_patch event.")
    return paths


def lint_targets(paths):
    backend_changed = any(
        path.startswith("backend/") and Path(path).suffix.lower() == ".py"
        for path in paths
    )
    frontend_changed = any(
        path.startswith("frontend/src/")
        and Path(path).suffix.lower() in FRONTEND_EXTENSIONS
        for path in paths
    )
    return backend_changed, frontend_changed


def main():
    try:
        event = json.load(sys.stdin)
    except (json.JSONDecodeError, OSError):
        event = None

    if not isinstance(event, dict):
        print(json.dumps(block("Invalid PostToolUse hook input; lint status is unknown.")))
        return 0
    if event.get("hook_event_name") != "PostToolUse" or event.get("tool_name") != "apply_patch":
        print(json.dumps(block("Unexpected PostToolUse event; lint status is unknown.")))
        return 0

    tool_input = event.get("tool_input")
    patch = tool_input.get("command") if isinstance(tool_input, dict) else None
    if not isinstance(patch, str):
        print(json.dumps(block("Missing or invalid apply_patch command; lint status is unknown.")))
        return 0

    root = Path(__file__).resolve().parents[2]
    try:
        paths = changed_paths(patch, root)
    except (OSError, ValueError) as error:
        print(json.dumps(block(f"Could not determine changed files: {error}")))
        return 0

    backend_changed, frontend_changed = lint_targets(paths)
    failures = []
    if backend_changed:
        try:
            result = subprocess.run(
                ["ruff", "check", ".", "--select", "E4,E7,E9,F"],
                cwd=root / "backend",
                check=False,
            )
        except OSError as error:
            failures.append(f"Backend Ruff could not run: {error}")
        else:
            if result.returncode:
                failures.append("Backend Ruff lint failed.")

    if frontend_changed:
        npm = "npm.cmd" if os.name == "nt" else "npm"
        try:
            result = subprocess.run(
                [npm, "run", "lint"],
                cwd=root / "frontend",
                check=False,
            )
        except OSError as error:
            failures.append(f"Frontend ESLint could not run: {error}")
        else:
            if result.returncode:
                failures.append("Frontend ESLint failed.")

    if failures:
        print(json.dumps(block(" ".join(failures))))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
