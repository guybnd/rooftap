# Caps how many Android emulators run on this PC at once (HOUP-738).
#
# CI runs on the same PC. With four emulators up, the CPU sat at 100% and web
# tests timed out. emulator-check.ps1 and emulator-lane.ps1 dot-source this
# file and boot through Start-EmulatorInSlot, which waits for a free slot.
#
# Max: $env:ROOFTAP_MAX_EMULATORS, default 2. Wait: -WaitMinutes, default 20.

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
