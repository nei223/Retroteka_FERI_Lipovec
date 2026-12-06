import json
import re
import sys


DENIAL_PREFIX = {
    "hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "deny",
    },
}

RULES = [
    (
        re.compile(
            r"\bgit\b[^\r\n;|&]*?\bpush\b[^\r\n;|&]*?"
            r"(?:--force(?:-with-lease)?\b|(?<!\S)-f(?=\s|$))",
            re.I,
        ),
        "Force-push commands are blocked by repository policy.",
    ),
    (
        re.compile(
            r"(?<![\w.-])(?:rm|remove-item|ri|del|erase|rmdir|rd)"
            r"(?=\s|$)[^\r\n]*",
            re.I,
        ),
        "File deletion commands are blocked by repository policy.",
    ),
    (
        re.compile(r"\bgit\b[^\r\n;|&]*?\b(?:clean|reset|restore)\b", re.I),
        "Git commands that can discard files or local edits are blocked by repository policy.",
    ),
    (
        re.compile(r"\bgit\b[^\r\n;|&]*?\bcheckout\s+--(?:\s|$)", re.I),
        "Git checkout commands that can discard local edits are blocked by repository policy.",
    ),
]


def deny(reason):
    result = dict(DENIAL_PREFIX)
    result["hookSpecificOutput"] = dict(DENIAL_PREFIX["hookSpecificOutput"])
    result["hookSpecificOutput"]["permissionDecisionReason"] = reason
    return result


def evaluate_event(event):
    if not isinstance(event, dict):
        return deny("Invalid PreToolUse hook input; command denied for safety.")
    if event.get("hook_event_name") != "PreToolUse" or event.get("tool_name") != "Bash":
        return deny("Unexpected PreToolUse hook event; command denied for safety.")

    tool_input = event.get("tool_input")
    if not isinstance(tool_input, dict) or not isinstance(tool_input.get("command"), str):
        return deny("Missing or invalid Bash command in hook input; command denied for safety.")

    command = re.sub(r"\\\r?\n[ \t]*|`\r?\n[ \t]*", "", tool_input["command"])
    for pattern, reason in RULES:
        if pattern.search(command):
            return deny(reason)
    return None


def main():
    try:
        event = json.load(sys.stdin)
    except (json.JSONDecodeError, OSError):
        event = None

    decision = evaluate_event(event)
    if decision:
        print(json.dumps(decision))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
