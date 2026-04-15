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

_wmux_pi_root() {
    printf '%s' "$HOME/.pi/agent/sessions"
}

_wmux_legacy_pi_root() {
    printf '%s' "$HOME/.wmux/tool-sessions/pi"
}

_wmux_pi_bucket_name() {
    if [ -n "$WMUX_WORKSPACE_ID" ]; then
        printf '%s' "--wmux-workspace-$WMUX_WORKSPACE_ID--"
        return
    fi
    if [ -n "$WMUX_SURFACE_ID" ]; then
        printf '%s' "--wmux-surface-$WMUX_SURFACE_ID--"
    fi
}

_wmux_migrate_legacy_pi_sessions() {
    local target_dir="$1"
    [ -z "$target_dir" ] && return
    [ -z "$WMUX_SURFACE_ID" ] && return

    local legacy_root legacy_dir legacy_file target_file
    legacy_root="$(_wmux_legacy_pi_root)"
    legacy_dir="$legacy_root/$WMUX_SURFACE_ID"
    if [ -d "$legacy_dir" ]; then
        for legacy_file in "$legacy_dir"/*.jsonl; do
            [ -f "$legacy_file" ] || continue
            target_file="$target_dir/$(basename "$legacy_file")"
            [ -f "$target_file" ] || cp -f "$legacy_file" "$target_file" 2>/dev/null
        done
    fi

    legacy_file="$legacy_root/$WMUX_SURFACE_ID.jsonl"
    if [ -f "$legacy_file" ]; then
        target_file="$target_dir/$(basename "$legacy_file")"
        [ -f "$target_file" ] || cp -f "$legacy_file" "$target_file" 2>/dev/null
    fi
}

_wmux_pi_bucket_for_cwd() {
    local input_path="$1"
    [ -z "$input_path" ] && return
    input_path="${input_path#/}"
    printf '%s' "--$(printf '%s' "$input_path" | tr '/\\:' '-')--"
}

_wmux_sync_project_pi_sessions() {
    local target_dir="$1"
    local project_path="${2:-$PWD}"
    [ -z "$target_dir" ] && return
    [ -z "$project_path" ] && return

    local root dir target_file source_file name bucket prefix sync_path
    root="$(_wmux_pi_root)"
    [ -d "$root" ] || return

    local sync_targets=("$project_path")
    if [ -n "$WMUX_SESSION_SYNC_CWDS" ]; then
        local old_ifs="$IFS"
        IFS='|'
        read -r -a __wmux_parts <<< "${WMUX_SESSION_SYNC_CWDS//||/| }"
        IFS="$old_ifs"
        for sync_path in "${__wmux_parts[@]}"; do
            sync_path="${sync_path# }"
            [ -n "$sync_path" ] && sync_targets+=("$sync_path")
        done
    fi

    for sync_path in "${sync_targets[@]}"; do
        bucket="$(_wmux_pi_bucket_for_cwd "$sync_path")"
        [ -z "$bucket" ] && continue
        prefix="${bucket%--}"

        for dir in "$root"/*; do
            [ -d "$dir" ] || continue
            name="$(basename "$dir")"
            case "$name" in
                --wmux-workspace-*) continue ;;
            esac
            case "$name" in
                "$bucket"|"$prefix"-*)
                    for source_file in "$dir"/*.jsonl; do
                        [ -f "$source_file" ] || continue
                        target_file="$target_dir/$(basename "$source_file")"
                        [ -f "$target_file" ] || cp -f "$source_file" "$target_file" 2>/dev/null
                    done
                    ;;
            esac
        done
    done
}

_wmux_pi_session_dir() {
    local bucket dir
    bucket="$(_wmux_pi_bucket_name)"
    [ -z "$bucket" ] && return
    dir="$(_wmux_pi_root)/$bucket"
    mkdir -p "$dir" 2>/dev/null
    _wmux_migrate_legacy_pi_sessions "$dir"
    _wmux_sync_project_pi_sessions "$dir"
    printf '%s' "$dir"
}

_wmux_rewrite_legacy_pi_path() {
    local input_path="$1"
    [ -z "$input_path" ] && return 1
    local normalized_path legacy_root
    normalized_path="${input_path%\"}"
    normalized_path="${normalized_path#\"}"
    legacy_root="$(_wmux_legacy_pi_root)"
    case "$normalized_path" in
        "$legacy_root"/*) printf '%s' "$(_wmux_pi_session_dir)"; return 0 ;;
    esac
    return 1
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

    local rewritten_path
    if [[ "$trimmed" =~ ^(.*)(--session|--session-dir)[[:space:]]+("[^"]+"|[^[:space:]]+)(.*)$ ]]; then
        rewritten_path="$(_wmux_rewrite_legacy_pi_path "${BASH_REMATCH[3]}")"
        if [ -n "$rewritten_path" ]; then
            if [ "${BASH_REMATCH[2]}" = "--session" ]; then
                printf '%s-c --session-dir "%s"%s' "${BASH_REMATCH[1]}" "$rewritten_path" "${BASH_REMATCH[4]}"
            else
                printf '%s--session-dir "%s"%s' "${BASH_REMATCH[1]}" "$rewritten_path" "${BASH_REMATCH[4]}"
            fi
            return
        fi
    fi

    if printf ' %s ' "$trimmed" | grep -Eq '(^|[[:space:]])(-c|-r|--resume|--session|--session-dir|--fork|--no-session)([[:space:]]|$)'; then
        printf '%s' "$command_line"
        return
    fi

    local remainder="${trimmed#"$first_word"}"
    printf '%s -c --session-dir "%s"%s' "$first_word" "$(_wmux_pi_session_dir)" "$remainder"
}

pi() {
    if _wmux_pi_has_explicit_session_arg "$@"; then
        local normalized=()
        local i=1
        while [ $i -le $# ]; do
            local arg="${!i}"
            if { [ "$arg" = "--session" ] || [ "$arg" = "--session-dir" ]; } && [ $((i + 1)) -le $# ]; then
                local next_index=$((i + 1))
                local rewritten
                rewritten="$(_wmux_rewrite_legacy_pi_path "${!next_index}")"
                if [ -n "$rewritten" ]; then
                    [ "$arg" = "--session" ] && normalized+=("-c")
                    normalized+=("--session-dir" "$rewritten")
                    i=$((i + 2))
                    continue
                fi
            fi
            normalized+=("$arg")
            i=$((i + 1))
        done
        local idx=0
        while [ $idx -lt ${#normalized[@]} ]; do
            if [ "${normalized[$idx]}" = "--session-dir" ] && [ $((idx + 1)) -lt ${#normalized[@]} ]; then
                _wmux_sync_project_pi_sessions "${normalized[$((idx + 1))]}"
            fi
            idx=$((idx + 1))
        done
        command pi "${normalized[@]}"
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
