#!/bin/bash
# wmux Bash/Zsh Integration
# Sourced via WMUX_INTEGRATION=1 detection

export WMUX=1

# wmux CLI shortcut — Claude Code and users can just type: wmux browser open <url>
wmux() { node "$WMUX_CLI" "$@"; }
export -f wmux

_wmux_pi_has_explicit_session_arg() {
    local arg
    for arg in "$@"; do
        case "$arg" in
            -c|-r|--resume|--session|--session-dir|--fork|--no-session) return 0 ;;
        esac
    done
    return 1
}

_wmux_pi_session_dir() {
    local dir="$HOME/.wmux/tool-sessions/pi/$WMUX_SURFACE_ID"
    mkdir -p "$dir" 2>/dev/null
    printf '%s' "$dir"
}

_wmux_get_restorable_command() {
    local command_line="$1"
    [ -z "$command_line" ] && { printf '%s' "$command_line"; return; }

    local trimmed="$command_line"
    trimmed="${trimmed#${trimmed%%[![:space:]]*}}"
    local first_word="${trimmed%%[[:space:]]*}"
    local exe_name
    exe_name=$(basename "${first_word%\"}")
    exe_name="${exe_name#\"}"

    case "${exe_name,,}" in
        pi|pi.cmd|pi.exe) ;;
        *) printf '%s' "$command_line"; return ;;
    esac

    if printf ' %s ' "$trimmed" | grep -Eq '(^|[[:space:]])(-c|-r|--resume|--session|--session-dir|--fork|--no-session)([[:space:]]|$)'; then
        printf '%s' "$command_line"
        return
    fi

    local remainder="${trimmed#"$first_word"}"
    printf '%s -c --session-dir "%s"%s' "$first_word" "$(_wmux_pi_session_dir)" "$remainder"
}

pi() {
    if _wmux_pi_has_explicit_session_arg "$@"; then
        command pi "$@"
        return
    fi
    command pi -c --session-dir "$(_wmux_pi_session_dir)" "$@"
}
export -f pi

_wmux_report() {
    local msg="$1"
    # Write to temp file for main process to pick up
    local tmpdir="/mnt/c/Users/${USER}/AppData/Local/Temp/wmux"
    mkdir -p "$tmpdir" 2>/dev/null
    echo "$msg" >> "$tmpdir/messages"
}

_wmux_report_cwd() {
    local surface_id="${WMUX_SURFACE_ID}"
    [ -z "$surface_id" ] && return
    _wmux_report "report_pwd $surface_id $(pwd)"
}

_wmux_report_git() {
    local surface_id="${WMUX_SURFACE_ID}"
    [ -z "$surface_id" ] && return
    local branch
    branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null)
    if [ $? -eq 0 ] && [ -n "$branch" ]; then
        local dirty=""
        [ -n "$(git status --porcelain 2>/dev/null)" ] && dirty="dirty"
        _wmux_report "report_git_branch $surface_id $branch $dirty"
    else
        _wmux_report "clear_git_branch $surface_id"
    fi
}

_wmux_precmd() {
    local exit_code=$?
    _wmux_report_cwd
    _wmux_report_git
    # 130 = SIGINT (Ctrl+C), 137 = SIGKILL, 143 = SIGTERM
    if [ $exit_code -eq 130 ] || [ $exit_code -eq 137 ] || [ $exit_code -eq 143 ]; then
        _wmux_report "report_shell_state ${WMUX_SURFACE_ID} interrupted"
    else
        _wmux_report "report_shell_state ${WMUX_SURFACE_ID} idle"
    fi
    _wmux_report "ports_kick ${WMUX_SURFACE_ID}"
}

_wmux_report_command() {
    local surface_id="${WMUX_SURFACE_ID}"
    local command_line="$1"
    [ -z "$surface_id" ] && return
    [ -z "$command_line" ] && return
    local encoded
    encoded=$(printf '%s' "$command_line" | base64 | tr -d '\r\n')
    [ -z "$encoded" ] && return
    _wmux_report "report_command $surface_id $encoded"
}

# Report "running" before a command executes (pre-execution hook)
_wmux_preexec() {
    local surface_id="${WMUX_SURFACE_ID}"
    [ -z "$surface_id" ] && return
    _wmux_report_command "$(_wmux_get_restorable_command "$1")"
    _wmux_report "report_shell_state $surface_id running"
}

# Install hooks
if [ -n "$ZSH_VERSION" ]; then
    # Zsh: native preexec + precmd
    autoload -Uz add-zsh-hook
    add-zsh-hook precmd _wmux_precmd
    add-zsh-hook preexec _wmux_preexec
elif [ -n "$BASH_VERSION" ]; then
    # Bash: DEBUG trap as preexec, PROMPT_COMMAND as precmd
    _wmux_bash_preexec_active=0
    trap '_wmux_bash_preexec_active=1; _wmux_preexec "$BASH_COMMAND"' DEBUG
    PROMPT_COMMAND="_wmux_precmd; _wmux_bash_preexec_active=0${PROMPT_COMMAND:+;$PROMPT_COMMAND}"
fi
