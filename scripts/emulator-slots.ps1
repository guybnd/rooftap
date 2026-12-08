# Caps how many Android emulators run on this PC at once (HOUP-738).
#
# CI runs on the same PC. With four emulators up, the CPU sat at 100% and web
# tests timed out. emulator-check.ps1 and emulator-lane.ps1 dot-source this
# file and boot through Start-EmulatorInSlot, which waits for a free slot.
#
# Max: $env:ROOFTAP_MAX_EMULATORS, default 2. Wait: -WaitMinutes, default 20.
# When every slot is full it first stops emulators nobody owns (below).

# Every running emulator has one qemu-system-* process (emulator.exe is only
# the launcher).
function Get-RunningEmulatorCount {
    @(Get-Process -Name "qemu-system-*" -ErrorAction SilentlyContinue).Count
}

function Get-MaxEmulators {
    $n = 0
    if ([int]::TryParse("$env:ROOFTAP_MAX_EMULATORS", [ref]$n) -and $n -gt 0) { return $n }
    2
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
    if ($Avd -match '^rooftap_lane(\d+)$') {
        if (Test-Path (Join-Path "C:\Temp\rooftap-lanes" "lane$($Matches[1]).json")) { return "lane $($Matches[1])" }
    }
    if ($Started -and ((Get-Date) - $Started).TotalMinutes -lt $IdleMinutes) { return "started $([math]::Round(((Get-Date) - $Started).TotalMinutes)) min ago" }
    $null
}

function Stop-OwnerlessEmulators {
    param([int]$IdleMinutes = 30, [scriptblock]$Log = { param($m) Write-Host $m })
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
            if (-not $avd) { continue }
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

# Runs $Start (the script block that launches one emulator) when fewer than
# Get-MaxEmulators are running. A machine-wide mutex covers the check and the
# start, so two scripts starting together cannot both take the last slot.
# Waits up to $WaitMinutes for a slot, then throws.
function Start-EmulatorInSlot {
    param(
        [Parameter(Mandatory = $true)][scriptblock]$Start,
        [int]$WaitMinutes = 20,
        [scriptblock]$Log = { param($m) Write-Host $m }
    )
    $max = Get-MaxEmulators
    $mutex = New-Object System.Threading.Mutex($false, "Global\rooftap-emulator-slots")
    $deadline = (Get-Date).AddMinutes($WaitMinutes)
    $said = $false
    # Look for ownerless emulators at once, then every 5 minutes while waiting.
    $nextReap = Get-Date
    while ($true) {
        try { [void]$mutex.WaitOne() } catch [System.Threading.AbandonedMutexException] {}
        $before = Get-RunningEmulatorCount
        if ($before -lt $max) {
            try {
                & $Start
                # Hold the slot until the new qemu process shows, so the next
                # caller counts it.
                $seen = (Get-Date).AddSeconds(60)
                while ((Get-RunningEmulatorCount) -le $before -and (Get-Date) -lt $seen) { Start-Sleep 1 }
            } finally { $mutex.ReleaseMutex() }
            return
        }
        $mutex.ReleaseMutex()
        if ((Get-Date) -ge $nextReap) {
            $nextReap = (Get-Date).AddMinutes(5)
            if ((Stop-OwnerlessEmulators -Log $Log) -gt 0) { continue }
        }
        if ((Get-Date) -gt $deadline) {
            throw "$before emulators are already running (the limit is $max, so CI keeps enough CPU). Waited $WaitMinutes minutes. Stop one (emulator-lane.ps1 down) or try again later."
        }
        if (-not $said) {
            & $Log "Waiting for a free emulator slot: $before running, limit $max. Waits up to $WaitMinutes minutes."
            $said = $true
        }
        Start-Sleep 15
    }
}
