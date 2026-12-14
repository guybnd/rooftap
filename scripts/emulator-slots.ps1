# Caps how many Android emulators run on this PC at once (HOUP-738).
#
# CI runs on the same PC. With four emulators up, the CPU sat at 100% and web
# tests timed out. emulator-check.ps1 and emulator-lane.ps1 dot-source this
# file and boot through Start-EmulatorInSlot, which waits for a free slot.
#
# Max: $env:ROOFTAP_MAX_EMULATORS, default 2. Wait: -WaitMinutes, default 20.
# When every slot is full it first stops emulators nobody owns (below). With
# -FreeIdleLanes (emulator-check.ps1 passes it) it then shuts down one lane
# that has had no command for 15 minutes (Free-IdleLane, below).
#
# It also holds the health probe that both scripts run before they use an
# emulator (HOUP-729): Get-EmulatorProblem and Stop-EmulatorForRestart.

# Every running emulator has one qemu-system-* process (emulator.exe is only
# the launcher).
function Get-RunningEmulatorCount {
    @(Get-Process -Name "qemu-system-*" -ErrorAction SilentlyContinue).Count
}

# The limit while nobody uses the PC.
function Get-BaseMaxEmulators {
    $n = 0
    if ([int]::TryParse("$env:ROOFTAP_MAX_EMULATORS", [ref]$n) -and $n -gt 0) { return $n }
    2
}

function Get-MaxEmulators {
    $max = Get-BaseMaxEmulators
    if (Test-PcInUse) { $max = [math]::Min($max, (Get-InUseMaxEmulators)) }
    $max
}

# --- Guy at the PC (HOUP-927) ---------------------------------------------
# Guy, Dec 14: "can we limit to one emulator at a time when im using my pc".
# While someone uses the PC (keyboard or mouse input in the last
# $env:ROOFTAP_IN_USE_IDLE_MINUTES, default 10), at most
# $env:ROOFTAP_IN_USE_MAX_EMULATORS (default 1) emulators run. A second lane or
# check waits for a slot as usual and starts once the PC is idle or the first
# emulator stops. A running emulator is never stopped for this. Only a lane's
# own reaper parks its lane, when that lane has had no command for
# $env:ROOFTAP_IN_USE_PARK_MINUTES (default 10) and another emulator runs.
# Override: ROOFTAP_IN_USE=off ignores the PC (the idle limit applies),
# ROOFTAP_IN_USE=on always applies the in-use limit. Lane up and the check take
# -IgnoreInUse, which sets ROOFTAP_IN_USE=off for that run.

# Minutes since the last keyboard or mouse input in this Windows session, or
# $null when it cannot be read (no interactive session, for example session 0).
function Get-UserIdleMinutes {
    try {
        if ((Get-Process -Id $PID).SessionId -eq 0) { return $null }
        if (-not ("RooftapLastInput" -as [type])) {
            Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class RooftapLastInput {
    [StructLayout(LayoutKind.Sequential)] struct Info { public uint cbSize; public uint dwTime; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Info info);
    public static long IdleMs() {
        Info i = new Info(); i.cbSize = (uint)Marshal.SizeOf(i);
        if (!GetLastInputInfo(ref i)) return -1;
        return (long)unchecked((uint)Environment.TickCount - i.dwTime);
    }
}
"@
        }
        $ms = [RooftapLastInput]::IdleMs()
        if ($ms -lt 0) { return $null }
        return $ms / 60000.0
    } catch { return $null }
}

function Get-InUseMinutes {
    $n = 0
    if ([int]::TryParse("$env:ROOFTAP_IN_USE_IDLE_MINUTES", [ref]$n) -and $n -gt 0) { return $n }
    10
}

function Get-InUseMaxEmulators {
    $n = 0
    if ([int]::TryParse("$env:ROOFTAP_IN_USE_MAX_EMULATORS", [ref]$n) -and $n -gt 0) { return $n }
    1
}

function Get-InUseParkMinutes {
    $n = 0
    if ([int]::TryParse("$env:ROOFTAP_IN_USE_PARK_MINUTES", [ref]$n) -and $n -gt 0) { return $n }
    10
}

# $true while someone uses the PC. Unknown idle time counts as not in use, so
# the scripts behave as before where the input time cannot be read.
function Test-PcInUse {
    switch ("$env:ROOFTAP_IN_USE".Trim().ToLower()) {
        "off" { return $false }
        "on" { return $true }
    }
    $idle = Get-UserIdleMinutes
    [bool]($null -ne $idle -and $idle -lt (Get-InUseMinutes))
}

# Emulators nobody owns any more hold slots for days (Dec 8: rooftap_shots up
# since Dec 5, rooftap_ci left on by a -KeepEmulator run), so a lane or check
# waited 20 minutes and gave up. An emulator is OWNED when:
#   - an emulator check runs in another process (then every emulator is owned,
#     since a check can run on any AVD with -Avd),
#   - it is a lane AVD (rooftap_laneN) and C:\Temp\rooftap-lanes\laneN.json exists,
#   - or it has run for less than $IdleMinutes (someone may have just started it).
# Any other emulator up for $IdleMinutes or more is stopped with `adb emu kill`.
# It can be started again any time.
# ROOFTAP_KEEP_EMULATORS (comma list of AVD names, read from the environment of
# the lane or check that frees a slot) keeps one by hand.
function Test-CheckRunningElsewhere {
    $m = $null
    if ([System.Threading.Mutex]::TryOpenExisting("Global\RooftapEmulatorCheck", [ref]$m)) {
        try {
            $free = $false
            try { $free = $m.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $free = $true }
            if (-not $free) { return $true }
            $m.ReleaseMutex()
        } finally { $m.Dispose() }
    }
    # The mutex is re-entrant, so inside emulator-check.ps1 it reads as free.
    # check.lock is a second sign, for a check in another process only.
    $lock = Join-Path (Join-Path $env:LOCALAPPDATA "rooftap-emulator-check") "check.lock"
    $raw = "$(Get-Content $lock -Raw -ErrorAction SilentlyContinue)".Trim()
    $lockPid = 0
    if ($raw -match '^\d+$') { $lockPid = [int]$raw }
    elseif ($raw) { try { $lockPid = [int](($raw | ConvertFrom-Json).pid) } catch {} }
    [bool]($lockPid -and $lockPid -ne $PID -and (Get-Process -Id $lockPid -ErrorAction SilentlyContinue))
}

function Get-EmulatorOwner {
    param([string]$Avd, [datetime]$Started, [int]$IdleMinutes = 30)
    $keep = "$env:ROOFTAP_KEEP_EMULATORS".Split(",") | ForEach-Object { $_.Trim() } | Where-Object { $_ }
    if ($keep -contains $Avd) { return "kept by ROOFTAP_KEEP_EMULATORS" }
    if (Test-CheckRunningElsewhere) { return "an emulator check is running" }
    $kept = @(Get-KeptDevProcesses | Where-Object { $_.kind -eq "emulator" -and $_.avd -eq $Avd -and -not $_.expired }) | Select-Object -First 1
    if ($kept) { return "kept by $($kept.by)" }
    if ($Avd -match '^rooftap_lane(\d+)$') {
        if (Test-Path (Join-Path "C:\Temp\rooftap-lanes" "lane$($Matches[1]).json")) { return "lane $($Matches[1])" }
    }
    if ($Started -and ((Get-Date) - $Started).TotalMinutes -lt $IdleMinutes) { return "started $([math]::Round(((Get-Date) - $Started).TotalMinutes)) min ago" }
    $null
}

function Stop-OwnerlessEmulators {
    param([int]$IdleMinutes = 30, [string]$AvdPattern = ".*", [scriptblock]$Log = { param($m) Write-Host $m })
    $adb = Join-Path $env:ANDROID_HOME "platform-tools\adb.exe"
    if (-not (Test-Path $adb)) { return 0 }
    $prev = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    $stopped = 0
    $countBefore = Get-RunningEmulatorCount
    # Hold the lanes lock over the owner test and the kill, so a lane cannot
    # claim a running emulator between the two.
    $lanes = New-Object System.Threading.Mutex($false, "Global\RooftapEmulatorLanes")
    $gotLanes = $false
    try { $gotLanes = $lanes.WaitOne(30000) } catch [System.Threading.AbandonedMutexException] { $gotLanes = $true }
    if (-not $gotLanes) { $lanes.Dispose(); $ErrorActionPreference = $prev; return 0 }
    try {
        $procs = @(Get-CimInstance Win32_Process -Filter "Name LIKE 'qemu-system-%'" -ErrorAction SilentlyContinue)
        $serials = @(& $adb devices 2>$null | ForEach-Object { if ($_ -match '^(emulator-\d+)\s+device') { $Matches[1] } })
        foreach ($serial in $serials) {
            $avd = "$((& $adb -s $serial emu avd name 2>$null) | Select-Object -First 1)".Trim()
            if (-not $avd -or $avd -notmatch $AvdPattern) { continue }
            $proc = $procs | Where-Object { $_.CommandLine -match "-avd\s+`"?$([regex]::Escape($avd))(`"|\s|$)" } | Select-Object -First 1
            # Without its process the start time is unknown: leave it, to be safe.
            if (-not $proc) { continue }
            $owner = Get-EmulatorOwner -Avd $avd -Started $proc.CreationDate -IdleMinutes $IdleMinutes
            if ($owner) { continue }
            $mins = [math]::Round(((Get-Date) - $proc.CreationDate).TotalMinutes)
            & $Log "Stopping $avd ($serial): no lane or check owns it, up $mins min."
            & $adb -s $serial emu kill *> $null
            $stopped++
        }
    } finally {
        try { $lanes.ReleaseMutex() } catch {}
        $lanes.Dispose()
        $ErrorActionPreference = $prev
    }
    if ($stopped) {
        # Wait for the qemu processes to go, so the slot count sees them gone.
        $end = (Get-Date).AddSeconds(45)
        $want = [math]::Max(0, $countBefore - $stopped)
        while ((Get-RunningEmulatorCount) -gt $want -and (Get-Date) -lt $end) { Start-Sleep 2 }
    }
    $stopped
}

# --- Health probe (HOUP-729) -------------------------------------------------
# A long-running or overloaded emulator can look booted while its Android
# system is hung: adb answers, but `am force-stop` never returns, and the run
# then hangs for an hour. Each run probes the emulator it is about to use, and
# restarts it when the probe fails.

# Runs one adb command and gives up after $TimeoutSeconds, so a hung emulator
# cannot hang the caller. Done is false when the command did not return.
function Invoke-AdbBounded {
    param([string]$Serial, [string[]]$AdbArgs, [int]$TimeoutSeconds = 10)
    $adb = Join-Path $env:ANDROID_HOME "platform-tools\adb.exe"
    $out = [IO.Path]::GetTempFileName()
    $p = Start-Process -FilePath $adb -ArgumentList (@("-s", $Serial) + $AdbArgs) -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput $out -RedirectStandardError "$out.err"
    $done = $p.WaitForExit($TimeoutSeconds * 1000)
    if (-not $done) { try { $p.Kill() } catch {} }
    $text = "$(Get-Content $out -Raw -ErrorAction SilentlyContinue)".Trim()
    Remove-Item $out, "$out.err" -Force -ErrorAction SilentlyContinue
    [pscustomobject]@{ Done = $done; Output = $text }
}

# Returns why the emulator should not be used, or $null when it is healthy.
# Hung: `am force-stop com.android.settings` does not return in $TimeoutSeconds.
# Stale: up more than $StaleHours, or 1-minute load over $StaleLoad (0 = skip).
function Get-EmulatorProblem {
    param([string]$Serial, [int]$TimeoutSeconds = 10, [double]$StaleHours = 0, [double]$StaleLoad = 0)
    $r = Invoke-AdbBounded -Serial $Serial -AdbArgs @("shell", "am", "force-stop", "com.android.settings") -TimeoutSeconds $TimeoutSeconds
    if (-not $r.Done) { return "am force-stop did not return in $TimeoutSeconds s, so its Android system is hung" }
    if ($StaleHours -le 0 -and $StaleLoad -le 0) { return $null }
    $r = Invoke-AdbBounded -Serial $Serial -AdbArgs @("shell", "cat", "/proc/uptime", "/proc/loadavg") -TimeoutSeconds $TimeoutSeconds
    if (-not $r.Done) { return "reading /proc/uptime did not return in $TimeoutSeconds s" }
    # "<uptime> <idle>" then "<load1> <load5> <load15> <running>/<total> <lastpid>"
    $n = @([regex]::Matches($r.Output, '\d+(\.\d+)?') | ForEach-Object { [double]::Parse($_.Value, [Globalization.CultureInfo]::InvariantCulture) })
    if ($n.Count -lt 3) { return $null }
    $hours = $n[0] / 3600; $load = $n[2]
    if ($StaleHours -gt 0 -and $hours -gt $StaleHours) { return ("it is stale: up {0:n1} h (limit {1} h)" -f $hours, $StaleHours) }
    if ($StaleLoad -gt 0 -and $load -gt $StaleLoad) { return ("it is stale: load {0:n1} (limit {1})" -f $load, $StaleLoad) }
    $null
}

# Stops the emulator that runs $Avd: `emu kill` first, then, when its process
# is still there after $WaitSeconds, ends that process. Only for an emulator
# that belongs to the caller (the check's AVD, or the caller's own lane).
function Stop-EmulatorForRestart {
    param([string]$Serial, [string]$Avd, [int]$WaitSeconds = 60)
    $null = Invoke-AdbBounded -Serial $Serial -AdbArgs @("emu", "kill") -TimeoutSeconds 15
    $pattern = "-avd\s+`"?$([regex]::Escape($Avd))(`"|\s|$)"
    $mine = { @(Get-CimInstance Win32_Process -Filter "Name LIKE 'qemu-system-%' OR Name = 'emulator.exe'" -ErrorAction SilentlyContinue |
        Where-Object { "$($_.CommandLine)" -match $pattern }) }
    $deadline = (Get-Date).AddSeconds($WaitSeconds)
    while (@(& $mine).Count -and (Get-Date) -lt $deadline) { Start-Sleep 2 }
    foreach ($p in @(& $mine)) { Stop-DevTree ([int]$p.ProcessId) }
    $deadline = (Get-Date).AddSeconds(30)
    while (@(& $mine).Count -and (Get-Date) -lt $deadline) { Start-Sleep 2 }
    # On a lane, `emu kill` can save a quick-boot snapshot of the hung system,
    # and the next boot then loads it and is hung again. Drop it, so the next
    # boot is a cold boot. (The check boots with -no-snapshot-save.)
    $snap = Join-Path $env:USERPROFILE ".android\avd\$Avd.avd\snapshots\default_boot"
    if (-not @(& $mine).Count -and (Test-Path $snap)) { Remove-Item $snap -Recurse -Force -ErrorAction SilentlyContinue }
}

# Shuts down the lane that has been idle longest, when it has had no lane
# command for $env:ROOFTAP_LANE_FREE_MINUTES (default 15) minutes and its 'up'
# has finished. emulator-lane.ps1 free does the check and the shutdown under
# the lanes lock, and writes the reason to the lane's reaper.log. One lane per
# call. Returns $true when a lane went down.
function Get-LaneFreeMinutes {
    $n = 0
    if ([int]::TryParse("$env:ROOFTAP_LANE_FREE_MINUTES", [ref]$n) -and $n -gt 0) { return $n }
    15
}

function Free-IdleLane {
    param([scriptblock]$Log = { param($m) Write-Host $m })
    $min = Get-LaneFreeMinutes
    $laneScript = Join-Path $PSScriptRoot "emulator-lane.ps1"
    if (-not (Test-Path $laneScript)) { return $false }
    $adb = Join-Path $env:ANDROID_HOME "platform-tools\adb.exe"
    $prev = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    $online = @(& $adb devices 2>$null | ForEach-Object { if ($_ -match '^(emulator-\d+)\s+device') { $Matches[1] } })
    $ErrorActionPreference = $prev
    $idle = @()
    foreach ($f in @(Get-ChildItem "C:\Temp\rooftap-lanes" -Filter "lane*.json" -ErrorAction SilentlyContinue)) {
        if ($f.BaseName -notmatch '^lane(\d+)$') { continue }
        $n = [int]$Matches[1]
        $l = $null
        try { $l = Get-Content $f.FullName -Raw | ConvertFrom-Json } catch {}
        if (-not $l -or $l.ready -eq $false -or -not $l.lastUsed) { continue }
        # A lane file whose emulator is gone holds no slot: freeing it frees nothing.
        if ($online -notcontains "$($l.serial)") { continue }
        $mins = 0
        try { $mins = ((Get-Date) - [datetime]$l.lastUsed).TotalMinutes } catch { continue }
        if ($mins -ge $min) { $idle += [pscustomobject]@{ Lane = $n; Owner = "$($l.owner)"; Idle = $mins } }
    }
    foreach ($c in @($idle | Sort-Object Idle -Descending)) {
        $prev = $ErrorActionPreference; $ErrorActionPreference = "Continue"
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $laneScript free -Lane $c.Lane -MinIdle $min *> $null
        $code = $LASTEXITCODE
        $ErrorActionPreference = $prev
        if ($code -eq 0) {
            & $Log "Freed lane $($c.Lane) ('$($c.Owner)', no lane command for $([math]::Round($c.Idle)) min) for this check."
            return $true
        }
    }
    $false
}

# --- Leftover dev processes (HOUP-757) ---------------------------------------
# Threads stop what earlier runs left up themselves, with no prompt to Guy
# (Guy, Dec 8: "Stop asking you should be able to manage all that"). Dec 8 a
# thread waited 2 hours on a Metro (port 8081) and emulator-5554 that a finished
# check had kept.
#
# A run that keeps Metro or an emulator up on purpose registers it with
# Register-KeptDevProcess. The record lives in C:\Temp\rooftap-dev\kept, not in
# AppData\Local: agent sessions can see a private copy of AppData\Local.
# Stop-LeftoverDevProcesses then stops:
#   - a kept process older than its keep time (default 30 min). A record whose
#     process is gone is removed,
#   - a Metro of ours on the check's port 8081 while no check runs. "Ours"
#     means a kept record, or a parent command line with the ROOFTAP_METRO=1
#     marker that these scripts set (or the exact command older scripts ran).
#     A Metro a person starts by hand is never touched,
#   - with -Emulators, emulators nobody owns (Stop-OwnerlessEmulators).
# emulator-check.ps1 and `emulator-lane.ps1 up` run it before they start.
# By hand: scripts\emulator-lane.ps1 reap (no -Lane).
$script:DevKeptDir = "C:\Temp\rooftap-dev\kept"
$script:CheckMetroPort = 8081

function Stop-DevTree([int]$Id) {
    if (-not $Id) { return }
    $prev = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    & taskkill /PID $Id /T /F *> $null
    $ErrorActionPreference = $prev
}

# Waits until nothing listens on $Port, up to $Seconds. $true when it is free.
function Wait-PortFree([int]$Port, [int]$Seconds = 15) {
    $end = (Get-Date).AddSeconds($Seconds)
    while (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) {
        if ((Get-Date) -gt $end) { return $false }
        Start-Sleep -Milliseconds 500
    }
    $true
}

function Register-KeptDevProcess {
    param(
        [Parameter(Mandatory = $true)][int]$ProcessId,
        [ValidateSet("metro", "emulator")][string]$Kind = "metro",
        [int]$Port = 0, [string]$Serial = "", [string]$Avd = "",
        # Who kept it, for the log, for example "emulator-check -KeepMetro".
        [string]$By = "",
        [int]$KeepMinutes = 30
    )
    New-Item -ItemType Directory -Force -Path $script:DevKeptDir | Out-Null
    $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
    $start = ""
    if ($p) { try { $start = $p.StartTime.ToString("o") } catch {} }
    [ordered]@{
        pid = $ProcessId; procStart = $start; kind = $Kind; port = $Port; serial = $Serial; avd = $Avd
        by = $By; kept = (Get-Date).ToString("o"); keepMinutes = $KeepMinutes
    } | ConvertTo-Json -Compress | Set-Content (Join-Path $script:DevKeptDir "$Kind-$ProcessId.json") -Encoding utf8
}

# Removes the kept emulator records for an AVD: a run that takes that emulator
# over owns it now (and registers it again if it keeps it).
function Unregister-KeptEmulator([string]$Avd) {
    if (-not $Avd -or -not (Test-Path $script:DevKeptDir)) { return }
    foreach ($f in @(Get-ChildItem $script:DevKeptDir -Filter "emulator-*.json" -ErrorAction SilentlyContinue)) {
        $r = $null
        try { $r = Get-Content $f.FullName -Raw | ConvertFrom-Json } catch {}
        if (-not $r -or $r.avd -eq $Avd) { Remove-Item $f.FullName -Force -ErrorAction SilentlyContinue }
    }
}

# Kept records whose process still runs. A record whose process is gone, or
# whose PID now belongs to another process, is removed.
function Get-KeptDevProcesses {
    if (-not (Test-Path $script:DevKeptDir)) { return @() }
    $out = @()
    foreach ($f in @(Get-ChildItem $script:DevKeptDir -Filter "*.json" -ErrorAction SilentlyContinue)) {
        $r = $null
        try { $r = Get-Content $f.FullName -Raw | ConvertFrom-Json } catch {}
        $p = $null
        if ($r -and $r.pid) { $p = Get-Process -Id $r.pid -ErrorAction SilentlyContinue }
        if ($p -and $r.procStart) {
            try { if ([math]::Abs(($p.StartTime - [datetime]$r.procStart).TotalSeconds) -gt 5) { $p = $null } } catch {}
        }
        if (-not $p) { Remove-Item $f.FullName -Force -ErrorAction SilentlyContinue; continue }
        $age = ((Get-Date) - [datetime]$r.kept).TotalMinutes
        $r | Add-Member -Force file $f.FullName
        $r | Add-Member -Force ageMinutes $age
        $r | Add-Member -Force expired ($age -ge [int]$r.keepMinutes)
        $out += $r
    }
    $out
}

# The Metro of ours that listens on $Port, or $null. Returns the PID to stop
# (the top of its process tree) and the kept record that covers it, if any.
function Get-ScriptMetroOnPort([int]$Port) {
    $conn = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
    if (-not $conn) { return $null }
    $listen = [int]$conn[0].OwningProcess
    $byId = @{}
    foreach ($p in @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue)) { $byId[[int]$p.ProcessId] = $p }
    $kept = @(Get-KeptDevProcesses | Where-Object { $_.kind -eq "metro" })
    # The ROOFTAP_METRO=1 marker, or the exact command line that older check
    # and lane scripts ran (a leftover from before the marker).
    $sig = "ROOFTAP_METRO=1|/c npx expo start --port $Port --clear > `"[^`"]*\\metro\.log`" 2>&1|set CI=&& npx expo start --port $Port( --clear)? > `"[^`"]*\\rooftap-lanes\\"
    $id = $listen; $root = 0; $record = $null
    for ($i = 0; $i -lt 8 -and $id -and $byId.ContainsKey($id); $i++) {
        $p = $byId[$id]
        $k = $kept | Where-Object { [int]$_.pid -eq $id } | Select-Object -First 1
        if ($k) { $record = $k; $root = $id }
        elseif ("$($p.CommandLine)" -match $sig) { $root = $id }
        # Stop at a parent that started after this process: its PID was reused.
        $parent = [int]$p.ParentProcessId
        if (-not $byId.ContainsKey($parent)) { break }
        try { if ($byId[$parent].CreationDate -gt $p.CreationDate) { break } } catch { break }
        $id = $parent
    }
    if (-not $root) { return $null }
    [pscustomobject]@{ ListenPid = $listen; RootPid = $root; Record = $record }
}

function Stop-LeftoverDevProcesses {
    param(
        # Stop our Metro on 8081 and kept Metro records even inside their keep
        # time. The check passes it: it needs port 8081 and holds the check
        # lock. Kept emulators still wait for their keep time.
        [switch]$Force,
        # Also stop emulators nobody owns that have run this long.
        [switch]$Emulators,
        [int]$IdleMinutes = 30,
        # With -Emulators: only AVD names that match this regex.
        [string]$AvdPattern = ".*",
        [scriptblock]$Log = { param($m) Write-Host $m }
    )
    $prev = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    $stopped = 0
    try {
        # Read once: the test briefly takes the check mutex.
        $checkRuns = Test-CheckRunningElsewhere
        $adb = Join-Path $env:ANDROID_HOME "platform-tools\adb.exe"
        foreach ($r in @(Get-KeptDevProcesses)) {
            $now = ($Force -and $r.kind -eq "metro") -or ($r.expired -and -not $checkRuns)
            if (-not $now) { continue }
            & $Log "Stopping a leftover $($r.kind) (PID $($r.pid)), kept by $($r.by) $([math]::Round($r.ageMinutes)) min ago."
            if ($r.kind -eq "emulator" -and $r.serial -and (Test-Path $adb)) {
                & $adb -s $r.serial emu kill *> $null
                # Let it shut down cleanly; force it only if it hangs.
                $end = (Get-Date).AddSeconds(30)
                while ((Get-Process -Id $r.pid -ErrorAction SilentlyContinue) -and (Get-Date) -lt $end) { Start-Sleep 1 }
            }
            Stop-DevTree ([int]$r.pid)
            if ($r.kind -eq "metro" -and $r.serial -and $r.port -and (Test-Path $adb)) { & $adb -s $r.serial reverse --remove "tcp:$($r.port)" *> $null }
            Remove-Item $r.file -Force -ErrorAction SilentlyContinue
            if ($r.kind -eq "metro" -and $r.port) { [void](Wait-PortFree ([int]$r.port)) }
            $stopped++
        }
        if ($Force -or -not $checkRuns) {
            $m = Get-ScriptMetroOnPort $script:CheckMetroPort
            if ($m -and ($Force -or -not $m.Record)) {
                & $Log "Stopping a leftover Metro on port $($script:CheckMetroPort) (PID $($m.RootPid)) that an earlier emulator run started."
                Stop-DevTree $m.RootPid
                if ($m.Record) { Remove-Item $m.Record.file -Force -ErrorAction SilentlyContinue }
                [void](Wait-PortFree $script:CheckMetroPort)
                $stopped++
            }
        }
    } finally { $ErrorActionPreference = $prev }
    if ($Emulators) { $stopped += Stop-OwnerlessEmulators -IdleMinutes $IdleMinutes -AvdPattern $AvdPattern -Log $Log }
    $stopped
}

# A log file name in $Dir that a new process can write to: $Name.log, or
# $Name-2.log and so on while another process holds it. An emulator that shuts
# down starts "emulator -kill <its pid> -sleep 20", which inherits the log and
# holds it for about 20 s. cmd.exe cannot open a held file for "> log", so it
# exits and never runs the emulator. Its error goes to a hidden console, so
# nobody sees it (HOUP-767).
function Get-FreeLogPath([string]$Dir, [string]$Name) {
    for ($i = 1; $i -le 20; $i++) {
        $path = Join-Path $Dir $(if ($i -eq 1) { "$Name.log" } else { "$Name-$i.log" })
        if (-not (Test-Path $path)) { return $path }
        # The same access cmd.exe asks for: write, and no other writer.
        try { [IO.File]::Open($path, "Open", "Write", "Read").Dispose(); return $path } catch {}
    }
    throw "Every $Name log in $Dir is held by another process."
}

# Waits until the qemu process that $Start launched shows, up to 60 s. $Launcher
# is the PID $Start returned, if any: when it has ended, no qemu will come.
function Wait-EmulatorSeen([int]$Before, [int]$Launcher) {
    $seen = (Get-Date).AddSeconds(60)
    while ((Get-RunningEmulatorCount) -le $Before -and (Get-Date) -lt $seen) {
        if ($Launcher -and -not (Get-Process -Id $Launcher -ErrorAction SilentlyContinue)) { return }
        Start-Sleep 1
    }
}

# Runs $Start (the script block that launches one emulator) when fewer than
# Get-MaxEmulators are running. A machine-wide mutex covers the check and the
# start, so two scripts starting together cannot both take the last slot.
# Waits up to $WaitMinutes for a slot, then throws. -FreeIdleLanes: while it
# waits, shut down at most one idle lane (Free-IdleLane). Only emulator checks
# pass it, so lanes never free each other. $Start may return the PID of the
# launcher, so a launch that ends at once does not hold the slots lock for 60 s.
function Start-EmulatorInSlot {
    param(
        [Parameter(Mandatory = $true)][scriptblock]$Start,
        [int]$WaitMinutes = 20,
        [scriptblock]$Log = { param($m) Write-Host $m },
        [switch]$FreeIdleLanes
    )
    $mutex = New-Object System.Threading.Mutex($false, "Global\rooftap-emulator-slots")
    $deadline = (Get-Date).AddMinutes($WaitMinutes)
    $said = $false
    # Look for ownerless emulators at once, then every 5 minutes while waiting.
    $nextReap = Get-Date
    $freedLane = $false
    while ($true) {
        try { [void]$mutex.WaitOne() } catch [System.Threading.AbandonedMutexException] {}
        # Read the limit on each pass: it rises when the PC goes idle.
        $inUse = Test-PcInUse
        $max = Get-MaxEmulators
        $before = Get-RunningEmulatorCount
        if ($before -lt $max) {
            try {
                $launcher = & $Start
                # Hold the slot until the new qemu process shows, so the next
                # caller counts it.
                Wait-EmulatorSeen $before $launcher
            } finally { $mutex.ReleaseMutex() }
            return
        }
        # Free an idle lane while this script still holds the slots lock, so no
        # other waiter can take the freed slot first. Nothing takes the lanes
        # lock and then waits for the slots lock, so this cannot deadlock.
        if ($FreeIdleLanes -and -not $freedLane -and (Free-IdleLane -Log $Log)) {
            # Wait for its qemu process to go, so the slot count sees it gone.
            $end = (Get-Date).AddSeconds(45)
            while ((Get-RunningEmulatorCount) -ge $before -and (Get-Date) -lt $end) { Start-Sleep 2 }
            if ((Get-RunningEmulatorCount) -lt $max) {
                $freedLane = $true
                try {
                    $count = Get-RunningEmulatorCount
                    $launcher = & $Start
                    Wait-EmulatorSeen $count $launcher
                } finally { $mutex.ReleaseMutex() }
                return
            }
        }
        $mutex.ReleaseMutex()
        if ((Get-Date) -ge $nextReap) {
            $nextReap = (Get-Date).AddMinutes(5)
            # Under the in-use limit alone, sweep only our own AVDs: an
            # emulator Guy started by hand may be the one he uses right now.
            $pattern = if ($before -lt (Get-BaseMaxEmulators)) { '^rooftap_' } else { '.*' }
            if ((Stop-OwnerlessEmulators -Log $Log -AvdPattern $pattern) -gt 0) { continue }
        }
        if ((Get-Date) -gt $deadline) {
            $why = if ($inUse) { "someone is using the PC, so the limit is $max" } else { "the limit is $max, so CI keeps enough CPU" }
            throw "$before emulators are already running ($why). Waited $WaitMinutes minutes. Stop one (emulator-lane.ps1 down), pass -IgnoreInUse, or try again later."
        }
        if (-not $said) {
            $why = if ($inUse) { " (someone is using the PC; $(Get-BaseMaxEmulators) are allowed again after $(Get-InUseMinutes) idle minutes)" } else { "" }
            & $Log "Waiting for a free emulator slot: $before running, limit $max$why. Waits up to $WaitMinutes minutes."
            $said = $true
        }
        Start-Sleep 15
    }
}
