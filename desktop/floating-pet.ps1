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
Add-Type -AssemblyName System.Drawing

if (-not $PluginRoot) {
  $PluginRoot = Split-Path -Parent $PSScriptRoot
}
if (-not ("PocketPet.RigCanvas" -as [type])) {
  $RigCsPath = Join-Path $PluginRoot "desktop\PetRigRenderer.cs"
  Add-Type -Path $RigCsPath -ReferencedAssemblies @(
    "PresentationFramework",
    "PresentationCore",
    "WindowsBase",
    "System.Windows.Forms",
    "System.Drawing",
    "System.Xaml"
  )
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
  # Verify pixel, native 60 FPS C# Bezier rig (vector), and chibi rendering across all 6 species and 5 special poses
  $poses = @("idle", "wave", "dance", "sit", "stretch", "spin")
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $renders = 0
  foreach ($sp in $Catalog.species) {
    $bmp = Render-PixelBitmap $sp.id "idle1" "crown"
    if ($bmp.PixelWidth -ne 16) { throw "Pixel width mismatch" }
    foreach ($p in $poses) {
      $vis = [PocketPet.RigCanvas]::RenderBenchmark($sp.id, $p, "wizard")
      if ($vis -le 300) { throw "C# Bezier rig render too sparse ($vis px) for $($sp.id) pose=$p" }
      $renders++
    }
    $cb = $script:ChibiBitmaps[[string]$sp.id]
    if (-not $cb -or $cb.PixelWidth -le 0) { throw "Chibi bitmap missing for $($sp.id)" }
  }
  $sw.Stop()
  $avgMs = [Math]::Round($sw.Elapsed.TotalMilliseconds / [Math]::Max(1, $renders), 2)
  Write-Output ("FLOATING_DRYRUN_OK species=" + $Catalog.species.Count + " hats=" + $Catalog.hats.Count + " chibi=" + $script:ChibiBitmaps.Count + " poses=5 engine=csharp60fps avgMs=" + $avgMs)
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

# Native 60 FPS C# Bezier Rig view inside PetHost (handles FlipX & mouse eye-tracking internally)
$RigView = New-Object PocketPet.RigCanvas
$RigView.Width = 96
$RigView.Height = 96
$RigView.BaseWindowWidth = $BaseW
$PetHost.Children.Add($RigView) | Out-Null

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
  $RigView.TriggerPose($PoseName, 160.0)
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
    $RigView.IsDragging = $false
    Apply-BallAction
    return
  }
  $script:IsDragging = $true
  $RigView.IsDragging = $true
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
    $RigView.IsDragging = $false
    $PetHost.ReleaseMouseCapture()
    if (-not $script:WasDragged) {
      $pos = $e.GetPosition($PetHost)
      $localDx = ($pos.X - 48.0) * $RigView.WalkDir
      if ($pos.Y -lt 48.0) {
        $RigView.TriggerHitZone("head")
        Apply-PatAction
      } elseif ($localDx -gt 14.0) {
        $RigView.TriggerHitZone("tail")
        $lang = [string]$script:State.settings.language
        Spawn-Particle "!" "#FB7185" 122 92
        Show-Bubble (Get-Text $lang "ctxTailPoke") 4
      } else {
        $RigView.TriggerHitZone("belly")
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

# Auxiliary timer (45ms) for particles, ball physics, Pixel/Chibi frame sync, and syncing state -> C# 60 FPS RigView
$AnimTimer = New-Object System.Windows.Threading.DispatcherTimer
$AnimTimer.Interval = [TimeSpan]::FromMilliseconds(45)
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

  # Push live state into the 60 FPS C# RigView
  $RigView.SpeciesId = [string]$pet.species
  $RigView.Mood = $mood
  $RigView.HatId = [string]$pet.hat
  $RigView.Scale = $scale
  $RigView.WalkingEnabled = [bool]$set.floatingWalk
  $RigView.IsDragging = $script:IsDragging

  $effMood = $RigView.GetEffectiveMood()
  $script:Dir = $RigView.WalkDir

  # Dance / Spin periodic particles
  if ($effMood -eq "dance" -and ($script:Tick % 12 -eq 0)) {
    Spawn-Particle ([char]0x266A) "#FF5D8F" 112 84
  } elseif ($effMood -eq "spin" -and ($script:Tick % 8 -eq 0)) {
    Spawn-Particle ([char]0x2605) "#FACC15" 114 86
  }

  # Hide speech bubble when expired
  if ($BubbleBorder.Visibility -eq [System.Windows.Visibility]::Visible -and [DateTime]::UtcNow -gt $script:BubbleUntil) {
    $BubbleBorder.Visibility = [System.Windows.Visibility]::Collapsed
  }

  # Sleep Zzz particle
  if ($effMood -eq "sleep" -and ($script:Tick % 24 -eq 0)) {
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

  # Flip direction for Pixel / Chibi image overlays
  $flipX = if ($script:Dir -lt 0) { -1.0 } else { 1.0 }
  $PixelFlip.ScaleX = $flipX
  $ChibiFlip.ScaleX = $flipX

  # Choose frame key for Pixel mode
  $isWalkNow = $RigView.IsWalking
  $frameKey = "idle1"
  if ($effMood -eq "sleep") { $frameKey = "sleep" }
  elseif ($effMood -eq "happy" -or $effMood -eq "celebrating" -or $effMood -eq "play" -or $effMood -eq "excited" -or $effMood -eq "dance" -or $effMood -eq "wave" -or $effMood -eq "spin") { $frameKey = "happy" }
  elseif ($effMood -eq "coding" -or $effMood -eq "working" -or $effMood -eq "thinking" -or $effMood -eq "reading") {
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
    $RigView.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiShadow.Visibility = [System.Windows.Visibility]::Visible
    $ChibiImage.Visibility = [System.Windows.Visibility]::Visible
    $ChibiImage.Source = $script:ChibiBitmaps[[string]$pet.species]
    $ChibiImage.Opacity = if ($effMood -eq "sleep") { 0.85 } else { 1.0 }
    $ChibiLaptop.Visibility = if ($effMood -eq "coding" -or $effMood -eq "working") { [System.Windows.Visibility]::Visible } else { [System.Windows.Visibility]::Collapsed }
  } elseif ($artStyle -eq "vector") {
    $PixelImage.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiImage.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiShadow.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiLaptop.Visibility = [System.Windows.Visibility]::Collapsed
    $RigView.Visibility = [System.Windows.Visibility]::Visible
  } else {
    $RigView.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiImage.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiShadow.Visibility = [System.Windows.Visibility]::Collapsed
    $ChibiLaptop.Visibility = [System.Windows.Visibility]::Collapsed
    $PixelImage.Visibility = [System.Windows.Visibility]::Visible
    $PixelImage.Source = Render-PixelBitmap ([string]$pet.species) $frameKey $hatId
  }
})

$Win.Add_Closed({
  $RigView.StopLoop()
  $AnimTimer.Stop()
  $SyncTimer.Stop()
  if (Test-Path $PidPath) { Remove-Item $PidPath -Force -ErrorAction SilentlyContinue }
})

Show-Bubble ([string]$script:State.pet.moodMessage) 4
$RigView.SpeciesId = [string]$script:State.pet.species
$RigView.HatId = [string]$script:State.pet.hat
$RigView.Scale = [double]$script:State.settings.floatingScale
$RigView.WalkingEnabled = [bool]$script:State.settings.floatingWalk
$RigView.StartLoop($Win, $PetScaleTransform, $PetTiltTransform)
$SyncTimer.Start()
$AnimTimer.Start()
[void]$Win.ShowDialog()
