param(
  [string]$RawDir = "",
  [string]$OutDir = "",
  [int]$TargetSize = 192,
  [string]$SingleSrc = "",
  [string]$SingleDst = ""
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

if (-not $RawDir) { $RawDir = Join-Path (Split-Path -Parent $PSScriptRoot) ".tmp-raw" }
if (-not $OutDir) { $OutDir = Join-Path (Split-Path -Parent $PSScriptRoot) "assets\chibi" }
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir -Force | Out-Null }

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class ChibiSpriteProcessor {
  private static double DistRgb(byte r1, byte g1, byte b1, int r2, int g2, int b2) {
    int dr = r1 - r2;
    int dg = g1 - g2;
    int db = b1 - b2;
    return Math.Sqrt(dr * dr + dg * dg + db * db);
  }

  public static void ProcessFile(string srcPath, string dstPath, int targetSize) {
    using (var loaded = new Bitmap(srcPath))
    using (var bmp = new Bitmap(loaded.Width, loaded.Height, PixelFormat.Format32bppArgb)) {
      using (var g = Graphics.FromImage(bmp)) {
        g.DrawImage(loaded, 0, 0, loaded.Width, loaded.Height);
      }

      int w = bmp.Width;
      int h = bmp.Height;
      var rect = new Rectangle(0, 0, w, h);
      var data = bmp.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
      int bytes = Math.Abs(data.Stride) * h;
      byte[] buf = new byte[bytes];
      Marshal.Copy(data.Scan0, buf, 0, bytes);
      int stride = data.Stride;

      // Sample 4 corners for background color
      int[][] corners = new int[][] {
        new int[] { Math.Min(2, w - 1), Math.Min(2, h - 1) },
        new int[] { Math.Max(0, w - 3), Math.Min(2, h - 1) },
        new int[] { Math.Min(2, w - 1), Math.Max(0, h - 3) },
        new int[] { Math.Max(0, w - 3), Math.Max(0, h - 3) }
      };
      int bgR = 0, bgG = 0, bgB = 0;
      foreach (var c in corners) {
        int idx = c[1] * stride + c[0] * 4;
        bgB += buf[idx];
        bgG += buf[idx + 1];
        bgR += buf[idx + 2];
      }
      bgR /= 4; bgG /= 4; bgB /= 4;

      // 8-connected BFS flood fill from all 4 outer edges
      bool[] visited = new bool[w * h];
      var queue = new Queue<int>();
      for (int x = 0; x < w; x++) {
        queue.Enqueue(x);
        queue.Enqueue((h - 1) * w + x);
      }
      for (int y = 1; y < h - 1; y++) {
        queue.Enqueue(y * w);
        queue.Enqueue(y * w + (w - 1));
      }

      int[] dx = new int[] { -1, 0, 1, -1, 1, -1, 0, 1 };
      int[] dy = new int[] { -1, -1, -1, 0, 0, 1, 1, 1 };

      while (queue.Count > 0) {
        int pos = queue.Dequeue();
        if (visited[pos]) continue;
        visited[pos] = true;

        int px = pos % w;
        int py = pos / w;
        int idx = py * stride + px * 4;
        byte b = buf[idx];
        byte g = buf[idx + 1];
        byte r = buf[idx + 2];
        byte a = buf[idx + 3];

        int maxC = Math.Max(r, Math.Max(g, b));
        int minC = Math.Min(r, Math.Min(g, b));
        bool isBg = (a < 20) || (DistRgb(r, g, b, bgR, bgG, bgB) <= 44.0) || (minC >= 240 && (maxC - minC) <= 18);
        if (!isBg) continue;

        buf[idx + 3] = 0;
        for (int k = 0; k < 8; k++) {
          int nx = px + dx[k];
          int ny = py + dy[k];
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            int npos = ny * w + nx;
            if (!visited[npos]) queue.Enqueue(npos);
          }
        }
      }

      // 2-pass anti-alias edge defringing to eliminate white halo on dark scenes
      for (int pass = 0; pass < 2; pass++) {
        byte[] alphaCopy = new byte[w * h];
        for (int y = 0; y < h; y++) {
          for (int x = 0; x < w; x++) {
            alphaCopy[y * w + x] = buf[y * stride + x * 4 + 3];
          }
        }
        for (int y = 1; y < h - 1; y++) {
          for (int x = 1; x < w - 1; x++) {
            int idx = y * stride + x * 4;
            byte a = alphaCopy[y * w + x];
            if (a < 15) continue;
            bool touchesTrans =
              alphaCopy[(y - 1) * w + x] < 20 ||
              alphaCopy[(y + 1) * w + x] < 20 ||
              alphaCopy[y * w + (x - 1)] < 20 ||
              alphaCopy[y * w + (x + 1)] < 20;
            if (!touchesTrans) continue;

            byte b = buf[idx];
            byte g = buf[idx + 1];
            byte r = buf[idx + 2];
            int maxC = Math.Max(r, Math.Max(g, b));
            int minC = Math.Min(r, Math.Min(g, b));
            double distW = DistRgb(r, g, b, bgR, bgG, bgB);
            if (distW < 110.0 && (maxC - minC) < 42) {
              double alphaFactor = Math.Max(0.0, Math.Min(1.0, (distW - 22.0) / 88.0));
              if (alphaFactor < 0.12) {
                buf[idx + 3] = 0;
              } else {
                double aa = (a / 255.0) * alphaFactor;
                buf[idx]     = (byte)Math.Max(0, Math.Min(255, (b - bgB * (1.0 - aa)) / Math.Max(aa, 0.2)));
                buf[idx + 1] = (byte)Math.Max(0, Math.Min(255, (g - bgG * (1.0 - aa)) / Math.Max(aa, 0.2)));
                buf[idx + 2] = (byte)Math.Max(0, Math.Min(255, (r - bgR * (1.0 - aa)) / Math.Max(aa, 0.2)));
                buf[idx + 3] = (byte)Math.Round(aa * 255.0);
              }
            }
          }
        }
      }

      // Compute tight bounding box of non-transparent pixels
      int minX = w, minY = h, maxX = -1, maxY = -1;
      for (int y = 0; y < h; y++) {
        for (int x = 0; x < w; x++) {
          if (buf[y * stride + x * 4 + 3] > 20) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }

      Marshal.Copy(buf, 0, data.Scan0, bytes);
      bmp.UnlockBits(data);

      if (maxX < minX || maxY < minY) {
        minX = 0; minY = 0; maxX = w - 1; maxY = h - 1;
      }
      int pad = 4;
      minX = Math.Max(0, minX - pad);
      minY = Math.Max(0, minY - pad);
      maxX = Math.Min(w - 1, maxX + pad);
      maxY = Math.Min(h - 1, maxY + pad);
      int cropW = maxX - minX + 1;
      int cropH = maxY - minY + 1;

      using (var outBmp = new Bitmap(targetSize, targetSize, PixelFormat.Format32bppArgb)) {
        using (var g = Graphics.FromImage(outBmp)) {
          g.Clear(Color.Transparent);
          g.CompositingQuality = CompositingQuality.HighQuality;
          g.InterpolationMode = InterpolationMode.HighQualityBicubic;
          g.SmoothingMode = SmoothingMode.HighQuality;
          g.PixelOffsetMode = PixelOffsetMode.HighQuality;

          double maxSpan = targetSize * 0.88;
          double scale = Math.Min(maxSpan / cropW, maxSpan / cropH);
          int drawW = Math.Max(1, (int)Math.Round(cropW * scale));
          int drawH = Math.Max(1, (int)Math.Round(cropH * scale));
          int drawX = (targetSize - drawW) / 2;
          int drawY = (int)Math.Round(targetSize * 0.94) - drawH;
          if (drawY < 2) drawY = (targetSize - drawH) / 2;

          g.DrawImage(
            bmp,
            new Rectangle(drawX, drawY, drawW, drawH),
            new Rectangle(minX, minY, cropW, cropH),
            GraphicsUnit.Pixel
          );
        }
        outBmp.Save(dstPath, ImageFormat.Png);
      }
    }
  }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

if ($SingleSrc -and $SingleDst) {
  [ChibiSpriteProcessor]::ProcessFile($SingleSrc, $SingleDst, $TargetSize)
  $kb = [Math]::Round((Get-Item $SingleDst).Length / 1024.0, 1)
  Write-Output "Processed $SingleDst -> $kb KiB"
  exit 0
}

foreach ($sp in @("cat", "black_cat", "dog", "fox", "dragon", "slime", "robot")) {
  $found = Get-ChildItem -Path $RawDir -Filter "$sp.*" -File | Select-Object -First 1
  if (-not $found) {
    throw "Missing raw sprite for $sp in $RawDir"
  }
  $dst = Join-Path $OutDir "$sp.png"
  [ChibiSpriteProcessor]::ProcessFile($found.FullName, $dst, $TargetSize)
  $kb = [Math]::Round((Get-Item $dst).Length / 1024.0, 1)
  Write-Output "Processed $sp.png -> $kb KiB"
}
