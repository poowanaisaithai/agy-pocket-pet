using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Windows;
using System.Windows.Forms;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace PocketPet {
  public sealed class SpeciesPalette {
    public Color Primary;
    public Color Secondary;
    public Color Belly;
    public Color Accent;
    public Color Eye;
    public Color Cheek;
    public Color Outline;
  }

  public sealed class RigPose {
    public double TorsoX, TorsoY, TorsoRot, TorsoScaleX, TorsoScaleY, SitDrop;
    public double HeadX, HeadY, HeadRot, ParallaxX, ParallaxY;
    public double EarLRot, EarRRot, EarOffY;
    public double ArmLRot, ArmLX, ArmLY;
    public bool ShowPadL;
    public double ArmRRot, ArmRX, ArmRY;
    public bool ShowPadR;
    public double LegLRot, LegLX, LegLY;
    public double LegRRot, LegRX, LegRY;
    public double TailRot1, TailRot2;
    public double WingLRot, WingLFold, WingRRot, WingRFold;
    public double CollarBellRot;
    public string EyeMode;
    public double BlinkVal, PupilX, PupilY;
    public string MouthMode;
    public double MouthOpenAmt;
    public double BlushAlpha, BlushScale;
    public double SpinScaleX;
  }

  public sealed class RigCanvas : FrameworkElement {
    private static readonly Dictionary<string, SpeciesPalette> Palettes = new Dictionary<string, SpeciesPalette>();
    private static readonly SolidColorBrush HitBrush;
    private static readonly SolidColorBrush WhiteBrush;
    private static readonly SolidColorBrush ShadowBrush;
    private static readonly SolidColorBrush PawPadBrush;
    private static readonly SolidColorBrush BellGoldBrush;
    private static readonly SolidColorBrush CatCollarBrush;
    private static readonly SolidColorBrush DogCollarBrush;
    private static readonly SolidColorBrush RimHighlightBrush;
    private static readonly SolidColorBrush IrisTopColorBrush;

    static RigCanvas() {
      HitBrush = FreezeBrush(Color.FromArgb(1, 0, 0, 0));
      WhiteBrush = FreezeBrush(Colors.White);
      ShadowBrush = FreezeBrush(Color.FromArgb(62, 0, 0, 0));
      PawPadBrush = FreezeBrush(ParseHex("#FF8FA3"));
      BellGoldBrush = FreezeBrush(ParseHex("#FACC15"));
      CatCollarBrush = FreezeBrush(ParseHex("#2563EB"));
      DogCollarBrush = FreezeBrush(ParseHex("#EF4444"));
      RimHighlightBrush = FreezeBrush(Color.FromArgb(56, 255, 255, 255));
      IrisTopColorBrush = FreezeBrush(ParseHex("#111827"));

      RegisterPalette("cat", "#FF9F43", "#E07022", "#FFF5E8", "#FF7EB6", "#1E293B", "#FF8FA3", "#261C2C");
      RegisterPalette("black_cat", "#33354D", "#1E1F33", "#464866", "#FF8FAB", "#F59E0B", "#FF8FA3", "#0F101A");
      RegisterPalette("dog", "#E89B48", "#C97A2B", "#FFF6E5", "#EF4444", "#1E293B", "#FF8FA3", "#2B1E16");
      RegisterPalette("fox", "#FF6B35", "#D9481A", "#FFF8F0", "#2B1920", "#1E293B", "#FF9EAA", "#2B1920");
      RegisterPalette("dragon", "#2EC4B6", "#159A8E", "#FFD166", "#FF6B6B", "#111827", "#FF8FA3", "#1A2238");
      RegisterPalette("slime", "#4CC9F0", "#2A9DDF", "#A8ECFF", "#FFFFFF", "#13293D", "#FF8FAB", "#16324F");
      RegisterPalette("robot", "#CBD5E1", "#94A3B8", "#1E3A5F", "#38BDF8", "#38BDF8", "#FACC15", "#1E293B");
    }

    private static void RegisterPalette(string id, string pri, string sec, string bel, string acc, string eye, string chk, string outl) {
      SpeciesPalette p = new SpeciesPalette();
      p.Primary = ParseHex(pri);
      p.Secondary = ParseHex(sec);
      p.Belly = ParseHex(bel);
      p.Accent = ParseHex(acc);
      p.Eye = ParseHex(eye);
      p.Cheek = ParseHex(chk);
      p.Outline = ParseHex(outl);
      Palettes[id] = p;
    }

    private static Color ParseHex(string hex) {
      return (Color)ColorConverter.ConvertFromString(hex);
    }

    private static SolidColorBrush FreezeBrush(Color c) {
      SolidColorBrush b = new SolidColorBrush(c);
      b.Freeze();
      return b;
    }

    private static LinearGradientBrush MakeGrad(double x1, double y1, double x2, double y2, Color c1, Color c2) {
      LinearGradientBrush g = new LinearGradientBrush(c1, c2, new Point(x1, y1), new Point(x2, y2));
      g.MappingMode = BrushMappingMode.Absolute;
      g.Freeze();
      return g;
    }

    private static Pen MakePen(Color c, double width) {
      Pen p = new Pen(FreezeBrush(c), width);
      p.LineJoin = PenLineJoin.Round;
      p.StartLineCap = PenLineCap.Round;
      p.EndLineCap = PenLineCap.Round;
      p.Freeze();
      return p;
    }

    private static double Clamp(double v, double min, double max) {
      if (v < min) return min;
      if (v > max) return max;
      return v;
    }

    // Public state synced from PowerShell
    public string SpeciesId = "cat";
    public string Mood = "idle";
    public string HatId = "none";
    public bool FlipX = false;
    public bool IsWalking = false;
    public string HitZone = "";
    public double HitTimer = 0.0;
    public string LocalPose = "wave";
    public double LocalPoseTimer = 105.0;
    public double Squash = 0.0;
    public double SquashV = 0.0;
    public double JumpY = 0.0;
    public double JumpVy = 0.0;
    public double HeadTilt = 0.0;
    public double SpinTimer = 0.0;
    public double Tick = 0.0;
    public double LookX = 0.0;
    public double LookY = 0.0;

    public double Scale = 1.0;
    public bool WalkingEnabled = true;
    public bool IsDragging = false;
    public int WalkDir = 1;
    public string WalkState = "walk";
    public double PhaseTicks = 0.0;
    public double BaseWindowWidth = 240.0;

    private Window _hostWin;
    private ScaleTransform _scaleTf;
    private RotateTransform _tiltTf;
    private Stopwatch _watch;
    private double _lastTime;
    private double _winLeftAcc;
    private bool _winLeftInit;
    private bool _running;
    private readonly Random _rng = new Random();

    public void StartLoop(Window hostWindow, ScaleTransform petScaleTransform, RotateTransform petTiltTransform) {
      if (_running) return;
      _hostWin = hostWindow;
      _scaleTf = petScaleTransform;
      _tiltTf = petTiltTransform;
      _watch = Stopwatch.StartNew();
      _lastTime = 0.0;
      _winLeftInit = false;
      _running = true;
      CompositionTarget.Rendering += OnCompositionRendering;
    }

    public void StopLoop() {
      if (!_running) return;
      _running = false;
      CompositionTarget.Rendering -= OnCompositionRendering;
    }

    public void TriggerHitZone(string zone) {
      HitZone = zone ?? "";
      HitTimer = 38.0;
      if (zone == "head") {
        Squash = 0.22;
        SquashV = -0.05;
        HeadTilt = 0.16;
      } else if (zone == "belly") {
        Squash = 0.28;
        SquashV = -0.07;
      } else if (zone == "tail") {
        JumpVy = -3.6;
        Squash = -0.15;
      }
      InvalidateVisual();
    }

    public void TriggerPose(string poseName, double durationTicks) {
      LocalPose = poseName ?? "wave";
      LocalPoseTimer = durationTicks > 0 ? durationTicks : 130.0;
      if (poseName == "wave") {
        HeadTilt = 0.12;
      } else if (poseName == "dance") {
        Squash = 0.16;
      } else if (poseName == "sit") {
        Squash = 0.18;
      } else if (poseName == "stretch") {
        Squash = -0.18;
      } else if (poseName == "spin") {
        JumpVy = -5.8;
        SpinTimer = 36.0;
      }
      InvalidateVisual();
    }

    public string GetEffectiveMood() {
      if (Mood == "sleep") return "sleep";
      if (LocalPoseTimer > 0.0 && !string.IsNullOrEmpty(LocalPose)) return LocalPose;
      return string.IsNullOrEmpty(Mood) ? "idle" : Mood;
    }

    private void OnCompositionRendering(object sender, EventArgs e) {
      if (!_running || _watch == null) return;
      double now = _watch.Elapsed.TotalSeconds;
      double dt = now - _lastTime;
      _lastTime = now;
      if (dt <= 0.0) return;
      if (dt > 0.05) dt = 0.05;

      double step = dt * 60.0;
      Tick += step;

      // Spring squash & head tilt
      SquashV += -0.22 * Squash * step;
      SquashV *= Math.Pow(0.74, step);
      Squash += SquashV * step;
      if (Math.Abs(Squash) < 0.002 && Math.Abs(SquashV) < 0.002) {
        Squash = 0.0;
        SquashV = 0.0;
      }
      HeadTilt *= Math.Pow(0.90, step);

      if (LocalPoseTimer > 0.0) {
        LocalPoseTimer -= step;
        if (LocalPoseTimer <= 0.0) {
          LocalPoseTimer = 0.0;
          LocalPose = "";
        }
      }
      if (HitTimer > 0.0) {
        HitTimer -= step;
        if (HitTimer <= 0.0) {
          HitTimer = 0.0;
          HitZone = "";
        }
      }
      if (SpinTimer > 0.0) {
        SpinTimer -= step;
        if (SpinTimer < 0.0) SpinTimer = 0.0;
      }

      // Jump arc physics
      if (JumpY < 0.0 || JumpVy != 0.0) {
        JumpY += JumpVy * step;
        JumpVy += 0.42 * step;
        if (JumpY >= 0.0) {
          JumpY = 0.0;
          JumpVy = 0.0;
          Squash = 0.2;
        }
      }

      string effMood = GetEffectiveMood();
      bool poseLocked = (effMood == "sleep" || effMood == "sit" || effMood == "stretch" || effMood == "dance" || effMood == "wave" || effMood == "spin");

      // Smooth 60 FPS desktop walking
      if (_hostWin != null) {
        if (!_winLeftInit || IsDragging) {
          _winLeftAcc = _hostWin.Left;
          _winLeftInit = true;
        }
        if (!IsDragging && WalkingEnabled && !poseLocked) {
          PhaseTicks += step;
          if (WalkState == "walk") {
            _winLeftAcc += WalkDir * 0.95 * step;
            Rect wa = SystemParameters.WorkArea;
            if (_winLeftAcc <= wa.Left) {
              _winLeftAcc = wa.Left;
              WalkDir = 1;
            }
            if (_winLeftAcc >= wa.Right - BaseWindowWidth) {
              _winLeftAcc = wa.Right - BaseWindowWidth;
              WalkDir = -1;
            }
            _hostWin.Left = _winLeftAcc;
            if (PhaseTicks > 180.0) {
              WalkState = "pause";
              PhaseTicks = 0.0;
            }
          } else {
            if (PhaseTicks > 110.0) {
              WalkState = "walk";
              PhaseTicks = 0.0;
              if (_rng.Next(10) < 3) {
                WalkDir = -WalkDir;
              }
            }
          }
        }

        // Real desktop mouse pointer eye-tracking
        try {
          System.Drawing.Point mp = System.Windows.Forms.Control.MousePosition;
          double petCenterX = _hostWin.Left + 120.0;
          double petCenterY = _hostWin.Top + 136.0;
          double targetLx = Clamp((mp.X - petCenterX) / 95.0, -2.5, 2.5);
          double targetLy = Clamp((mp.Y - petCenterY) / 95.0, -2.2, 2.2);
          double lerp = 1.0 - Math.Pow(0.84, step);
          LookX += (targetLx - LookX) * lerp;
          LookY += (targetLy - LookY) * lerp;
        } catch {
        }
      }

      FlipX = (WalkDir < 0);
      IsWalking = (WalkingEnabled && WalkState == "walk" && !poseLocked);

      double s = Clamp(Scale, 0.75, 1.5);
      if (_scaleTf != null) {
        double moodSq = (effMood == "happy" || effMood == "celebrating") ? Math.Sin(Tick * 0.25) * 0.04 : 0.0;
        _scaleTf.ScaleX = s * (1.0 + moodSq);
        _scaleTf.ScaleY = s * (1.0 - moodSq * 0.85);
      }
      if (_tiltTf != null) {
        _tiltTf.Angle = IsWalking ? Math.Sin(Tick * 0.28) * 2.5 : 0.0;
      }

      if (Visibility == Visibility.Visible) {
        InvalidateVisual();
      }
    }

    public static RigPose ComputeRigPose(
      string speciesId, string mood, double tick, bool isWalking, bool blink,
      double lookX, double lookY, double squash, double headTilt,
      string hitZone, double hitTimer, double spinProgress
    ) {
      RigPose p = new RigPose();
      bool isSleep = (mood == "sleep");
      bool isWave = (mood == "wave");
      bool isDance = (mood == "dance");
      bool isSit = (mood == "sit");
      bool isStretch = (mood == "stretch");
      bool isSpin = (mood == "spin");
      bool isWork = (mood == "coding" || mood == "working");
      bool isThink = (mood == "thinking");
      bool isRead = (mood == "reading");
      bool isCelebrate = (mood == "celebrating");
      bool isHappy = (mood == "happy" || mood == "excited" || mood == "play");
      bool isStartled = (mood == "startled" || mood == "comfort");
      bool walk = isWalking && !isSleep && !isSit && !isStretch && !isDance && !isWave && !isSpin;

      double hitAmp = hitTimer > 0.0 ? Clamp(hitTimer / 36.0, 0.0, 1.0) : 0.0;
      double breath = isSleep ? Math.Sin(tick * 0.06) * 1.4 : Math.Sin(tick * 0.12) * 1.7;
      double walkCycle = tick * 0.30;
      double walkBob = walk ? Math.Abs(Math.Sin(walkCycle)) * -3.6 : 0.0;
      double hoverY = (speciesId == "robot" && !isSleep) ? Math.Sin(tick * 0.12) * 3.4 - 3.6 : 0.0;

      double lx = Clamp(lookX, -2.5, 2.5);
      double ly = Clamp(isThink && Math.Abs(lookY) < 0.01 ? -1.6 : lookY, -2.2, 2.2);

      p.TorsoX = 0.0;
      p.TorsoY = breath + walkBob + hoverY;
      p.TorsoRot = (walk ? Math.Sin(walkCycle) * 0.05 : 0.0) + headTilt * 0.4;
      p.TorsoScaleX = 1.0 + squash;
      p.TorsoScaleY = 1.0 - squash * 0.82;

      p.HeadX = lx * 0.25;
      p.HeadY = breath * 1.05 + walkBob + hoverY;
      p.HeadRot = headTilt + (isThink ? -0.12 : 0.0) + (isHappy ? Math.Sin(tick * 0.24) * 0.07 : 0.0);
      p.ParallaxX = Clamp(lx * 0.42, -1.0, 1.0);
      p.ParallaxY = Clamp(ly * 0.35, -0.85, 0.85);

      double microTwitch = Math.Sin(tick * 0.085) > 0.965 ? Math.Sin(tick * 0.9) * 0.22 : 0.0;
      p.EarLRot = microTwitch;
      p.EarRRot = 0.0;
      p.EarOffY = 0.0;

      if (isSleep) {
        p.EarLRot = -0.26;
        p.EarRRot = 0.26;
        p.EarOffY = 1.5;
      } else if (isStartled) {
        p.EarLRot = -0.34;
        p.EarRRot = 0.34;
      } else if (isHappy || isCelebrate) {
        p.EarLRot = -0.08 + Math.Sin(tick * 0.32) * 0.1;
        p.EarRRot = 0.08 - Math.Sin(tick * 0.32) * 0.1;
      }

      p.ArmLRot = 0.18 + Math.Sin(tick * 0.13) * 0.06;
      p.ArmRRot = -0.18 - Math.Sin(tick * 0.13) * 0.06;

      if (walk) {
        double stride = Math.Sin(walkCycle);
        p.LegLRot = stride * 0.44;
        p.LegRRot = -stride * 0.44;
        p.LegLY = Math.Max(0.0, -stride) * -2.8;
        p.LegRY = Math.Max(0.0, stride) * -2.8;
        p.ArmLRot = -stride * 0.42 + 0.15;
        p.ArmRRot = stride * 0.42 - 0.15;
      } else if (isWork) {
        double tap = Math.Sin(tick * 0.72);
        p.ArmLRot = -0.55 + tap * 0.26;
        p.ArmRRot = -0.75 - tap * 0.26;
        p.ArmLX = 3.5;
        p.ArmRX = -2.5;
        p.ArmLY = -1.0;
        p.ArmRY = -1.0;
        p.HeadRot += Math.Sin(tick * 0.25) * 0.04;
      } else if (isCelebrate) {
        double cheer = Math.Sin(tick * 0.42) * 0.35;
        p.ArmLRot = -2.15 + cheer;
        p.ArmRRot = 2.15 - cheer;
        p.ShowPadL = true;
        p.ShowPadR = true;
        p.EarLRot -= 0.1;
        p.EarRRot += 0.1;
      } else if (isHappy) {
        p.ArmLRot = -0.65 + Math.Sin(tick * 0.34) * 0.28;
        p.ArmRRot = 0.65 - Math.Sin(tick * 0.34) * 0.28;
        p.ShowPadL = true;
        p.ShowPadR = true;
      } else if (isRead) {
        p.ArmLRot = -0.35;
        p.ArmRRot = 0.45 + Math.Sin(tick * 0.16) * 0.12;
      } else if (isSleep) {
        p.ArmLRot = 0.32;
        p.ArmRRot = -0.32;
        p.LegLY = 1.5;
        p.LegRY = 1.5;
      }

      double wagSpd = (isHappy || isCelebrate || isDance) ? 0.34 : (isSleep ? 0.07 : 0.17);
      p.TailRot1 = Math.Sin(tick * wagSpd) * (isSleep ? 0.08 : 0.24);
      p.TailRot2 = Math.Sin(tick * wagSpd - 0.9) * (isSleep ? 0.08 : 0.34);

      double flapSpd = (isCelebrate || isDance || isSpin) ? 0.38 : (isSleep ? 0.06 : 0.17);
      double wf = Math.Sin(tick * flapSpd);
      p.WingLRot = wf * (isSleep ? 0.06 : 0.36);
      p.WingRRot = -wf * (isSleep ? 0.06 : 0.36);
      p.WingLFold = isSleep ? 0.55 : 0.0;
      p.WingRFold = isSleep ? 0.55 : 0.0;

      p.EyeMode = "normal";
      p.BlinkVal = (isSleep || blink) ? 1.0 : 0.0;
      p.PupilX = lx * 0.95;
      p.PupilY = ly * 0.85;
      p.MouthMode = (speciesId == "cat" || speciesId == "black_cat" || speciesId == "fox") ? "cat3" : "smile";
      p.BlushAlpha = (isHappy || isCelebrate || isWave || isDance) ? 0.82 : 0.56;
      p.BlushScale = (isHappy || isCelebrate) ? 1.12 : 1.0;
      p.SpinScaleX = 1.0;

      if (isSleep) {
        p.EyeMode = "sleep";
        p.MouthMode = "sleep";
      } else if (isStartled) {
        p.EyeMode = "startled";
        p.MouthMode = "o";
      } else if (isCelebrate || isHappy) {
        p.EyeMode = "happy";
        if (speciesId == "dog" || isCelebrate) p.MouthMode = "tongue";
      }

      if (isWave) {
        p.ArmRRot = -2.28 + Math.Sin(tick * 0.42) * 0.44;
        p.ArmRY = -1.5;
        p.ShowPadR = true;
        p.ArmLRot = 0.28 + Math.Sin(tick * 0.14) * 0.05;
        p.HeadRot = 0.11 + Math.Sin(tick * 0.18) * 0.04;
        p.EarLRot = -0.1 + Math.Sin(tick * 0.25) * 0.08;
        p.EarRRot = 0.12 - Math.Sin(tick * 0.25) * 0.08;
        p.EyeMode = "wink";
        p.MouthMode = "smile";
        p.BlushAlpha = 0.88;
      } else if (isDance) {
        double dBeat = tick * 0.28;
        double sway = Math.Sin(dBeat);
        p.TorsoY += -Math.Abs(sway) * 4.5;
        p.TorsoRot += sway * 0.14;
        p.HeadY += -Math.Abs(sway) * 4.2;
        p.HeadRot = -sway * 0.16;
        p.ArmLRot = -1.45 + sway * 0.9;
        p.ArmRRot = 1.45 + sway * 0.9;
        p.ShowPadL = true;
        p.ShowPadR = true;
        p.LegLRot = sway * 0.42;
        p.LegRRot = -sway * 0.42;
        p.LegLY = Math.Max(0.0, -sway) * -3.4;
        p.LegRY = Math.Max(0.0, sway) * -3.4;
        p.EarLRot = -0.14 + sway * 0.18;
        p.EarRRot = 0.14 + sway * 0.18;
        p.TailRot1 = sway * 0.45;
        p.TailRot2 = Math.Sin(dBeat - 0.8) * 0.55;
        p.EyeMode = "happy";
        p.MouthMode = "tongue";
        p.BlushAlpha = 0.88;
      } else if (isSit) {
        double sitSway = Math.Sin(tick * 0.16);
        p.SitDrop = 5.5;
        p.TorsoY = breath * 0.6 + 5.5 + hoverY * 0.5;
        p.HeadY = breath * 0.7 + 5.5 + hoverY * 0.5;
        p.HeadRot += Math.Sin(tick * 0.09) * 0.07;
        p.LegLRot = -0.56 + sitSway * 0.34;
        p.LegRRot = 0.56 - sitSway * 0.34;
        p.LegLX = -1.8;
        p.LegRX = 1.8;
        p.LegLY = 3.8;
        p.LegRY = 3.8;
        p.ArmLRot = 0.34 + Math.Sin(tick * 0.1) * 0.05;
        p.ArmRRot = -0.34 - Math.Sin(tick * 0.1) * 0.05;
        p.WingLFold = 0.45;
        p.WingRFold = 0.45;
        p.EyeMode = blink ? "sleep" : "normal";
      } else if (isStretch) {
        double stPhase = Math.Sin(tick * 0.13) * 0.5 + 0.5;
        p.TorsoScaleX = 0.90 - stPhase * 0.05;
        p.TorsoScaleY = 1.12 + stPhase * 0.09;
        p.TorsoY += -3.5 - stPhase * 2.2;
        p.HeadY += -4.5 - stPhase * 2.6;
        p.HeadRot = -0.09 * stPhase;
        p.ArmLRot = -2.42 - stPhase * 0.24;
        p.ArmRRot = 2.42 + stPhase * 0.24;
        p.LegLRot = 0.16;
        p.LegRRot = -0.16;
        p.EarLRot = -0.2;
        p.EarRRot = 0.2;
        p.EyeMode = "squint";
        p.MouthMode = "yawn";
        p.MouthOpenAmt = 0.35 + stPhase * 0.65;
      } else if (isSpin) {
        p.SpinScaleX = Math.Cos(spinProgress * Math.PI * 2.0);
        double hop = -Math.Abs(Math.Sin(spinProgress * Math.PI)) * 7.0;
        p.TorsoY += hop;
        p.HeadY += hop;
        p.ArmLRot = -1.9 + Math.Sin(tick * 0.45) * 0.2;
        p.ArmRRot = 1.9 - Math.Sin(tick * 0.45) * 0.2;
        p.ShowPadL = true;
        p.ShowPadR = true;
        p.LegLRot = 0.28;
        p.LegRRot = -0.28;
        p.EyeMode = "star";
        p.MouthMode = "open";
        p.BlushAlpha = 0.9;
      }

      if (hitAmp > 0.0) {
        if (hitZone == "head") {
          p.EyeMode = "happy";
          p.EarLRot += Math.Sin(tick * 0.8) * 0.28 * hitAmp;
          p.EarRRot -= Math.Sin(tick * 0.8) * 0.28 * hitAmp;
          p.HeadRot += Math.Sin(tick * 0.35) * 0.16 * hitAmp;
          p.BlushAlpha = 0.96;
          p.BlushScale = 1.18;
        } else if (hitZone == "belly") {
          p.EyeMode = "laugh";
          p.MouthMode = "open";
          p.ArmLRot = -1.1 + Math.Sin(tick * 0.95) * 0.55 * hitAmp;
          p.ArmRRot = 1.1 - Math.Sin(tick * 0.95) * 0.55 * hitAmp;
          p.ShowPadL = true;
          p.ShowPadR = true;
          p.TorsoRot += Math.Sin(tick * 0.85) * 0.08 * hitAmp;
          p.BlushAlpha = 0.95;
        } else if (hitZone == "tail") {
          p.EyeMode = "startled";
          p.MouthMode = "o";
          p.TailRot1 = Math.Sin(tick * 0.95) * 0.78 * hitAmp;
          p.TailRot2 = Math.Cos(tick * 0.95) * 0.85 * hitAmp;
          p.EarLRot = -0.38 * hitAmp;
          p.EarRRot = 0.38 * hitAmp;
        }
      }

      p.CollarBellRot = Clamp((p.TorsoRot * 1.4) + (walk ? Math.Sin(walkCycle - 0.6) * 0.22 : 0.0) + (isDance ? Math.Sin(tick * 0.28 - 0.5) * 0.32 : 0.0), -0.45, 0.45);
      return p;
    }

    protected override void OnRender(DrawingContext dc) {
      double w = ActualWidth > 0 ? ActualWidth : 96.0;
      double h = ActualHeight > 0 ? ActualHeight : 96.0;

      // Hit target across the pet bounds so transparent WPF window clicks never miss
      dc.DrawEllipse(HitBrush, null, new Point(w * 0.5, h * 0.5), w * 0.46, h * 0.46);

      string spId = string.IsNullOrEmpty(SpeciesId) ? "cat" : SpeciesId;
      SpeciesPalette vc;
      if (!Palettes.TryGetValue(spId, out vc)) vc = Palettes["cat"];

      string mood = GetEffectiveMood();
      bool blink = ((int)Tick % 140) >= 134;
      double spinProg = SpinTimer > 0.0 ? (36.0 - SpinTimer) / 36.0 : ((Tick % 32.0) / 32.0);
      double adjLookX = LookX * (FlipX ? -1.0 : 1.0);
      RigPose pose = ComputeRigPose(spId, mood, Tick, IsWalking, blink, adjLookX, LookY, Squash, HeadTilt, HitZone, HitTimer, spinProg);

      double s = Math.Min(w, h) / 96.0;
      double r2d = 180.0 / Math.PI;
      Pen outPen23 = MakePen(vc.Outline, 2.3);
      Pen outPen21 = MakePen(vc.Outline, 2.1);
      Pen outPen18 = MakePen(vc.Outline, 1.8);
      SolidColorBrush bellyBrush = FreezeBrush(vc.Belly);
      SolidColorBrush accentBrush = FreezeBrush(vc.Accent);
      SolidColorBrush eyeBrush = FreezeBrush(vc.Eye);
      LinearGradientBrush bodyGrad = MakeGrad(48, 52, 48, 86, vc.Primary, vc.Secondary);

      // Soft ground shadow
      double shadowScale = Math.Max(0.55, 1.0 + JumpY / 45.0);
      dc.DrawEllipse(ShadowBrush, null, new Point(w * 0.5, h - 5.0 * s), 27.0 * s * shadowScale, 5.8 * s * shadowScale);

      // Root transform: map virtual 96x96 space centered at (48, 90)
      TransformGroup rootTg = new TransformGroup();
      rootTg.Children.Add(new TranslateTransform(-48.0, -90.0));
      double sx = (FlipX ? -1.0 : 1.0) * s * pose.SpinScaleX;
      if (Math.Abs(sx) < 0.03) sx = sx >= 0 ? 0.03 : -0.03;
      rootTg.Children.Add(new ScaleTransform(sx, s));
      rootTg.Children.Add(new TranslateTransform(w * 0.5, h - 5.0 * s + JumpY * s));
      rootTg.Freeze();
      dc.PushTransform(rootTg);

      // --- 1. BACK LAYER: Tail / Wings / Thruster ---
      PushAnchorTransform(dc, 48.0, 72.0 + pose.TorsoY, pose.TorsoRot * r2d, 1.0, 1.0, -48.0, -72.0);
      DrawBackLayer(dc, spId, mood, pose, vc, outPen21, Tick);
      dc.Pop();

      // --- 2. LEGS LAYER ---
      if (spId != "slime") {
        DrawLeg(dc, 36.0 + pose.LegLX, 79.0 + pose.TorsoY * 0.35 + pose.LegLY, pose.LegLRot * r2d, spId, vc, bellyBrush, outPen21);
        DrawLeg(dc, 60.0 + pose.LegRX, 79.0 + pose.TorsoY * 0.35 + pose.LegRY, pose.LegRRot * r2d, spId, vc, bellyBrush, outPen21);
      }

      // --- 3. TORSO LAYER ---
      PushAnchorTransform(dc, 48.0 + pose.TorsoX, 71.0 + pose.TorsoY, pose.TorsoRot * r2d, pose.TorsoScaleX, pose.TorsoScaleY, -48.0, -71.0);
      DrawTorso(dc, spId, mood, HatId, pose, vc, bodyGrad, bellyBrush, accentBrush, outPen23, outPen18, Tick);
      dc.Pop();

      // --- 4. ARMS LAYER ---
      DrawArm(dc, 28.0 + pose.TorsoX + pose.ArmLX, 60.0 + pose.TorsoY + pose.ArmLY, pose.ArmLRot * r2d, spId, vc, bellyBrush, accentBrush, outPen21, pose.ShowPadL);
      DrawArm(dc, 68.0 + pose.TorsoX + pose.ArmRX, 60.0 + pose.TorsoY + pose.ArmRY, pose.ArmRRot * r2d, spId, vc, bellyBrush, accentBrush, outPen21, pose.ShowPadR);

      // --- 5. HEAD HIERARCHY LAYER ---
      PushAnchorTransform(dc, 48.0 + pose.HeadX, 48.0 + pose.HeadY, pose.HeadRot * r2d, 1.0, 1.0, -48.0, -48.0);
      if (spId != "slime") {
        DrawEars(dc, spId, pose, vc, bellyBrush, accentBrush, outPen23, Tick);
        DrawHeadBase(dc, spId, vc, bellyBrush, outPen23);
      } else {
        PushAnchorTransform(dc, 0.0, pose.TorsoY * 0.15, 0.0, 1.0, 1.0, 0.0, 0.0);
        DrawEars(dc, spId, pose, vc, bellyBrush, accentBrush, outPen23, Tick);
        dc.Pop();
      }

      // --- 6. FACE PARALLAX LAYER ---
      dc.PushTransform(new TranslateTransform(pose.ParallaxX, pose.ParallaxY));
      double eyeY = spId == "slime" ? 56.0 : (spId == "robot" ? 38.5 : 41.5);
      bool isRobot = (spId == "robot");
      Color rCol = (mood == "happy" || mood == "celebrating" || mood == "dance") ? ParseHex("#FACC15") : (mood == "startled" ? ParseHex("#FB7185") : ParseHex("#38BDF8"));
      SolidColorBrush activeEyeBrush = isRobot ? FreezeBrush(rCol) : eyeBrush;

      // Cream muzzle & Shiba eyebrows move with the face layer so nose/mouth stay centered
      if (spId == "cat") {
        dc.DrawEllipse(bellyBrush, null, new Point(48, 51), 15.5, 8.8);
      } else if (spId == "dog" || spId == "fox") {
        dc.DrawEllipse(bellyBrush, null, new Point(48, 50.5), 19.0, 10.2);
        if (spId == "dog") {
          PushAnchorTransform(dc, 36.0, 33.0, -0.2 * r2d, 1.0, 1.0, -36.0, -33.0);
          dc.DrawEllipse(bellyBrush, null, new Point(36, 33), 3.2, 2.1);
          dc.Pop();
          PushAnchorTransform(dc, 60.0, 33.0, 0.2 * r2d, 1.0, 1.0, -60.0, -33.0);
          dc.DrawEllipse(bellyBrush, null, new Point(60, 33), 3.2, 2.1);
          dc.Pop();
        }
      }

      string baseEyeMode = (pose.BlinkVal >= 1.0 && pose.EyeMode == "normal") ? "sleep" : pose.EyeMode;
      string leftMode = baseEyeMode == "wink" ? "happy" : baseEyeMode;
      string rightMode = baseEyeMode == "wink" ? "normal" : baseEyeMode;

      DrawAnimeEye(dc, 36.0, eyeY, activeEyeBrush, vc.Outline, leftMode, pose.PupilX, pose.PupilY, isRobot, spId);
      DrawAnimeEye(dc, 60.0, eyeY, activeEyeBrush, vc.Outline, rightMode, pose.PupilX, pose.PupilY, isRobot, spId);

      if (!isRobot) {
        dc.PushOpacity(pose.BlushAlpha);
        SolidColorBrush cheekBrush = FreezeBrush(vc.Cheek);
        dc.DrawEllipse(cheekBrush, null, new Point(26.5, eyeY + 7.5), 5.2 * pose.BlushScale, 2.9 * pose.BlushScale);
        dc.DrawEllipse(cheekBrush, null, new Point(69.5, eyeY + 7.5), 5.2 * pose.BlushScale, 2.9 * pose.BlushScale);
        dc.Pop();

        SolidColorBrush noseBrush = (spId == "dog" || spId == "fox") ? FreezeBrush(vc.Outline) : accentBrush;
        dc.DrawEllipse(noseBrush, null, new Point(48.0, eyeY + 4.4), 2.1, 1.45);
        DrawCuteMouth(dc, 48.0, eyeY + 7.2, pose.MouthMode, pose.MouthOpenAmt, vc.Outline, spId);
      }
      if (HatId == "sunglasses") {
        DrawHat(dc, "sunglasses", eyeY, -1.0, Tick, vc.Outline);
      }
      dc.Pop(); // end face parallax

      // --- 7. HEAD-MOUNTED HATS ---
      if (HatId != "sunglasses") {
        DrawHat(dc, HatId, eyeY, spId == "slime" ? 12.0 : -1.0, Tick, vc.Outline);
      }

      dc.Pop(); // end head hierarchy

      // Mood props (coding laptop / thinking bubble / reading magnifier / sleep snot / sweatdrop)
      DrawMoodProps(dc, mood, Tick);

      dc.Pop(); // end root transform
    }

    private static void PushAnchorTransform(DrawingContext dc, double tx, double ty, double angleDeg, double sx, double sy, double preX, double preY) {
      TransformGroup tg = new TransformGroup();
      if (preX != 0.0 || preY != 0.0) tg.Children.Add(new TranslateTransform(preX, preY));
      if (Math.Abs(sx - 1.0) > 0.0001 || Math.Abs(sy - 1.0) > 0.0001) tg.Children.Add(new ScaleTransform(sx, sy));
      if (Math.Abs(angleDeg) > 0.0001) tg.Children.Add(new RotateTransform(angleDeg));
      if (tx != 0.0 || ty != 0.0) tg.Children.Add(new TranslateTransform(tx, ty));
      tg.Freeze();
      dc.PushTransform(tg);
    }

    private static void DrawBackLayer(DrawingContext dc, string spId, string mood, RigPose pose, SpeciesPalette vc, Pen outPen, double tick) {
      double r2d = 180.0 / Math.PI;
      if (spId == "dragon") {
        PushAnchorTransform(dc, 65.0, 73.0, pose.TailRot1 * r2d, 1.0, 1.0, 0.0, 0.0);
        StreamGeometry t1 = new StreamGeometry();
        using (StreamGeometryContext g = t1.Open()) {
          g.BeginFigure(new Point(-2, -3), true, true);
          g.QuadraticBezierTo(new Point(10, -7), new Point(16, -3), true, true);
          g.QuadraticBezierTo(new Point(10, 4), new Point(-2, 3), true, true);
        }
        t1.Freeze();
        dc.DrawGeometry(MakeGrad(0, 0, 18, -8, vc.Primary, vc.Secondary), outPen, t1);

        PushAnchorTransform(dc, 15.0, -3.0, pose.TailRot2 * r2d, 1.0, 1.0, 0.0, 0.0);
        StreamGeometry tip = new StreamGeometry();
        using (StreamGeometryContext g = tip.Open()) {
          g.BeginFigure(new Point(0, 0), true, true);
          g.LineTo(new Point(7, -6), true, true);
          g.LineTo(new Point(12, 0), true, true);
          g.LineTo(new Point(7, 6), true, true);
        }
        tip.Freeze();
        dc.DrawGeometry(FreezeBrush(vc.Accent), outPen, tip);
        dc.Pop();
        dc.Pop();

        // Left & Right Curved Dragon Wings
        LinearGradientBrush wgL = MakeGrad(0, 0, -24, -18, vc.Accent, ParseHex("#FF9EBB"));
        PushAnchorTransform(dc, 27.0, 57.0, (pose.WingLRot - pose.WingLFold * 0.4) * r2d, 1.0 - pose.WingLFold * 0.35, 1.0, 0.0, 0.0);
        StreamGeometry wL = new StreamGeometry();
        using (StreamGeometryContext g = wL.Open()) {
          g.BeginFigure(new Point(0, 0), true, true);
          g.QuadraticBezierTo(new Point(-18, -24), new Point(-25, -12), true, true);
          g.QuadraticBezierTo(new Point(-16, -2), new Point(-21, 6), true, true);
          g.QuadraticBezierTo(new Point(-10, 6), new Point(0, 10), true, true);
        }
        wL.Freeze();
        dc.DrawGeometry(wgL, outPen, wL);
        dc.Pop();

        LinearGradientBrush wgR = MakeGrad(0, 0, 24, -18, vc.Accent, ParseHex("#FF9EBB"));
        PushAnchorTransform(dc, 69.0, 57.0, (pose.WingRRot + pose.WingRFold * 0.4) * r2d, 1.0 - pose.WingRFold * 0.35, 1.0, 0.0, 0.0);
        StreamGeometry wR = new StreamGeometry();
        using (StreamGeometryContext g = wR.Open()) {
          g.BeginFigure(new Point(0, 0), true, true);
          g.QuadraticBezierTo(new Point(18, -24), new Point(25, -12), true, true);
          g.QuadraticBezierTo(new Point(16, -2), new Point(21, 6), true, true);
          g.QuadraticBezierTo(new Point(10, 6), new Point(0, 10), true, true);
        }
        wR.Freeze();
        dc.DrawGeometry(wgR, outPen, wR);
        dc.Pop();
      } else if (spId == "cat" || spId == "black_cat") {
        PushAnchorTransform(dc, 65.0, 73.0, (pose.TailRot1 - 0.35) * r2d, 1.0, 1.0, 0.0, 0.0);
        dc.DrawRoundedRectangle(FreezeBrush(vc.Primary), outPen, new Rect(-2, -4, 17, 8), 4, 4);
        PushAnchorTransform(dc, 13.0, 0.0, (pose.TailRot2 - 0.55) * r2d, 1.0, 1.0, 0.0, 0.0);
        dc.DrawRoundedRectangle(MakeGrad(0, -4, 16, 4, vc.Primary, vc.Belly), outPen, new Rect(-2, -4.2, 16, 8.4), 4.2, 4.2);
        dc.DrawEllipse(FreezeBrush(vc.Belly), null, new Point(10.5, 0), 3.5, 3.5);
        dc.Pop();
        dc.Pop();
      } else if (spId == "dog") {
        PushAnchorTransform(dc, 68.0, 68.0, pose.TailRot1 * 1.15 * r2d, 1.0, 1.0, 0.0, 0.0);
        dc.DrawEllipse(MakeGrad(-6, -8, 12, 8, vc.Primary, vc.Belly), outPen, new Point(4, -3), 9.2, 9.2);
        dc.DrawEllipse(FreezeBrush(vc.Belly), null, new Point(3.5, -2.5), 4.0, 4.0);
        dc.Pop();
      } else if (spId == "fox") {
        PushAnchorTransform(dc, 65.0, 72.0, (pose.TailRot1 - 0.38) * r2d, 1.0, 1.0, 0.0, 0.0);
        StreamGeometry fg = new StreamGeometry();
        using (StreamGeometryContext g = fg.Open()) {
          g.BeginFigure(new Point(0, -2), true, true);
          g.QuadraticBezierTo(new Point(16, -16), new Point(27, -6), true, true);
          g.QuadraticBezierTo(new Point(25, 10), new Point(0, 6), true, true);
        }
        fg.Freeze();
        dc.DrawGeometry(MakeGrad(0, 0, 26, -12, vc.Primary, vc.Secondary), outPen, fg);
        PushAnchorTransform(dc, 19.0, -2.0, pose.TailRot2 * 0.55 * r2d, 1.0, 1.0, 0.0, 0.0);
        PushAnchorTransform(dc, 4.0, 0.0, -0.25 * r2d, 1.0, 1.0, -4.0, 0.0);
        dc.DrawEllipse(FreezeBrush(vc.Belly), null, new Point(4, 0), 6.2, 4.8);
        dc.Pop();
        dc.Pop();
        dc.Pop();
      } else if (spId == "robot" && mood != "sleep") {
        double pulse = 0.65 + 0.35 * Math.Sin(tick * 0.28);
        RadialGradientBrush rg = new RadialGradientBrush(Color.FromArgb((byte)(204 * pulse), 56, 189, 248), Color.FromArgb(0, 56, 189, 248));
        rg.Freeze();
        dc.DrawEllipse(rg, null, new Point(48, 89), 17, 6.5);
      }
    }

    private static void DrawLeg(DrawingContext dc, double x, double y, double angleDeg, string spId, SpeciesPalette vc, Brush bellyBrush, Pen outPen) {
      PushAnchorTransform(dc, x, y, angleDeg, 1.0, 1.0, 0.0, 0.0);
      if (spId == "robot") {
        dc.DrawRoundedRectangle(MakeGrad(-6, 0, 6, 12, ParseHex("#E2E8F0"), vc.Secondary), outPen, new Rect(-6.5, -1, 13, 8.5), 4, 4);
      } else {
        dc.DrawEllipse(MakeGrad(0, -2, 0, 11, vc.Primary, vc.Secondary), outPen, new Point(0, 4.5), 5.4, 6.4);
        dc.DrawEllipse(bellyBrush, outPen, new Point(0, 8.2), 4.8, 3.0);
      }
      dc.Pop();
    }

    private static void DrawTorso(DrawingContext dc, string spId, string mood, string hatId, RigPose pose, SpeciesPalette vc, Brush bodyGrad, Brush bellyBrush, Brush accentBrush, Pen outPen, Pen outPen18, double tick) {
      double r2d = 180.0 / Math.PI;
      if (spId == "slime") {
        double sq = Math.Sin(tick * 0.14) * 3.0;
        StreamGeometry sg = new StreamGeometry();
        using (StreamGeometryContext g = sg.Open()) {
          g.BeginFigure(new Point(15 - sq * 0.5, 74), true, true);
          g.BezierTo(new Point(13 - sq * 0.4, 38 + sq), new Point(30, 31 + sq), new Point(48, 31 + sq), true, true);
          g.BezierTo(new Point(66, 31 + sq), new Point(83 + sq * 0.4, 38 + sq), new Point(81 + sq * 0.5, 74), true, true);
          g.QuadraticBezierTo(new Point(80 + sq * 0.4, 88), new Point(48, 88), true, true);
          g.QuadraticBezierTo(new Point(16 - sq * 0.4, 88), new Point(15 - sq * 0.5, 74), true, true);
        }
        sg.Freeze();
        dc.DrawGeometry(MakeGrad(48, 30, 48, 88, vc.Belly, vc.Secondary), outPen, sg);

        SolidColorBrush bubbleBrush = FreezeBrush(Color.FromArgb(132, 255, 255, 255));
        for (int i = 0; i < 3; i++) {
          double by = 78.0 - ((tick * 0.4 + i * 14.0) % 34.0);
          double bx = 30.0 + i * 16.0 + Math.Sin(tick * 0.08 + i) * 3.0;
          dc.DrawEllipse(bubbleBrush, null, new Point(bx, by), 2.2 + (i % 2), 2.2 + (i % 2));
        }

        SolidColorBrush shineBrush = FreezeBrush(Color.FromArgb(198, 255, 255, 255));
        PushAnchorTransform(dc, 33.0, 44.0 + sq * 0.7, -0.42 * r2d, 1.0, 1.0, -33.0, -(44.0 + sq * 0.7));
        dc.DrawEllipse(shineBrush, null, new Point(33, 44 + sq * 0.7), 9.5, 4.2);
        dc.Pop();
        dc.DrawEllipse(shineBrush, null, new Point(24, 52 + sq * 0.7), 2.5, 2.5);
        return;
      }

      if (spId == "robot") {
        dc.DrawRoundedRectangle(MakeGrad(27, 55, 69, 83, ParseHex("#F1F5F9"), vc.Secondary), outPen, new Rect(28, 56, 40, 26), 11, 11);
        bool isWorking = (mood == "coding" || mood == "working");
        Brush coreB = isWorking ? BellGoldBrush : ((mood == "happy" || mood == "celebrating") ? FreezeBrush(ParseHex("#FF5D8F")) : accentBrush);
        dc.DrawRoundedRectangle(coreB, null, new Rect(39, 63, 18, 9), 4.5, 4.5);
        return;
      }

      // Plush Chibi Pear Torso (exact match with ui/rig-model.js)
      StreamGeometry pg = new StreamGeometry();
      using (StreamGeometryContext g = pg.Open()) {
        g.BeginFigure(new Point(28, 63), true, true);
        g.BezierTo(new Point(23, 78), new Point(30, 86), new Point(48, 86), true, true);
        g.BezierTo(new Point(66, 86), new Point(73, 78), new Point(68, 63), true, true);
        g.BezierTo(new Point(64, 53), new Point(32, 53), new Point(28, 63), true, true);
      }
      pg.Freeze();
      dc.DrawGeometry(bodyGrad, outPen, pg);
      dc.DrawEllipse(bellyBrush, null, new Point(48, 72), 13.5, 11);

      if (spId == "dragon") {
        Pen dPen = MakePen(Color.FromArgb(115, 217, 119, 6), 1.4);
        double[] ys = new double[] { 67, 72, 77 };
        for (int i = 0; i < ys.Length; i++) {
          StreamGeometry dg = new StreamGeometry();
          using (StreamGeometryContext g = dg.Open()) {
            g.BeginFigure(new Point(39, ys[i]), false, false);
            g.QuadraticBezierTo(new Point(48, ys[i] + 2.2), new Point(57, ys[i]), true, true);
          }
          dg.Freeze();
          dc.DrawGeometry(null, dPen, dg);
        }
      }

      if (spId == "cat" || spId == "black_cat" || spId == "dog") {
        Pen colPen = MakePen(vc.Outline, 1.7);
        dc.DrawRoundedRectangle(spId == "cat" ? CatCollarBrush : DogCollarBrush, colPen, new Rect(31, 55.5, 34, 5.5), 2.8, 2.8);
        PushAnchorTransform(dc, 48.0, 60.0, pose.CollarBellRot * r2d, 1.0, 1.0, 0.0, 0.0);
        dc.DrawEllipse(BellGoldBrush, colPen, new Point(0, 3.6), 4.1, 4.1);
        dc.DrawEllipse(WhiteBrush, null, new Point(-1.3, 2.3), 1.1, 1.1);
        dc.Pop();
      }

      if (hatId == "scarf") {
        LinearGradientBrush scarfGrad = MakeGrad(27, 54, 69, 62, ParseHex("#F87171"), ParseHex("#DC2626"));
        dc.DrawRoundedRectangle(scarfGrad, outPen18, new Rect(27, 54.5, 42, 8), 4, 4);
        PushAnchorTransform(dc, 58.0, 59.0, pose.CollarBellRot * 0.8 * r2d, 1.0, 1.0, 0.0, 0.0);
        dc.DrawRoundedRectangle(scarfGrad, outPen18, new Rect(-4, 0, 9.5, 15), 4, 4);
        dc.Pop();
      }
    }

    private static void DrawArm(DrawingContext dc, double x, double y, double angleDeg, string spId, SpeciesPalette vc, Brush bellyBrush, Brush accentBrush, Pen outPen, bool showPawPad) {
      PushAnchorTransform(dc, x, y, angleDeg, 1.0, 1.0, 0.0, 0.0);
      if (spId == "robot") {
        dc.DrawRoundedRectangle(MakeGrad(-4, 0, 4, 16, ParseHex("#F1F5F9"), vc.Secondary), outPen, new Rect(-4.2, -1, 8.4, 14), 4.2, 4.2);
        dc.DrawEllipse(accentBrush, null, new Point(0, 11.5), 2.8, 2.8);
      } else if (spId == "slime") {
        dc.DrawEllipse(MakeGrad(0, -2, 0, 13, vc.Belly, vc.Secondary), outPen, new Point(0, 5.5), 4.6, 6.8);
      } else {
        dc.DrawEllipse(MakeGrad(0, -2, 0, 15, vc.Primary, vc.Secondary), outPen, new Point(0, 6.2), 4.8, 8.2);
        dc.DrawEllipse(bellyBrush, null, new Point(0, 11.2), 4.0, 3.4);
        if (showPawPad) {
          dc.DrawEllipse(PawPadBrush, null, new Point(0, 11.8), 1.7, 1.7);
          dc.DrawEllipse(PawPadBrush, null, new Point(-1.8, 9.6), 0.85, 0.85);
          dc.DrawEllipse(PawPadBrush, null, new Point(0, 9.0), 0.85, 0.85);
          dc.DrawEllipse(PawPadBrush, null, new Point(1.8, 9.6), 0.85, 0.85);
        }
      }
      dc.Pop();
    }

    private static void DrawEars(DrawingContext dc, string spId, RigPose pose, SpeciesPalette vc, Brush bellyBrush, Brush accentBrush, Pen outPen, double tick) {
      double r2d = 180.0 / Math.PI;
      if (spId == "slime") {
        double rot = pose.EarLRot * 0.8 + Math.Sin(tick * 0.14) * 0.12;
        PushAnchorTransform(dc, 48.0, 30.0, rot * r2d, 1.0, 1.0, 0.0, 0.0);
        StreamGeometry dg = new StreamGeometry();
        using (StreamGeometryContext g = dg.Open()) {
          g.BeginFigure(new Point(0, -13), true, true);
          g.QuadraticBezierTo(new Point(7, -4), new Point(0, 2), true, true);
          g.QuadraticBezierTo(new Point(-7, -4), new Point(0, -13), true, true);
        }
        dg.Freeze();
        dc.DrawGeometry(MakeGrad(0, -14, 0, 2, vc.Belly, vc.Primary), MakePen(vc.Outline, 2.0), dg);
        dc.Pop();
        return;
      }

      if (spId == "robot") {
        double antSway = Math.Sin(tick * 0.18) * 2.6 + (pose.EarLRot * 8.0);
        StreamGeometry ag = new StreamGeometry();
        using (StreamGeometryContext g = ag.Open()) {
          g.BeginFigure(new Point(48, 21), false, false);
          g.QuadraticBezierTo(new Point(48 + antSway, 14), new Point(48 + antSway * 1.25, 9), true, true);
        }
        ag.Freeze();
        Pen p25 = MakePen(vc.Outline, 2.5);
        dc.DrawGeometry(null, p25, ag);
        SolidColorBrush orb = FreezeBrush(((int)tick % 28) < 14 ? ParseHex("#FACC15") : ParseHex("#38BDF8"));
        dc.DrawEllipse(orb, p25, new Point(48 + antSway * 1.25, 7.5), 4.6, 4.6);
        dc.DrawRoundedRectangle(accentBrush, p25, new Rect(14, 33 + pose.EarOffY, 6, 14), 3, 3);
        dc.DrawRoundedRectangle(accentBrush, p25, new Rect(76, 33 + pose.EarOffY, 6, 14), 3, 3);
        return;
      }

      DrawSingleEar(dc, 28.0, 28.0 + pose.EarOffY, false, pose.EarLRot * r2d, spId, vc, bellyBrush, outPen);
      DrawSingleEar(dc, 68.0, 28.0 + pose.EarOffY, true, pose.EarRRot * r2d, spId, vc, bellyBrush, outPen);
    }

    private static void DrawSingleEar(DrawingContext dc, double ax, double ay, bool isRight, double angleDeg, string spId, SpeciesPalette vc, Brush bellyBrush, Pen outPen) {
      PushAnchorTransform(dc, ax, ay, angleDeg, isRight ? -1.0 : 1.0, 1.0, 0.0, 0.0);
      if (spId == "dragon") {
        StreamGeometry hg = new StreamGeometry();
        using (StreamGeometryContext g = hg.Open()) {
          g.BeginFigure(new Point(-5, 3), true, true);
          g.QuadraticBezierTo(new Point(-11, -16), new Point(-2, -19), true, true);
          g.QuadraticBezierTo(new Point(4, -9), new Point(6, 2), true, true);
        }
        hg.Freeze();
        dc.DrawGeometry(MakeGrad(0, -18, 0, 2, ParseHex("#FEF08A"), ParseHex("#F59E0B")), outPen, hg);
      } else {
        double earH = spId == "fox" ? -24.0 : (spId == "dog" ? -18.0 : -19.0);
        LinearGradientBrush eFill = spId == "fox"
          ? MakeGrad(0, earH, 0, 4, ParseHex("#2B1920"), vc.Primary)
          : MakeGrad(0, earH, 0, 4, vc.Primary, vc.Secondary);
        StreamGeometry eg = new StreamGeometry();
        using (StreamGeometryContext g = eg.Open()) {
          g.BeginFigure(new Point(-7, 5), true, true);
          g.QuadraticBezierTo(new Point(-11, earH), new Point(2, earH + 3), true, true);
          g.QuadraticBezierTo(new Point(8, -4), new Point(7, 4), true, true);
        }
        eg.Freeze();
        dc.DrawGeometry(eFill, outPen, eg);

        Brush inFill = spId == "fox" ? bellyBrush : ((spId == "cat" || spId == "black_cat") ? FreezeBrush(ParseHex("#FFB3C6")) : bellyBrush);
        StreamGeometry ig = new StreamGeometry();
        using (StreamGeometryContext g = ig.Open()) {
          g.BeginFigure(new Point(-4, 2), true, true);
          g.QuadraticBezierTo(new Point(-6, earH + 7), new Point(1, earH + 8), true, true);
          g.QuadraticBezierTo(new Point(4, -2), new Point(4, 2), true, true);
        }
        ig.Freeze();
        dc.DrawGeometry(inFill, null, ig);
      }
      dc.Pop();
    }

    private static void DrawHeadBase(DrawingContext dc, string spId, SpeciesPalette vc, Brush bellyBrush, Pen outPen) {
      if (spId == "robot") {
        dc.DrawRoundedRectangle(MakeGrad(19, 19, 77, 58, Colors.White, vc.Secondary), outPen, new Rect(19, 20, 58, 38), 15, 15);
        dc.DrawRoundedRectangle(MakeGrad(26, 27, 70, 50, ParseHex("#0F172A"), ParseHex("#1E3A5F")), outPen, new Rect(26, 27, 44, 23), 9, 9);
        dc.DrawRoundedRectangle(FreezeBrush(Color.FromArgb(36, 255, 255, 255)), null, new Rect(29, 28.5, 38, 6.5), 3.5, 3.5);
        return;
      }

      // Plump Kawaii Chibi Head (exact match with ui/rig-model.js)
      StreamGeometry hg = new StreamGeometry();
      using (StreamGeometryContext g = hg.Open()) {
        g.BeginFigure(new Point(48, 19), true, true);
        g.BezierTo(new Point(68, 19), new Point(77, 30), new Point(77, 43), true, true);
        g.BezierTo(new Point(77, 56), new Point(65, 62), new Point(48, 62), true, true);
        g.BezierTo(new Point(31, 62), new Point(19, 56), new Point(19, 43), true, true);
        g.BezierTo(new Point(19, 30), new Point(28, 19), new Point(48, 19), true, true);
      }
      hg.Freeze();
      dc.DrawGeometry(MakeGrad(48, 18, 48, 62, vc.Primary, vc.Secondary), outPen, hg);

      PushAnchorTransform(dc, 42.0, 24.5, -0.1 * (180.0 / Math.PI), 1.0, 1.0, -42.0, -24.5);
      dc.DrawEllipse(RimHighlightBrush, null, new Point(42, 24.5), 11, 3.2);
      dc.Pop();

      if (spId == "cat" || spId == "black_cat") {
        if (spId == "cat") {
          Pen stripePen = MakePen(vc.Secondary, 2.2);
          dc.DrawLine(stripePen, new Point(48, 21.5), new Point(48, 27.5));
          dc.DrawLine(stripePen, new Point(42, 22.5), new Point(43, 27.5));
          dc.DrawLine(stripePen, new Point(54, 22.5), new Point(53, 27.5));
        }

        Pen wPen = MakePen(spId == "black_cat" ? ParseHex("#CBD5E1") : vc.Outline, 1.15);
        dc.DrawLine(wPen, new Point(22, 44), new Point(13, 42));
        dc.DrawLine(wPen, new Point(22, 48), new Point(13, 49));
        dc.DrawLine(wPen, new Point(74, 44), new Point(83, 42));
        dc.DrawLine(wPen, new Point(74, 48), new Point(83, 49));
      }
    }

    private static void DrawAnimeEye(DrawingContext dc, double ex, double ey, Brush eyeBrush, Color outline, string mode, double pupilX, double pupilY, bool isRobot, string spId) {
      Color exprCol = isRobot ? (mode == "sleep" ? ParseHex("#38BDF8") : ParseHex("#FACC15")) : (spId == "black_cat" ? ParseHex("#F1F5F9") : outline);
      if (mode == "sleep") {
        Pen p = MakePen(exprCol, 2.4);
        StreamGeometry sg = new StreamGeometry();
        using (StreamGeometryContext g = sg.Open()) {
          g.BeginFigure(new Point(ex - 5, ey + 1.5), false, false);
          g.QuadraticBezierTo(new Point(ex, ey + 4.5), new Point(ex + 5, ey + 1.5), true, true);
        }
        sg.Freeze();
        dc.DrawGeometry(null, p, sg);
        return;
      }

      if (mode == "happy") {
        Pen p = MakePen(exprCol, 2.5);
        StreamGeometry sg = new StreamGeometry();
        using (StreamGeometryContext g = sg.Open()) {
          g.BeginFigure(new Point(ex - 5.2, ey + 2.5), false, false);
          g.QuadraticBezierTo(new Point(ex, ey - 4.5), new Point(ex + 5.2, ey + 2.5), true, true);
        }
        sg.Freeze();
        dc.DrawGeometry(null, p, sg);
        return;
      }

      if (mode == "laugh" || mode == "squint") {
        Pen p = MakePen(exprCol, 2.3);
        StreamGeometry sg = new StreamGeometry();
        using (StreamGeometryContext g = sg.Open()) {
          if (ex < 48.0) {
            g.BeginFigure(new Point(ex - 4.5, ey - 3), false, false);
            g.LineTo(new Point(ex + 3.5, ey), true, true);
            g.LineTo(new Point(ex - 4.5, ey + 3), true, true);
          } else {
            g.BeginFigure(new Point(ex + 4.5, ey - 3), false, false);
            g.LineTo(new Point(ex - 3.5, ey), true, true);
            g.LineTo(new Point(ex + 4.5, ey + 3), true, true);
          }
        }
        sg.Freeze();
        dc.DrawGeometry(null, p, sg);
        return;
      }

      if (mode == "startled") {
        dc.DrawEllipse(WhiteBrush, MakePen(outline, 1.8), new Point(ex, ey), 5.2, 5.2);
        dc.DrawEllipse(eyeBrush, null, new Point(ex + pupilX * 0.3, ey + pupilY * 0.3), 2.0, 2.0);
        return;
      }

      if (mode == "star") {
        StreamGeometry st = new StreamGeometry();
        using (StreamGeometryContext g = st.Open()) {
          for (int i = 0; i < 10; i++) {
            double r = (i % 2 == 0) ? 5.6 : 2.5;
            double a = (i * Math.PI) / 5.0 - Math.PI / 2.0;
            Point pt = new Point(ex + Math.Cos(a) * r, ey + Math.Sin(a) * r);
            if (i == 0) g.BeginFigure(pt, true, true);
            else g.LineTo(pt, true, true);
          }
        }
        st.Freeze();
        dc.DrawGeometry(BellGoldBrush, MakePen(outline, 1.4), st);
        return;
      }

      if (isRobot) {
        double rx = ex - 4.0 + pupilX * 0.7;
        double ry = ey - 4.5 + pupilY * 0.7;
        dc.DrawRoundedRectangle(eyeBrush, null, new Rect(rx, ry, 8, 9), 3.5, 3.5);
        dc.DrawEllipse(FreezeBrush(Color.FromArgb(166, 255, 255, 255)), null, new Point(ex - 1.4 + pupilX * 0.7, ey - 2.2 + pupilY * 0.7), 1.4, 1.4);
        return;
      }

      // Glossy multi-layer anime chibi eye + triple highlights + curved upper lash
      double px = ex + pupilX * 0.55;
      double py = ey + pupilY * 0.55;
      bool isGoldEye = (spId == "black_cat");
      LinearGradientBrush irisB = isGoldEye
        ? MakeGrad(px, py - 5, px, py + 5.5, ParseHex("#B45309"), ParseHex("#FDE047"))
        : MakeGrad(px, py - 5, px, py + 5.5, ParseHex("#1E1B4B"), ParseHex("#6D4C41"));
      SolidColorBrush irisGlowB = isGoldEye
        ? FreezeBrush(Color.FromArgb(132, 254, 240, 138))
        : FreezeBrush(Color.FromArgb(97, 255, 196, 140));
      dc.DrawEllipse(irisB, null, new Point(px, py), 5.2, 5.9);
      dc.DrawEllipse(irisGlowB, null, new Point(px, py + 2.8), 3.4, 2.0);
      dc.DrawEllipse(IrisTopColorBrush, null, new Point(px, py - 0.8), 2.9, 3.2);
      dc.DrawEllipse(WhiteBrush, null, new Point(px - 1.8, py - 2.2), 2.0, 2.0);
      dc.DrawEllipse(WhiteBrush, null, new Point(px + 1.8, py + 1.8), 1.05, 1.05);
      dc.DrawEllipse(WhiteBrush, null, new Point(px + 2.0, py - 2.6), 0.75, 0.75);

      Pen lashPen = MakePen(outline, 2.0);
      StreamGeometry lg = new StreamGeometry();
      using (StreamGeometryContext g = lg.Open()) {
        g.BeginFigure(new Point(ex - 5.8, ey - 1.8), false, false);
        g.QuadraticBezierTo(new Point(ex, ey - 7.0), new Point(ex + 5.8, ey - 1.8), true, true);
      }
      lg.Freeze();
      dc.DrawGeometry(null, lashPen, lg);
    }

    private static void DrawCuteMouth(DrawingContext dc, double mx, double my, string mode, double openAmt, Color outline, string spId) {
      Pen pen = MakePen(spId == "black_cat" ? ParseHex("#F1F5F9") : outline, 1.75);
      if (mode == "sleep") {
        dc.DrawEllipse(null, pen, new Point(mx, my + 1.0), 1.8, 1.8);
      } else if (mode == "o") {
        dc.DrawEllipse(FreezeBrush(ParseHex("#FF758F")), pen, new Point(mx, my + 1.2), 2.6, 3.2);
      } else if (mode == "yawn") {
        double ry = 2.2 + (openAmt > 0 ? openAmt : 0.6) * 2.8;
        dc.DrawEllipse(FreezeBrush(ParseHex("#FF758F")), pen, new Point(mx, my + 1.5), 3.3, ry);
      } else if (mode == "open" || (mode == "chew" && openAmt > 0.5)) {
        StreamGeometry mg = new StreamGeometry();
        using (StreamGeometryContext g = mg.Open()) {
          g.BeginFigure(new Point(mx - 4.4, my - 0.5), true, true);
          g.QuadraticBezierTo(new Point(mx, my + 7.2), new Point(mx + 4.4, my - 0.5), true, true);
        }
        mg.Freeze();
        dc.DrawGeometry(FreezeBrush(ParseHex("#FB7185")), pen, mg);
        dc.DrawEllipse(FreezeBrush(ParseHex("#FDA4AF")), null, new Point(mx, my + 2.6), 2.2, 1.2);
      } else if (mode == "tongue") {
        StreamGeometry mg = new StreamGeometry();
        using (StreamGeometryContext g = mg.Open()) {
          g.BeginFigure(new Point(mx - 4.5, my), false, false);
          g.QuadraticBezierTo(new Point(mx - 2, my + 2.6), new Point(mx, my + 0.5), true, true);
          g.QuadraticBezierTo(new Point(mx + 2, my + 2.6), new Point(mx + 4.5, my), true, true);
        }
        mg.Freeze();
        dc.DrawGeometry(null, pen, mg);
        dc.DrawEllipse(FreezeBrush(ParseHex("#FB7185")), pen, new Point(mx, my + 2.8), 2.2, 2.2);
      } else {
        StreamGeometry mg = new StreamGeometry();
        using (StreamGeometryContext g = mg.Open()) {
          g.BeginFigure(new Point(mx - 4.6, my - 0.4), false, false);
          g.QuadraticBezierTo(new Point(mx - 2.2, my + 3.0), new Point(mx, my + 0.5), true, true);
          g.QuadraticBezierTo(new Point(mx + 2.2, my + 3.0), new Point(mx + 4.6, my - 0.4), true, true);
        }
        mg.Freeze();
        dc.DrawGeometry(null, pen, mg);
        if (spId == "dragon") {
          StreamGeometry fg = new StreamGeometry();
          using (StreamGeometryContext g = fg.Open()) {
            g.BeginFigure(new Point(mx + 2.2, my + 1.0), true, true);
            g.LineTo(new Point(mx + 3.2, my + 3.4), true, true);
            g.LineTo(new Point(mx + 4.0, my + 0.8), true, true);
          }
          fg.Freeze();
          dc.DrawGeometry(WhiteBrush, null, fg);
        }
      }
    }

    private static void DrawHat(DrawingContext dc, string hatId, double eyeY, double bob, double tick, Color outline) {
      if (string.IsNullOrEmpty(hatId) || hatId == "none") return;
      Pen p2 = MakePen(outline, 2.0);
      if (hatId == "crown") {
        StreamGeometry cg = new StreamGeometry();
        using (StreamGeometryContext g = cg.Open()) {
          g.BeginFigure(new Point(33, 21 + bob), true, true);
          g.LineTo(new Point(35, 8 + bob), true, true);
          g.LineTo(new Point(42, 15 + bob), true, true);
          g.LineTo(new Point(48, 5 + bob), true, true);
          g.LineTo(new Point(54, 15 + bob), true, true);
          g.LineTo(new Point(61, 8 + bob), true, true);
          g.LineTo(new Point(63, 21 + bob), true, true);
        }
        cg.Freeze();
        dc.DrawGeometry(MakeGrad(34, 6 + bob, 62, 22 + bob, ParseHex("#FFF099"), ParseHex("#F59E0B")), p2, cg);
        dc.DrawEllipse(FreezeBrush(ParseHex("#EF476F")), null, new Point(48, 15 + bob), 2.2, 2.2);
        SolidColorBrush gemB = FreezeBrush(ParseHex("#38BDF8"));
        dc.DrawEllipse(gemB, null, new Point(39, 16.5 + bob), 1.6, 1.6);
        dc.DrawEllipse(gemB, null, new Point(57, 16.5 + bob), 1.6, 1.6);
      } else if (hatId == "wizard") {
        LinearGradientBrush wg = MakeGrad(32, bob, 64, 22 + bob, ParseHex("#8B5CF6"), ParseHex("#4C1D95"));
        dc.DrawEllipse(wg, p2, new Point(48, 21 + bob), 26, 5.5);
        StreamGeometry cg = new StreamGeometry();
        using (StreamGeometryContext g = cg.Open()) {
          g.BeginFigure(new Point(32, 20 + bob), true, true);
          g.QuadraticBezierTo(new Point(44, 6 + bob), new Point(52, -2 + bob), true, true);
          g.QuadraticBezierTo(new Point(56, 8 + bob), new Point(64, 20 + bob), true, true);
        }
        cg.Freeze();
        dc.DrawGeometry(wg, p2, cg);
        Pen bandPen = MakePen(ParseHex("#FFD166"), 2.6);
        StreamGeometry bg = new StreamGeometry();
        using (StreamGeometryContext g = bg.Open()) {
          g.BeginFigure(new Point(35, 18 + bob), false, false);
          g.QuadraticBezierTo(new Point(48, 20 + bob), new Point(61, 18 + bob), true, true);
        }
        bg.Freeze();
        dc.DrawGeometry(null, bandPen, bg);
        dc.DrawEllipse(FreezeBrush(ParseHex("#FFD166")), null, new Point(48, 10 + bob), 2.2, 2.2);
      } else if (hatId == "headphones") {
        Pen arcPen = MakePen(ParseHex("#38BDF8"), 4.2);
        StreamGeometry ag = new StreamGeometry();
        using (StreamGeometryContext g = ag.Open()) {
          g.BeginFigure(new Point(19, 35 + bob), false, false);
          g.ArcTo(new Point(77, 35 + bob), new Size(29, 29), 0, false, SweepDirection.Clockwise, true, true);
        }
        ag.Freeze();
        dc.DrawGeometry(null, arcPen, ag);
        LinearGradientBrush cup = MakeGrad(13, 30 + bob, 23, 49 + bob, ParseHex("#FB7185"), ParseHex("#E11D48"));
        dc.DrawRoundedRectangle(cup, p2, new Rect(13, 31 + bob, 10, 18), 5, 5);
        dc.DrawRoundedRectangle(cup, p2, new Rect(73, 31 + bob, 10, 18), 5, 5);
      } else if (hatId == "sunglasses") {
        SolidColorBrush glass = FreezeBrush(ParseHex("#0F172A"));
        Pen frame = MakePen(ParseHex("#E2E8F0"), 1.8);
        dc.DrawRoundedRectangle(glass, frame, new Rect(26, eyeY - 5.5, 18, 11), 3.5, 3.5);
        dc.DrawRoundedRectangle(glass, frame, new Rect(52, eyeY - 5.5, 18, 11), 3.5, 3.5);
        dc.DrawLine(frame, new Point(44, eyeY - 1.5), new Point(52, eyeY - 1.5));
        double sh = ((tick * 0.4) % 14.0) - 4.0;
        Pen shPen = MakePen(Color.FromArgb(140, 255, 255, 255), 2.0);
        dc.DrawLine(shPen, new Point(29 + sh * 0.5, eyeY - 3), new Point(33 + sh * 0.5, eyeY + 3));
        dc.DrawLine(shPen, new Point(55 + sh * 0.5, eyeY - 3), new Point(59 + sh * 0.5, eyeY + 3));
      } else if (hatId == "bow") {
        double fl = Math.Sin(tick * 0.2) * 1.2;
        LinearGradientBrush bg = MakeGrad(34, 15 + bob, 62, 28 + bob, ParseHex("#FF85A1"), ParseHex("#FF4D79"));
        Pen p18 = MakePen(outline, 1.8);
        StreamGeometry b1 = new StreamGeometry();
        using (StreamGeometryContext g = b1.Open()) {
          g.BeginFigure(new Point(34, 16 + bob - fl), true, true);
          g.LineTo(new Point(48, 22 + bob), true, true);
          g.LineTo(new Point(34, 28 + bob + fl), true, true);
        }
        b1.Freeze();
        StreamGeometry b2 = new StreamGeometry();
        using (StreamGeometryContext g = b2.Open()) {
          g.BeginFigure(new Point(62, 16 + bob - fl), true, true);
          g.LineTo(new Point(48, 22 + bob), true, true);
          g.LineTo(new Point(62, 28 + bob + fl), true, true);
        }
        b2.Freeze();
        dc.DrawGeometry(bg, p18, b1);
        dc.DrawGeometry(bg, p18, b2);
        dc.DrawEllipse(FreezeBrush(ParseHex("#FFD6E0")), p18, new Point(48, 22 + bob), 4, 4);
      } else if (hatId == "halo") {
        double hover = Math.Sin(tick * 0.14) * 2.0;
        dc.DrawEllipse(null, MakePen(ParseHex("#FFE066"), 3.6), new Point(48, 8 + bob + hover), 18, 4.8);
      }
    }

    private static void DrawMoodProps(DrawingContext dc, string mood, double tick) {
      if (mood == "coding" || mood == "working") {
        double tb = Math.Sin(tick * 0.65) * 1.2;
        double lx = 76.0;
        double ly = 74.0 + tb;
        RadialGradientBrush glow = new RadialGradientBrush(Color.FromArgb(92, 56, 189, 248), Color.FromArgb(0, 56, 189, 248));
        glow.Freeze();
        dc.DrawEllipse(glow, null, new Point(lx, ly - 6), 20, 20);
        Pen lp = MakePen(ParseHex("#0F172A"), 1.6);
        dc.DrawRoundedRectangle(FreezeBrush(ParseHex("#334155")), lp, new Rect(lx - 14, ly + 8, 28, 6), 2, 2);
        dc.DrawRoundedRectangle(FreezeBrush(ParseHex("#0F172A")), lp, new Rect(lx - 12, ly - 10, 24, 18), 3, 3);
        string[] cols = new string[] { "#38BDF8", "#4ADE80", "#F472B6", "#FACC15" };
        for (int i = 0; i < 4; i++) {
          double len = 7.0 + (((int)(tick / 6.0) + i * 3) % 9);
          dc.DrawRectangle(FreezeBrush(ParseHex(cols[i])), null, new Rect(lx - 9, ly - 6 + i * 3.8, len, 2));
        }
      } else if (mood == "thinking") {
        double fy = Math.Sin(tick * 0.12) * 3.0;
        SolidColorBrush wb = FreezeBrush(Color.FromArgb(240, 255, 255, 255));
        Pen mp = MakePen(ParseHex("#94A3B8"), 1.5);
        dc.DrawEllipse(wb, mp, new Point(72, 22 + fy * 0.4), 3, 3);
        dc.DrawEllipse(wb, mp, new Point(79, 13 + fy * 0.7), 4.5, 4.5);
        dc.DrawEllipse(wb, mp, new Point(92, 2 + fy), 16, 9.5);
        SolidColorBrush dotB = FreezeBrush(ParseHex("#38BDF8"));
        for (int i = 0; i < 3; i++) {
          double b = Math.Sin(tick * 0.25 - i * 0.9) * 1.8;
          dc.DrawEllipse(dotB, null, new Point(85 + i * 7, 2 + fy + b), 2, 2);
        }
      } else if (mood == "reading") {
        double sx = Math.Sin(tick * 0.14) * 8.0;
        double sy = Math.Cos(tick * 0.18) * 4.0;
        double rx = 76.0 + sx;
        double ry = 56.0 + sy;
        dc.DrawLine(MakePen(ParseHex("#334155"), 3.0), new Point(rx + 6, ry + 6), new Point(rx + 14, ry + 14));
        dc.DrawEllipse(FreezeBrush(Color.FromArgb(140, 186, 230, 253)), MakePen(ParseHex("#0EA5E9"), 2.2), new Point(rx, ry), 9, 9);
      } else if (mood == "sleep") {
        double r = 4.0 + Math.Sin(tick * 0.09) * 2.2;
        dc.DrawEllipse(FreezeBrush(Color.FromArgb(184, 186, 230, 253)), MakePen(ParseHex("#7DD3FC"), 1.2), new Point(62, 58), r, r);
      } else if (mood == "startled" || mood == "comfort") {
        double dy = (tick % 24.0) * 0.25;
        StreamGeometry sg = new StreamGeometry();
        using (StreamGeometryContext g = sg.Open()) {
          g.BeginFigure(new Point(76, 28 + dy), true, true);
          g.QuadraticBezierTo(new Point(81, 38 + dy), new Point(76, 40 + dy), true, true);
          g.QuadraticBezierTo(new Point(71, 38 + dy), new Point(76, 28 + dy), true, true);
        }
        sg.Freeze();
        dc.DrawGeometry(FreezeBrush(ParseHex("#38BDF8")), null, sg);
      }
    }

    public static int RenderBenchmark(string speciesId, string mood, string hatId) {
      RigCanvas ctrl = new RigCanvas();
      ctrl.Width = 96;
      ctrl.Height = 96;
      ctrl.SpeciesId = speciesId;
      ctrl.Mood = mood;
      ctrl.LocalPose = "";
      ctrl.LocalPoseTimer = 0;
      ctrl.HatId = hatId;
      ctrl.Tick = 12.0;
      ctrl.HitZone = "head";
      ctrl.HitTimer = 15.0;
      ctrl.Measure(new Size(96, 96));
      ctrl.Arrange(new Rect(0, 0, 96, 96));
      ctrl.UpdateLayout();

      RenderTargetBitmap rtb = new RenderTargetBitmap(96, 96, 96, 96, PixelFormats.Pbgra32);
      rtb.Render(ctrl);
      byte[] pixels = new byte[96 * 96 * 4];
      rtb.CopyPixels(pixels, 96 * 4, 0);
      int visible = 0;
      for (int i = 3; i < pixels.Length; i += 4) {
        if (pixels[i] > 10) visible++;
      }
      return visible;
    }
  }
}
