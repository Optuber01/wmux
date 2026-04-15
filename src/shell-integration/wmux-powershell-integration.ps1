# wmux PowerShell Integration
# Injected automatically by wmux

$env:WMUX = "1"

# UTF-8 I/O so multi-byte input (Korean, Japanese, Chinese, emoji, accents)
# survives the conpty round-trip cleanly.
try {
    [Console]::InputEncoding = [System.Text.UTF8Encoding]::new()
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()
    $OutputEncoding = [System.Text.UTF8Encoding]::new()
    $PSDefaultParameterValues['Out-File:Encoding'] = 'utf8'
} catch {}

# wmux CLI shortcut — Claude Code and users can just type: wmux browser open <url>
function wmux { node "$env:WMUX_CLI" @args }

$_wmux_resume_blocking_flags = @('-c', '-r', '--resume', '--session', '--session-dir', '--fork', '--no-session')

function Get-WmuxPiSessionRoot {
    $base = if ($env:APPDATA) { $env:APPDATA } else { Join-Path $HOME 'AppData\Roaming' }
    Join-Path $base 'wmux\tool-sessions\pi'
}

function Get-WmuxPiSessionDir {
    $root = Get-WmuxPiSessionRoot
    $dir = Join-Path $root $env:WMUX_SURFACE_ID
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $dir
}

function Convert-WmuxLegacyPiSessionPath {
    param([string]$SessionPath)
    if ([string]::IsNullOrWhiteSpace($SessionPath)) { return $null }

    $normalizedRoot = [IO.Path]::GetFullPath((Get-WmuxPiSessionRoot))
    $normalizedPath = [IO.Path]::GetFullPath($SessionPath)
    if (-not $normalizedPath.StartsWith($normalizedRoot, [System.StringComparison]::OrdinalIgnoreCase)) { return $null }

    $fileName = [IO.Path]::GetFileName($normalizedPath)
    if ($fileName -notmatch '^surf-[^.]+\.jsonl$') { return $null }

    $surfaceName = [IO.Path]::GetFileNameWithoutExtension($normalizedPath)
    $targetDir = Join-Path $normalizedRoot $surfaceName
    New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
    $targetFile = Join-Path $targetDir $fileName
    if ((Test-Path $normalizedPath) -and -not (Test-Path $targetFile)) {
        Copy-Item $normalizedPath $targetFile -Force
    }
    return $targetDir
}

function Normalize-WmuxPiArgumentList {
    param([string[]]$Arguments)
    $normalized = New-Object System.Collections.Generic.List[string]
    for ($i = 0; $i -lt $Arguments.Count; $i++) {
        $arg = $Arguments[$i]
        if ($arg -eq '--session' -and $i + 1 -lt $Arguments.Count) {
            $legacyDir = Convert-WmuxLegacyPiSessionPath $Arguments[$i + 1]
            if ($legacyDir) {
                $normalized.Add('-c')
                $normalized.Add('--session-dir')
                $normalized.Add($legacyDir)
                $i++
                continue
            }
        }
        $normalized.Add($arg)
    }
    return $normalized.ToArray()
}

function Test-WmuxPiExplicitSessionArgs {
    param([string[]]$Arguments)
    foreach ($arg in $Arguments) {
        if (-not $arg) { continue }
        if ($_wmux_resume_blocking_flags -contains $arg.ToLowerInvariant()) {
            return $true
        }
    }
    return $false
}

function Get-WmuxRestorableCommandLine {
    param([string]$CommandLine)
    if ([string]::IsNullOrWhiteSpace($CommandLine)) { return $CommandLine }
    $trimmed = $CommandLine.Trim()
    if ($trimmed -notmatch '^(?<exe>"[^"]+"|\S+)(?<rest>.*)$') { return $CommandLine }
    $exe = $Matches['exe']
    $rest = $Matches['rest']
    $exeName = [System.IO.Path]::GetFileName($exe.Trim('"')).ToLowerInvariant()
    if ($exeName -notin @('pi', 'pi.cmd', 'pi.exe')) { return $CommandLine }

    if ($trimmed -match '^(?<prefix>.*?)(--session)\s+(?<path>"[^"]+"|\S+)(?<suffix>.*)$') {
        $legacyDir = Convert-WmuxLegacyPiSessionPath ($Matches['path'].Trim('"'))
        if ($legacyDir) {
            return ($exe + ' -c --session-dir ' + '"' + $legacyDir + '"' + $Matches['suffix'])
        }
    }

    if ($rest -match '(^|\s)(-c|-r|--resume|--session|--session-dir|--fork|--no-session)(\s|$)') { return $CommandLine }
    return ($exe + ' -c --session-dir ' + '"' + (Get-WmuxPiSessionDir) + '"' + $rest)
}

function pi {
    $command = Get-Command pi -All | Where-Object { $_.CommandType -ne 'Function' } | Select-Object -First 1
    if (-not $command) {
        Write-Error 'pi executable not found'
        return
    }
    $resolved = $command.Source
    if (-not $resolved) { $resolved = $command.Path }
    if (-not $resolved) { $resolved = $command.Definition }
    $argumentList = Normalize-WmuxPiArgumentList @($args)
    if (-not (Test-WmuxPiExplicitSessionArgs $argumentList)) {
        $argumentList = @('-c', '--session-dir', (Get-WmuxPiSessionDir)) + $argumentList
    }
    & $resolved @argumentList
}

# Named pipe client helper
function Send-WmuxMessage {
    param([string]$Message)
    try {
        $pipe = New-Object System.IO.Pipes.NamedPipeClientStream(".", "wmux", [System.IO.Pipes.PipeDirection]::InOut)
        $pipe.Connect(1000)
        $writer = New-Object System.IO.StreamWriter($pipe)
        $writer.AutoFlush = $true
        $writer.WriteLine($Message)
        $pipe.Close()
    } catch {
        # Silently ignore pipe errors
    }
}

# Report CWD
function Report-Cwd {
    $surfaceId = $env:WMUX_SURFACE_ID
    if ($surfaceId) {
        Send-WmuxMessage "report_pwd $surfaceId $PWD"
    }
}

# Report git branch
function Report-GitBranch {
    $surfaceId = $env:WMUX_SURFACE_ID
    if (-not $surfaceId) { return }

    try {
        $branch = git rev-parse --abbrev-ref HEAD 2>$null
        if ($LASTEXITCODE -eq 0 -and $branch) {
            $dirty = ""
            $status = git status --porcelain 2>$null
            if ($status) { $dirty = "dirty" }
            Send-WmuxMessage "report_git_branch $surfaceId $branch $dirty"
        } else {
            Send-WmuxMessage "clear_git_branch $surfaceId"
        }
    } catch {
        Send-WmuxMessage "clear_git_branch $surfaceId"
    }
}

# Report shell state
function Report-ShellState {
    param([string]$State)
    $surfaceId = $env:WMUX_SURFACE_ID
    if ($surfaceId) {
        Send-WmuxMessage "report_shell_state $surfaceId $State"
    }
}

# Report the raw command line so wmux can relaunch resumable tools on restart
function Report-Command {
    param([string]$CommandLine)
    $surfaceId = $env:WMUX_SURFACE_ID
    if (-not $surfaceId -or [string]::IsNullOrWhiteSpace($CommandLine)) { return }
    try {
        $encoded = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($CommandLine))
        Send-WmuxMessage "report_command $surfaceId $encoded"
    } catch {
        # Silently ignore encoding/reporting errors
    }
}

# Report "running" when user executes a command (pre-execution hook)
if (Get-Module -Name PSReadLine -ErrorAction SilentlyContinue) {
    Set-PSReadLineKeyHandler -Key Enter -ScriptBlock {
        $line = ''
        $cursor = 0
        try {
            [Microsoft.PowerShell.PSConsoleReadLine]::GetBufferState([ref]$line, [ref]$cursor)
        } catch {}
        Report-Command (Get-WmuxRestorableCommandLine $line)
        # Report running state before the command executes
        Report-ShellState "running"
        # Accept the line (execute the command)
        [Microsoft.PowerShell.PSConsoleReadLine]::AcceptLine()
    }
}

# Override prompt (fires AFTER command completes)
$_wmux_original_prompt = $function:prompt
function prompt {
    Report-Cwd
    Report-GitBranch
    # Detect if last command was interrupted (Ctrl+C → exit code -1073741510 on Windows)
    if ($LASTEXITCODE -eq -1073741510 -or $LASTEXITCODE -eq 130) {
        Report-ShellState "interrupted"
    } else {
        Report-ShellState "idle"
    }
    Send-WmuxMessage "ports_kick $env:WMUX_SURFACE_ID"

    # Call original prompt or default
    if ($_wmux_original_prompt) {
        & $_wmux_original_prompt
    } else {
        "PS $($executionContext.SessionState.Path.CurrentLocation)$('>' * ($nestedPromptLevel + 1)) "
    }
}

# PR polling background job (every 45 seconds)
$_wmux_pr_job = Start-Job -ScriptBlock {
    param($surfaceId, $pipeName)
    while ($true) {
        Start-Sleep -Seconds 45
        try {
            $prJson = gh pr view --json number,state,title 2>$null
            if ($LASTEXITCODE -eq 0 -and $prJson) {
                $pr = $prJson | ConvertFrom-Json
                $pipe = New-Object System.IO.Pipes.NamedPipeClientStream(".", $pipeName, [System.IO.Pipes.PipeDirection]::InOut)
                $pipe.Connect(1000)
                $writer = New-Object System.IO.StreamWriter($pipe)
                $writer.AutoFlush = $true
                $writer.WriteLine("report_pr $surfaceId $($pr.number) $($pr.state) $($pr.title)")
                $pipe.Close()
            }
        } catch { }
    }
} -ArgumentList $env:WMUX_SURFACE_ID, "wmux"
