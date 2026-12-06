import importlib.util
import io
import json
import os
from pathlib import Path
from types import SimpleNamespace

import pytest


REPO_ROOT = next(
    (parent for parent in Path(__file__).resolve().parents if (parent / ".codex" / "hooks").is_dir()),
    None,
)
if REPO_ROOT is None:
    pytest.skip("Repository-local Codex hooks are not mounted in this test environment.", allow_module_level=True)
HOOK_DIR = REPO_ROOT / ".codex" / "hooks"


def load_hook(name):
    spec = importlib.util.spec_from_file_location(name, HOOK_DIR / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


guard_command = load_hook("guard_command")
lint_changed = load_hook("lint_changed")


def bash_event(command):
    return {
        "session_id": "test-session",
        "cwd": str(REPO_ROOT),
        "hook_event_name": "PreToolUse",
        "tool_name": "Bash",
        "tool_input": {"command": command},
    }


def apply_patch_event(patch):
    return {
        "session_id": "test-session",
        "cwd": str(REPO_ROOT),
        "hook_event_name": "PostToolUse",
        "tool_name": "apply_patch",
        "tool_input": {"command": patch},
    }


def run_hook_main(monkeypatch, capsys, module, payload):
    monkeypatch.setattr("sys.stdin", io.StringIO(payload))
    assert module.main() == 0
    output = capsys.readouterr().out
    return json.loads(output) if output else None


@pytest.mark.parametrize(
    "command",
    [
        "git -C repo push origin main --force",
        "git push --force-with-lease",
        "rm -rf temporary-directory",
        "Get-ChildItem | Remove-Item -Recurse temporary-directory",
        "Remove-`\nItem -Recurse temporary-directory",
        "git push `\n--force",
        "cmd /c del /s temporary-file",
        "rmdir /s temporary-directory",
        "git clean -fd",
        "git reset --hard",
        "git restore --source=HEAD file.txt",
        "git checkout -- file.txt",
        "git status --short\nRemove-Item temporary-file",
    ],
)
def test_guard_denies_dangerous_commands_without_running_them(command):
    result = guard_command.evaluate_event(bash_event(command))

    assert result["hookSpecificOutput"]["hookEventName"] == "PreToolUse"
    assert result["hookSpecificOutput"]["permissionDecision"] == "deny"
    assert result["hookSpecificOutput"]["permissionDecisionReason"]


@pytest.mark.parametrize("command", ["git status --short", "git diff --stat", "pytest -q"])
def test_guard_allows_non_destructive_commands(command):
    assert guard_command.evaluate_event(bash_event(command)) is None


@pytest.mark.parametrize(
    "event",
    [
        None,
        [],
        {"hook_event_name": "PreToolUse", "tool_name": "Bash", "tool_input": {}},
        {"hook_event_name": "PreToolUse", "tool_name": "Bash", "tool_input": {"command": 3}},
        {"hook_event_name": "PostToolUse", "tool_name": "Bash", "tool_input": {"command": "git status"}},
        {"hook_event_name": "PreToolUse", "tool_name": "apply_patch", "tool_input": {"command": "x"}},
    ],
)
def test_guard_denies_invalid_or_unexpected_events(event):
    result = guard_command.evaluate_event(event)

    assert result["hookSpecificOutput"]["permissionDecision"] == "deny"


def test_guard_malformed_json_is_denied(monkeypatch, capsys):
    result = run_hook_main(monkeypatch, capsys, guard_command, "not-json")

    assert result["hookSpecificOutput"]["permissionDecision"] == "deny"


def test_lint_hook_detects_backend_frontend_and_move_paths(monkeypatch, capsys):
    patch = "\n".join(
        [
            "*** Begin Patch",
            "*** Update File: backend/collection/views.py",
            "*** Add File: frontend/src/pages/NewPage.jsx",
            "*** Delete File: backend/collection/old.py",
            "*** Move to: frontend/src/pages/RenamedPage.jsx",
            "*** End Patch",
        ]
    )
    calls = []

    def fake_run(command, **kwargs):
        calls.append((command, kwargs))
        return SimpleNamespace(returncode=0)

    monkeypatch.setattr(lint_changed.subprocess, "run", fake_run)
    result = run_hook_main(monkeypatch, capsys, lint_changed, json.dumps(apply_patch_event(patch)))

    assert result is None
    assert [call[0] for call in calls] == [
        ["ruff", "check", ".", "--select", "E4,E7,E9,F"],
        ["npm.cmd" if os.name == "nt" else "npm", "run", "lint"],
    ]
    assert calls[0][1]["cwd"] == REPO_ROOT / "backend"
    assert calls[1][1]["cwd"] == REPO_ROOT / "frontend"
    assert all("shell" not in kwargs for _, kwargs in calls)


def test_lint_hook_does_not_run_lint_for_documentation_only_patch(monkeypatch, capsys):
    patch = "*** Begin Patch\n*** Update File: docs/guide.md\n*** End Patch"
    calls = []
    monkeypatch.setattr(lint_changed.subprocess, "run", lambda *args, **kwargs: calls.append(args))

    result = run_hook_main(monkeypatch, capsys, lint_changed, json.dumps(apply_patch_event(patch)))

    assert result is None
    assert calls == []


@pytest.mark.parametrize(
    "event",
    [
        None,
        [],
        {"hook_event_name": "PostToolUse", "tool_name": "apply_patch", "tool_input": {}},
        {"hook_event_name": "PreToolUse", "tool_name": "apply_patch", "tool_input": {"command": "x"}},
    ],
)
def test_lint_hook_reports_invalid_events(event, monkeypatch, capsys):
    result = run_hook_main(monkeypatch, capsys, lint_changed, json.dumps(event))

    assert result["decision"] == "block"
    assert "unknown" in result["reason"]


def test_lint_hook_reports_unrecognized_patch(monkeypatch, capsys):
    result = run_hook_main(
        monkeypatch,
        capsys,
        lint_changed,
        json.dumps(apply_patch_event("not a recognized patch")),
    )

    assert result["decision"] == "block"
    assert "file paths" in result["reason"]


def test_lint_hook_rejects_paths_outside_repository(monkeypatch, capsys, tmp_path):
    outside_path = tmp_path / "outside.py"
    patch = f"*** Begin Patch\n*** Update File: {outside_path}\n*** End Patch"
    result = run_hook_main(monkeypatch, capsys, lint_changed, json.dumps(apply_patch_event(patch)))

    assert result["decision"] == "block"
    assert "outside" in result["reason"]


def test_lint_hook_reports_linter_failure(monkeypatch, capsys):
    patch = "*** Begin Patch\n*** Update File: frontend/src/pages/Page.jsx\n*** End Patch"
    monkeypatch.setattr(
        lint_changed.subprocess,
        "run",
        lambda *args, **kwargs: SimpleNamespace(returncode=1),
    )

    result = run_hook_main(monkeypatch, capsys, lint_changed, json.dumps(apply_patch_event(patch)))

    assert result["decision"] == "block"
    assert "ESLint failed" in result["reason"]


def test_lint_hook_reports_linter_start_failure(monkeypatch, capsys):
    patch = "*** Begin Patch\n*** Update File: backend/users/views.py\n*** End Patch"

    def fail_to_start(*args, **kwargs):
        raise FileNotFoundError("ruff unavailable")

    monkeypatch.setattr(lint_changed.subprocess, "run", fail_to_start)
    result = run_hook_main(monkeypatch, capsys, lint_changed, json.dumps(apply_patch_event(patch)))

    assert result["decision"] == "block"
    assert "Ruff could not run" in result["reason"]
