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

function Get-WmuxLegacyPiSessionRoot {
    $base = if ($env:APPDATA) { $env:APPDATA } else { Join-Path $HOME 'AppData\Roaming' }
    Join-Path $base 'wmux\tool-sessions\pi'
}

function Get-WmuxPiSessionRoot {
    Join-Path $HOME '.pi\agent\sessions'
}

function Get-WmuxPiSessionBucketName {
    if (-not [string]::IsNullOrWhiteSpace($env:WMUX_WORKSPACE_ID)) {
        return "--wmux-workspace-$($env:WMUX_WORKSPACE_ID)--"
    }
    if (-not [string]::IsNullOrWhiteSpace($env:WMUX_SURFACE_ID)) {
        return "--wmux-surface-$($env:WMUX_SURFACE_ID)--"
    }
    return $null
}

function Move-WmuxLegacyPiSessions {
    param([string]$TargetDir)
    if ([string]::IsNullOrWhiteSpace($TargetDir)) { return }

    $legacyRoot = Get-WmuxLegacyPiSessionRoot
    $surfaceId = $env:WMUX_SURFACE_ID
    if ([string]::IsNullOrWhiteSpace($surfaceId)) { return }

    $legacyDir = Join-Path $legacyRoot $surfaceId
    if (Test-Path $legacyDir) {
        Get-ChildItem $legacyDir -Filter '*.jsonl' -File -ErrorAction SilentlyContinue | ForEach-Object {
            $targetFile = Join-Path $TargetDir $_.Name
            if (-not (Test-Path $targetFile)) {
                Copy-Item $_.FullName $targetFile -Force
            }
        }
    }

    $legacyFile = Join-Path $legacyRoot "$surfaceId.jsonl"
    if (Test-Path $legacyFile) {
        $targetFile = Join-Path $TargetDir ([IO.Path]::GetFileName($legacyFile))
        if (-not (Test-Path $targetFile)) {
            Copy-Item $legacyFile $targetFile -Force
        }
    }
}

function Get-WmuxPiBucketForCwd {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path)) { return $null }
    $trimmed = $Path -replace '^[\\/]+', ''
    return '--' + ($trimmed -replace '[\\/:]', '-') + '--'
}

function Sync-WmuxProjectPiSessions {
    param([string]$TargetDir, [string]$ProjectPath = $PWD.Path)
    if ([string]::IsNullOrWhiteSpace($TargetDir) -or [string]::IsNullOrWhiteSpace($ProjectPath)) { return }

    $root = Get-WmuxPiSessionRoot
    if (-not (Test-Path $root)) { return }

    $projects = @($ProjectPath)
    if (-not [string]::IsNullOrWhiteSpace($env:WMUX_SESSION_SYNC_CWDS)) {
        $projects += ($env:WMUX_SESSION_SYNC_CWDS -split '\|\|' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    }
    $projects = $projects | Select-Object -Unique

    foreach ($project in $projects) {
        $bucket = Get-WmuxPiBucketForCwd $project
        if ([string]::IsNullOrWhiteSpace($bucket) -or $bucket.Length -lt 3) { continue }
        $prefix = $bucket.Substring(0, $bucket.Length - 2)

        Get-ChildItem $root -Directory -ErrorAction SilentlyContinue | Where-Object {
            $_.Name -notlike '--wmux-workspace-*' -and ($_.Name -ieq $bucket -or $_.Name.StartsWith($prefix + '-', [System.StringComparison]::OrdinalIgnoreCase))
        } | ForEach-Object {
            Get-ChildItem $_.FullName -Filter '*.jsonl' -File -ErrorAction SilentlyContinue | ForEach-Object {
                $targetFile = Join-Path $TargetDir $_.Name
                if (-not (Test-Path $targetFile)) {
                    Copy-Item $_.FullName $targetFile -Force
                }
            }
        }
    }
}

function Get-WmuxPiSessionDir {
    $root = Get-WmuxPiSessionRoot
    $bucket = Get-WmuxPiSessionBucketName
    if ([string]::IsNullOrWhiteSpace($bucket)) { return $null }
    $dir = Join-Path $root $bucket
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    Move-WmuxLegacyPiSessions $dir
    Sync-WmuxProjectPiSessions $dir
    $dir
}

function Convert-WmuxLegacyPiSessionPath {
    param([string]$SessionPath)
    if ([string]::IsNullOrWhiteSpace($SessionPath)) { return $null }

    $legacyRoot = [IO.Path]::GetFullPath((Get-WmuxLegacyPiSessionRoot))
    $normalizedPath = [IO.Path]::GetFullPath($SessionPath)
    if (-not $normalizedPath.StartsWith($legacyRoot, [System.StringComparison]::OrdinalIgnoreCase)) { return $null }

    return (Get-WmuxPiSessionDir)
}

function Normalize-WmuxPiArgumentList {
    param([string[]]$Arguments)
    $normalized = New-Object System.Collections.Generic.List[string]
    for ($i = 0; $i -lt $Arguments.Count; $i++) {
        $arg = $Arguments[$i]
        if (($arg -eq '--session' -or $arg -eq '--session-dir') -and $i + 1 -lt $Arguments.Count) {
            $rewrittenDir = Convert-WmuxLegacyPiSessionPath $Arguments[$i + 1]
            if ($rewrittenDir) {
                if ($arg -eq '--session') {
                    $normalized.Add('-c')
                }
                $normalized.Add('--session-dir')
                $normalized.Add($rewrittenDir)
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

    if ($trimmed -match '^(?<prefix>.*?)(?<flag>--session|--session-dir)\s+(?<path>"[^"]+"|\S+)(?<suffix>.*)$') {
        $rewrittenDir = Convert-WmuxLegacyPiSessionPath ($Matches['path'].Trim('"'))
        if ($rewrittenDir) {
            if ($Matches['flag'] -eq '--session') {
                return ($Matches['prefix'] + '-c --session-dir ' + '"' + $rewrittenDir + '"' + $Matches['suffix']).Trim()
            }
            return ($Matches['prefix'] + '--session-dir ' + '"' + $rewrittenDir + '"' + $Matches['suffix']).Trim()
        }
    }

    if ($rest -match '(^|\s)(-c|-r|--resume|--session|--session-dir|--fork|--no-session)(\s|$)') { return $CommandLine }
    $sessionDir = Get-WmuxPiSessionDir
    if ([string]::IsNullOrWhiteSpace($sessionDir)) { return ($exe + ' -c' + $rest) }
    return ($exe + ' -c --session-dir ' + '"' + $sessionDir + '"' + $rest)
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
    } else {
        for ($i = 0; $i -lt $argumentList.Count; $i++) {
            if ($argumentList[$i] -eq '--session-dir' -and $i + 1 -lt $argumentList.Count) {
                Sync-WmuxProjectPiSessions $argumentList[$i + 1]
            }
        }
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
