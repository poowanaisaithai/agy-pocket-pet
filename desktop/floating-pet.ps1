param(
  [string]$DataDir = "",
  [string]$PluginRoot = "",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"

Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase
Add-Type -AssemblyName System.Windows.Forms

if (-not $PluginRoot) {
  $PluginRoot = Split-Path -Parent $PSScriptRoot
}
if (-not $DataDir) {
  $DataDir = Join-Path $env:USERPROFILE ".gemini\antigravity\plugin_data\pocket-pet"
}
if (-not (Test-Path $DataDir)) {
  New-Item -ItemType Directory -Path $DataDir -Force | Out-Null
}

$CatalogPath = Join-Path $PluginRoot "shared\catalog.json"
$StatePath   = Join-Path $DataDir "pet-state.json"
$PidPath     = Join-Path $DataDir "floating-pet.pid"
$StopFlag    = Join-Path $DataDir "floating-stop.flag"
$Utf8NoBom   = New-Object System.Text.UTF8Encoding($false)

function Read-Utf8Json([string]$Path) {
  if (-not (Test-Path $Path)) { return $null }
  for ($i = 0; $i -lt 5; $i++) {
    try {
      $txt = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
      return ($txt | ConvertFrom-Json)
    } catch {
      Start-Sleep -Milliseconds 25
    }
  }
  return $null
}

function Write-Utf8Json([string]$Path, $Obj) {
  $json = $Obj | ConvertTo-Json -Depth 12
  for ($i = 0; $i -lt 5; $i++) {
    try {
      [System.IO.File]::WriteAllText($Path, $json, $Utf8NoBom)
      return
    } catch {
      Start-Sleep -Milliseconds 30
    }
  }
}

$Catalog = Read-Utf8Json $CatalogPath
if (-not $Catalog) {
  throw "Failed to load catalog.json from $CatalogPath"
}

function Get-Text([string]$Lang, [string]$Key) {
  $dict = $Catalog.i18n.$Lang
  if (-not $dict) { $dict = $Catalog.i18n.th }
  $val = $dict.$Key
  if ($val) { return [string]$val }
  return $Key
}

function HexToColor([string]$Hex) {
  try {
    return [System.Windows.Media.ColorConverter]::ConvertFromString($Hex)
  } catch {
    return [System.Windows.Media.Colors]::Transparent
  }
}

function HexToBrush([string]$Hex) {
  $b = New-Object System.Windows.Media.SolidColorBrush((HexToColor $Hex))
  $b.Freeze()
  return $b
}

function HexToGradientBrush([string]$Hex1, [string]$Hex2) {
  $g = New-Object System.Windows.Media.LinearGradientBrush((HexToColor $Hex1), (HexToColor $Hex2), 90.0)
  $g.Freeze()
  return $g
}

function Ensure-State {
  $st = Read-Utf8Json $StatePath
  if ($st) { return $st }
  $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $defaultObj = [ordered]@{
    version = 1
    pet = [ordered]@{
      name = "Moji"
      species = "cat"
      companionSpecies = "none"
      level = 1
      xp = 0
      coins = 120
      hunger = 85
      happiness = 90
      energy = 90
      hat = "none"
      sleeping = $false
      mood = "idle"
      moodMessage = (Get-Text "th" "hookSessionStart")
      moodUntil = 0
      totalPats = 0
      totalFeeds = 0
      totalBalls = 0
      totalToolsReacted = 0
      totalPomodoros = 0
      lastDecayAt = $nowMs
    }
    inventory = [ordered]@{
      hats = @()
      scenes = @("desk", "sakura")
      treats = [ordered]@{ golden_snack = 2 }
    }
    settings = [ordered]@{
      artStyle = "vector"
      scene = "desk"
      language = "th"
      soundEnabled = $true
      reactToAgent = $true
      floatingScale = 1.0
      floatingWalk = $true
      floatingShowPomodoro = $true
    }
    pomodoro = [ordered]@{
      mode = "work"
      status = "idle"
      workMinutes = 25
      breakMinutes = 5
      remainingMs = 1500000
      endsAt = $null
      completedToday = 0
      lastCompletedDay = (Get-Date).ToString("yyyy-MM-dd")
      lastAlertAt = 0
      lastAlertMessage = ""
    }
    activityLog = @()
    updatedAt = $nowMs
  }
  if (-not $DryRun) {
    Write-Utf8Json $StatePath $defaultObj
  }
  return ($defaultObj | ConvertTo-Json -Depth 12 | ConvertFrom-Json)
}

function Get-SpeciesObj([string]$Id) {
  foreach ($s in $Catalog.species) {
    if ($s.id -eq $Id) { return $s }
  }
  return $Catalog.species[0]
}

function Get-HatObj([string]$Id) {
  if (-not $Id -or $Id -eq "none") { return $null }
  foreach ($h in $Catalog.hats) {
    if ($h.id -eq $Id) { return $h }
  }
  return $null
}

function Render-PixelBitmap([string]$SpeciesId, [string]$FrameKey, [string]$HatId) {
  $sp = Get-SpeciesObj $SpeciesId
  $rows = $sp.pixelFrames.$FrameKey
  if (-not $rows) { $rows = $sp.pixelFrames.idle1 }

  $w = 16
  $padTop = 5
  $h = 16 + $padTop
  $stride = $w * 4
  $pixels = New-Object byte[] ($stride * $h)

  for ($y = 0; $y -lt 16; $y++) {
    $row = [string]$rows[$y]
    for ($x = 0; $x -lt 16; $x++) {
      $ch = $row.Substring($x, 1)
      if ($ch -eq ".") { continue }
      $hex = $sp.palette.$ch
      if (-not $hex) { continue }
      $c = HexToColor $hex
      $idx = (($y + $padTop) * $w + $x) * 4
      $pixels[$idx]     = $c.B
      $pixels[$idx + 1] = $c.G
      $pixels[$idx + 2] = $c.R
      $pixels[$idx + 3] = 255
    }
  }

  $hat = Get-HatObj $HatId
  if ($hat) {
    $offsetY = [int]$hat.offsetY
    for ($hy = 0; $hy -lt $hat.grid.Count; $hy++) {
      $destY = $padTop + $offsetY + $hy
      if ($destY -lt 0 -or $destY -ge $h) { continue }
      $hrow = [string]$hat.grid[$hy]
      for ($hx = 0; $hx -lt 16; $hx++) {
        $ch = $hrow.Substring($hx, 1)
        if ($ch -eq ".") { continue }
        $hex = $hat.palette.$ch
        if (-not $hex) { continue }
        $c = HexToColor $hex
        $idx = ($destY * $w + $hx) * 4
        $pixels[$idx]     = $c.B
        $pixels[$idx + 1] = $c.G
        $pixels[$idx + 2] = $c.R
        $pixels[$idx + 3] = 255
      }
    }
  }

  $wb = New-Object System.Windows.Media.Imaging.WriteableBitmap($w, $h, 96, 96, [System.Windows.Media.PixelFormats]::Bgra32, $null)
  $wb.WritePixels((New-Object System.Windows.Int32Rect(0, 0, $w, $h)), $pixels, $stride, 0)
  $wb.Freeze()
  return $wb
}

function Add-Shape($Canvas, $Shape, [double]$Left, [double]$Top) {
  [System.Windows.Controls.Canvas]::SetLeft($Shape, $Left)
  [System.Windows.Controls.Canvas]::SetTop($Shape, $Top)
  $Canvas.Children.Add($Shape) | Out-Null
}

function Make-Ellipse([double]$W, [double]$H, $Fill, $Stroke = $null, [double]$StrokeThickness = 2) {
  $el = New-Object System.Windows.Shapes.Ellipse
  $el.Width = $W
  $el.Height = $H
  $el.Fill = $Fill
  if ($Stroke) {
    $el.Stroke = $Stroke
    $el.StrokeThickness = $StrokeThickness
  }
  return $el
}

function Make-Poly([double[]]$Pts, $Fill, $Stroke = $null, [double]$StrokeThickness = 2) {
  $poly = New-Object System.Windows.Shapes.Polygon
  $col = New-Object System.Windows.Media.PointCollection
  for ($i = 0; $i -lt $Pts.Length; $i += 2) {
    $col.Add((New-Object System.Windows.Point($Pts[$i], $Pts[$i + 1])))
  }
  $poly.Points = $col
  $poly.Fill = $Fill
  if ($Stroke) {
    $poly.Stroke = $Stroke
    $poly.StrokeThickness = $StrokeThickness
    $poly.StrokeLineJoin = [System.Windows.Media.PenLineJoin]::Round
  }
  return $poly
}

function Make-RoundRect([double]$W, [double]$H, [double]$R, $Fill, $Stroke = $null, [double]$StrokeThickness = 2.0) {
  $rc = New-Object System.Windows.Shapes.Rectangle
  $rc.Width = $W
  $rc.Height = $H
  $rc.RadiusX = $R
  $rc.RadiusY = $R
  $rc.Fill = $Fill
  if ($Stroke) {
    $rc.Stroke = $Stroke
    $rc.StrokeThickness = $StrokeThickness
  }
  return $rc
}

function Make-PivotGroup([double]$X, [double]$Y, [double]$AngleDeg = 0.0, [double]$ScaleX = 1.0, [double]$ScaleY = 1.0) {
  $g = New-Object System.Windows.Controls.Canvas
  $tg = New-Object System.Windows.Media.TransformGroup
  if ($ScaleX -ne 1.0 -or $ScaleY -ne 1.0) {
    $tg.Children.Add((New-Object System.Windows.Media.ScaleTransform($ScaleX, $ScaleY, 0, 0))) | Out-Null
  }
  if ($AngleDeg -ne 0.0) {
    $tg.Children.Add((New-Object System.Windows.Media.RotateTransform($AngleDeg, 0, 0))) | Out-Null
  }
  if ($tg.Children.Count -gt 0) { $g.RenderTransform = $tg }
  [System.Windows.Controls.Canvas]::SetLeft($g, $X)
  [System.Windows.Controls.Canvas]::SetTop($g, $Y)
  return $g
}

function Draw-WpfAnimeEye($Canvas, [double]$Ex, [double]$Ey, $EyeBrush, $OutBrush, [string]$Mode, [bool]$IsRobot) {
  if ($Mode -eq "sleep") {
    $ln = New-Object System.Windows.Shapes.Line
    $ln.X1 = $Ex - 5; $ln.Y1 = $Ey + 2; $ln.X2 = $Ex + 5; $ln.Y2 = $Ey + 2
    $ln.Stroke = if ($IsRobot) { HexToBrush "#38BDF8" } else { $OutBrush }
    $ln.StrokeThickness = 2.4
    $Canvas.Children.Add($ln) | Out-Null
    return
  }
  if ($Mode -eq "happy") {
    $b = if ($IsRobot) { HexToBrush "#FACC15" } else { $OutBrush }
    Add-Shape $Canvas (Make-Poly @(($Ex - 5),($Ey + 3), $Ex,($Ey - 3), ($Ex + 5),($Ey + 3)) $null $b 2.4) 0 0
    return
  }
  if ($Mode -eq "laugh" -or $Mode -eq "squint") {
    $b = if ($IsRobot) { HexToBrush "#FACC15" } else { $OutBrush }
    if ($Ex -lt 46) {
      Add-Shape $Canvas (Make-Poly @(($Ex - 4),($Ey - 3), ($Ex + 4),$Ey, ($Ex - 4),($Ey + 3)) $null $b 2.3) 0 0
    } else {
      Add-Shape $Canvas (Make-Poly @(($Ex + 4),($Ey - 3), ($Ex - 4),$Ey, ($Ex + 4),($Ey + 3)) $null $b 2.3) 0 0
    }
    return
  }
  if ($Mode -eq "startled") {
    Add-Shape $Canvas (Make-Ellipse 10 10 (HexToBrush "#FFFFFF") $OutBrush 1.8) ($Ex - 5) ($Ey - 5)
    Add-Shape $Canvas (Make-Ellipse 4 4 $EyeBrush) ($Ex - 2) ($Ey - 2)
    return
  }
  if ($Mode -eq "star") {
    $star = Make-Poly @(
      $Ex,($Ey - 5.5), ($Ex + 1.6),($Ey - 1.8), ($Ex + 5.5),($Ey - 1.5),
      ($Ex + 2.4),($Ey + 1.0), ($Ex + 3.4),($Ey + 4.8), $Ex,($Ey + 2.5),
      ($Ex - 3.4),($Ey + 4.8), ($Ex - 2.4),($Ey + 1.0), ($Ex - 5.5),($Ey - 1.5),
      ($Ex - 1.6),($Ey - 1.8)
    ) (HexToBrush "#FACC15") $OutBrush 1.4
    Add-Shape $Canvas $star 0 0
    return
  }
  if ($IsRobot) {
    Add-Shape $Canvas (Make-RoundRect 8 9 3.5 $EyeBrush) ($Ex - 4) ($Ey - 4.5)
    Add-Shape $Canvas (Make-Ellipse 2.6 2.6 (HexToBrush "#CCFFFFFF")) ($Ex - 2.2) ($Ey - 2.8)
    return
  }
  $irisGrad = HexToGradientBrush "#1E1B4B" "#6D4C41"
  Add-Shape $Canvas (Make-Ellipse 10.2 11.4 $irisGrad $OutBrush 1.4) ($Ex - 5.1) ($Ey - 5.7)
  Add-Shape $Canvas (Make-Ellipse 5.6 6.0 (HexToBrush "#111827")) ($Ex - 2.8) ($Ey - 3.6)
  Add-Shape $Canvas (Make-Ellipse 3.8 3.8 (HexToBrush "#FFFFFF")) ($Ex - 3.4) ($Ey - 4.0)
  Add-Shape $Canvas (Make-Ellipse 2.0 2.0 (HexToBrush "#FFFFFF")) ($Ex + 0.8) ($Ey + 0.8)
}

function Draw-WpfPawArm($Parent, [string]$SpeciesId, $bGrad, $bBelly, $bAccent, $bOut, [bool]$ShowPad) {
  if ($SpeciesId -eq "robot") {
    Add-Shape $Parent (Make-RoundRect 8.4 14 4.2 (HexToGradientBrush "#F1F5F9" "#94A3B8") $bOut 2.0) -4.2 -1
    Add-Shape $Parent (Make-Ellipse 5.4 5.4 $bAccent) -2.7 8.8
    return
  }
  if ($SpeciesId -eq "slime") {
    Add-Shape $Parent (Make-Ellipse 9 13 $bGrad $bOut 2.0) -4.5 -1
    return
  }
  Add-Shape $Parent (Make-Ellipse 9.6 15.5 $bGrad $bOut 2.0) -4.8 -1
  Add-Shape $Parent (Make-Ellipse 7.6 6.4 $bBelly) -3.8 8.0
  if ($ShowPad) {
    Add-Shape $Parent (Make-Ellipse 3.4 3.0 (HexToBrush "#FF8FA3")) -1.7 10.0
  }
}

function Render-VectorPet($Canvas, [string]$SpeciesId, [string]$Mood, [string]$HatId, [int]$Tick, [bool]$IsBlinking, [bool]$IsWalking = $false, [string]$HitZone = "", [int]$HitTicks = 0) {
  $Canvas.Children.Clear()
  $sp = Get-SpeciesObj $SpeciesId
  $vc = $sp.vectorColors
  $bGrad    = HexToGradientBrush $vc.primary $vc.secondary
  $bBelly   = HexToBrush $vc.belly
  $bAccent  = HexToBrush $vc.accent
  $bEye     = HexToBrush $vc.eye
  $bOut     = HexToBrush $vc.outline
  $bWhite   = HexToBrush "#FFFFFF"

  Add-Shape $Canvas (Make-Ellipse 88 88 (HexToBrush "#01000000")) 2 4
  Add-Shape $Canvas (Make-Ellipse 52 10 (HexToBrush "#38000000")) 20 82

  $isSleep   = ($Mood -eq "sleep")
  $isWave    = ($Mood -eq "wave")
  $isDance   = ($Mood -eq "dance")
  $isSit     = ($Mood -eq "sit")
  $isStretch = ($Mood -eq "stretch")
  $isSpin    = ($Mood -eq "spin")
  $isWork    = ($Mood -eq "coding" -or $Mood -eq "working")
  $isHappy   = ($Mood -eq "happy" -or $Mood -eq "celebrating" -or $Mood -eq "excited" -or $Mood -eq "play")
  $isStart   = ($Mood -eq "startled" -or $Mood -eq "comfort")
  $walkActive = ($IsWalking -and -not $isSleep -and -not $isSit -and -not $isStretch -and -not $isDance -and -not $isWave -and -not $isSpin)

  $breath = if ($isSleep) { [Math]::Sin($Tick * 0.14) * 1.2 } else { [Math]::Sin($Tick * 0.34) * 1.7 }
  $walkBob = if ($walkActive) { [Math]::Abs([Math]::Sin($Tick * 0.6)) * -3.4 } else { 0.0 }
  $hoverY = if ($SpeciesId -eq "robot" -and -not $isSleep) { [Math]::Sin($Tick * 0.28) * 3.0 - 3.2 } else { 0.0 }

  $torsoY = $breath + $walkBob + $hoverY
  $torsoRot = if ($walkActive) { [Math]::Sin($Tick * 0.6) * 3.0 } else { 0.0 }
  $torsoSX = 1.0; $torsoSY = 1.0
  $headY = $torsoY; $headRot = if ($Mood -eq "thinking") { -7.0 } elseif ($isHappy) { [Math]::Sin($Tick * 0.5) * 4.5 } else { 0.0 }

  $microTwitch = if ([Math]::Sin($Tick * 0.22) -gt 0.94) { [Math]::Sin($Tick * 1.8) * 12.0 } else { 0.0 }
  $earLRot = $microTwitch; $earRRot = 0.0; $earOffY = 0.0
  if ($isSleep) { $earLRot = -15.0; $earRRot = 15.0; $earOffY = 1.5 }
  elseif ($isStart) { $earLRot = -19.0; $earRRot = 19.0 }
  elseif ($isHappy) { $earLRot = -5.0 + [Math]::Sin($Tick * 0.6) * 6.0; $earRRot = 5.0 - [Math]::Sin($Tick * 0.6) * 6.0 }

  $armLRot = 10.0 + [Math]::Sin($Tick * 0.28) * 4.0
  $armRRot = -10.0 - [Math]::Sin($Tick * 0.28) * 4.0
  $showPadL = $false; $showPadR = $false
  $legLRot = 0.0; $legRRot = 0.0; $legLY = 0.0; $legRY = 0.0

  if ($walkActive) {
    $st = [Math]::Sin($Tick * 0.6)
    $legLRot = $st * 24.0; $legRRot = -$st * 24.0
    $legLY = [Math]::Max(0.0, -$st) * -2.6; $legRY = [Math]::Max(0.0, $st) * -2.6
    $armLRot = -$st * 22.0 + 8.0; $armRRot = $st * 22.0 - 8.0
  } elseif ($isWork) {
    $tap = [Math]::Sin($Tick * 1.4)
    $armLRot = -30.0 + $tap * 15.0; $armRRot = -42.0 - $tap * 15.0
  } elseif ($Mood -eq "celebrating") {
    $ch = [Math]::Sin($Tick * 0.8) * 18.0
    $armLRot = -120.0 + $ch; $armRRot = 120.0 - $ch
    $showPadL = $true; $showPadR = $true
  } elseif ($isHappy) {
    $armLRot = -36.0 + [Math]::Sin($Tick * 0.65) * 16.0
    $armRRot = 36.0 - [Math]::Sin($Tick * 0.65) * 16.0
    $showPadL = $true; $showPadR = $true
  } elseif ($isSleep) {
    $armLRot = 18.0; $armRRot = -18.0; $legLY = 1.2; $legRY = 1.2
  }

  $wagSpd = if ($isHappy -or $isDance) { 0.68 } elseif ($isSleep) { 0.14 } else { 0.34 }
  $tailAmp1 = if ($isSleep) { 5.0 } else { 14.0 }
  $tailAmp2 = if ($isSleep) { 5.0 } else { 19.0 }
  $wingAmp  = if ($isSleep) { 4.0 } else { 21.0 }
  $tailRot1 = [Math]::Sin($Tick * $wagSpd) * $tailAmp1
  $tailRot2 = [Math]::Sin($Tick * $wagSpd - 0.8) * $tailAmp2
  $wingRot = [Math]::Sin($Tick * $wagSpd) * $wingAmp
  $wingFold = if ($isSleep) { 0.55 } else { 0.0 }

  $eyeMode = "normal"
  $mouthMode = "smile"
  if ($isSleep) { $eyeMode = "sleep"; $mouthMode = "sleep" }
  elseif ($IsBlinking) { $eyeMode = "sleep" }
  elseif ($isStart) { $eyeMode = "startled"; $mouthMode = "o" }
  elseif ($isHappy) { $eyeMode = "happy"; if ($SpeciesId -eq "dog" -or $Mood -eq "celebrating") { $mouthMode = "tongue" } }

  $spinScaleX = 1.0
  if ($isWave) {
    $armRRot = -132.0 + [Math]::Sin($Tick * 0.85) * 25.0
    $showPadR = $true; $armLRot = 16.0; $headRot = 6.5
    $eyeMode = "wink"
  } elseif ($isDance) {
    $sway = [Math]::Sin($Tick * 0.58)
    $torsoY += -[Math]::Abs($sway) * 4.2
    $torsoRot = $sway * 8.0
    $headY = $torsoY
    $headRot = -$sway * 9.0
    $armLRot = -82.0 + $sway * 52.0; $armRRot = 82.0 + $sway * 52.0
    $showPadL = $true; $showPadR = $true
    $legLRot = $sway * 24.0; $legRRot = -$sway * 24.0
    $legLY = [Math]::Max(0.0, -$sway) * -3.0; $legRY = [Math]::Max(0.0, $sway) * -3.0
    $earLRot = -8.0 + $sway * 10.0; $earRRot = 8.0 + $sway * 10.0
    $tailRot1 = $sway * 24.0
    $eyeMode = "happy"; $mouthMode = "tongue"
  } elseif ($isSit) {
    $sitSway = [Math]::Sin($Tick * 0.34)
    $torsoY = $breath * 0.5 + 5.0 + $hoverY * 0.4
    $headY = $torsoY; $headRot += [Math]::Sin($Tick * 0.18) * 4.0
    $legLRot = -32.0 + $sitSway * 19.0; $legRRot = 32.0 - $sitSway * 19.0
    $legLY = 3.5; $legRY = 3.5
    $armLRot = 20.0; $armRRot = -20.0
    $wingFold = 0.45
  } elseif ($isStretch) {
    $stP = [Math]::Sin($Tick * 0.28) * 0.5 + 0.5
    $torsoSX = 0.90 - $stP * 0.04; $torsoSY = 1.12 + $stP * 0.08
    $torsoY += -3.5 - $stP * 2.0; $headY = $torsoY - 1.2
    $headRot = -5.0 * $stP
    $armLRot = -138.0 - $stP * 14.0; $armRRot = 138.0 + $stP * 14.0
    $earLRot = -12.0; $earRRot = 12.0
    $eyeMode = "squint"; $mouthMode = "yawn"
  } elseif ($isSpin) {
    $spPhase = (($Tick % 16) / 16.0)
    $spinScaleX = [Math]::Cos($spPhase * [Math]::PI * 2.0)
    $hop = -[Math]::Abs([Math]::Sin($spPhase * [Math]::PI)) * 7.0
    $torsoY += $hop; $headY = $torsoY
    $armLRot = -108.0; $armRRot = 108.0; $showPadL = $true; $showPadR = $true
    $legLRot = 16.0; $legRRot = -16.0
    $eyeMode = "star"; $mouthMode = "open"
  }

  if ($HitTicks -gt 0) {
    if ($HitZone -eq "head") {
      $eyeMode = "happy"; $earLRot += [Math]::Sin($Tick * 1.4) * 16.0; $earRRot -= [Math]::Sin($Tick * 1.4) * 16.0
      $headRot += [Math]::Sin($Tick * 0.7) * 9.0
    } elseif ($HitZone -eq "belly") {
      $eyeMode = "laugh"; $mouthMode = "open"
      $armLRot = -62.0 + [Math]::Sin($Tick * 1.8) * 30.0; $armRRot = 62.0 - [Math]::Sin($Tick * 1.8) * 30.0
      $showPadL = $true; $showPadR = $true
    } elseif ($HitZone -eq "tail") {
      $eyeMode = "startled"; $mouthMode = "o"
      $tailRot1 = [Math]::Sin($Tick * 1.9) * 42.0; $tailRot2 = [Math]::Cos($Tick * 1.9) * 45.0
      $earLRot = -22.0; $earRRot = 22.0
    }
  }

  $RigRoot = New-Object System.Windows.Controls.Canvas
  $RigRoot.Width = 92; $RigRoot.Height = 92
  if ([Math]::Abs($spinScaleX - 1.0) -gt 0.001) {
    $sxVal = if ([Math]::Abs($spinScaleX) -lt 0.08) { if ($spinScaleX -ge 0) { 0.08 } else { -0.08 } } else { $spinScaleX }
    $RigRoot.RenderTransform = New-Object System.Windows.Media.ScaleTransform($sxVal, 1.0, 46, 46)
  }
  $Canvas.Children.Add($RigRoot) | Out-Null

  # --- 1. BACK LAYER ---
  if ($SpeciesId -eq "dragon") {
    $tailGrp = Make-PivotGroup 63 (71 + $torsoY) $tailRot1
    Add-Shape $tailGrp (Make-RoundRect 16 6 3 $bGrad $bOut 1.8) -2 -3
    $tailTip = Make-PivotGroup 13 0 $tailRot2
    Add-Shape $tailTip (Make-Poly @(0,0, 6,-5, 11,0, 6,5) $bAccent $bOut 1.8) 0 0
    $tailGrp.Children.Add($tailTip) | Out-Null
    $RigRoot.Children.Add($tailGrp) | Out-Null

    $wingGrad = HexToGradientBrush "#FF8FA3" $vc.accent
    $wL = Make-PivotGroup 25 (55 + $torsoY) ($wingRot - $wingFold * 20) (1.0 - $wingFold * 0.35) 1.0
    Add-Shape $wL (Make-Poly @(0,0, -20,-18, -16,6) $wingGrad $bOut 2.0) 0 0
    $RigRoot.Children.Add($wL) | Out-Null
    $wR = Make-PivotGroup 67 (55 + $torsoY) (-$wingRot + $wingFold * 20) (1.0 - $wingFold * 0.35) 1.0
    Add-Shape $wR (Make-Poly @(0,0, 20,-18, 16,6) $wingGrad $bOut 2.0) 0 0
    $RigRoot.Children.Add($wR) | Out-Null
  } elseif ($SpeciesId -eq "fox") {
    $tailGrp = Make-PivotGroup 63 (70 + $torsoY) ($tailRot1 - 20)
    $tailGrad = HexToGradientBrush $vc.primary $vc.secondary
    Add-Shape $tailGrp (Make-Ellipse 24 13 $tailGrad $bOut 2.0) -1 -7
    $tipGrp = Make-PivotGroup 17 -1 ($tailRot2 * 0.55)
    Add-Shape $tipGrp (Make-Ellipse 10 8 $bBelly) -3 -4
    $tailGrp.Children.Add($tipGrp) | Out-Null
    $RigRoot.Children.Add($tailGrp) | Out-Null
  } elseif ($SpeciesId -eq "dog") {
    $tailGrp = Make-PivotGroup 65 (66 + $torsoY) ($tailRot1 * 1.1)
    Add-Shape $tailGrp (Make-Ellipse 18 18 $bGrad $bOut 2.0) -5 -10
    Add-Shape $tailGrp (Make-Ellipse 7 7 $bBelly) 0 -4.5
    $RigRoot.Children.Add($tailGrp) | Out-Null
  } elseif ($SpeciesId -eq "cat") {
    $tailGrp = Make-PivotGroup 63 (71 + $torsoY) ($tailRot1 - 18)
    Add-Shape $tailGrp (Make-RoundRect 16 7.5 3.8 $bGrad $bOut 2.0) -2 -3.8
    $tailTip = Make-PivotGroup 12 0 ($tailRot2 - 28)
    Add-Shape $tailTip (Make-RoundRect 15 7.8 3.9 $bGrad $bOut 2.0) -2 -3.9
    Add-Shape $tailTip (Make-Ellipse 6.5 6.5 $bBelly) 7.5 -3.2
    $tailGrp.Children.Add($tailTip) | Out-Null
    $RigRoot.Children.Add($tailGrp) | Out-Null
  } elseif ($SpeciesId -eq "robot" -and -not $isSleep) {
    Add-Shape $RigRoot (Make-Ellipse 26 8 (HexToBrush "#8838BDF8")) 33 82
  }

  # --- 2. LEGS LAYER ---
  if ($SpeciesId -ne "slime") {
    $legL = Make-PivotGroup 34 (77 + $torsoY * 0.35 + $legLY) $legLRot
    $legR = Make-PivotGroup 58 (77 + $torsoY * 0.35 + $legRY) $legRRot
    if ($SpeciesId -eq "robot") {
      Add-Shape $legL (Make-RoundRect 13 8 4 (HexToGradientBrush "#E2E8F0" $vc.secondary) $bOut 2.0) -6.5 0
      Add-Shape $legR (Make-RoundRect 13 8 4 (HexToGradientBrush "#E2E8F0" $vc.secondary) $bOut 2.0) -6.5 0
    } else {
      Add-Shape $legL (Make-Ellipse 11 11 $bGrad $bOut 2.0) -5.5 -1
      Add-Shape $legL (Make-Ellipse 10 6 $bBelly $bOut 1.8) -5 5
      Add-Shape $legR (Make-Ellipse 11 11 $bGrad $bOut 2.0) -5.5 -1
      Add-Shape $legR (Make-Ellipse 10 6 $bBelly $bOut 1.8) -5 5
    }
    $RigRoot.Children.Add($legL) | Out-Null
    $RigRoot.Children.Add($legR) | Out-Null
  }

  # --- 3. TORSO LAYER ---
  $TorsoGrp = Make-PivotGroup 46 (68 + $torsoY) $torsoRot $torsoSX $torsoSY
  if ($SpeciesId -eq "slime") {
    $sq = [Math]::Sin($Tick * 0.35) * 3.0
    $slimeGrad = HexToGradientBrush $vc.belly $vc.secondary
    Add-Shape $TorsoGrp (Make-Ellipse (64 + $sq) (52 - $sq) $slimeGrad $bOut 2.4) (-32 - $sq / 2) (-34 + $sq)
    Add-Shape $TorsoGrp (Make-Ellipse 16 7.5 (HexToBrush "#CCFFFFFF")) -22 (-26 + $sq)
    Add-Shape $TorsoGrp (Make-Ellipse 6 6 (HexToBrush "#88FFFFFF")) 10 -10
    Add-Shape $TorsoGrp (Make-Ellipse 4 4 (HexToBrush "#88FFFFFF")) -14 -2
  } elseif ($SpeciesId -eq "robot") {
    Add-Shape $TorsoGrp (Make-RoundRect 40 26 10 (HexToGradientBrush "#F1F5F9" $vc.secondary) $bOut 2.3) -20 -13
    $coreFill = if ($isWork) { HexToBrush "#FACC15" } elseif ($isHappy -or $isDance) { HexToBrush "#FF5D8F" } else { $bAccent }
    Add-Shape $TorsoGrp (Make-RoundRect 18 8.5 4.2 $coreFill) -9 -6
  } else {
    Add-Shape $TorsoGrp (Make-Ellipse 44 34 $bGrad $bOut 2.3) -22 -16
    Add-Shape $TorsoGrp (Make-Ellipse 26 22 $bBelly) -13 -10
    if ($SpeciesId -eq "cat" -or $SpeciesId -eq "dog") {
      $colBrush = if ($SpeciesId -eq "cat") { HexToBrush "#2563EB" } else { HexToBrush "#EF4444" }
      Add-Shape $TorsoGrp (Make-RoundRect 32 5.5 2.7 $colBrush $bOut 1.6) -16 -14
      $bellGrp = Make-PivotGroup 0 -9 ($torsoRot * 1.4)
      Add-Shape $bellGrp (Make-Ellipse 8 8 (HexToBrush "#FACC15") $bOut 1.4) -4 0
      Add-Shape $bellGrp (Make-Ellipse 2.2 2.2 $bWhite) -2 1.5
      $TorsoGrp.Children.Add($bellGrp) | Out-Null
    }
    if ($HatId -eq "scarf") {
      Add-Shape $TorsoGrp (Make-RoundRect 40 8 4 (HexToGradientBrush "#F87171" "#DC2626") $bOut 1.8) -20 -15
      Add-Shape $TorsoGrp (Make-RoundRect 9 14 4 (HexToGradientBrush "#F87171" "#DC2626") $bOut 1.8) 8 -10
    }
  }
  $RigRoot.Children.Add($TorsoGrp) | Out-Null

  # --- 4. ARMS LAYER ---
  $armL = Make-PivotGroup 26 (58 + $torsoY) $armLRot
  Draw-WpfPawArm $armL $SpeciesId $bGrad $bBelly $bAccent $bOut $showPadL
  $RigRoot.Children.Add($armL) | Out-Null

  $armR = Make-PivotGroup 66 (58 + $torsoY) $armRRot
  Draw-WpfPawArm $armR $SpeciesId $bGrad $bBelly $bAccent $bOut $showPadR
  $RigRoot.Children.Add($armR) | Out-Null

  # --- 5. HEAD HIERARCHY LAYER ---
  $HeadGrp = Make-PivotGroup 46 (46 + $headY) $headRot
  if ($SpeciesId -ne "slime") {
    if ($SpeciesId -eq "robot") {
      $antSway = [Math]::Sin($Tick * 0.32) * 2.5 + ($earLRot * 0.15)
      $antLine = New-Object System.Windows.Shapes.Line
      $antLine.X1 = 0; $antLine.Y1 = -25; $antLine.X2 = $antSway; $antLine.Y2 = -36
      $antLine.Stroke = $bOut; $antLine.StrokeThickness = 2.4
      $HeadGrp.Children.Add($antLine) | Out-Null
      $beacon = if (($Tick % 16) -lt 8) { "#FACC15" } else { "#38BDF8" }
      Add-Shape $HeadGrp (Make-Ellipse 9 9 (HexToBrush $beacon) $bOut 1.8) ($antSway - 4.5) -41
      Add-Shape $HeadGrp (Make-RoundRect 6 13 3 $bAccent $bOut 1.8) -32 (-12 + $earOffY)
      Add-Shape $HeadGrp (Make-RoundRect 6 13 3 $bAccent $bOut 1.8) 26 (-12 + $earOffY)

      Add-Shape $HeadGrp (Make-RoundRect 56 38 14 (HexToGradientBrush "#FFFFFF" $vc.secondary) $bOut 2.3) -28 -26
      Add-Shape $HeadGrp (Make-RoundRect 42 22 8 (HexToGradientBrush "#0F172A" "#1E3A5F") $bOut 1.5) -21 -18
    } else {
      $eL = Make-PivotGroup -18 (-20 + $earOffY) $earLRot
      $eR = Make-PivotGroup 18 (-20 + $earOffY) $earRRot -1.0 1.0
      if ($SpeciesId -eq "dragon") {
        $hGrad = HexToGradientBrush "#FEF08A" "#F59E0B"
        Add-Shape $eL (Make-Poly @(-5,3, -10,-16, 4,2) $hGrad $bOut 2.0) 0 0
        Add-Shape $eR (Make-Poly @(-5,3, -10,-16, 4,2) $hGrad $bOut 2.0) 0 0
      } else {
        $earTop = if ($SpeciesId -eq "fox") { -22 } elseif ($SpeciesId -eq "dog") { -16 } else { -18 }
        $eFill = if ($SpeciesId -eq "fox") { HexToGradientBrush "#2B1920" $vc.primary } else { $bGrad }
        $inFill = if ($SpeciesId -eq "fox") { $bBelly } elseif ($SpeciesId -eq "cat") { HexToBrush "#FFB3C6" } else { $bBelly }
        Add-Shape $eL (Make-Poly @(-6,5, -9,$earTop, 7,3) $eFill $bOut 2.1) 0 0
        Add-Shape $eL (Make-Poly @(-3,3, -6,($earTop + 6), 4,2) $inFill) 0 0
        Add-Shape $eR (Make-Poly @(-6,5, -9,$earTop, 7,3) $eFill $bOut 2.1) 0 0
        Add-Shape $eR (Make-Poly @(-3,3, -6,($earTop + 6), 4,2) $inFill) 0 0
      }
      $HeadGrp.Children.Add($eL) | Out-Null
      $HeadGrp.Children.Add($eR) | Out-Null

      Add-Shape $HeadGrp (Make-Ellipse 56 43 $bGrad $bOut 2.3) -28 -25
      Add-Shape $HeadGrp (Make-Ellipse 20 6 (HexToBrush "#36FFFFFF")) -14 -21
      if ($SpeciesId -eq "dog" -or $SpeciesId -eq "fox") {
        Add-Shape $HeadGrp (Make-Ellipse 36 19 $bBelly) -18 -2
        if ($SpeciesId -eq "dog") {
          Add-Shape $HeadGrp (Make-Ellipse 6 4 $bBelly) -13 -14
          Add-Shape $HeadGrp (Make-Ellipse 6 4 $bBelly) 7 -14
        }
      } elseif ($SpeciesId -eq "cat") {
        Add-Shape $HeadGrp (Make-Ellipse 30 16 $bBelly) -15 -1
      }
    }
  } else {
    $drop = Make-PivotGroup 0 -17 ($earLRot * 0.8 + [Math]::Sin($Tick * 0.25) * 7.0)
    Add-Shape $drop (Make-Poly @(0,-12, 5,-3, 0,2, -5,-3) (HexToGradientBrush $vc.belly $vc.primary) $bOut 1.8) 0 0
    $HeadGrp.Children.Add($drop) | Out-Null
  }

  $eyeLocalY = if ($SpeciesId -eq "slime") { 9 } elseif ($SpeciesId -eq "robot") { -7 } else { -4 }
  $isRobot = ($SpeciesId -eq "robot")
  $robotEyeHex = if ($isHappy -or $isDance) { "#FACC15" } elseif ($isStart) { "#FB7185" } else { "#38BDF8" }
  $eyeCol = if ($isRobot) { HexToBrush $robotEyeHex } else { $bEye }
  $lEyeMode = if ($eyeMode -eq "wink") { "happy" } else { $eyeMode }
  $rEyeMode = if ($eyeMode -eq "wink") { "normal" } else { $eyeMode }

  Draw-WpfAnimeEye $HeadGrp -12 $eyeLocalY $eyeCol $bOut $lEyeMode $isRobot
  Draw-WpfAnimeEye $HeadGrp 12 $eyeLocalY $eyeCol $bOut $rEyeMode $isRobot

  if (-not $isRobot) {
    Add-Shape $HeadGrp (Make-Ellipse 9.5 5.2 (HexToBrush "#B8FF8FA3")) -23 ($eyeLocalY + 5)
    Add-Shape $HeadGrp (Make-Ellipse 9.5 5.2 (HexToBrush "#B8FF8FA3")) 13.5 ($eyeLocalY + 5)
    Add-Shape $HeadGrp (Make-Ellipse 4.2 3.0 $bAccent) -2.1 ($eyeLocalY + 3.0)
    if ($mouthMode -eq "open" -or $mouthMode -eq "yawn") {
      Add-Shape $HeadGrp (Make-Ellipse 6.5 6.8 (HexToBrush "#FB7185") $bOut 1.5) -3.2 ($eyeLocalY + 6.0)
    } elseif ($mouthMode -eq "o") {
      Add-Shape $HeadGrp (Make-Ellipse 5.0 5.5 (HexToBrush "#FF758F") $bOut 1.5) -2.5 ($eyeLocalY + 6.2)
    } elseif ($mouthMode -eq "tongue") {
      Add-Shape $HeadGrp (Make-Poly @(-4,($eyeLocalY + 7), 0,($eyeLocalY + 9), 4,($eyeLocalY + 7)) $null $bOut 1.6) 0 0
      Add-Shape $HeadGrp (Make-Ellipse 4.5 4.8 (HexToBrush "#FB7185") $bOut 1.3) -2.2 ($eyeLocalY + 7.5)
    } elseif ($mouthMode -ne "sleep") {
      Add-Shape $HeadGrp (Make-Poly @(-4.2,($eyeLocalY + 6.5), -2,($eyeLocalY + 8.8), 0,($eyeLocalY + 7.0), 2,($eyeLocalY + 8.8), 4.2,($eyeLocalY + 6.5)) $null $bOut 1.6) 0 0
    }
  }

  $hatY = if ($SpeciesId -eq "slime") { -16 } else { -26 }
  if ($HatId -eq "crown") {
    Add-Shape $HeadGrp (Make-Poly @(-14,$hatY, -12,($hatY - 12), -5,($hatY - 6), 0,($hatY - 14), 5,($hatY - 6), 12,($hatY - 12), 14,$hatY) (HexToGradientBrush "#FFF099" "#F59E0B") $bOut 1.8) 0 0
  } elseif ($HatId -eq "wizard") {
    $wizGrad = HexToGradientBrush "#8B5CF6" "#4C1D95"
    Add-Shape $HeadGrp (Make-Ellipse 44 10 $wizGrad $bOut 1.8) -22 ($hatY - 3)
    Add-Shape $HeadGrp (Make-Poly @(-14,$hatY, 0,($hatY - 20), 14,$hatY) $wizGrad $bOut 1.8) 0 0
  } elseif ($HatId -eq "headphones") {
    Add-Shape $HeadGrp (Make-Ellipse 10 15 (HexToBrush "#F43F5E") $bOut 1.8) -33 ($eyeLocalY - 7)
    Add-Shape $HeadGrp (Make-Ellipse 10 15 (HexToBrush "#F43F5E") $bOut 1.8) 23 ($eyeLocalY - 7)
  } elseif ($HatId -eq "sunglasses") {
    Add-Shape $HeadGrp (Make-RoundRect 15 9.5 3 (HexToBrush "#0F172A") $bWhite 1.2) -19 ($eyeLocalY - 4.5)
    Add-Shape $HeadGrp (Make-RoundRect 15 9.5 3 (HexToBrush "#0F172A") $bWhite 1.2) 4 ($eyeLocalY - 4.5)
  } elseif ($HatId -eq "bow") {
    Add-Shape $HeadGrp (Make-Poly @(-12,($hatY - 4), 0,$hatY, -12,($hatY + 4)) (HexToBrush "#FF5D8F") $bOut 1.6) 0 0
    Add-Shape $HeadGrp (Make-Poly @(12,($hatY - 4), 0,$hatY, 12,($hatY + 4)) (HexToBrush "#FF5D8F") $bOut 1.6) 0 0
    Add-Shape $HeadGrp (Make-Ellipse 6.5 6.5 (HexToBrush "#FFACC5") $bOut 1.4) -3.2 ($hatY - 3.2)
  } elseif ($HatId -eq "halo") {
    Add-Shape $HeadGrp (Make-Ellipse 30 8.5 $null (HexToBrush "#FFE066") 3.0) -15 ($hatY - 14)
  }

  $RigRoot.Children.Add($HeadGrp) | Out-Null

  if ($isWork) {
    Add-Shape $RigRoot (Make-RoundRect 24 16 3 (HexToBrush "#0F172A") (HexToBrush "#38BDF8") 1.6) 66 (66 + $torsoY)
    Add-Shape $RigRoot (Make-RoundRect 14 3 1 (HexToBrush "#4ADE80")) 70 (71 + $torsoY)
  }
}

$State = Ensure-State

$script:ChibiBitmaps = @{}
foreach ($sp in $Catalog.species) {
  $cPath = Join-Path $PluginRoot ("assets\chibi\" + $sp.id + ".png")
  if (Test-Path $cPath) {
    $bi = New-Object System.Windows.Media.Imaging.BitmapImage
    $bi.BeginInit()
    $bi.CacheOption = [System.Windows.Media.Imaging.BitmapCacheOption]::OnLoad
    $bi.UriSource = New-Object System.Uri($cPath, [System.UriKind]::Absolute)
    $bi.EndInit()
    $bi.Freeze()
    $script:ChibiBitmaps[[string]$sp.id] = $bi
  }
}

if ($DryRun) {
  # Verify pixel, articulated Live Chibi (vector), and chibi rendering across all 6 species and special poses
  $testCanvas = New-Object System.Windows.Controls.Canvas
  $testCanvas.Width = 96; $testCanvas.Height = 96
  $poses = @("idle", "wave", "dance", "sit", "stretch", "spin")
  foreach ($sp in $Catalog.species) {
    $bmp = Render-PixelBitmap $sp.id "idle1" "crown"
    if ($bmp.PixelWidth -ne 16) { throw "Pixel width mismatch" }
    foreach ($p in $poses) {
      Render-VectorPet $testCanvas $sp.id $p "wizard" 5 $false $false "head" 10
      if ($testCanvas.Children.Count -eq 0) { throw "Vector render empty for $($sp.id) pose=$p" }
    }
    $cb = $script:ChibiBitmaps[[string]$sp.id]
    if (-not $cb -or $cb.PixelWidth -le 0) { throw "Chibi bitmap missing for $($sp.id)" }
  }
  Write-Output ("FLOATING_DRYRUN_OK species=" + $Catalog.species.Count + " hats=" + $Catalog.hats.Count + " chibi=" + $script:ChibiBitmaps.Count + " poses=5")
  exit 0
}

# Record PID for launcher tracking
[System.IO.File]::WriteAllText($PidPath, [string]$PID, $Utf8NoBom)
if (Test-Path $StopFlag) { Remove-Item $StopFlag -Force -ErrorAction SilentlyContinue }

$Wa = [System.Windows.SystemParameters]::WorkArea
$BaseW = 240.0
$BaseH = 220.0

$Win = New-Object System.Windows.Window
$Win.Title = "Pocket Pet Floating"
$Win.WindowStyle = [System.Windows.WindowStyle]::None
$Win.AllowsTransparency = $true
$Win.Background = $null
$Win.Topmost = $true
$Win.ShowInTaskbar = $false
$Win.ResizeMode = [System.Windows.ResizeMode]::NoResize
$Win.Width = $BaseW
$Win.Height = $BaseH
$Win.Left = [Math]::Max($Wa.Left, $Wa.Right - 280)
$Win.Top = $Wa.Bottom - $BaseH + 8

$Root = New-Object System.Windows.Controls.Canvas
$Root.Width = $BaseW
$Root.Height = $BaseH
$Win.Content = $Root

# Speech Bubble
$BubbleBorder = New-Object System.Windows.Controls.Border
$BubbleBorder.Background = HexToBrush "#F8FFFFFF"
$BubbleBorder.BorderBrush = HexToBrush "#CBD5E1"
$BubbleBorder.BorderThickness = New-Object System.Windows.Thickness(1.5)
$BubbleBorder.CornerRadius = New-Object System.Windows.CornerRadius(12)
$BubbleBorder.Padding = New-Object System.Windows.Thickness(9, 5, 9, 5)
$BubbleBorder.MaxWidth = 216
$BubbleBorder.Visibility = [System.Windows.Visibility]::Collapsed
$BubbleText = New-Object System.Windows.Controls.TextBlock
$BubbleText.Foreground = HexToBrush "#0F172A"
$BubbleText.FontSize = 11.5
$BubbleText.FontWeight = [System.Windows.FontWeights]::SemiBold
$BubbleText.TextWrapping = [System.Windows.TextWrapping]::Wrap
$BubbleText.TextAlignment = [System.Windows.TextAlignment]::Center
$BubbleBorder.Child = $BubbleText
Add-Shape $Root $BubbleBorder 12 4

# Pet Container (scaled + rotated around ground center for squash & walk sway)
$PetHost = New-Object System.Windows.Controls.Grid
$PetHost.Width = 96
$PetHost.Height = 96
$PetScaleTransform = New-Object System.Windows.Media.ScaleTransform(1.0, 1.0, 48, 88)
$PetTiltTransform = New-Object System.Windows.Media.RotateTransform(0.0, 48, 88)
$PetGroupTransform = New-Object System.Windows.Media.TransformGroup
$PetGroupTransform.Children.Add($PetScaleTransform) | Out-Null
$PetGroupTransform.Children.Add($PetTiltTransform) | Out-Null
$PetHost.RenderTransform = $PetGroupTransform
Add-Shape $Root $PetHost 72 88

# Invisible hit-box over pet area so Pixel & Vector modes are both easy to click/drag
$PetHitBox = Make-Ellipse 76 80 (HexToBrush "#01000000")
$PetHitBox.HorizontalAlignment = [System.Windows.HorizontalAlignment]::Center
$PetHitBox.VerticalAlignment = [System.Windows.VerticalAlignment]::Center
$PetHost.Children.Add($PetHitBox) | Out-Null

# Pixel Image inside PetHost
$PixelImage = New-Object System.Windows.Controls.Image
$PixelImage.Width = 76
$PixelImage.Height = 96
$PixelImage.Stretch = [System.Windows.Media.Stretch]::Uniform
[System.Windows.Media.RenderOptions]::SetBitmapScalingMode($PixelImage, [System.Windows.Media.BitmapScalingMode]::NearestNeighbor)
$PixelFlip = New-Object System.Windows.Media.ScaleTransform(1.0, 1.0, 38, 48)
$PixelImage.RenderTransform = $PixelFlip
$PetHost.Children.Add($PixelImage) | Out-Null

# Vector Canvas inside PetHost
$VectorCanvas = New-Object System.Windows.Controls.Canvas
$VectorCanvas.Width = 92
$VectorCanvas.Height = 92
$VectorFlip = New-Object System.Windows.Media.ScaleTransform(1.0, 1.0, 46, 46)
$VectorCanvas.RenderTransform = $VectorFlip
$PetHost.Children.Add($VectorCanvas) | Out-Null

# Chibi HD Image inside PetHost
$ChibiShadow = Make-Ellipse 56 10 (HexToBrush "#3A000000")
$ChibiShadow.VerticalAlignment = [System.Windows.VerticalAlignment]::Bottom
$ChibiShadow.Margin = New-Object System.Windows.Thickness(0, 0, 0, 2)
$ChibiShadow.Visibility = [System.Windows.Visibility]::Collapsed
$PetHost.Children.Add($ChibiShadow) | Out-Null

$ChibiImage = New-Object System.Windows.Controls.Image
$ChibiImage.Width = 92
$ChibiImage.Height = 92
$ChibiImage.Stretch = [System.Windows.Media.Stretch]::Uniform
[System.Windows.Media.RenderOptions]::SetBitmapScalingMode($ChibiImage, [System.Windows.Media.BitmapScalingMode]::HighQuality)
$ChibiFlip = New-Object System.Windows.Media.ScaleTransform(1.0, 1.0, 46, 46)
$ChibiImage.RenderTransform = $ChibiFlip
$ChibiImage.Visibility = [System.Windows.Visibility]::Collapsed
$PetHost.Children.Add($ChibiImage) | Out-Null

$ChibiLaptop = New-Object System.Windows.Controls.Border
$ChibiLaptop.Width = 24; $ChibiLaptop.Height = 16; $ChibiLaptop.CornerRadius = New-Object System.Windows.CornerRadius(3)
$ChibiLaptop.Background = HexToBrush "#0F172A"; $ChibiLaptop.BorderBrush = HexToBrush "#38BDF8"; $ChibiLaptop.BorderThickness = New-Object System.Windows.Thickness(1.5)
$ChibiLaptop.HorizontalAlignment = [System.Windows.HorizontalAlignment]::Right
$ChibiLaptop.VerticalAlignment = [System.Windows.VerticalAlignment]::Bottom
$ChibiLaptop.Margin = New-Object System.Windows.Thickness(0, 0, 2, 10)
$ChibiLaptop.Visibility = [System.Windows.Visibility]::Collapsed
$PetHost.Children.Add($ChibiLaptop) | Out-Null

# Throwable Ball
$Ball = Make-Ellipse 16 16 (HexToBrush "#F43F5E") (HexToBrush "#FFFFFF") 2
$Ball.Visibility = [System.Windows.Visibility]::Collapsed
Add-Shape $Root $Ball 112 160

# Particle Layer
$ParticleCanvas = New-Object System.Windows.Controls.Canvas
$ParticleCanvas.Width = $BaseW
$ParticleCanvas.Height = $BaseH
$ParticleCanvas.IsHitTestVisible = $false
Add-Shape $Root $ParticleCanvas 0 0

# Mini Pomodoro Pill
$PomoPill = New-Object System.Windows.Controls.Border
$PomoPill.Background = HexToBrush "#E60F172A"
$PomoPill.CornerRadius = New-Object System.Windows.CornerRadius(10)
$PomoPill.Padding = New-Object System.Windows.Thickness(8, 2, 8, 2)
$PomoPill.Visibility = [System.Windows.Visibility]::Collapsed
$PomoText = New-Object System.Windows.Controls.TextBlock
$PomoText.Foreground = HexToBrush "#F8FAFC"
$PomoText.FontSize = 11
$PomoText.FontWeight = [System.Windows.FontWeights]::Bold
$PomoPill.Child = $PomoText
Add-Shape $Root $PomoPill 86 190

# Runtime animation state
$script:Tick = 0
$script:Dir = 1
$script:WalkState = "walk"
$script:PhaseTicks = 0
$script:LastWriteUtc = [DateTime]::MinValue
$script:LastBubbleMsg = ""
$script:BubbleUntil = [DateTime]::MinValue
$script:IsDragging = $false
$script:DragStartScreen = New-Object System.Windows.Point(0, 0)
$script:DragStartWin = New-Object System.Windows.Point(0, 0)
$script:WasDragged = $false
$script:Particles = New-Object System.Collections.ArrayList
$script:BallActive = $false
$script:BallX = 112.0
$script:BallY = 120.0
$script:BallVx = 3.6
$script:BallVy = -5.5
$script:BallFrames = 0
$script:LocalPose = "wave"
$script:LocalPoseTicks = 45
$script:HitZone = ""
$script:HitTicks = 0

function Show-Bubble([string]$Msg, [int]$Seconds = 5) {
  if (-not $Msg) { return }
  $BubbleText.Text = $Msg
  $BubbleBorder.Visibility = [System.Windows.Visibility]::Visible
  $script:BubbleUntil = [DateTime]::UtcNow.AddSeconds($Seconds)
}

function Spawn-Particle([string]$Glyph, [string]$ColorHex, [double]$X, [double]$Y) {
  $tb = New-Object System.Windows.Controls.TextBlock
  $tb.Text = $Glyph
  $tb.Foreground = HexToBrush $ColorHex
  $tb.FontSize = 14
  $tb.FontWeight = [System.Windows.FontWeights]::Bold
  Add-Shape $ParticleCanvas $tb $X $Y
  [void]$script:Particles.Add([pscustomobject]@{
    El = $tb; X = $X; Y = $Y; Vy = -1.3; Life = 22
  })
}

function Launch-Ball {
  $script:BallActive = $true
  $script:BallX = 110.0
  $script:BallY = 105.0
  $script:BallVx = if ($script:Dir -ge 0) { 4.2 } else { -4.2 }
  $script:BallVy = -6.0
  $script:BallFrames = 75
  $Ball.Visibility = [System.Windows.Visibility]::Visible
}

function Mutate-LocalState([scriptblock]$Mutator) {
  $cur = Ensure-State
  $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  & $Mutator $cur $nowMs
  $cur.updatedAt = $nowMs
  Write-Utf8Json $StatePath $cur
  $script:State = $cur
}

function Apply-PatAction {
  $lang = [string]$script:State.settings.language
  Mutate-LocalState {
    param($s, $nowMs)
    $s.pet.sleeping = $false
    $s.pet.happiness = [Math]::Min(100, [int]$s.pet.happiness + 12)
    $s.pet.xp = [int]$s.pet.xp + 8
    $s.pet.coins = [int]$s.pet.coins + 4
    $s.pet.totalPats = [int]$s.pet.totalPats + 1
    $s.pet.mood = "happy"
    $s.pet.moodMessage = (Get-Text $lang "ctxPat")
    $s.pet.moodUntil = $nowMs + 6000
  }
  Spawn-Particle ([char]0x2665) "#FF5D8F" 110 92
  Spawn-Particle "+8 XP" "#38BDF8" 126 84
  Show-Bubble $script:State.pet.moodMessage 5
}

function Apply-FeedAction {
  $lang = [string]$script:State.settings.language
  Mutate-LocalState {
    param($s, $nowMs)
    $s.pet.sleeping = $false
    $s.pet.hunger = [Math]::Min(100, [int]$s.pet.hunger + 22)
    $s.pet.happiness = [Math]::Min(100, [int]$s.pet.happiness + 8)
    $s.pet.xp = [int]$s.pet.xp + 10
    $s.pet.coins = [int]$s.pet.coins + 5
    $s.pet.totalFeeds = [int]$s.pet.totalFeeds + 1
    $s.pet.mood = "happy"
    $s.pet.moodMessage = (Get-Text $lang "ctxFeed")
    $s.pet.moodUntil = $nowMs + 6000
  }
  Spawn-Particle "+10 XP" "#10B981" 106 86
  Show-Bubble $script:State.pet.moodMessage 5
}

function Apply-BallAction {
  $lang = [string]$script:State.settings.language
  Mutate-LocalState {
    param($s, $nowMs)
    $s.pet.sleeping = $false
    $s.pet.happiness = [Math]::Min(100, [int]$s.pet.happiness + 18)
    $s.pet.energy = [Math]::Max(5, [int]$s.pet.energy - 8)
    $s.pet.xp = [int]$s.pet.xp + 14
    $s.pet.coins = [int]$s.pet.coins + 8
    $s.pet.totalBalls = [int]$s.pet.totalBalls + 1
    $s.pet.mood = "play"
    $s.pet.moodMessage = (Get-Text $lang "ctxBall")
    $s.pet.moodUntil = $nowMs + 6000
  }
  Launch-Ball
  Spawn-Particle "+14 XP" "#F59E0B" 114 82
  Show-Bubble $script:State.pet.moodMessage 5
}

function Apply-PoseAction([string]$PoseName) {
  $lang = [string]$script:State.settings.language
  $msgKey = switch ($PoseName) {
    "wave"    { "ctxWave" }
    "dance"   { "ctxDance" }
    "sit"     { "ctxSit" }
    "stretch" { "ctxStretch" }
    "spin"    { "ctxSpin" }
    default   { "ctxWave" }
  }
  $dur = if ($PoseName -eq "sit") { 12000 } elseif ($PoseName -eq "dance") { 8000 } elseif ($PoseName -eq "spin") { 4500 } else { 5000 }
  Mutate-LocalState {
    param($s, $nowMs)
    $s.pet.sleeping = $false
    $s.pet.happiness = [Math]::Min(100, [int]$s.pet.happiness + 5)
    $s.pet.mood = $PoseName
    $s.pet.moodMessage = (Get-Text $lang $msgKey)
    $s.pet.moodUntil = $nowMs + $dur
  }
  $script:LocalPose = $PoseName
  $script:LocalPoseTicks = 60
  if ($PoseName -eq "dance") {
    Spawn-Particle ([char]0x266A) "#FF5D8F" 110 86
  } elseif ($PoseName -eq "spin") {
    Spawn-Particle ([char]0x2605) "#FACC15" 110 86
  } else {
    Spawn-Particle ([char]0x2665) "#FF5D8F" 110 92
  }
  Show-Bubble $script:State.pet.moodMessage 5
}

function Rebuild-ContextMenu {
  $lang = [string]$script:State.settings.language
  $menu = New-Object System.Windows.Controls.ContextMenu

  $miFeed = New-Object System.Windows.Controls.MenuItem; $miFeed.Header = (Get-Text $lang "ctxMenuFeed")
  $miFeed.Add_Click({ Apply-FeedAction })
  $menu.Items.Add($miFeed) | Out-Null

  $miPat = New-Object System.Windows.Controls.MenuItem; $miPat.Header = (Get-Text $lang "ctxMenuPat")
  $miPat.Add_Click({ Apply-PatAction })
  $menu.Items.Add($miPat) | Out-Null

  $miBall = New-Object System.Windows.Controls.MenuItem; $miBall.Header = (Get-Text $lang "ctxMenuBall")
  $miBall.Add_Click({ Apply-BallAction })
  $menu.Items.Add($miBall) | Out-Null

  $miNap = New-Object System.Windows.Controls.MenuItem; $miNap.Header = (Get-Text $lang "ctxMenuNap")
  $miNap.Add_Click({
    $l = [string]$script:State.settings.language
    Mutate-LocalState {
      param($s, $nowMs)
      $s.pet.sleeping = -not [bool]$s.pet.sleeping
      if ($s.pet.sleeping) {
        $s.pet.mood = "sleep"; $s.pet.moodMessage = (Get-Text $l "ctxNap"); $s.pet.moodUntil = 0
      } else {
        $s.pet.mood = "excited"; $s.pet.moodMessage = (Get-Text $l "ctxWake"); $s.pet.moodUntil = $nowMs + 5000
      }
    }
    Show-Bubble $script:State.pet.moodMessage 4
  })
  $menu.Items.Add($miNap) | Out-Null

  # Special Poses submenu
  $miPoses = New-Object System.Windows.Controls.MenuItem; $miPoses.Header = (Get-Text $lang "ctxMenuPoses")
  $poseDefs = @(
    @{ Id = "wave"; Key = "poseWave" },
    @{ Id = "dance"; Key = "poseDance" },
    @{ Id = "sit"; Key = "poseSit" },
    @{ Id = "stretch"; Key = "poseStretch" },
    @{ Id = "spin"; Key = "poseSpin" }
  )
  foreach ($pd in $poseDefs) {
    $sub = New-Object System.Windows.Controls.MenuItem
    $sub.Header = (Get-Text $lang $pd.Key)
    $sub.Tag = $pd.Id
    $sub.Add_Click({
      param($sender, $e)
      Apply-PoseAction ([string]$sender.Tag)
    })
    $miPoses.Items.Add($sub) | Out-Null
  }
  $menu.Items.Add($miPoses) | Out-Null
  $menu.Items.Add((New-Object System.Windows.Controls.Separator)) | Out-Null

  # Species submenu
  $miSpecies = New-Object System.Windows.Controls.MenuItem; $miSpecies.Header = (Get-Text $lang "ctxMenuSpecies")
  foreach ($sp in $Catalog.species) {
    $sub = New-Object System.Windows.Controls.MenuItem
    $spLabel = if ($lang -eq "en") { $sp.nameEn } else { $sp.nameTh }
    $sub.Header = "$spLabel"
    $sub.Tag = [string]$sp.id
    $sub.IsChecked = ($script:State.pet.species -eq $sp.id)
    $sub.Add_Click({
      param($sender, $e)
      $sid = [string]$sender.Tag
      Mutate-LocalState { param($s, $nowMs) $s.pet.species = $sid }
      Rebuild-ContextMenu
    })
    $miSpecies.Items.Add($sub) | Out-Null
  }
  $menu.Items.Add($miSpecies) | Out-Null

  # Style submenu
  $miStyle = New-Object System.Windows.Controls.MenuItem; $miStyle.Header = (Get-Text $lang "ctxMenuStyle")
  foreach ($stId in @("vector", "chibi", "pixel")) {
    $sub = New-Object System.Windows.Controls.MenuItem
    $sub.Header = if ($stId -eq "chibi") { Get-Text $lang "styleChibi" } elseif ($stId -eq "pixel") { Get-Text $lang "stylePixel" } else { Get-Text $lang "styleVector" }
    $sub.Tag = $stId
    $sub.IsChecked = ($script:State.settings.artStyle -eq $stId)
    $sub.Add_Click({
      param($sender, $e)
      $val = [string]$sender.Tag
      Mutate-LocalState { param($s, $nowMs) $s.settings.artStyle = $val }
      Rebuild-ContextMenu
    })
    $miStyle.Items.Add($sub) | Out-Null
  }
  $menu.Items.Add($miStyle) | Out-Null

  # Pomodoro submenu
  $miPomo = New-Object System.Windows.Controls.MenuItem; $miPomo.Header = (Get-Text $lang "ctxMenuPomo")
  $p25 = New-Object System.Windows.Controls.MenuItem; $p25.Header = "Pomodoro 25 / 5"
  $p25.Add_Click({
    Mutate-LocalState {
      param($s, $nowMs)
      $s.pomodoro.mode = "work"; $s.pomodoro.status = "running"; $s.pomodoro.workMinutes = 25; $s.pomodoro.breakMinutes = 5
      $s.pomodoro.remainingMs = 1500000; $s.pomodoro.endsAt = $nowMs + 1500000
    }
    Show-Bubble "Pomodoro 25m!" 4
  })
  $p20 = New-Object System.Windows.Controls.MenuItem; $p20.Header = "Eye Break 20 / 2"
  $p20.Add_Click({
    Mutate-LocalState {
      param($s, $nowMs)
      $s.pomodoro.mode = "work"; $s.pomodoro.status = "running"; $s.pomodoro.workMinutes = 20; $s.pomodoro.breakMinutes = 2
      $s.pomodoro.remainingMs = 1200000; $s.pomodoro.endsAt = $nowMs + 1200000
    }
    Show-Bubble "Eye-Break 20m!" 4
  })
  $pPause = New-Object System.Windows.Controls.MenuItem; $pPause.Header = (Get-Text $lang "pomoPause") + " / " + (Get-Text $lang "pomoResume")
  $pPause.Add_Click({
    Mutate-LocalState {
      param($s, $nowMs)
      if ($s.pomodoro.status -eq "running") {
        $s.pomodoro.remainingMs = [Math]::Max(1000, [long]$s.pomodoro.endsAt - $nowMs)
        $s.pomodoro.status = "paused"; $s.pomodoro.endsAt = $null
      } elseif ($s.pomodoro.status -eq "paused") {
        $s.pomodoro.status = "running"; $s.pomodoro.endsAt = $nowMs + [long]$s.pomodoro.remainingMs
      }
    }
  })
  $pReset = New-Object System.Windows.Controls.MenuItem; $pReset.Header = (Get-Text $lang "pomoReset")
  $pReset.Add_Click({
    Mutate-LocalState {
      param($s, $nowMs)
      $s.pomodoro.mode = "work"; $s.pomodoro.status = "idle"
      $s.pomodoro.remainingMs = [int]$s.pomodoro.workMinutes * 60000; $s.pomodoro.endsAt = $null
    }
  })
  $miPomo.Items.Add($p25) | Out-Null; $miPomo.Items.Add($p20) | Out-Null; $miPomo.Items.Add($pPause) | Out-Null; $miPomo.Items.Add($pReset) | Out-Null
  $menu.Items.Add($miPomo) | Out-Null

  # Walk toggle
  $miWalk = New-Object System.Windows.Controls.MenuItem; $miWalk.Header = (Get-Text $lang "ctxMenuWalk")
  $miWalk.IsChecked = [bool]$script:State.settings.floatingWalk
  $miWalk.Add_Click({
    Mutate-LocalState { param($s, $nowMs) $s.settings.floatingWalk = -not [bool]$s.settings.floatingWalk }
    Rebuild-ContextMenu
  })
  $menu.Items.Add($miWalk) | Out-Null

  # Scale submenu
  $miScale = New-Object System.Windows.Controls.MenuItem; $miScale.Header = (Get-Text $lang "ctxMenuScale")
  foreach ($sc in @(0.75, 1.0, 1.25, 1.5)) {
    $sub = New-Object System.Windows.Controls.MenuItem
    $sub.Header = ([int]($sc * 100)).ToString() + "%"
    $sub.Tag = $sc
    $sub.Add_Click({
      param($sender, $e)
      $val = [double]$sender.Tag
      Mutate-LocalState { param($s, $nowMs) $s.settings.floatingScale = $val }
    })
    $miScale.Items.Add($sub) | Out-Null
  }
  $menu.Items.Add($miScale) | Out-Null

  $menu.Items.Add((New-Object System.Windows.Controls.Separator)) | Out-Null
  $miClose = New-Object System.Windows.Controls.MenuItem; $miClose.Header = (Get-Text $lang "ctxMenuClose")
  $miClose.Add_Click({ $Win.Close() })
  $menu.Items.Add($miClose) | Out-Null

  $PetHost.ContextMenu = $menu
}

$script:State = $State
Rebuild-ContextMenu

# Mouse interactions on PetHost
$PetHost.Add_MouseLeftButtonDown({
  param($sender, $e)
  if ($e.ClickCount -eq 2) {
    $script:IsDragging = $false
    Apply-BallAction
    return
  }
  $script:IsDragging = $true
  $script:WasDragged = $false
  $pt = $Win.PointToScreen($e.GetPosition($Win))
  $script:DragStartScreen = $pt
  $script:DragStartWin = New-Object System.Windows.Point($Win.Left, $Win.Top)
  $PetHost.CaptureMouse() | Out-Null
})

$PetHost.Add_MouseMove({
  param($sender, $e)
  if (-not $script:IsDragging) { return }
  $pt = $Win.PointToScreen($e.GetPosition($Win))
  $dx = $pt.X - $script:DragStartScreen.X
  $dy = $pt.Y - $script:DragStartScreen.Y
  if ([Math]::Abs($dx) -gt 4 -or [Math]::Abs($dy) -gt 4) {
    $script:WasDragged = $true
    $Win.Left = $script:DragStartWin.X + $dx
    $Win.Top = $script:DragStartWin.Y + $dy
  }
})

$PetHost.Add_MouseLeftButtonUp({
  param($sender, $e)
  if ($script:IsDragging) {
    $script:IsDragging = $false
    $PetHost.ReleaseMouseCapture()
    if (-not $script:WasDragged) {
      $pos = $e.GetPosition($PetHost)
      $localDx = ($pos.X - 48.0) * $script:Dir
      if ($pos.Y -lt 48.0) {
        $script:HitZone = "head"; $script:HitTicks = 24
        Apply-PatAction
      } elseif ($localDx -gt 14.0) {
        $script:HitZone = "tail"; $script:HitTicks = 24
        $lang = [string]$script:State.settings.language
        Spawn-Particle "!" "#FB7185" 122 92
        Show-Bubble (Get-Text $lang "ctxTailPoke") 4
      } else {
        $script:HitZone = "belly"; $script:HitTicks = 24
        $lang = [string]$script:State.settings.language
        Apply-PatAction
        Show-Bubble (Get-Text $lang "ctxTickle") 4
      }
    }
  }
})

# State sync timer (500ms)
$SyncTimer = New-Object System.Windows.Threading.DispatcherTimer
$SyncTimer.Interval = [TimeSpan]::FromMilliseconds(500)
$SyncTimer.Add_Tick({
  if (Test-Path $StopFlag) {
    Remove-Item $StopFlag -Force -ErrorAction SilentlyContinue
    $Win.Close()
    return
  }
  if (Test-Path $StatePath) {
    $info = Get-Item $StatePath -ErrorAction SilentlyContinue
    if ($info -and $info.LastWriteTimeUtc -ne $script:LastWriteUtc) {
      $fresh = Read-Utf8Json $StatePath
      if ($fresh) {
        $oldLang = [string]$script:State.settings.language
        $script:State = $fresh
        $script:LastWriteUtc = $info.LastWriteTimeUtc
        if ($fresh.settings.language -ne $oldLang) { Rebuild-ContextMenu }
        if ($fresh.pet.moodMessage -and $fresh.pet.moodMessage -ne $script:LastBubbleMsg) {
          $script:LastBubbleMsg = $fresh.pet.moodMessage
          Show-Bubble $fresh.pet.moodMessage 6
        }
      }
    }
  }

  # Update Pomodoro pill & local phase completion
  $pomo = $script:State.pomodoro
  $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  if ($pomo.status -eq "running" -and $pomo.endsAt) {
    $rem = [long]$pomo.endsAt - $nowMs
    if ($rem -le 0) {
      $lang = [string]$script:State.settings.language
      Mutate-LocalState {
        param($s, $tNow)
        if ($s.pomodoro.mode -eq "work") {
          $s.pomodoro.completedToday = [int]$s.pomodoro.completedToday + 1
          $s.pet.totalPomodoros = [int]$s.pet.totalPomodoros + 1
          $s.pomodoro.mode = "break"
          $s.pomodoro.remainingMs = [int]$s.pomodoro.breakMinutes * 60000
          $s.pomodoro.endsAt = $tNow + $s.pomodoro.remainingMs
          $s.pet.xp = [int]$s.pet.xp + 40
          $s.pet.coins = [int]$s.pet.coins + 30
          $s.pet.mood = "celebrating"
          $s.pet.moodMessage = (Get-Text $lang "pomoEyeMsg")
          $s.pet.moodUntil = $tNow + 12000
        } else {
          $s.pomodoro.mode = "work"
          $s.pomodoro.status = "idle"
          $s.pomodoro.remainingMs = [int]$s.pomodoro.workMinutes * 60000
          $s.pomodoro.endsAt = $null
          $s.pet.mood = "excited"
          $s.pet.moodMessage = (Get-Text $lang "pomoBackMsg")
          $s.pet.moodUntil = $tNow + 8000
        }
      }
      Show-Bubble $script:State.pet.moodMessage 10
      Spawn-Particle "+40 XP" "#F59E0B" 110 80
    } else {
      $pomo.remainingMs = $rem
    }
  }

  if ([bool]$script:State.settings.floatingShowPomodoro -and $pomo.status -ne "idle") {
    $secTotal = [Math]::Max(0, [Math]::Ceiling(([double]$pomo.remainingMs) / 1000.0))
    $mm = ([Math]::Floor($secTotal / 60)).ToString("00")
    $ss = ($secTotal % 60).ToString("00")
    $icon = if ($pomo.mode -eq "break") { "[Break] " } else { "[Focus] " }
    $PomoText.Text = "$icon$mm`:$ss"
    $PomoPill.Visibility = [System.Windows.Visibility]::Visible
  } else {
    $PomoPill.Visibility = [System.Windows.Visibility]::Collapsed
  }
})

# Animation timer (55ms ~ 18 FPS)
$AnimTimer = New-Object System.Windows.Threading.DispatcherTimer
$AnimTimer.Interval = [TimeSpan]::FromMilliseconds(55)
$AnimTimer.Add_Tick({
  $script:Tick += 1
  $pet = $script:State.pet
  $set = $script:State.settings
  $scale = [double]$set.floatingScale
  if ($scale -lt 0.75 -or $scale -gt 1.5) { $scale = 1.0 }
  $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $mood = [string]$pet.mood
  if ($pet.sleeping) { $mood = "sleep" }
  elseif ($pet.moodUntil -gt 0 -and $nowMs -gt $pet.moodUntil) { $mood = "idle" }
  if ($script:LocalPoseTicks -gt 0) {
    $script:LocalPoseTicks -= 1
    if ($mood -eq "idle" -and $script:LocalPose) { $mood = $script:LocalPose }
  }
  if ($script:HitTicks -gt 0) {
    $script:HitTicks -= 1
    if ($script:HitTicks -le 0) { $script:HitZone = "" }
  }
  $poseLocked = ($mood -eq "sleep" -or $mood -eq "sit" -or $mood -eq "stretch" -or $mood -eq "dance" -or $mood -eq "wave" -or $mood -eq "spin")

  $squash = if ($mood -eq "happy" -or $mood -eq "celebrating") { [Math]::Sin($script:Tick * 0.6) * 0.08 } else { 0.0 }
  $PetScaleTransform.ScaleX = $scale * (1.0 + $squash)
  $PetScaleTransform.ScaleY = $scale * (1.0 - $squash * 0.85)
  $PetTiltTransform.Angle = if ([bool]$set.floatingWalk -and $script:WalkState -eq "walk" -and -not $poseLocked) { [Math]::Sin($script:Tick * 0.45) * 3.5 } else { 0.0 }

  # Walk across screen when enabled and not sleeping/dragged/posing
  if (-not $script:IsDragging -and [bool]$set.floatingWalk -and -not $poseLocked) {
    $script:PhaseTicks += 1
    if ($script:WalkState -eq "walk") {
      $Win.Left += ($script:Dir * 1.6)
      $curWa = [System.Windows.SystemParameters]::WorkArea
      if ($Win.Left -le $curWa.Left) { $Win.Left = $curWa.Left; $script:Dir = 1 }
      if ($Win.Left -ge ($curWa.Right - $BaseW)) { $Win.Left = $curWa.Right - $BaseW; $script:Dir = -1 }
      if ($script:PhaseTicks -gt 110) {
        $script:WalkState = "pause"; $script:PhaseTicks = 0
      }
    } else {
      if ($script:PhaseTicks -gt 65) {
        $script:WalkState = "walk"; $script:PhaseTicks = 0
        if ((Get-Random -Maximum 10) -lt 3) { $script:Dir = -$script:Dir }
      }
    }
  }

  # Dance / Spin periodic particles
  if ($mood -eq "dance" -and ($script:Tick % 12 -eq 0)) {
    Spawn-Particle ([char]0x266A) "#FF5D8F" 112 84
  } elseif ($mood -eq "spin" -and ($script:Tick % 8 -eq 0)) {
    Spawn-Particle ([char]0x2605) "#FACC15" 114 86
  }

  # Hide speech bubble when expired
  if ($BubbleBorder.Visibility -eq [System.Windows.Visibility]::Visible -and [DateTime]::UtcNow -gt $script:BubbleUntil) {
    $BubbleBorder.Visibility = [System.Windows.Visibility]::Collapsed
  }

  # Sleep Zzz particle
  if ($mood -eq "sleep" -and ($script:Tick % 24 -eq 0)) {
    Spawn-Particle "Zzz" "#93C5FD" 135 110
  }

  # Ball physics
  if ($script:BallActive) {
    $script:BallX += $script:BallVx
    $script:BallY += $script:BallVy
    $script:BallVy += 0.48
    if ($script:BallY -ge 166) {
      $script:BallY = 166
      $script:BallVy = -$script:BallVy * 0.72
    }
    if ($script:BallX -le 20 -or $script:BallX -ge 204) {
      $script:BallVx = -$script:BallVx
    }
    [System.Windows.Controls.Canvas]::SetLeft($Ball, $script:BallX)
    [System.Windows.Controls.Canvas]::SetTop($Ball, $script:BallY)
    $script:BallFrames -= 1
    if ($script:BallFrames -le 0) {
      $script:BallActive = $false
      $Ball.Visibility = [System.Windows.Visibility]::Collapsed
    }
  }

  # Update floating particles
  for ($i = $script:Particles.Count - 1; $i -ge 0; $i--) {
    $p = $script:Particles[$i]
    $p.Y += $p.Vy
    $p.Life -= 1
    [System.Windows.Controls.Canvas]::SetTop($p.El, $p.Y)
    $p.El.Opacity = [Math]::Max(0.0, [double]$p.Life / 22.0)
    if ($p.Life -le 0) {
      $ParticleCanvas.Children.Remove($p.El)
      $script:Particles.RemoveAt($i)
    }
  }

  # Flip direction
  $flipX = if ($script:Dir -lt 0) { -1.0 } else { 1.0 }
  $PixelFlip.ScaleX = $flipX
  $VectorFlip.ScaleX = $flipX
  $ChibiFlip.ScaleX = $flipX

  # Choose frame key
  $isWalkNow = ([bool]$set.floatingWalk -and $script:WalkState -eq "walk" -and -not $poseLocked)
  $frameKey = "idle1"
  if ($mood -eq "sleep") { $frameKey = "sleep" }
  elseif ($mood -eq "happy" -or $mood -eq "celebrating" -or $mood -eq "play" -or $mood -eq "excited" -or $mood -eq "dance" -or $mood -eq "wave" -or $mood -eq "spin") { $frameKey = "happy" }
  elseif ($mood -eq "coding" -or $mood -eq "working" -or $mood -eq "thinking" -or $mood -eq "reading") {
    $frameKey = if (($script:Tick % 8) -lt 4) { "work1" } else { "work2" }
  } elseif ($isWalkNow) {
    $frameKey = if (($script:Tick % 8) -lt 4) { "walk1" } else { "walk2" }
  } else {
    $frameKey = if (($script:Tick % 14) -lt 7) { "idle1" } else { "idle2" }
  }

  $artStyle = [string]$set.artStyle
  $hatId = [string]$pet.hat
  if ($artStyle -eq "chibi" -and $script:ChibiBitmaps.ContainsKey([string]$pet.species)) {
    $PixelImage.Visibility = [System.Windows.Visibility]::Collapsed
    $VectorCanvas.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiShadow.Visibility = [System.Windows.Visibility]::Visible
    $ChibiImage.Visibility = [System.Windows.Visibility]::Visible
    $ChibiImage.Source = $script:ChibiBitmaps[[string]$pet.species]
    $ChibiImage.Opacity = if ($mood -eq "sleep") { 0.85 } else { 1.0 }
    $ChibiLaptop.Visibility = if ($mood -eq "coding" -or $mood -eq "working") { [System.Windows.Visibility]::Visible } else { [System.Windows.Visibility]::Collapsed }
  } elseif ($artStyle -eq "vector") {
    $PixelImage.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiImage.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiShadow.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiLaptop.Visibility = [System.Windows.Visibility]::Collapsed
    $VectorCanvas.Visibility = [System.Windows.Visibility]::Visible
    $isBlink = (($script:Tick % 48) -ge 45)
    Render-VectorPet $VectorCanvas ([string]$pet.species) $mood $hatId $script:Tick $isBlink $isWalkNow $script:HitZone $script:HitTicks
  } else {
    $VectorCanvas.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiImage.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiShadow.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiLaptop.Visibility = [System.Windows.Visibility]::Collapsed
    $PixelImage.Visibility = [System.Windows.Visibility]::Visible
    $PixelImage.Source = Render-PixelBitmap ([string]$pet.species) $frameKey $hatId
  }
})

$Win.Add_Closed({
  $AnimTimer.Stop()
  $SyncTimer.Stop()
  if (Test-Path $PidPath) { Remove-Item $PidPath -Force -ErrorAction SilentlyContinue }
})

Show-Bubble ([string]$script:State.pet.moodMessage) 4
$SyncTimer.Start()
$AnimTimer.Start()
[void]$Win.ShowDialog()
